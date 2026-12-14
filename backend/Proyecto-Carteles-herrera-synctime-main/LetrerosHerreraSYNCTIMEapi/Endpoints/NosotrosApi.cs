using LetrerosHerreraSYNCTIMEapi.Negocio.Portada;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;

namespace LetrerosHerreraSYNCTIMEapi.Endpoints;

// Fase 20 (Fase 3 del prompt): el contenido de la portada que administra el taller. Lo público (sin sesión) entrega solo textos e
// imágenes, sin precios; administrarlo es de gestión (dueño y administrador), con la versión vista (If-Match), como los mantenedores.
public static class NosotrosApi
{
    public static void MapNosotrosApi(this WebApplication app)
    {
        var publico = app.MapGroup("/api/v1/portada").WithTags("Portada").AllowAnonymous().RequireRateLimiting("ApiGeneral");

        publico.MapGet("/nosotros", async (ServicioNosotros servicio, CancellationToken ct) => Results.Ok(await servicio.PublicoAsync(ct)))
            .Produces<NosotrosPublico>();
        // Fase 20 (Fase 10): las reseñas de Google copiadas en el panel, con la nota promedio y el total.
        publico.MapGet("/resenas", async (ServicioTestimonios servicio, CancellationToken ct) => Results.Ok(await servicio.PublicasAsync(ct)))
            .Produces<ResenasPublicas>();

        var nosotros = app.MapGroup("/api/v1/nosotros").WithTags("Sobre nosotros")
            .RequireAuthorization(Politicas.Gestion).RequireRateLimiting("ApiGeneral");

        nosotros.MapGet("/tarjetas", async (ServicioNosotros servicio, CancellationToken ct) => Results.Ok(await servicio.TarjetasAsync(ct)));

        nosotros.MapGet("/tarjetas/{orden:int}", async (int orden, HttpContext http, ServicioNosotros servicio, CancellationToken ct) =>
            RespuestasGestion.ConETag(await servicio.TarjetaAsync(orden, ct), http));

        nosotros.MapPut("/tarjetas/{orden:int}", async (int orden, TarjetaNosotrosRequest req, HttpContext http, ServicioNosotros servicio, CancellationToken ct) =>
            !RespuestasGestion.TryVersion(http.Request, req.RowVersion, out var version)
                ? RespuestasGestion.IfMatchIlegible()
                : RespuestasGestion.Responder(await servicio.EditarTarjetaAsync(orden, req.Entrada(), version, ct), http, Results.Ok,
                    ServicioNosotros.MensajeVersionObsoleta));

        nosotros.MapGet("/trayectoria", async (HttpContext http, ServicioNosotros servicio, CancellationToken ct) =>
            RespuestasGestion.ConETag(await servicio.TrayectoriaAsync(ct), http));

        nosotros.MapPut("/trayectoria", async (TrayectoriaRequest req, HttpContext http, ServicioNosotros servicio, CancellationToken ct) =>
            !RespuestasGestion.TryVersion(http.Request, req.RowVersion, out var version)
                ? RespuestasGestion.IfMatchIlegible()
                : RespuestasGestion.Responder(await servicio.EditarTrayectoriaAsync(new EntradaTrayectoria(req.Formacion, req.AnioInicioOficio), version, ct),
                    http, Results.Ok, ServicioNosotros.MensajeVersionObsoleta));

        nosotros.MapGet("/hitos", async (ServicioNosotros servicio, CancellationToken ct) => Results.Ok(await servicio.HitosAsync(ct)));

        nosotros.MapGet("/hitos/{id:int}", async (int id, HttpContext http, ServicioNosotros servicio, CancellationToken ct) =>
            RespuestasGestion.ConETag(await servicio.HitoAsync(id, ct), http));

        nosotros.MapPost("/hitos", async (HitoRequest req, HttpContext http, ServicioNosotros servicio, CancellationToken ct) =>
            RespuestasGestion.Responder(await servicio.CrearHitoAsync(req.Entrada(), ct), http,
                h => Results.Created($"/api/v1/nosotros/hitos/{h.IdHito}", h), ServicioNosotros.MensajeVersionObsoleta));

        nosotros.MapPut("/hitos/{id:int}", async (int id, HitoRequest req, HttpContext http, ServicioNosotros servicio, CancellationToken ct) =>
            !RespuestasGestion.TryVersion(http.Request, req.RowVersion, out var version)
                ? RespuestasGestion.IfMatchIlegible()
                : RespuestasGestion.Responder(await servicio.EditarHitoAsync(id, req.Entrada(), version, ct), http, Results.Ok,
                    ServicioNosotros.MensajeVersionObsoleta));

        nosotros.MapDelete("/hitos/{id:int}", async (int id, HttpContext http, ServicioNosotros servicio, CancellationToken ct) =>
            !RespuestasGestion.TryVersion(http.Request, null, out var version)
                ? RespuestasGestion.IfMatchIlegible()
                : RespuestasGestion.Borrado(await servicio.EliminarHitoAsync(id, version, ct), http, ServicioNosotros.MensajeVersionObsoleta));

        var testimonios = app.MapGroup("/api/v1/testimonios").WithTags("Testimonios")
            .RequireAuthorization(Politicas.Gestion).RequireRateLimiting("ApiGeneral");

        testimonios.MapGet("/", async (ServicioTestimonios servicio, CancellationToken ct) => Results.Ok(await servicio.ListarAsync(ct)));

        // La nota promedio y el total de Google (una sola fila, con su versión).
        testimonios.MapGet("/resumen", async (HttpContext http, ServicioTestimonios servicio, CancellationToken ct) =>
            RespuestasGestion.ConETag(await servicio.ResumenAsync(ct), http));

        testimonios.MapPut("/resumen", async (ResumenGoogleRequest req, HttpContext http, ServicioTestimonios servicio, CancellationToken ct) =>
            !RespuestasGestion.TryVersion(http.Request, req.RowVersion, out var version)
                ? RespuestasGestion.IfMatchIlegible()
                : RespuestasGestion.Responder(await servicio.GuardarResumenAsync(req.Entrada(), version, ct), http, Results.Ok,
                    ServicioTestimonios.MensajeResumenObsoleto));

        testimonios.MapGet("/{id:int}", async (int id, HttpContext http, ServicioTestimonios servicio, CancellationToken ct) =>
            RespuestasGestion.ConETag(await servicio.ObtenerAsync(id, ct), http));

        testimonios.MapPost("/", async (TestimonioRequest req, HttpContext http, ServicioTestimonios servicio, CancellationToken ct) =>
            RespuestasGestion.Responder(await servicio.CrearAsync(req.Entrada(), ct), http,
                t => Results.Created($"/api/v1/testimonios/{t.IdTestimonio}", t), ServicioTestimonios.MensajeVersionObsoleta));

        testimonios.MapPut("/{id:int}", async (int id, TestimonioRequest req, HttpContext http, ServicioTestimonios servicio, CancellationToken ct) =>
            !RespuestasGestion.TryVersion(http.Request, req.RowVersion, out var version)
                ? RespuestasGestion.IfMatchIlegible()
                : RespuestasGestion.Responder(await servicio.EditarAsync(id, req.Entrada(), version, ct), http, Results.Ok,
                    ServicioTestimonios.MensajeVersionObsoleta));

        testimonios.MapDelete("/{id:int}", async (int id, HttpContext http, ServicioTestimonios servicio, CancellationToken ct) =>
            !RespuestasGestion.TryVersion(http.Request, null, out var version)
                ? RespuestasGestion.IfMatchIlegible()
                : RespuestasGestion.Borrado(await servicio.EliminarAsync(id, version, ct), http, ServicioTestimonios.MensajeVersionObsoleta));
    }
}

