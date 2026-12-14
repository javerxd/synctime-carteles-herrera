using System.Text;
using LetrerosHerreraSYNCTIMEapi.Negocio.Correo;
using LetrerosHerreraSYNCTIMEapi.Negocio.Solicitudes;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 7: reglas de las solicitudes, sin base de datos (RFS04, RNFP32, RNFP33).
public class SolicitudesTests
{
    // ── Transiciones de estado ──

    [Theory]
    [InlineData("solicitado", "cotizado", ActorEstado.Sistema)]
    [InlineData("cotizado", "solicitado", ActorEstado.Cliente)]
    [InlineData("cotizado", "solicitado", ActorEstado.Personal)]
    [InlineData("cotizado", "aceptado", ActorEstado.Sistema)]
    [InlineData("solicitado", "rechazado", ActorEstado.Personal)]
    [InlineData("cotizado", "rechazado", ActorEstado.Personal)]
    public void LasTransicionesDelDiagrama_SonValidas(string desde, string hacia, ActorEstado quien)
    {
        Assert.True(TransicionesSolicitud.EsValida(desde, hacia, quien));
        Assert.Null(TransicionesSolicitud.Explicar(desde, hacia, quien));
    }

    [Theory]
    [InlineData("solicitado", "aceptado", ActorEstado.Personal)]
    [InlineData("solicitado", "cotizado", ActorEstado.Personal)]
    [InlineData("solicitado", "solicitado", ActorEstado.Personal)]
    [InlineData("rechazado", "solicitado", ActorEstado.Personal)]
    [InlineData("aceptado", "rechazado", ActorEstado.Personal)]
    [InlineData("cotizado", "aceptado", ActorEstado.Personal)]
    [InlineData("solicitado", "rechazado", ActorEstado.Cliente)]
    public void LasDemasTransiciones_SeRechazanConUnaExplicacion(string desde, string hacia, ActorEstado quien)
    {
        Assert.False(TransicionesSolicitud.EsValida(desde, hacia, quien));
        Assert.False(string.IsNullOrWhiteSpace(TransicionesSolicitud.Explicar(desde, hacia, quien)));
    }

    [Theory]
    [InlineData("solicitado", true, true)]
    [InlineData("cotizado", true, false)]
    [InlineData("aceptado", false, false)]
    [InlineData("rechazado", false, true)]
    public void EditarYEliminar_DependenDelEstado(string estado, bool editable, bool eliminable)
    {
        Assert.Equal(editable, EstadosSolicitud.EsEditable(estado));
        Assert.Equal(eliminable, EstadosSolicitud.PuedeEliminarse(estado));
    }

    // ── Validacion de items y descripcion ──

    private static EntradaDetalle Item(int? ancho = 1000, int? alto = 500, int cantidad = 1, string? descripcion = null) =>
        new(1, descripcion, ancho, alto, cantidad);

    [Fact]
    public void UnaSolicitudValida_NoTieneErrores()
    {
        Assert.Empty(ValidacionSolicitud.Validar("Letrero luminoso para mi almacén", [Item(), Item(null, null)], [1, 2]));
    }

    [Fact]
    public void LosErrores_VanPorCampoConElIndiceDelItem()
    {
        var errores = ValidacionSolicitud.Validar(new string('x', ValidacionSolicitud.MaxDescripcion + 1), [Item(alto: null), Item(ancho: 0, cantidad: 1000), Item(descripcion: new string('x', 501))], null);

        Assert.Equal(["descripcionGeneral", "detalles[0].altoMm", "detalles[1].anchoMm", "detalles[1].cantidad", "detalles[2].descripcion"], errores.Keys.Order());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(11)]
    public void DebeHaberDe1A10Items(int cantidad)
    {
        var errores = ValidacionSolicitud.Validar("Descripción suficiente", Enumerable.Range(0, cantidad).Select(_ => Item()).ToList(), null);
        Assert.True(errores.ContainsKey("detalles"));
    }

