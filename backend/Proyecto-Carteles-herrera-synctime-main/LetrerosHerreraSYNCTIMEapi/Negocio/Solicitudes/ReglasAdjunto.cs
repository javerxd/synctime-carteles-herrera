using System.Globalization;
using System.Text;
using LetrerosHerreraSYNCTIMEapi.Negocio.Imagenes;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Solicitudes;

public enum FormatoAdjunto { Desconocido, Imagen, Pdf, Original }

// Lo que se reconoció en el archivo. `Original` («tiff», «svg», «eps», «raw», «avif») solo cuando Formato es Original.
public sealed record DeteccionAdjunto(FormatoAdjunto Formato, string? Original = null);

// Fase 7: logos y diseños que el cliente adjunta a su solicitud. El formato se decide por el contenido,
// nunca por el nombre ni por lo que declara el navegador.
// Fase 20 (revisión de la profesora Morelia): se aceptan JPEG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP, AVIF y PDF.
// - JPEG, PNG, WebP, GIF y BMP se vuelven a codificar (WebP sin metadatos) y tienen miniatura: hasta 10 MB.
// - PDF se guarda tal cual: hasta 10 MB.
// - TIFF, SVG, EPS, RAW y AVIF («originales») se guardan tal cual y SOLO se descargan, como binario con
//   «Content-Disposition: attachment», nosniff y CSP «sandbox»: un SVG o un EPS con código nunca se interpreta en el
//   navegador ni en el servidor (no se decodifican). Hasta 25 MB, porque un RAW o un TIFF pesan más.
public static partial class ReglasAdjunto
{
    public const long MaxBytes = ReglasImagen.MaxBytes;
    public const long MaxBytesOriginal = 25 * 1024 * 1024;
    public const int MaxPorSolicitud = ValidacionSolicitud.MaxAdjuntos;
    public const int LargoMaximoNombre = 120;
    public static readonly TimeSpan VidaBorrador = TimeSpan.FromHours(24);

    public const string OriginalTiff = "tiff";
    public const string OriginalSvg = "svg";
    public const string OriginalEps = "eps";
    public const string OriginalRaw = "raw";
    public const string OriginalAvif = "avif";
    public static readonly IReadOnlySet<string> Originales = new HashSet<string> { OriginalTiff, OriginalSvg, OriginalEps, OriginalRaw, OriginalAvif };

