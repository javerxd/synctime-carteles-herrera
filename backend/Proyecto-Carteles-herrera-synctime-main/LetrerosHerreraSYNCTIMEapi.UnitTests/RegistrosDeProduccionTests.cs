using LetrerosHerreraSYNCTIMEapi.Middleware;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 16C-3: los registros de Render se llenaban con dos cosas que no ayudan a nadie: cada consulta SQL de EF Core (con su texto) y el
// GET /salud que Render hace cada 5 s (dos lineas cada vez, unas 35.000 al dia). En produccion EF Core solo avisa desde Warning y /salud
// sano baja a Debug; en desarrollo se sigue viendo el SQL, y --diagnostico de la prueba de carga lo sigue pudiendo encender.
// Se leen los appsettings del proyecto (no copias): lo que se prueba es lo que viaja en la imagen.
public class RegistrosDeProduccionTests
{
    private static readonly string Proyecto = UbicarProyecto();

    private static string UbicarProyecto()
    {
        var carpeta = new DirectoryInfo(AppContext.BaseDirectory);
        while (carpeta is not null && !File.Exists(Path.Combine(carpeta.FullName, "LetrerosHerreraSYNCTIMEapi.slnx")))
            carpeta = carpeta.Parent;
        Assert.True(carpeta is not null, "No se encontro la carpeta de la solucion.");
        return Path.Combine(carpeta!.FullName, "LetrerosHerreraSYNCTIMEapi");
    }

    private const string ConsultasEf = "Microsoft.EntityFrameworkCore.Database.Command";
    private const string InfraestructuraEf = "Microsoft.EntityFrameworkCore.Infrastructure";
    private const string PropioDeLaApi = "LetrerosHerreraSYNCTIMEapi.Middleware.RequestLoggingMiddleware";

    // Arma el registro como lo hace la API: appsettings.json, luego el del entorno (si existe) y al final las variables de entorno.
    private static ILoggerFactory Registro(string entorno, Dictionary<string, string?>? variables = null)
    {
        var configuracion = new ConfigurationBuilder()
            .SetBasePath(Proyecto)
            .AddJsonFile("appsettings.json", optional: false)
            .AddJsonFile($"appsettings.{entorno}.json", optional: true)
            .AddInMemoryCollection(variables ?? [])
            .Build();
        return new ServiceCollection()
            .AddLogging(b => b.AddConfiguration(configuracion.GetSection("Logging")).AddProvider(new Proveedor()))
            .BuildServiceProvider()
            .GetRequiredService<ILoggerFactory>();
    }

    [Fact]
    public void EnProduccion_EfCoreSoloAvisaDesdeWarning_YLaApiSigueRegistrandoLoSuyo()
    {
        var registro = Registro("Production");
        Assert.False(registro.CreateLogger(ConsultasEf).IsEnabled(LogLevel.Information));
        Assert.False(registro.CreateLogger("Microsoft.EntityFrameworkCore.Query").IsEnabled(LogLevel.Information));
        Assert.True(registro.CreateLogger(ConsultasEf).IsEnabled(LogLevel.Warning));
        // Los reintentos de la estrategia contra Azure SQL (CoreEventId.ExecutionStrategyRetrying) salen en Infrastructure con nivel
        // Information: son justo la evidencia de una base que se pausa o cambia de nodo, y esa categoria casi no escribe nada mas.
        Assert.True(registro.CreateLogger(InfraestructuraEf).IsEnabled(LogLevel.Information));
        Assert.True(registro.CreateLogger(PropioDeLaApi).IsEnabled(LogLevel.Information));
        Assert.False(registro.CreateLogger(PropioDeLaApi).IsEnabled(LogLevel.Debug));
    }

    [Fact]
    public void EnDesarrollo_SeSigueViendoElSql()
    {
        Assert.True(Registro("Development").CreateLogger(ConsultasEf).IsEnabled(LogLevel.Information));
    }

    [Fact]
    public void ElModoDiagnosticoDeLaPruebaDeCarga_PuedeEncenderElSqlSobreProduccion()
    {
        // scripts/carga/entorno.mjs: Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Command=Information con --diagnostico.
        var registro = Registro("Production", new() { [$"Logging:LogLevel:{ConsultasEf}"] = "Information" });
        Assert.True(registro.CreateLogger(ConsultasEf).IsEnabled(LogLevel.Information));
    }

    [Theory]
    [InlineData("GET", "/salud", 200, LogLevel.Debug)]
    [InlineData("HEAD", "/SALUD", 200, LogLevel.Debug)]
    [InlineData("GET", "/salud", 503, LogLevel.Information)]
    [InlineData("GET", "/salud/lista", 200, LogLevel.Information)]
    [InlineData("GET", "/salud/", 200, LogLevel.Information)]
    [InlineData("GET", "/api/v1/horarios", 200, LogLevel.Information)]
    [InlineData("GET", "/saludo", 200, LogLevel.Information)]
    public async Task ElRegistroDePeticiones_BajaSoloElSaludSanoDeRender(string metodo, string ruta, int estado, LogLevel esperado)
    {
        var registro = new Registrador();
        var middleware = new RequestLoggingMiddleware(contexto => { contexto.Response.StatusCode = estado; return Task.CompletedTask; }, registro);
        var contexto = new DefaultHttpContext();
        contexto.Request.Method = metodo;
        contexto.Request.Path = ruta;

        await middleware.InvokeAsync(contexto);

        var linea = Assert.Single(registro.Lineas);
        Assert.Equal(esperado, linea.Nivel);
        Assert.Contains($"{ruta} respondio {estado}", linea.Texto);
    }

    [Fact]
    public async Task UnSaludQueRevienta_NoSeEscondeEnDebug()
    {
        // Si /salud lanza una excepcion el estado aun dice 200 (nadie alcanzo a cambiarlo): igual tiene que verse.
        var registro = new Registrador();
        var middleware = new RequestLoggingMiddleware(_ => throw new InvalidOperationException("falla de prueba"), registro);
        var contexto = new DefaultHttpContext();
        contexto.Request.Method = "GET";
        contexto.Request.Path = "/salud";

        await Assert.ThrowsAsync<InvalidOperationException>(() => middleware.InvokeAsync(contexto));

        Assert.Equal(LogLevel.Information, Assert.Single(registro.Lineas).Nivel);
    }

    private sealed class Registrador : ILogger<RequestLoggingMiddleware>
    {
        public List<(LogLevel Nivel, string Texto)> Lineas { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lineas.Add((logLevel, formatter(state, exception)));
    }

    // Un proveedor que no escribe nada: sin ninguno, IsEnabled siempre diria que no y la prueba no probaria el filtro.
    private sealed class Proveedor : ILoggerProvider
    {
        public ILogger CreateLogger(string categoryName) => new Mudo();
        public void Dispose() { }

        private sealed class Mudo : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel logLevel) => true;
            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) { }
        }
    }
}
