using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 16C-2b: una casa o una oficina recibe un bloque /64 entero de IPv6 y puede usar una direccion distinta en cada peticion. Todo lo
// que limita o compara por IP cuenta por el bloque; la bitacora sigue guardando la direccion completa. Escritas antes del codigo.
[Collection(ApiCollection.Name)]
public sealed class Ipv6PorBloqueTests(ApiFixture api)
{
    // Un bloque /64 propio de cada prueba (rango de documentacion).
    private string Bloque() => $"2001:db8:{api.Siguiente() % 0xFFFF:x}:1";

    private static async Task<HttpStatusCode> SaludAsync(HttpClient cliente, string ip)
    {
        using var peticion = new HttpRequestMessage(HttpMethod.Get, "/salud/lista");
        peticion.Headers.Add(ApiFixture.CabeceraIp, ip);
        using var respuesta = await cliente.SendAsync(peticion);
        return respuesta.StatusCode;
    }

    [Fact]
    public async Task LosLimites_CuentanElBloqueEntero_NoCadaDireccion()
    {
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string> { ["RateLimiting__Salud"] = "2" });
        var cliente = otra.Cliente();
        var bloque = Bloque();

        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, $"{bloque}::1"));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, $"{bloque}:aaaa:bbbb:cccc:dddd"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SaludAsync(cliente, $"{bloque}::3"));
        // El bloque de al lado es otra casa.
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, $"{Bloque()}::1"));
    }

    [Fact]
    public async Task ElIngresoConContrasena_TambienCuentaElBloque()
    {
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string> { ["RateLimiting__Login"] = "2" });
        var cliente = otra.Cliente();
        var bloque = Bloque();

        async Task<HttpStatusCode> IntentarAsync(int n)
        {
            // Un correo distinto cada vez: el limite por cuenta no interviene, solo el de la IP.
            using var peticion = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login")
            {
                // Sin escribir una «contraseña» en el codigo: el analisis de secretos de la CI la tomaria por una de verdad.
                Content = JsonContent.Create(new { email = $"nadie{api.Siguiente()}@test.local", password = new string('x', 16) }),
            };
            peticion.Headers.Add(ApiFixture.CabeceraIp, $"{bloque}::{n}");
            using var respuesta = await cliente.SendAsync(peticion);
            return respuesta.StatusCode;
        }

        Assert.Equal(HttpStatusCode.Unauthorized, await IntentarAsync(1));
        Assert.Equal(HttpStatusCode.Unauthorized, await IntentarAsync(2));
        Assert.Equal(HttpStatusCode.TooManyRequests, await IntentarAsync(3));
    }

    [Fact]
    public async Task UnaIpv4EscritaComoIpv6_EsLaMismaIpv4_YDosIpv4SiguenSiendoDos()
    {
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string> { ["RateLimiting__Salud"] = "2" });
        var cliente = otra.Cliente();

        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "::ffff:192.0.2.80"));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "192.0.2.80"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SaludAsync(cliente, "192.0.2.80"));
        Assert.Equal(HttpStatusCode.OK, await SaludAsync(cliente, "192.0.2.81"));
    }

    // Regla contra solicitudes falsas (RNFP33): la ráfaga se cuenta por bloque /64; tras 3 cuentas desde el mismo bloque, la cuarta
    // va al contacto directo (fase 20, fase 7: ya no frena una pendiente, sino la ráfaga).
    [Fact]
    public async Task LaReglaContraSolicitudesFalsas_ComparaPorBloque()
    {
        var bloque = Bloque();
        var (_, _, primera) = await api.CrearClienteConfirmadoAsync();
        var (_, _, segunda) = await api.CrearClienteConfirmadoAsync();
        var (_, _, tercera) = await api.CrearClienteConfirmadoAsync();
        var (_, _, cuarta) = await api.CrearClienteConfirmadoAsync();
        var (_, _, vecina) = await api.CrearClienteConfirmadoAsync();

        async Task<HttpResponseMessage> EnviarAsync(string token, string ip)
        {
            var peticion = new HttpRequestMessage(HttpMethod.Post, "/api/v1/mis/solicitudes") { Content = JsonContent.Create(ApiFixture.CuerpoSolicitud()) };
            peticion.Headers.Add(ApiFixture.CabeceraIp, ip);
            return await api.Cliente(token).SendAsync(peticion);
        }

        await EnviarAsync(primera, $"{bloque}::1").EsperarAsync(HttpStatusCode.Created);
        await EnviarAsync(segunda, $"{bloque}::2").EsperarAsync(HttpStatusCode.Created);
        await EnviarAsync(tercera, $"{bloque}::3").EsperarAsync(HttpStatusCode.Created);
        var rechazo = await EnviarAsync(cuarta, $"{bloque}::4").EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("contacto_directo", rechazo.GetProperty("codigo").GetString());
        await EnviarAsync(vecina, $"{Bloque()}::1").EsperarAsync(HttpStatusCode.Created);
    }

    [Fact]
    public async Task LaBitacora_SigueGuardandoLaDireccionCompleta()
    {
        var ip = $"{Bloque()}:1234:5678:9abc:def0";
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string>());
        var telefono = api.Telefono();
        using var peticion = new HttpRequestMessage(HttpMethod.Post, "/api/v1/clientes/")
        {
            Content = JsonContent.Create(new { nombre = "Cli", apellido = "Seis", telefono }),
        };
        peticion.Headers.Add(ApiFixture.CabeceraIp, ip);

        await otra.Cliente(await api.TokenAdminAsync()).SendAsync(peticion).EsperarAsync(HttpStatusCode.Created);

        var guardada = await api.ConsultarAsync(async db =>
        {
            var id = (await db.Clientes.SingleAsync(c => c.Telefono == telefono)).IdCliente.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return await db.Auditoria.Where(a => a.Entidad == "cliente" && a.IdEntidad == id).Select(a => a.Ip).FirstAsync();
        });
        Assert.Equal(System.Net.IPAddress.Parse(ip).ToString(), guardada);
    }
}