    // Extensiones de los RAW de cámara. Casi todos son TIFF por dentro (DNG, CR2, NEF, ARW, PEF…): la extensión solo
    // distingue un RAW de un TIFF, y el contenido decide que se acepte. Un «.raw» sin firma conocida no se acepta.
    public static readonly IReadOnlySet<string> ExtensionesRaw = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "raw", "dng", "cr2", "cr3", "crw", "nef", "nrw", "arw", "srf", "sr2", "orf", "rw2", "raf", "pef", "srw", "3fr", "erf",
        "kdc", "mos", "mef", "mrw", "iiq", "rwl", "x3f"
    };

    private static readonly Dictionary<string, string[]> ExtensionesDe = new()
    {
        [OriginalTiff] = ["tif", "tiff"],
        [OriginalSvg] = ["svg"],
        [OriginalEps] = ["eps", "epsf", "epsi"],
        [OriginalAvif] = ["avif"],
        [OriginalRaw] = [.. ExtensionesRaw]
    };

    public const string MensajeFormato =
        "Formato no aceptado. Sube una imagen JPG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP o AVIF, o un PDF.";
    public const string MensajeTamano =
        "El archivo supera el máximo: 10 MB en JPG, PNG, GIF, BMP, WebP y PDF, y 25 MB en TIFF, SVG, EPS, RAW y AVIF.";
    public const string MensajeTope = "Puedes adjuntar hasta 5 archivos por solicitud.";
    public const string MensajeSinArchivo = "Adjunta una imagen (JPG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP o AVIF) o un PDF en el campo «archivo».";

    public static FormatoAdjunto Detectar(ReadOnlySpan<byte> datos) => Identificar(datos, null).Formato;

    // `nombre` solo distingue un RAW de un TIFF (los dos empiezan igual); nunca hace aceptar un contenido desconocido.
    public static DeteccionAdjunto Identificar(ReadOnlySpan<byte> datos, string? nombre)
    {
        if (ReglasImagen.Detectar(datos, ampliado: true) != FormatoImagen.Desconocido)
            return new(FormatoAdjunto.Imagen);
        if (datos.StartsWith("%PDF-"u8))
            return new(FormatoAdjunto.Pdf);
        return DetectarOriginal(datos, nombre) is { } original ? new(FormatoAdjunto.Original, original) : new(FormatoAdjunto.Desconocido);
    }

    private static string? DetectarOriginal(ReadOnlySpan<byte> d, string? nombre)
    {
        var extension = Path.GetExtension(nombre ?? "").TrimStart('.');
        // TIFF clásico y BigTIFF, en orden Intel (II) o Motorola (MM). DNG, CR2, NEF, ARW, PEF, SRW… también lo son.
        if (d.StartsWith("II*\0"u8) || d.StartsWith("MM\0*"u8) || d.StartsWith("II+\0"u8) || d.StartsWith("MM\0+"u8))
            return ExtensionesRaw.Contains(extension) ? OriginalRaw : OriginalTiff;
        // RAW con firma propia: Olympus (ORF), Panasonic (RW2 y .raw), Fujifilm (RAF), Sigma (X3F), Minolta (MRW), Canon CRW.
        if (d.StartsWith("IIRO"u8) || d.StartsWith("IIRS"u8) || d.StartsWith("MMOR"u8) || d.StartsWith("IIU\0"u8)
            || d.StartsWith("FUJIFILMCCD-RAW"u8) || d.StartsWith("FOVb"u8) || d.StartsWith("\0MRM"u8)
            || (d.Length >= 14 && d[6..14].SequenceEqual("HEAPCCDR"u8)))
            return OriginalRaw;
        // ISO BMFF (caja «ftyp»): Canon CR3 («crx ») y AVIF («avif» o «avis», como marca principal o compatible).
        if (d.Length >= 16 && d[4..8].SequenceEqual("ftyp"u8))
        {
            var caja = (int)Math.Min(Math.Min((uint)d.Length, 256u), System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(d));
            for (var i = 8; i + 4 <= caja; i += 4)
            {
                if (i == 12)
                    continue; // versión menor, no es una marca
                var marca = d[i..(i + 4)];
                if (marca.SequenceEqual("crx "u8))
                    return OriginalRaw;
                if (marca.SequenceEqual("avif"u8) || marca.SequenceEqual("avis"u8))
                    return OriginalAvif;
            }
            return null;
        }
        // EPS: PostScript encapsulado («%!PS-Adobe-… EPSF-…» en la primera línea) o su variante binaria de DOS.
        if (d.Length >= 4 && d[0] == 0xC5 && d[1] == 0xD0 && d[2] == 0xD3 && d[3] == 0xC6)
            return OriginalEps;
        if (d.StartsWith("%!PS-Adobe-"u8))
        {
            var linea = d[..Math.Min(d.Length, 80)];
            var fin = linea.IndexOfAny((byte)'\r', (byte)'\n');
            return (fin < 0 ? linea : linea[..fin]).IndexOf("EPSF"u8) >= 0 ? OriginalEps : null;
        }
        return EsSvg(d) ? OriginalSvg : null;
    }

    // SVG: texto UTF-8 cuyo primer elemento es <svg>, tras una declaración XML, comentarios o un DOCTYPE opcionales.
    private static bool EsSvg(ReadOnlySpan<byte> d)
    {
        if (d.StartsWith((ReadOnlySpan<byte>)[0xEF, 0xBB, 0xBF]))
            d = d[3..];
        var texto = System.Text.Encoding.UTF8.GetString(d[..Math.Min(d.Length, 4096)]);
        try
        {
            return InicioSvg().IsMatch(texto);
        }
        catch (System.Text.RegularExpressions.RegexMatchTimeoutException)
        {
            // Un comienzo armado para demorar la revisión no es un SVG que se acepte.
            return false;
        }
    }

    [System.Text.RegularExpressions.GeneratedRegex(
        @"\A\s*(?:<\?xml[^>]*\?>\s*)?(?:(?:<!--(?:[^-]|-(?!->))*-->|<!DOCTYPE[^>\[]*(?:\[[^\]]*\])?\s*>)\s*)*<svg[\s/>]",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Singleline,
        matchTimeoutMilliseconds: 200)]
    private static partial System.Text.RegularExpressions.Regex InicioSvg();

    // El máximo según lo que se reconoció.
    public static long MaximoPara(FormatoAdjunto formato) => formato == FormatoAdjunto.Original ? MaxBytesOriginal : MaxBytes;

    // Nombre para descargar un original: el saneado, con la extensión de su formato (si traía otra, se cambia). Así un
    // «logo.png» que en verdad es SVG se descarga como «logo.svg» y el sistema operativo no lo abre como otra cosa.
    public static string NombreDescargaOriginal(string nombre, string original)
    {
        var permitidas = ExtensionesDe.GetValueOrDefault(original) ?? [original];
        var extension = Path.GetExtension(nombre).TrimStart('.');
        if (permitidas.Contains(extension, StringComparer.OrdinalIgnoreCase))
            return nombre;
        var base_ = extension.Length is > 0 and <= 10 ? nombre[..^(extension.Length + 1)] : nombre;
        if (base_.Length == 0)
            base_ = "archivo";
        // Sin pasar el largo que admite la columna (LargoMaximoNombre).
        base_ = base_[..Math.Min(base_.Length, LargoMaximoNombre - permitidas[0].Length - 1)];
        return $"{base_}.{permitidas[0]}";
    }

    // Solo se muestra (nunca nombra el archivo en disco): sin carpetas, sin caracteres de control o
    // invisibles y sin los que molestan en una descarga. Conserva la extension si hay que recortarlo.
    public static string SanearNombre(string? nombre, FormatoAdjunto formato)
    {
        var base_ = (nombre ?? "").Replace('\\', '/');
        base_ = base_[(base_.LastIndexOf('/') + 1)..];
        var limpio = new StringBuilder();
        foreach (var c in base_)
        {
            var categoria = CharUnicodeInfo.GetUnicodeCategory(c);
            if (char.IsControl(c) || categoria is UnicodeCategory.Format or UnicodeCategory.Surrogate or UnicodeCategory.OtherNotAssigned)
                continue;
            limpio.Append(c is '"' or '<' or '>' or ':' or '|' or '?' or '*' or ';' or '%' ? '_' : c);
        }
        var texto = string.Join(' ', limpio.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries)).Trim('.', ' ');
        if (texto.Length == 0)
            texto = formato switch { FormatoAdjunto.Pdf => "diseño.pdf", FormatoAdjunto.Original => "archivo", _ => "imagen" };
        if (texto.Length > LargoMaximoNombre)
        {
            var extension = Path.GetExtension(texto);
            if (extension.Length is 0 or > 10)
                extension = "";
            texto = texto[..(LargoMaximoNombre - extension.Length)].TrimEnd() + extension;
        }
        return texto;
    }

    // Nombre para descargar el PDF: el saneado, siempre terminado en .pdf.
    public static string NombreDescargaPdf(string nombre) =>
        nombre.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) ? nombre : $"{nombre}.pdf";
}
