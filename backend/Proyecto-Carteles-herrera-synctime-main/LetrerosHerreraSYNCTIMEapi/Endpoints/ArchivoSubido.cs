using LetrerosHerreraSYNCTIMEapi.Api;
using LetrerosHerreraSYNCTIMEapi.Negocio.Solicitudes;
using LetrerosHerreraSYNCTIMEapi.Services;
using Microsoft.AspNetCore.Http.Features;

namespace LetrerosHerreraSYNCTIMEapi.Endpoints;

// Lee el campo «archivo» de un formulario multipart sin aceptar mas de 25 MB (fase 7, adjuntos; fase 20: los originales TIFF,
// SVG, EPS, RAW y AVIF llegan a 25 MB, el resto a 10 MB, lo que revisa el servicio segun el formato). Un archivo grande se
// corta al leerlo, no despues de guardarlo en memoria completo.
public static class ArchivoSubido
{
    // Limite propio de las subidas (RateLimiting:Adjuntos por minuto y por usuario): procesar una foto
    // cuesta memoria y procesador, y cada archivo ocupa disco.
    public const string PoliticaDeLimite = "Adjuntos";

    // Lo que puede ocupar el formulario ademas del archivo (limites y nombres de los campos).
    private const long MargenFormulario = 64 * 1024;

    public sealed record Leido(byte[]? Datos, string? Nombre, IResult? Error);

    public static async Task<Leido> LeerAsync(HttpContext http, CancellationToken ct)
    {
        var maximo = ReglasAdjunto.MaxBytesOriginal + MargenFormulario;
        if (http.Request.ContentLength > maximo)
            return new(null, null, MuyGrande());
        var limite = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (limite is { IsReadOnly: false })
            limite.MaxRequestBodySize = maximo;

        if (!http.Request.HasFormContentType)
            return new(null, null, SinArchivo());

        IFormFile? archivo;
        try
        {
            archivo = (await http.Request.ReadFormAsync(ct)).Files.GetFile("archivo");
        }
        catch (BadHttpRequestException e) when (e.StatusCode == StatusCodes.Status413PayloadTooLarge)
        {
            return new(null, null, MuyGrande());
        }
        catch (InvalidDataException)
        {
            return new(null, null, ErrorApi.Invalido("El formulario no se pudo leer. Vuelve a adjuntar el archivo."));
        }

        if (archivo is null || archivo.Length == 0)
            return new(null, null, SinArchivo());
        if (archivo.Length > ReglasAdjunto.MaxBytesOriginal)
            return new(null, null, MuyGrande());

        var datos = new byte[archivo.Length];
        await using (var flujo = archivo.OpenReadStream())
            await flujo.ReadExactlyAsync(datos, ct);
        return new(datos, archivo.FileName, null);
    }

    public sealed record SolicitudConArchivos<T>(T? Solicitud, IReadOnlyList<ArchivoEntrante> Archivos, IResult? Error) where T : class;

    // Fase 20: lo que puede pesar un envio con `maximo` archivos (cada uno hasta 25 MB) mas el JSON de la solicitud.
    public static long MaximoSolicitudConArchivos(int maximo) => maximo * ReglasAdjunto.MaxBytesOriginal + 2 * MargenFormulario;