    [Fact]
    public void MasDe5Adjuntos_EsUnError()
    {
        Assert.True(ValidacionSolicitud.Validar("Descripción suficiente", [Item()], [1, 2, 3, 4, 5, 6]).ContainsKey("adjuntos"));
        Assert.False(ValidacionSolicitud.Validar("Descripción suficiente", [Item()], [1, 1, 2, 3, 4, 5]).ContainsKey("adjuntos"));
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("corto", false)]
    [InlineData("No trabajamos ese material", true)]
    public void ElMotivoDeRechazo_TieneDe10A500Caracteres(string? motivo, bool valido) =>
        Assert.Equal(valido, ValidacionSolicitud.ValidarMotivo(motivo) is null);

    // ── Area ──

    [Theory]
    [InlineData(1000, 2000, 2, 4.0)]
    [InlineData(333, 333, 1, 0.11)]
    [InlineData(1234, 567, 3, 2.1)]
    [InlineData(50000, 50000, 999, 2497500.0)]
    public void ElArea_SeCalculaEnElServidorConDosDecimales(int ancho, int alto, int cantidad, double esperada) =>
        Assert.Equal((decimal)esperada, MedidasSolicitud.AreaM2(ancho, alto, cantidad));

    [Fact]
    public void SinMedidas_NoHayArea_YElTotalSumaSoloLasConocidas()
    {
        Assert.Null(MedidasSolicitud.AreaM2(null, null, 3));
        Assert.Equal(1.5m, MedidasSolicitud.AreaTotal([1m, null, 0.5m]));
        Assert.Null(MedidasSolicitud.AreaTotal([null, null]));
        Assert.Equal("#123", MedidasSolicitud.Numero(123));
        Assert.Equal("2,5 m²", MedidasSolicitud.Area(2.5m));
    }

    // ── Regla contra solicitudes falsas ──

    // Fase 20, fase 7: la descripción general es opcional (el detalle va en cada letrero); si viene, tiene un máximo.
    [Theory]
    [InlineData(null, false)]
    [InlineData("   ", false)]
    [InlineData("Hola", false)]
    public void LaDescripcionGeneral_EsOpcional(string? descripcion, bool hayError)
    {
        var errores = new Dictionary<string, string[]>();
        ValidacionSolicitud.ValidarDescripcion(descripcion, errores);
        Assert.Equal(hayError, errores.ContainsKey("descripcionGeneral"));
        ValidacionSolicitud.ValidarDescripcion(new string('a', ValidacionSolicitud.MaxDescripcion + 1), errores);
        Assert.True(errores.ContainsKey("descripcionGeneral"));
        Assert.Null(ValidacionSolicitud.Limpiar("  "));
        Assert.Equal("Hola", ValidacionSolicitud.Limpiar(" Hola "));
    }

    // Fase 20, fase 7: ya no frena tener otra solicitud pendiente; el tope es de 5 envios por dia (de la cuenta, o del
    // correo escrito sin cuenta), ademas de la rafaga por IP.
    [Theory]
    [InlineData(0, 0, false)]
    [InlineData(4, 2, false)]
    [InlineData(5, 0, true)]
    [InlineData(0, 3, true)]
    public void LaRegla_FrenaPorElTopeDiarioOLaRafagaDeLaIp(int enviosHoy, int enviosIp, bool frena) =>
        Assert.Equal(frena, ReglaContraSolicitudesFalsas.Frena(new(enviosHoy, enviosIp)));

    [Fact]
    public void ElTopeDiario_EsDe5_YConfigurable()
    {
        Assert.Equal(5, ReglaContraSolicitudesFalsas.MaxPorDiaPredeterminado);
        Assert.False(ReglaContraSolicitudesFalsas.Frena(new(5, 0), maxPorDia: 6));
        Assert.True(ReglaContraSolicitudesFalsas.Frena(new(1, 0), maxPorDia: 1));
        Assert.True(ReglaContraSolicitudesFalsas.LlegoAlTopeDiario(new(5, 0)));
        Assert.False(ReglaContraSolicitudesFalsas.LlegoAlTopeDiario(new(4, 9)));
    }

