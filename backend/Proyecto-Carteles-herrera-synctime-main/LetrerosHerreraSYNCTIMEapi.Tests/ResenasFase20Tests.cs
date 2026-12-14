using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LetrerosHerreraSYNCTIMEapi.Security;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 20 (Fase 10, Portada): se eliminan las reseñas internas («Valóranos!» de los clientes). La portada muestra reseñas
// de Google que el dueño o un administrador copian a mano en el panel (autor, fecha, texto y estrellas), con la nota promedio
// y el total de Google. Costo $0: sin Google Cloud.
[Collection(ApiCollection.Name)]
public sealed class ResenasFase20Tests(ApiFixture api)
{
    private static readonly string Hoy = DateTime.UtcNow.AddHours(-4).ToString("yyyy-MM-dd");

    private async Task<HttpClient> AdminAsync() => api.Cliente(await api.TokenAdminAsync());

    private static string Version(JsonElement e) => e.GetProperty("rowVersion").GetString()!;

    private async Task<JsonElement> PortadaAsync() =>
        await api.Cliente().GetAsync("/api/v1/portada/resenas").EsperarAsync(HttpStatusCode.OK);

    [Fact]
    public async Task UnaResenaDeGoogle_SeCargaEnElPanel_YSeVeEnLaPortadaConSusEstrellas()
    {
        var admin = await AdminAsync();
        var autor = $"Ana Google {api.Siguiente()}";
        var creada = await admin.PostAsJsonAsync("/api/v1/testimonios",
            new { autor, fecha = Hoy, texto = "Excelente atención y el letrero quedó perfecto.", estrellas = 5, publicado = true })
            .EsperarAsync(HttpStatusCode.Created);
        Assert.Equal(5, creada.GetProperty("estrellas").GetInt32());

        var portada = await PortadaAsync();
        var resena = portada.GetProperty("resenas").EnumerateArray().Single(r => r.GetProperty("autor").GetString() == autor);
        Assert.Equal(5, resena.GetProperty("estrellas").GetInt32());
        Assert.Equal(Hoy, resena.GetProperty("fecha").GetString());

        // Solo estrellas (en Google se puede reseñar sin texto).
        var sinTexto = await admin.PostAsJsonAsync("/api/v1/testimonios", new { autor = $"{autor} 2", fecha = Hoy, estrellas = 4, publicado = true })
            .EsperarAsync(HttpStatusCode.Created);

        // Estrellas fuera de 1 a 5, o una fecha futura, se rechazan por campo.
        var mala = await admin.PostAsJsonAsync("/api/v1/testimonios", new { autor, fecha = "2999-01-01", estrellas = 6, publicado = true })
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(mala.GetProperty("errores").TryGetProperty("estrellas", out _));
        Assert.True(mala.GetProperty("errores").TryGetProperty("fecha", out _));

        // Oculta, no se ve.
        var oculta = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, $"/api/v1/testimonios/{creada.GetProperty("idTestimonio").GetInt32()}",
            Version(creada), new { autor, fecha = Hoy, texto = "Excelente atención.", estrellas = 5, publicado = false })).EsperarAsync(HttpStatusCode.OK);
        Assert.DoesNotContain((await PortadaAsync()).GetProperty("resenas").EnumerateArray(), r => r.GetProperty("autor").GetString() == autor);

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/testimonios/{oculta.GetProperty("idTestimonio").GetInt32()}", Version(oculta)))
            .EsperarAsync(HttpStatusCode.NoContent);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/testimonios/{sinTexto.GetProperty("idTestimonio").GetInt32()}", Version(sinTexto)))
            .EsperarAsync(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task LaNotaPromedioYElTotalDeGoogle_LosEscribeLaGestion_YLosVeLaPortada()
    {
        var admin = await AdminAsync();
        var resumen = await admin.GetAsync("/api/v1/testimonios/resumen").EsperarAsync(HttpStatusCode.OK);
        var guardado = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/testimonios/resumen", Version(resumen),
            new { notaPromedio = 4.9, totalResenas = 37 })).EsperarAsync(HttpStatusCode.OK);
        Assert.Equal(4.9m, guardado.GetProperty("notaPromedio").GetDecimal());

        var portada = await PortadaAsync();
        Assert.Equal(4.9m, portada.GetProperty("notaPromedio").GetDecimal());
        Assert.Equal(37, portada.GetProperty("totalResenas").GetInt32());

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/testimonios/resumen", Version(guardado),
            new { notaPromedio = 5.5, totalResenas = 37 })).EsperarAsync(HttpStatusCode.BadRequest);
        // Con la versión vieja, 409.
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/testimonios/resumen", Version(resumen),
            new { notaPromedio = 4.8, totalResenas = 38 })).EsperarAsync(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task LasResenas_LasAdministraSoloLaGestion()
    {
        await api.Cliente().GetAsync("/api/v1/testimonios").EsperarAsync(HttpStatusCode.Unauthorized);
        var operario = api.Cliente(await api.TokenEmpleadoAsync(Roles.Operario));
        await operario.GetAsync("/api/v1/testimonios").EsperarAsync(HttpStatusCode.Forbidden);
        await operario.PutAsJsonAsync("/api/v1/testimonios/resumen", new { notaPromedio = 1.0, totalResenas = 1 }).EsperarAsync(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task ElClienteYaNoDejaResenas_LaRutaDeValoranosNoExiste()
    {
        var (_, _, token) = await api.CrearClienteConfirmadoAsync();
        using var respuesta = await api.Cliente(token).PostAsJsonAsync("/api/v1/mis/pedidos/1/resena", new { texto = "Muy bien hecho todo.", consiento = true });
        Assert.True(respuesta.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed);
        await api.Cliente().GetAsync("/api/v1/portada/testimonios").EsperarAsync(HttpStatusCode.NotFound);
        Assert.Equal(0, await api.ConsultarAsync(db => db.Database.SqlQueryRaw<int>(
            "SELECT COUNT(*) AS Value FROM sys.columns WHERE object_id = OBJECT_ID('testimonios') AND name = 'id_pedido'").SingleAsync()));
    }
}