public record TarjetaNosotrosRequest(string? Etiqueta, string? Titulo, string? Texto, int? IdImagen = null, string? Encuadre = null, byte[]? RowVersion = null)
{
    public EntradaTarjetaNosotros Entrada() => new(Etiqueta, Titulo, Texto, IdImagen, Encuadre);
}

public record TrayectoriaRequest(string? Formacion, int? AnioInicioOficio, byte[]? RowVersion = null);

public record HitoRequest(int? Anio, string? Titulo, string? Frase, int? IdImagen = null, byte[]? RowVersion = null)
{
    public EntradaHito Entrada() => new(Anio, Titulo, Frase, IdImagen);
}

// Fase 20 (Fase 10): una reseña de Google. Publicado es obligatorio: un cliente que lo omite no despublica una reseña sin querer.
public record TestimonioRequest(string? Autor, DateOnly? Fecha, string? Texto, int? Estrellas, bool? Publicado = null, byte[]? RowVersion = null)
{
    public EntradaResenaGoogle Entrada() => new(Autor, Fecha, Texto, Estrellas, Publicado);
}

public record ResumenGoogleRequest(decimal? NotaPromedio, int? TotalResenas, byte[]? RowVersion = null)
{
    public EntradaResumenGoogle Entrada() => new(NotaPromedio, TotalResenas);
}