    private static readonly byte[] ClaveUno = HuellaIp.DerivarClave("secreto-uno");
    private static readonly byte[] ClaveDos = HuellaIp.DerivarClave("secreto-dos");

    [Fact]
    public void ElMaximoPorIp_EsConfigurable_YElAvisoEsElDeS25()
    {
        Assert.False(ReglaContraSolicitudesFalsas.Frena(new(0, 3), maxEnviosPorIp: 4));
        Assert.True(ReglaContraSolicitudesFalsas.Frena(new(0, 1), maxEnviosPorIp: 1));
        Assert.Equal(3, ReglaContraSolicitudesFalsas.MaxEnLineaPorIpPredeterminado);
        Assert.Equal(60, ReglaContraSolicitudesFalsas.VentanaIpMinutosPredeterminada);
        Assert.Equal("Para esta solicitud es preferible contactarse directamente con el local", ReglaContraSolicitudesFalsas.Mensaje);
    }

    [Fact]
    public void LaHuellaDeLaIp_EsUnHmacQueDependeDeLaClave_YNoContieneLaIp()
    {
        var huella = HuellaIp.Calcular("203.0.113.7", ClaveUno);

        Assert.Matches("^[0-9a-f]{64}$", huella);
        Assert.Equal(huella, HuellaIp.Calcular(" 203.0.113.7 ", ClaveUno));
        Assert.Equal(huella, HuellaIp.Calcular("::ffff:203.0.113.7", ClaveUno));
        Assert.NotEqual(huella, HuellaIp.Calcular("203.0.113.7", ClaveDos));
        Assert.NotEqual(huella, HuellaIp.Calcular("203.0.113.8", ClaveUno));
        Assert.DoesNotContain("203", huella!);
        Assert.Null(HuellaIp.Calcular(null, ClaveUno));
    }

    [Fact]
    public void UnaIpv6_CuentaPorSuPrefijo64()
    {
        Assert.Equal("2001:db8:1:2::/64", HuellaIp.Normalizar("2001:db8:1:2:aaaa:bbbb:cccc:dddd"));
        Assert.Equal(HuellaIp.Calcular("2001:db8:1:2::1", ClaveUno), HuellaIp.Calcular("2001:db8:1:2:ffff::9", ClaveUno));
        Assert.NotEqual(HuellaIp.Calcular("2001:db8:1:2::1", ClaveUno), HuellaIp.Calcular("2001:db8:1:3::1", ClaveUno));
    }

    [Fact]
    public void LaClaveDeLaHuella_SeDerivaConSuEtiqueta_YNoEsElSecretoOriginal()
    {
        Assert.Equal(32, ClaveUno.Length);
        Assert.Equal(ClaveUno, HuellaIp.DerivarClave("secreto-uno"));
        Assert.NotEqual(Encoding.UTF8.GetBytes("secreto-uno"), ClaveUno);
        var esperada = System.Security.Cryptography.HKDF.DeriveKey(System.Security.Cryptography.HashAlgorithmName.SHA256,
            Encoding.UTF8.GetBytes("secreto-uno"), 32, info: Encoding.UTF8.GetBytes("synctime:huella-ip"));
        Assert.Equal(esperada, ClaveUno);
    }

    [Theory]
    [InlineData(null, null, null, 0)]
    [InlineData("solicitado", "online", "fecha_asc", 0)]
    [InlineData("inventado", "telefono", "nombre", 3)]
    public void LosFiltrosDeLaBandeja_SeValidan(string? estado, string? origen, string? orden, int errores) =>
        Assert.Equal(errores, ValidacionSolicitud.ValidarFiltro(estado, origen, orden).Count);

    // ── Adjuntos ──

