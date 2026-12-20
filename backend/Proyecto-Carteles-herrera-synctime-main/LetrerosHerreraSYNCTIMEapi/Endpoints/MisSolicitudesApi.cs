using System.Security.Claims;
using LetrerosHerreraSYNCTIMEapi.Middleware;
using LetrerosHerreraSYNCTIMEapi.Negocio;
using LetrerosHerreraSYNCTIMEapi.Negocio.Solicitudes;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;

namespace LetrerosHerreraSYNCTIMEapi.Endpoints;

// Fase 7: el cliente con sesion envia sus solicitudes en linea y ve las suyas, con sus adjuntos. El id
// sale siempre del token, nunca de la peticion. id_empleado_registra queda NULL: eso marca la solicitud
// como «online».
public static class MisSolicitudesApi
{
    public static void MapMisSolicitudesApi(this WebApplication app)
    {
        var mis = app.MapGroup("/api/v1/mis").WithTags("Portal cliente")
            .RequireAuthorization(Politicas.Cliente).RequireRateLimiting("ApiGeneral");

        // Fase 8 (S04): cada solicitud trae su cotizacion vigente y su pedido, si los tiene.
        mis.MapGet("/solicitudes", async (ClaimsPrincipal user, ServicioSolicitudes servicio, CancellationToken ct, int? pagina, int? tamano) =>
            Results.Ok(await servicio.ListarDelClienteAsync(user.IdUsuario(), new ParametrosListado(pagina, tamano), ct)));

        // El comprobante con el seguimiento. Lo ajeno responde 404, igual que lo que no existe.
        mis.MapGet("/solicitudes/{id}", async (int id, ClaimsPrincipal user, ServicioSolicitudes servicio, CancellationToken ct) =>
            await servicio.MiSolicitudAsync(id, user.IdUsuario(), ct) is { } solicitud ? Results.Ok(solicitud) : Results.NotFound());

        // Pasa la regla contra solicitudes falsas (409 contacto_directo, sin escribir nada). Fase 20: ya no exige el
        // correo confirmado. La huella de la IP se calcula con la clave del servidor.
        mis.MapPost("/solicitudes", async (CrearMiSolicitudRequest req, ClaimsPrincipal user, HttpContext http, ServicioSolicitudes servicio, CancellationToken ct) =>
        {
            var entrada = new EntradaSolicitud(req.DescripcionGeneral, RespuestasSolicitud.Detalles(req.Detalles), req.Adjuntos);
            var resultado = await servicio.CrearEnLineaAsync(user.IdUsuario(), entrada, Ip(http), ct);
            return RespuestasSolicitud.Responder(resultado, http,
                r => Results.Created($"/api/v1/mis/solicitudes/{r.Comprobante.IdSolicitud}", r.Comprobante));
        })
        .ConIdempotencia("POST /mis/solicitudes");

        // Cada archivo se sube al elegirlo y queda como borrador del cliente hasta que envie la solicitud.
        // La API usa tokens Bearer, no cookies: la proteccion antifalsificacion de formularios no aplica.
        mis.MapPost("/adjuntos", async (HttpContext http, ClaimsPrincipal user, ServicioAdjuntos adjuntos, CancellationToken ct) =>
        {
            var leido = await ArchivoSubido.LeerAsync(http, ct);
            if (leido.Error is not null)
                return leido.Error;
            return ArchivoSubido.Responder(await adjuntos.SubirBorradorAsync(user.IdUsuario(), leido.Datos!, leido.Nombre, ct));
        })
        .RequireRateLimiting(ArchivoSubido.PoliticaDeLimite);

        // Los borradores propios, con la misma forma que la respuesta de la subida.
        mis.MapGet("/adjuntos", async (ClaimsPrincipal user, ServicioAdjuntos adjuntos, CancellationToken ct) =>
            Results.Ok((await adjuntos.BorradoresAsync(user.IdUsuario(), ct))
                .Select(a => new { a.IdAdjunto, a.Tipo, a.Nombre, a.Bytes, a.Ancho, a.Alto, a.UrlMiniatura })));

        mis.MapDelete("/adjuntos/{id}", async (int id, ClaimsPrincipal user, ServicioAdjuntos adjuntos, CancellationToken ct) =>
            await adjuntos.BorrarBorradorAsync(user.IdUsuario(), id, ct) ? Results.NoContent() : Results.NotFound());

        // Fase 20 (revisión de la profesora Morelia): cualquiera solicita una cotización sin cuenta. Responde 202 sin el
        // comprobante: si la solicitud se unió a otro cliente por el teléfono, la respuesta no debe mostrar sus datos. Nunca
        // lleva precios. Campo trampa (sitioWeb): la misma respuesta, sin guardar nada.
        app.MapPost("/api/v1/publico/solicitudes", (SolicitudPublicaRequest req, HttpContext http, ServicioSolicitudes servicio,
                ILogger<SolicitudPublicaRequest> logger, CancellationToken ct) =>
            CrearPublicaAsync(req, archivos: null, http, servicio, logger, ct))
        .WithTags("Portal cliente")
        .AllowAnonymous()
        .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(TamanoMaximoSolicitudPublica))
        .RequireRateLimiting(PoliticaSolicitudPublica);

