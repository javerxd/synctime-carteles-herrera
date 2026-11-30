using System.Net;
using System.Net.Http.Json;
using LetrerosHerreraSYNCTIMEapi.Api;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 16C-2b (D25): detras de Cloudflare Pages, la Function envia la IP del visitante junto con una clave compartida. La API usa esa IP
// SOLO si la clave coincide; sin clave configurada se comporta como antes. Escritas antes del codigo.
[Collection(ApiCollection.Name)]
public sealed class ProxyDelSitioTests(ApiFixture api)
{
    private const string Clave = "clave-de-prueba-del-proxy-0123456789ab";
    private const string CabeceraIpVisitante = "X-SyncTime-IP-Visitante";
    private const string CabeceraClave = "X-SyncTime-Clave-Proxy";
    private const string Render = "10.1.1.1";

    // /salud/lista solo deja pasar 2 por minuto y por IP: asi se ve con que IP cuenta la API.
    private static Dictionary<string, string> ConClave(params (string Clave, string Valor)[] extra)
    {
        var variables = new Dictionary<string, string> { ["RateLimiting__Salud"] = "2", ["Proxy__Clave"] = Clave };
        foreach (var (nombre, valor) in extra)
            variables[nombre] = valor;
        return variables;
    }

    private static async Task<HttpStatusCode> SaludAsync(HttpClient cliente, string ipDirecta, string? visitante = null, string? clave = null, string? reenviadaPor = null)
    {
        using var peticion = new HttpRequestMessage(HttpMethod.Get, "/salud/lista");
        peticion.Headers.Add(ApiFixture.CabeceraIp, ipDirecta);
        if (visitante is not null)
            peticion.Headers.TryAddWithoutValidation(CabeceraIpVisitante, visitante);
        if (clave is not null)
            peticion.Headers.TryAddWithoutValidation(CabeceraClave, clave);
        if (reenviadaPor is not null)
            peticion.Headers.Add("X-Forwarded-For", reenviadaPor);
        using var respuesta = await cliente.SendAsync(peticion);
        return respuesta.StatusCode;
    }

