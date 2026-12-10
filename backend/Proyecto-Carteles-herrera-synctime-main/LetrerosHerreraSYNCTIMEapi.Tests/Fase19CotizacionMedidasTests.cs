using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 19 (E): el servidor calcula la cantidad por medidas (el material 1, Madera, va por m2) y resta el descuento.
[Collection(ApiCollection.Name)]
public sealed class Fase19CotizacionMedidasTests(ApiFixture api)
{
    private static object Cuerpo(object linea, decimal descuento = 0m) => new
    {
        costoManoObra = 1000m, otrosCostos = 0m, costoInstalacion = 0m, costoTraslado = 0m, descuento,
        materiales = new[] { linea },
    };

    [Fact]
    public async Task PorMedidas_CalculaLosM2EnElServidor_IgnoraLaCantidadDelNavegador_YRestaElDescuento()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var solicitud = await api.CrearSolicitudAsync();
        var linea = new { idMaterial = 1, cantidad = 999m, costoUnitario = 12500m, ancho = 40m, alto = 20m, unidadMedidas = "cm", piezas = 3m };
        var ficha = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{solicitud}/cotizaciones", Cuerpo(linea, 500m))
            .EsperarAsync(HttpStatusCode.Created);

        var material = ficha.GetProperty("materiales")[0];
        Assert.Equal(0.24m, material.GetProperty("cantidad").GetDecimal());
        Assert.Equal(3000m, material.GetProperty("subtotal").GetDecimal());
        Assert.Equal("m2", material.GetProperty("tipo").GetString());
        Assert.Equal(3m, material.GetProperty("piezas").GetDecimal());
        Assert.Equal("40 × 20 cm × 3 = 0,24 m²", material.GetProperty("medidaAplicada").GetString());
        Assert.Equal(500, ficha.GetProperty("descuento").GetInt32());
        Assert.Equal(3500m, ficha.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task PorMedidas_SinAncho_EsUnErrorDelCampo()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var solicitud = await api.CrearSolicitudAsync();
        var linea = new { idMaterial = 1, costoUnitario = 12500m, alto = 20m, unidadMedidas = "cm", piezas = 1m };
        var respuesta = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{solicitud}/cotizaciones", Cuerpo(linea));
        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
        var cuerpo = await respuesta.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(cuerpo.GetProperty("errores").TryGetProperty("materiales[0].ancho", out _));
    }

    [Fact]
    public async Task UnDescuentoMayorQueTodo_DejaElTotalEnCero_YSeRechaza()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var solicitud = await api.CrearSolicitudAsync();
        var linea = new { idMaterial = 1, medidaAplicada = "1 x 1", cantidad = 1m, costoUnitario = 500m };
        var respuesta = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{solicitud}/cotizaciones", Cuerpo(linea, 5000m));
        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
        var cuerpo = await respuesta.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(cuerpo.GetProperty("errores").TryGetProperty("total", out _));
    }
}