    // Fase 20: formulario multipart con el JSON de la solicitud en el campo «solicitud» y hasta `maximo` archivos en «archivos».
    public static async Task<SolicitudConArchivos<T>> LeerSolicitudConArchivosAsync<T>(HttpContext http, int maximo, CancellationToken ct)
        where T : class
    {
        if (http.Request.ContentLength > MaximoSolicitudConArchivos(maximo))
            return new(null, [], MuyGrande());
        if (!http.Request.HasFormContentType)
            return new(null, [], ErrorApi.Invalido("Envía la solicitud como formulario, con el campo «solicitud»."));

        IFormCollection formulario;
        try
        {
            formulario = await http.Request.ReadFormAsync(ct);
        }
        catch (BadHttpRequestException e) when (e.StatusCode == StatusCodes.Status413PayloadTooLarge)
        {
            return new(null, [], MuyGrande());
        }
        catch (InvalidDataException)
        {
            return new(null, [], ErrorApi.Invalido("El formulario no se pudo leer. Vuelve a adjuntar los archivos."));
        }

        T? solicitud = null;
        try
        {
            var opciones = http.RequestServices.GetRequiredService<Microsoft.Extensions.Options.IOptions<Microsoft.AspNetCore.Http.Json.JsonOptions>>()
                .Value.SerializerOptions;
            if (formulario["solicitud"].ToString() is { Length: > 0 } json)
                solicitud = System.Text.Json.JsonSerializer.Deserialize<T>(json, opciones);
        }
        catch (System.Text.Json.JsonException)
        {
            solicitud = null;
        }
        if (solicitud is null)
            return new(null, [], ErrorApi.Invalido("Falta la solicitud o no se pudo leer."));

        // Solo los del campo «archivos»; uno vacío no cuenta. Fase 20, fase 7: «letreros» trae, en el mismo orden, el número del
        // letrero al que acompaña cada archivo (vacío o inválido: de la solicitud completa).
        var numeros = formulario["letreros"];
        var todos = formulario.Files.GetFiles("archivos");
        var archivos = todos.Select((a, i) => (Archivo: a, Letrero: i < numeros.Count && int.TryParse(numeros[i], out var n) ? n : (int?)null))
            .Where(x => x.Archivo.Length > 0).ToList();
        if (archivos.Count > maximo)
            return new(null, [], ErrorApi.Invalido("Revisa los datos del formulario.",
                new Dictionary<string, string[]> { ["adjuntos"] = [ServicioAdjuntos.MensajeTopePublico] }));
        var leidos = new List<ArchivoEntrante>(archivos.Count);
        foreach (var (archivo, letrero) in archivos)
        {
            if (archivo.Length > ReglasAdjunto.MaxBytesOriginal)
                return new(null, [], ErrorApi.Invalido("Revisa los datos del formulario.",
                    new Dictionary<string, string[]> { ["adjuntos"] = [$"«{ReglasAdjunto.SanearNombre(archivo.FileName, FormatoAdjunto.Desconocido)}»: {ReglasAdjunto.MensajeTamano}"] }));
            // Los bytes se leen a memoria solo si los datos de la solicitud son válidos (ServicioAdjuntos.PrepararVariosAsync).
            leidos.Add(new ArchivoEntrante(archivo.FileName, async token =>
            {
                var datos = new byte[archivo.Length];
                await using var flujo = archivo.OpenReadStream();
                await flujo.ReadExactlyAsync(datos, token);
                return datos;
            }, letrero));
        }
        return new(solicitud, leidos, null);
    }

    // Respuesta comun a las subidas y borrados/restauraciones de adjuntos (cliente y personal).
    public static IResult Responder(ResultadoAdjunto resultado, HttpContext? http = null) => resultado switch
    {
        ResultadoAdjunto.Subido { Adjunto: var a } => Results.Created(a.UrlMiniatura ?? Negocio.Solicitudes.Adjuntos.UrlArchivo(a.IdAdjunto),
            new { a.IdAdjunto, a.Tipo, a.Nombre, a.Bytes, a.Ancho, a.Alto, a.UrlMiniatura }),
        ResultadoAdjunto.Invalido { Codigo: var codigo, Mensaje: var mensaje } => ErrorApi.Crear(StatusCodes.Status400BadRequest, codigo, mensaje),
        ResultadoAdjunto.SinVersion => ErrorApi.Invalido("La cabecera If-Match es obligatoria. Vuelve a cargar la solicitud."),
        ResultadoAdjunto.VersionObsoleta => ErrorApi.Crear(StatusCodes.Status409Conflict, "version_obsoleta", ServicioSolicitudes.MensajeVersionObsoleta),
        ResultadoAdjunto.SoloGestion { Mensaje: var mensaje } => ErrorApi.Crear(StatusCodes.Status403Forbidden, "solo_gestion", mensaje),
        ResultadoAdjunto.Tope => ErrorApi.Crear(StatusCodes.Status409Conflict, "tope_adjuntos", ReglasAdjunto.MensajeTope),
        ResultadoAdjunto.Conflicto { Mensaje: var mensaje } => ErrorApi.Conflicto(mensaje),
        ResultadoAdjunto.Borrado { RowVersion: var rv } => ConETag(http, rv, Results.NoContent()),
        ResultadoAdjunto.Restaurado { RowVersion: var rv } => ConETag(http, rv, Results.Ok(new { restaurado = true, rowVersion = rv })),
        _ => Results.NotFound()
    };

    private static IResult ConETag(HttpContext? http, byte[]? rowVersion, IResult respuesta)
    {
        if (http is not null && rowVersion is { Length: > 0 })
            http.Response.Headers.ETag = Concurrencia.ETag(rowVersion);
        return respuesta;
    }

    private static IResult SinArchivo() =>
        ErrorApi.Crear(StatusCodes.Status400BadRequest, "sin_archivo", ReglasAdjunto.MensajeSinArchivo);

    // El plan pide 400 (no 413) para que el formulario lo muestre junto al archivo, como los demas errores.
    private static IResult MuyGrande() =>
        ErrorApi.Crear(StatusCodes.Status400BadRequest, "archivo_muy_grande", ReglasAdjunto.MensajeTamano);
}
