using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace LetrerosHerreraSYNCTIMEapi.Api;

// Fase 16C-2b (D25): en la nube, el sitio (Cloudflare Pages) reenvia /api a la API de Render con una Pages Function. Para la API, quien
// conecta es la red de Cloudflare: todos los visitantes compartirian el cupo de intentos y la bitacora guardaria la IP equivocada.
// La Function envia la IP del visitante junto con una clave compartida (Proxy:Clave aqui, PROXY_CLAVE alla) y la API solo la usa si la
// clave coincide: quien llame a Render directamente puede escribir la cabecera, pero no conoce la clave.
// Contar saltos de X-Forwarded-For no alcanzaba: por esa via se podria falsear la IP llamando a Render sin pasar por el sitio.
// Sin Proxy:Clave (desarrollo, compose) no se lee nada. Los nombres de las cabeceras son los de functions/api/[[path]].js y un
// validador (scripts/validar-contenedores.py) comprueba que coincidan.
public static class ProxyDelSitio
{
    public const string CabeceraIp = "X-SyncTime-IP-Visitante";
    public const string CabeceraClave = "X-SyncTime-Clave-Proxy";
    public const int LargoMinimoDeLaClave = 32;

    // Devuelve la huella de la clave configurada, o null si no hay. Una clave corta o con caracteres que no viajan en una cabecera impide
    // arrancar; el mensaje nunca repite la clave.
    public static byte[]? HuellaDeLaClave(IConfiguration configuracion)
    {
        var clave = configuracion["Proxy:Clave"]?.Trim();
        if (string.IsNullOrEmpty(clave))
            return null;
        if (clave.Length < LargoMinimoDeLaClave || clave.Any(c => c is < '!' or > '~'))
            throw new InvalidOperationException(
                $"Proxy:Clave debe tener al menos {LargoMinimoDeLaClave} caracteres, solo letras, numeros y signos sin espacios ni tildes (por ejemplo, 48 caracteres al azar).");
        return Huella(clave);
    }

    // Fuera de desarrollo, no tener clave es valido (compose) pero en la nube es un error que no se ve: se dice al arrancar.
    public const string AvisoSinClave =
        "Proxy:Clave no esta configurada: si el sitio esta en Cloudflare Pages, todos los visitantes comparten el limite de intentos y la " +
        "bitacora guarda la IP del proxy. En compose, sin Cloudflare, es normal.";
    private static readonly TimeSpan EntreAvisos = TimeSpan.FromMinutes(10);

    // Va justo despues de UseForwardedHeaders: lo que diga el sitio manda sobre lo que diga X-Forwarded-For, y todo lo que viene despues
    // (limites de tasa, bitacora, regla contra solicitudes falsas) ya ve la IP del visitante.
    public static IApplicationBuilder UseIpDelVisitante(this IApplicationBuilder app, byte[] huellaDeLaClave)
    {
        var logger = app.ApplicationServices.GetRequiredService<ILoggerFactory>().CreateLogger("ProxyDelSitio");
        var reloj = app.ApplicationServices.GetService<TimeProvider>() ?? TimeProvider.System;
        long ultimoAviso = 0;

        return app.Use((contexto, siguiente) =>
        {
            var cabeceras = contexto.Request.Headers;
            var clave = cabeceras[CabeceraClave];
            var ip = cabeceras[CabeceraIp];
            // Se retiran siempre: nada de lo que viene despues necesita la clave, y asi no puede terminar en un registro.
            cabeceras.Remove(CabeceraClave);
            cabeceras.Remove(CabeceraIp);

            if (clave.Count == 0)
                return siguiente(contexto);
            // Comparacion de huellas del mismo largo y en tiempo constante: no se puede adivinar la clave midiendo respuestas.
            if (clave.Count == 1 && CryptographicOperations.FixedTimeEquals(Huella(clave[0] ?? ""), huellaDeLaClave))
            {
                if (ip.Count == 1 && LeerIp(ip[0]) is { } visitante)
                    contexto.Connection.RemoteIpAddress = visitante;
            }
            else
            {
                // Casi siempre es una clave distinta en Render y en Cloudflare; tambien puede ser alguien probando: como mucho un aviso
                // cada tanto, para que no llene el registro, y sin ningun valor de la peticion.
                var ahora = reloj.GetUtcNow().Ticks;
                var anterior = Interlocked.Read(ref ultimoAviso);
                if (ahora - anterior >= EntreAvisos.Ticks && Interlocked.CompareExchange(ref ultimoAviso, ahora, anterior) == anterior)
                    logger.LogWarning("Llego una clave del proxy que no coincide con Proxy:Clave: se ignora la IP que la acompana. " +
                        "Si el sitio esta en Cloudflare Pages, compruebe que PROXY_CLAVE sea la misma.");
            }
            return siguiente(contexto);
        });
    }

    private static byte[] Huella(string texto) => SHA256.HashData(Encoding.UTF8.GetBytes(texto));

    // IPAddress.TryParse admite formas raras («1» es 0.0.0.1) y sufijos de zona («%eth0») que no caben en la bitacora: solo se aceptan
    // las dos formas que envia Cloudflare. Una IPv4 escrita como IPv6 se guarda como IPv4.
    private static IPAddress? LeerIp(string? texto)
    {
        if (texto is null || texto.Contains('%') || (!texto.Contains(':') && texto.Count(c => c == '.') != 3))
            return null;
        if (!IPAddress.TryParse(texto, out var ip))
            return null;
        return ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4() : ip;
    }
}
