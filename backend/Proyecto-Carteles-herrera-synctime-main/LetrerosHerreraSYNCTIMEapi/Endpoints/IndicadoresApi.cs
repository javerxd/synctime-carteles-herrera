using LetrerosHerreraSYNCTIMEapi.Api;
using LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;

namespace LetrerosHerreraSYNCTIMEapi.Endpoints;

// Fase 20 (revision de la profesora Morelia, Fase 4): el dashboard de gestion es UNA ruta, con todos sus bloques calculados sobre
// el mismo periodo. Solo dueño y administrador; el contrato esta en docs/api/openapi.json. Un filtro invalido responde 400 con el
// error por campo. Las seis rutas de la fase 12B (resumen, evolucion, cobranza, embudo, demanda y por-cobrar) ya no existen.
public static class IndicadoresApi
{
    public static void MapIndicadoresApi(this WebApplication app)
    {
        var grupo = app.MapGroup("/api/v1/indicadores").WithTags("Indicadores")
            .RequireAuthorization(Politicas.Gestion).RequireRateLimiting("ApiGeneral");

        grupo.MapGet("/tablero", async (HttpContext http, ServicioIndicadores servicio, CancellationToken ct) =>
        {
            var consulta = http.Request.Query.ToDictionary(p => p.Key, p => (string?)p.Value.ToString(), StringComparer.Ordinal);
            var (filtro, errores) = ReglasTablero.Validar(consulta);
            if (filtro is null)
                return ErrorApi.Invalido(errores.Values.First()[0], errores);
            return Results.Ok(await servicio.TableroAsync(filtro, ct));
        });
    }
}