    [Fact]
    public async Task ConLaClaveCorrecta_LosLimitesCuentanPorLaIpDelVisitante()
    {
        await using var otra = api.ConEntorno("Development", ConClave());
        var cliente = otra.Cliente();

        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, Render, "192.0.2.10", Clave));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, Render, "192.0.2.10", Clave));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SaludAsync(cliente, Render, "192.0.2.10", Clave));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, Render, "192.0.2.11", Clave));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("otra-clave-igual-de-larga-0123456789ab")]
    [InlineData("clave-de-prueba-del-proxy-0123456789a")]
    [InlineData("clave-de-prueba-del-proxy-0123456789abc")]
    public async Task SinLaClaveCorrecta_LaCabeceraDeLaIpSeIgnora(string? clave)
    {
        // Quien llame a Render directamente puede escribir la cabecera de la IP: sin la clave no le da un cupo nuevo.
        await using var otra = api.ConEntorno("Development", ConClave());
        var cliente = otra.Cliente();

        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "203.0.113.5", "192.0.2.20", clave));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "203.0.113.5", "192.0.2.21", clave));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SaludAsync(cliente, "203.0.113.5", "192.0.2.22", clave));
    }

    [Fact]
    public async Task SinClaveConfigurada_SeComportaComoAntes()
    {
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string> { ["RateLimiting__Salud"] = "2" });
        var cliente = otra.Cliente();

        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "203.0.113.5", "192.0.2.30", Clave));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "203.0.113.5", "192.0.2.31", Clave));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SaludAsync(cliente, "203.0.113.5", "192.0.2.32", Clave));
    }

    [Theory]
    [InlineData("no-es-una-ip")]
    [InlineData("1")]
    [InlineData("192.0.2.40, 192.0.2.41")]
    [InlineData("fe80::1%eth0")]
    public async Task ConUnaIpMalEscrita_SeSigueContandoPorLaIpDeLaConexion(string visitante)
    {
        await using var otra = api.ConEntorno("Development", ConClave());
        var cliente = otra.Cliente();

        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "203.0.113.6", visitante, Clave));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "203.0.113.6", visitante, Clave));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SaludAsync(cliente, "203.0.113.6", null, Clave));
    }

    [Fact]
    public async Task ConLaClave_LaIpDelSitioMandaSobreXForwardedFor()
    {
        // En la nube conviven las dos: Render escribe X-Forwarded-For (con la salida de Cloudflare) y la Function, la IP del visitante.
        await using var otra = api.ConEntorno("Development", ConClave(
            ("ForwardedHeaders__Habilitado", "true"), ("ForwardedHeaders__RedesDeConfianza__0", "10.0.0.0/8")));
        var cliente = otra.Cliente();
        // La IP del visitante esta A PROPOSITO dentro de la red de confianza: si el orden de los dos pasos se invirtiera, X-Forwarded-For
        // la pisaria, cada peticion tendria otra IP y la tercera no se rechazaria.
        const string Visitante = "10.9.9.9";

        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, Render, Visitante, Clave, "198.51.100.1"));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, Render, Visitante, Clave, "198.51.100.2"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SaludAsync(cliente, Render, Visitante, Clave, "198.51.100.3"));
    }

    // El paso solo, sin la API: que ve lo que viene despues y que queda en el registro.
    private static (RequestDelegate Paso, LogsDelProxy Logs, List<(string? Ip, bool Quedan)> Vistas) Paso()
    {
        var logs = new LogsDelProxy();
        var vistas = new List<(string?, bool)>();
        var servicios = new ServiceCollection().AddLogging(l => l.AddProvider(logs)).BuildServiceProvider();
        var app = new ApplicationBuilder(servicios);
        app.UseIpDelVisitante(ProxyDelSitio.HuellaDeLaClave(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Proxy:Clave"] = Clave }).Build())!);
        app.Run(contexto =>
        {
            vistas.Add((contexto.Connection.RemoteIpAddress?.ToString(),
                contexto.Request.Headers.ContainsKey(CabeceraClave) || contexto.Request.Headers.ContainsKey(CabeceraIpVisitante)));
            return Task.CompletedTask;
        });
        return (app.Build(), logs, vistas);
    }

    private static HttpContext Peticion(string[]? claves, string[]? ips)
    {
        var contexto = new DefaultHttpContext();
        contexto.Connection.RemoteIpAddress = System.Net.IPAddress.Parse("203.0.113.9");
        if (claves is not null)
            contexto.Request.Headers[CabeceraClave] = claves;
        if (ips is not null)
            contexto.Request.Headers[CabeceraIpVisitante] = ips;
        return contexto;
    }

    [Theory]
    [InlineData(new[] { Clave }, new[] { "192.0.2.70" }, "192.0.2.70")]
    [InlineData(new[] { "otra-clave-igual-de-larga-0123456789ab" }, new[] { "192.0.2.70" }, "203.0.113.9")]
    [InlineData(new[] { Clave, Clave }, new[] { "192.0.2.70" }, "203.0.113.9")]
    [InlineData(new[] { Clave }, new[] { "192.0.2.70", "192.0.2.71" }, "203.0.113.9")]
    public async Task LoQueVieneDespues_NoVeLaClaveNiLaCabecera_YLaIpSoloCambiaConUnaClaveYUnaIp(string[] claves, string[] ips, string esperada)
    {
        var (paso, _, vistas) = Paso();

        await paso(Peticion(claves, ips));

        Assert.Equal((esperada, false), Assert.Single(vistas));
    }

    [Fact]
    public async Task UnaClaveQueNoCoincide_SeAvisaUnaSolaVez_SinRepetirNingunValor()
    {
        // Una clave distinta en Render y en Cloudflare no rompe nada a la vista: sin este aviso no habria como saberlo.
        const string Ajena = "otra-clave-igual-de-larga-0123456789ab";
        var (paso, logs, _) = Paso();

        for (var i = 0; i < 3; i++)
            await paso(Peticion([Ajena], ["192.0.2.70"]));

        var aviso = Assert.Single(logs.Avisos);
        Assert.Contains("Proxy:Clave", aviso);
        Assert.DoesNotContain(Ajena, aviso, StringComparison.Ordinal);
        Assert.DoesNotContain(Clave, aviso, StringComparison.Ordinal);
        Assert.DoesNotContain("192.0.2.70", aviso, StringComparison.Ordinal);
    }

    [Fact]
    public async Task SinCabeceraDeClave_ONormalmenteConLaCorrecta_NoSeAvisaNada()
    {
        var (paso, logs, _) = Paso();

        await paso(Peticion(null, null));
        await paso(Peticion([Clave], ["192.0.2.70"]));

        Assert.Empty(logs.Avisos);
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData(Clave, false)]
    public async Task FueraDeDesarrollo_SinClave_SeAvisaAlArrancar(string? clave, bool seAvisa)
    {
        var logs = new LogsDelProxy();
        var variables = new Dictionary<string, string> { ["Cors__AllowedOrigins__0"] = "https://synctime.pages.dev", ["Sitio__UrlPublica"] = "https://synctime.pages.dev" };
        if (clave is not null)
            variables["Proxy__Clave"] = clave;

        await using var otra = api.ConEntorno("Production", variables, logs);

        Assert.Equal(seAvisa, logs.Avisos.Any(a => a.Contains("Proxy:Clave", StringComparison.Ordinal)));
    }

    // Solo los avisos (Warning o mas).
    private sealed class LogsDelProxy : ILoggerProvider
    {
        private readonly System.Collections.Concurrent.ConcurrentQueue<string> avisos = new();
        public IReadOnlyCollection<string> Avisos => avisos;
        public ILogger CreateLogger(string categoryName) => new Registro(avisos);
        public void Dispose() { }

        private sealed class Registro(System.Collections.Concurrent.ConcurrentQueue<string> avisos) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Warning;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            {
                if (IsEnabled(logLevel))
                    avisos.Enqueue(formatter(state, exception));
            }
        }
    }

    [Fact]
    public async Task LaBitacora_GuardaLaIpDelVisitante()
    {
        await using var otra = api.ConEntorno("Development", ConClave());
        var cliente = otra.Cliente(await api.TokenAdminAsync());
        var telefono = api.Telefono();
        using var peticion = new HttpRequestMessage(HttpMethod.Post, "/api/v1/clientes/")
        {
            Content = JsonContent.Create(new { nombre = "Cli", apellido = "Proxy", telefono }),
        };
        peticion.Headers.Add(ApiFixture.CabeceraIp, Render);
        peticion.Headers.Add(CabeceraIpVisitante, "::ffff:192.0.2.60");
        peticion.Headers.Add(CabeceraClave, Clave);

        await cliente.SendAsync(peticion).EsperarAsync(HttpStatusCode.Created);

        var ip = await api.ConsultarAsync(async db =>
        {
            var id = (await db.Clientes.SingleAsync(c => c.Telefono == telefono)).IdCliente.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return await db.Auditoria.Where(a => a.Entidad == "cliente" && a.IdEntidad == id).Select(a => a.Ip).FirstAsync();
        });
        Assert.Equal("192.0.2.60", ip);
    }

    [Theory]
    [InlineData("corta")]
    [InlineData("clave-con-una-letra-que-no-es-ascii-ñ-0123456789")]
    [InlineData("clave con espacios 0123456789 0123456789")]
    public void UnaClaveDebilOImposibleDeEnviar_NoArranca_YElMensajeNoLaRepite(string clave)
    {
        var error = Assert.ThrowsAny<Exception>(() => api.ConEntorno("Development", new Dictionary<string, string> { ["Proxy__Clave"] = clave }));

        var mensajes = ProxyFase16aTests.Mensajes(error);
        Assert.Contains("Proxy:Clave", mensajes);
        Assert.DoesNotContain(clave, mensajes, StringComparison.Ordinal);
    }
}