        // Fase 20 (revisión): la misma solicitud con archivos opcionales (hasta 3), en un formulario multipart: el campo «solicitud»
        // lleva el JSON de arriba y «archivos», los archivos. Se revisan por su contenido como los de la cuenta y se guardan solo
        // si la solicitud se guarda (no hay borradores sin cuenta). Mismo límite por IP, mismo campo trampa.
        app.MapPost("/api/v1/publico/solicitudes/con-adjuntos", async (HttpContext http, ServicioSolicitudes servicio,
            ILogger<SolicitudPublicaRequest> logger, CancellationToken ct) =>
        {
            var leido = await ArchivoSubido.LeerSolicitudConArchivosAsync<SolicitudPublicaRequest>(http, ServicioAdjuntos.MaxPublicos, ct);
            return leido.Error ?? await CrearPublicaAsync(leido.Solicitud!, leido.Archivos, http, servicio, logger, ct);
        })
        .WithTags("Portal cliente")
        .AllowAnonymous()
        .Accepts<SolicitudPublicaRequest>("multipart/form-data")
        .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(ArchivoSubido.MaximoSolicitudConArchivos(ServicioAdjuntos.MaxPublicos)))
        .RequireRateLimiting(PoliticaSolicitudPublica);
    }

    private static async Task<IResult> CrearPublicaAsync(SolicitudPublicaRequest req, IReadOnlyList<ArchivoEntrante>? archivos, HttpContext http,
        ServicioSolicitudes servicio, ILogger logger, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(req.SitioWeb))
        {
            logger.LogInformation("Solicitud sin cuenta descartada por el campo trampa.");
            return Results.Accepted(value: new { Recibida = true, Mensaje = MensajeSolicitudRecibida });
        }

        var acepta = req.AceptaTerminosYPrivacidad == true;
        var entrada = new EntradaSolicitudPublica(
            new ContactoSolicitudPublica(req.Nombre, req.Apellido, req.Telefono, req.Correo, acepta, acepta),
            new EntradaSolicitud(req.DescripcionGeneral, RespuestasSolicitud.Detalles(req.Detalles), Adjuntos: null),
            req.VersionTerminos, req.VersionPrivacidad);
        var resultado = await servicio.CrearPublicaAsync(entrada, Ip(http), ct, archivos);
        return resultado is ResultadoSolicitud.Correcta
            ? Results.Accepted(value: new { Recibida = true, Mensaje = MensajeSolicitudRecibida })
            : RespuestasSolicitud.Responder(resultado, http, _ => Results.NoContent());
    }

    public const string PoliticaSolicitudPublica = "SolicitudPublica";
    public const string MensajeSolicitudRecibida =
        "Recibimos tu solicitud. Te enviamos el número a tu correo y te contactaremos por teléfono o WhatsApp para conversar tu cotización.";
    // Datos de contacto, la descripción (2000) y hasta 20 letreros con su detalle: sobra con 64 KB.
    private const long TamanoMaximoSolicitudPublica = 64 * 1024;

    // IPv4 escrita como IPv6 (::ffff:1.2.3.4) cuenta como la misma IPv4.
    private static string? Ip(HttpContext http)
    {
        var ip = http.Connection.RemoteIpAddress;
        if (ip is null)
            return null;
        return (ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4() : ip).ToString();
    }
}

public record SolicitudPublicaRequest(string? Nombre, string? Apellido, string? Telefono, string? Correo, string? DescripcionGeneral,
    List<CrearSolicitudDetalleRequest>? Detalles, bool? AceptaTerminosYPrivacidad, string? VersionTerminos, string? VersionPrivacidad, string? SitioWeb);

public record CrearMiSolicitudRequest(string? DescripcionGeneral, List<CrearSolicitudDetalleRequest>? Detalles, List<int>? Adjuntos);

// Fase 7: los adjuntos son privados. Solo los ven el cliente dueño y el personal, con sesion; a los demas
// se les responde 404. Nunca se guardan en cache ni se interpretan con otro tipo.
public static class AdjuntoApi
{
    public static void MapAdjuntoApi(this WebApplication app)
    {
        var grupo = app.MapGroup(Adjuntos.RutaBase).WithTags("Adjuntos")
            .RequireAuthorization()
            // Una bandeja muestra varias miniaturas a la vez: mismo limite que las imagenes de la vitrina.
            .RequireRateLimiting("Imagenes");

        grupo.MapGet("/{id}/miniatura", (int id, ClaimsPrincipal user, HttpContext http, ServicioAdjuntos servicio, CancellationToken ct) =>
            ServirAsync(id, Infraestructura.Adjuntos.VersionAdjunto.Miniatura, user, http, servicio, ct));

        grupo.MapGet("/{id}/archivo", (int id, ClaimsPrincipal user, HttpContext http, ServicioAdjuntos servicio, CancellationToken ct) =>
            ServirAsync(id, Infraestructura.Adjuntos.VersionAdjunto.Archivo, user, http, servicio, ct));
    }

    private static async Task<IResult> ServirAsync(int id, Infraestructura.Adjuntos.VersionAdjunto version, ClaimsPrincipal user, HttpContext http,
        ServicioAdjuntos servicio, CancellationToken ct)
    {
        var lector = user.IsInRole(Roles.Cliente)
            ? LectorAdjunto.DeCliente(user.IdUsuario())
            : new LectorAdjunto(null, user.IsInRole(Roles.Dueno) || user.IsInRole(Roles.Administrador));
        var archivo = await servicio.AbrirAsync(id, lector, version, ct);
        http.Response.Headers.CacheControl = "private, no-store";
        http.Response.Headers.XContentTypeOptions = "nosniff";
        // Fase 20: aunque alguien abriera la dirección directamente, nada del archivo se ejecuta (SVG, EPS…).
        http.Response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
        if (archivo is null)
            return Results.NotFound();
        // Fase 16C-1: el archivo sale como flujo (en la nube vive en Blob, no hay ruta de disco). ASP.NET cierra el flujo al terminar.
        return archivo.NombreDescarga is { } nombre
            ? Results.Stream(archivo.Archivo.Flujo, archivo.TipoContenido, fileDownloadName: nombre)
            : Results.Stream(archivo.Archivo.Flujo, archivo.TipoContenido);
    }
}