    [Fact]
    public void ElFormato_SeDecidePorElContenido()
    {
        Assert.Equal(FormatoAdjunto.Imagen, ReglasAdjunto.Detectar([0xFF, 0xD8, 0xFF, 0xE0]));
        Assert.Equal(FormatoAdjunto.Imagen, ReglasAdjunto.Detectar([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
        Assert.Equal(FormatoAdjunto.Pdf, ReglasAdjunto.Detectar(Encoding.ASCII.GetBytes("%PDF-1.7\n")));
        // Fase 20: SVG y EPS se aceptan como originales (solo se descargan); un PostScript que no es EPS (un .ai antiguo), no.
        Assert.Equal(FormatoAdjunto.Original, ReglasAdjunto.Detectar(Encoding.UTF8.GetBytes("<svg xmlns=\"http://www.w3.org/2000/svg\"/>")));
        Assert.Equal(FormatoAdjunto.Desconocido, ReglasAdjunto.Detectar(Encoding.ASCII.GetBytes("%!PS-Adobe-3.0 (un .ai)")));
        Assert.Equal(FormatoAdjunto.Desconocido, ReglasAdjunto.Detectar([]));
    }

    // ── Fase 20 (revisión): JPEG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP, AVIF y PDF ──

    private static byte[] Bytes(string latin1) => Encoding.Latin1.GetBytes(latin1);

    // Caja «ftyp» de ISO BMFF: tamaño, «ftyp», marca principal, versión y marcas compatibles.
    private static byte[] Ftyp(string principal, params string[] compatibles)
    {
        var cuerpo = "ftyp" + principal + "\0\0\0\0" + string.Concat(compatibles);
        var largo = 4 + cuerpo.Length;
        return [.. new byte[] { 0, 0, 0, (byte)largo }, .. Bytes(cuerpo), 0, 0, 0, 8];
    }

    public static TheoryData<string, byte[], string?, FormatoAdjunto, string?> Formatos => new()
    {
        { "GIF89a", Bytes("GIF89a\x01\0\x01\0"), "a.gif", FormatoAdjunto.Imagen, null },
        { "GIF87a", Bytes("GIF87a\x01\0\x01\0"), "a.gif", FormatoAdjunto.Imagen, null },
        { "BMP", Bytes("BM\0\0\0\0\0\0\0\0\x36\0\0\0\x28\0\0\0"), "a.bmp", FormatoAdjunto.Imagen, null },
        { "TIFF Intel", Bytes("II*\0\x08\0\0\0"), "a.tif", FormatoAdjunto.Original, ReglasAdjunto.OriginalTiff },
        { "TIFF Motorola", Bytes("MM\0*\0\0\0\x08"), "a.tiff", FormatoAdjunto.Original, ReglasAdjunto.OriginalTiff },
        { "BigTIFF", Bytes("II+\0\x08\0\0\0"), null, FormatoAdjunto.Original, ReglasAdjunto.OriginalTiff },
        { "DNG", Bytes("II*\0\x08\0\0\0"), "foto.dng", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "CR2", Bytes("II*\0\x10\0\0\0CR\x02\0"), "foto.CR2", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "NEF", Bytes("MM\0*\0\0\0\x08"), "foto.nef", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "ARW", Bytes("II*\0\x08\0\0\0"), "foto.arw", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "RAW Panasonic", Bytes("IIU\0\x18\0\0\0"), "foto.raw", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "RW2", Bytes("IIU\0\x18\0\0\0"), "foto.rw2", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "ORF", Bytes("IIRO\x08\0\0\0"), "foto.orf", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "RAF", Bytes("FUJIFILMCCD-RAW 0201"), "foto.raf", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "CR3", Ftyp("crx ", "crx ", "isom"), "foto.cr3", FormatoAdjunto.Original, ReglasAdjunto.OriginalRaw },
        { "AVIF", Ftyp("avif", "mif1", "miaf"), "a.avif", FormatoAdjunto.Original, ReglasAdjunto.OriginalAvif },
        { "AVIF compatible", Ftyp("mif1", "avif"), "a.avif", FormatoAdjunto.Original, ReglasAdjunto.OriginalAvif },
        { "SVG", Bytes("<svg xmlns=\"http://www.w3.org/2000/svg\"/>"), "a.svg", FormatoAdjunto.Original, ReglasAdjunto.OriginalSvg },
        { "SVG con XML", Bytes("\xEF\xBB\xBF<?xml version=\"1.0\"?>\n<!-- logo -->\n<!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"x\">\n<SVG width=\"1\">"), "a.svg", FormatoAdjunto.Original, ReglasAdjunto.OriginalSvg },
        { "EPS", Bytes("%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10"), "a.eps", FormatoAdjunto.Original, ReglasAdjunto.OriginalEps },
        { "EPS binario", [0xC5, 0xD0, 0xD3, 0xC6, 0x20, 0, 0, 0], "a.eps", FormatoAdjunto.Original, ReglasAdjunto.OriginalEps },
        { "PDF", Bytes("%PDF-1.7\n"), "a.pdf", FormatoAdjunto.Pdf, null },
    };

    [Theory]
    [MemberData(nameof(Formatos))]
    public void LosFormatosAceptados_SeReconocenPorSuContenido(string caso, byte[] datos, string? nombre, FormatoAdjunto formato, string? original)
    {
        var deteccion = ReglasAdjunto.Identificar(datos, nombre);
        Assert.True(deteccion.Formato == formato, $"{caso}: {deteccion.Formato}");
        Assert.Equal(original, deteccion.Original);
    }

    // Lo demás no pasa, se llame como se llame: un «.raw» sin firma conocida, un HTML que dice ser SVG, un PostScript
    // que no es EPS, un HEIC (ftyp sin avif), un ZIP, un ejecutable, un BMP con un encabezado imposible.
    [Theory]
    [InlineData("datos crudos sin firma", "foto.raw")]
    [InlineData("<html><svg/></html>", "logo.svg")]
    [InlineData("<?xml version=\"1.0\"?><html/>", "logo.svg")]
    [InlineData("hola <svg/>", "logo.svg")]
    [InlineData("%!PS-Adobe-3.0\nEPSF", "a.eps")]
    [InlineData("PK\x03\x04", "a.tif")]
    [InlineData("MZ\x90\0", "a.png")]
    [InlineData("BMxxxxxxxxxxxx\x99\0\0\0", "a.bmp")]
    [InlineData("GIF90a", "a.gif")]
    public void LoQueNoEsDeLaLista_NoSeAcepta(string contenido, string nombre) =>
        Assert.Equal(FormatoAdjunto.Desconocido, ReglasAdjunto.Identificar(Bytes(contenido), nombre).Formato);

    [Fact]
    public void UnHeic_NoSeAcepta() =>
        Assert.Equal(FormatoAdjunto.Desconocido, ReglasAdjunto.Identificar(Ftyp("heic", "mif1", "heic"), "a.heic").Formato);

    [Fact]
    public void ElMaximo_DependeDelFormato()
    {
        Assert.Equal(10 * 1024 * 1024, ReglasAdjunto.MaximoPara(FormatoAdjunto.Imagen));
        Assert.Equal(10 * 1024 * 1024, ReglasAdjunto.MaximoPara(FormatoAdjunto.Pdf));
        Assert.Equal(25 * 1024 * 1024, ReglasAdjunto.MaximoPara(FormatoAdjunto.Original));
    }

    [Theory]
    [InlineData("logo.svg", "svg", "logo.svg")]
    [InlineData("logo.png", "svg", "logo.svg")]
    [InlineData("foto.NEF", "raw", "foto.NEF")]
    [InlineData("foto.tif", "raw", "foto.raw")]
    [InlineData("plano", "eps", "plano.eps")]
    [InlineData("imagen.tiff", "tiff", "imagen.tiff")]
    [InlineData("imagen.avif", "avif", "imagen.avif")]
    public void ElOriginal_SeDescargaConLaExtensionDeSuFormato(string nombre, string original, string esperado) =>
        Assert.Equal(esperado, ReglasAdjunto.NombreDescargaOriginal(nombre, original));

    [Fact]
    public void ElNombreDelOriginal_NoPasaDe120() =>
        Assert.Equal(ReglasAdjunto.LargoMaximoNombre, ReglasAdjunto.NombreDescargaOriginal(new string('a', 118) + ".ai", "avif").Length);

    [Fact]
    public void LasExtensionesRaw_CubrenLasDeLasCamarasComunes()
    {
        foreach (var extension in new[] { "raw", "dng", "cr2", "cr3", "nef", "arw", "orf", "rw2", "raf", "pef", "srw" })
            Assert.Contains(extension, ReglasAdjunto.ExtensionesRaw);
    }

    [Theory]
    [InlineData("logo.png", "logo.png")]
    [InlineData("../../etc/passwd", "passwd")]
    [InlineData("C:\\Users\\Ana\\diseño final.pdf", "diseño final.pdf")]
    [InlineData("mi \"logo\"<script>.png", "mi _logo__script_.png")]
    [InlineData("nombre\u202Egnp.exe", "nombregnp.exe")]
    [InlineData("   ", "imagen")]
    public void ElNombre_SeSanea(string nombre, string esperado) =>
        Assert.Equal(esperado, ReglasAdjunto.SanearNombre(nombre, FormatoAdjunto.Imagen));

    [Fact]
    public void UnNombreLargo_SeRecortaConservandoLaExtension()
    {
        var nombre = ReglasAdjunto.SanearNombre(new string('a', 300) + ".pdf", FormatoAdjunto.Pdf);
        Assert.Equal(120, nombre.Length);
        Assert.EndsWith(".pdf", nombre);
        Assert.Equal("plano.pdf", ReglasAdjunto.NombreDescargaPdf("plano"));
    }

    // ── Confirmacion al cliente ──

    [Fact]
    public void LaConfirmacion_LlevaElComprobante_YPideNoResponder()
    {
        var comprobante = new ComprobanteSolicitud(45, "#45", new DateTime(2026, 11, 14, 10, 32, 0), "online", "solicitado", null,
            new ClienteComprobante("Ana", "Rojas", "912345678", "ana@correo.cl"),
            [new DetalleComprobante(1, "Letrero luminoso", null, 1000, 2000, 2, 4m)], 4m, "Para la vitrina",
            [new AdjuntoComprobante(3, "pdf", "plano.pdf", 100, null, null, null, "/api/v1/adjuntos/3/archivo")], [1]);

        var mensaje = ConfirmacionSolicitud.Componer(comprobante, "ana@correo.cl", "contacto@taller.cl", "https://synctime.cl");

        Assert.Equal(TiposCorreo.ConfirmacionSolicitud, mensaje.Tipo);
        Assert.Equal("Recibimos tu solicitud #45", mensaje.Asunto);
        Assert.Equal(["ana@correo.cl"], mensaje.Para);
        Assert.Equal("contacto@taller.cl", mensaje.ResponderA);
        foreach (var parte in new[] { mensaje.Texto, mensaje.Html })
        {
            Assert.Contains("14-11-2026", parte);
            Assert.Contains("10:32", parte);
            Assert.Contains("2 × Letrero luminoso", parte);
            Assert.Contains("100 × 200 cm", parte);
            Assert.Contains("4 m²", parte);
            Assert.Contains("plano.pdf", parte);
            Assert.Contains("En revisión", parte);
        }
        Assert.Contains("no respondas", mensaje.Texto);
        Assert.Contains("https://synctime.cl/cuenta/solicitudes", mensaje.Html);
    }
}
