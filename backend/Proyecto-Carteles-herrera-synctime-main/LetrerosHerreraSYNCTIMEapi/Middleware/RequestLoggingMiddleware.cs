namespace LetrerosHerreraSYNCTIMEapi.Middleware;

public sealed class RequestLoggingMiddleware(
    RequestDelegate next,
    ILogger<RequestLoggingMiddleware> logger)
{
    // Fase 16C-3: Render pide GET /salud cada 5 s para saber si la API vive. Esa respuesta sana va a Debug (en produccion no se escribe):
    // eran unas 35.000 lineas al dia que tapaban todo lo demas. Si /salud falla, o la peticion revienta, se registra como siempre.
    private static readonly PathString Salud = new("/salud");

    public async Task InvokeAsync(HttpContext context)
    {
        // Este middleware envuelve cada endpoint y deja evidencia de metodo, ruta,
        // estado HTTP y tiempo de respuesta sin duplicar codigo en cada endpoint.
        var stopwatch = System.Diagnostics.Stopwatch.StartNew();
        var fallo = false;

        try
        {
            await next(context);
        }
        catch
        {
            fallo = true;
            throw;
        }
        finally
        {
            stopwatch.Stop();
            var nivel = !fallo && context.Response.StatusCode == StatusCodes.Status200OK
                && context.Request.Path.Equals(Salud, StringComparison.OrdinalIgnoreCase)
                ? LogLevel.Debug
                : LogLevel.Information;
            logger.Log(
                nivel,
                "HTTP {Method} {Path} respondio {StatusCode} en {ElapsedMilliseconds} ms",
                context.Request.Method,
                context.Request.Path,
                context.Response.StatusCode,
                stopwatch.ElapsedMilliseconds);
        }
    }
}
