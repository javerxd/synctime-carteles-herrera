using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LetrerosHerreraSYNCTIMEapi.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 20, Fase 8 (taller y correos), con SQL Server: descuento en porcentaje, instalación en la cotización,
// monto del trabajo bloqueado, entrega solo con todo pagado y el aviso «correos en pausa».
[Collection(ApiCollection.Name)]
public sealed class Fase20TallerYCorreosTests(ApiFixture api)
{
    private static string Version(JsonElement registro) => registro.GetProperty("rowVersion").GetString()!;

    private async Task<HttpClient> AdminAsync() => api.Cliente(await api.TokenAdminAsync());

    private static Task<HttpResponseMessage> ConVersion(HttpClient cliente, HttpMethod metodo, string url, string version, object? cuerpo = null) =>
        cliente.SendAsync(ApiFixture.ConVersion(metodo, url, version, cuerpo));

    private static Task<JsonElement> AbonarAsync(HttpClient cliente, JsonElement pedido, int monto) =>
        cliente.PostAsJsonAsync($"/api/v1/pedidos/{pedido.GetProperty("idPedido").GetInt32()}/pagos", new { monto, medioPago = "efectivo" })
            .EsperarAsync(HttpStatusCode.Created);

    private static async Task<JsonElement> AvanzarAsync(HttpClient cliente, JsonElement pedido, params string[] estados)
    {
        foreach (var estado in estados)
            pedido = await ConVersion(cliente, HttpMethod.Patch, $"/api/v1/pedidos/{pedido.GetProperty("idPedido").GetInt32()}/estado", Version(pedido),
                new { estado }).EsperarAsync(HttpStatusCode.OK);
        return pedido;
    }

    // ── Cotización ──

    [Fact]
    public async Task Cotizacion_ConDescuentoEnPorcentaje_GuardaElPorcentajeYElMontoCalculado()
    {
        var admin = await AdminAsync();
        var solicitud = await api.CrearSolicitudAsync();

        var cotizacion = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{solicitud}/cotizaciones", new
        {
            costoManoObra = 100_000, otrosCostos = 0, costoInstalacion = 20_000, costoTraslado = 0, requiereInstalacion = true,
            descuentoPorcentaje = 10, materiales = Array.Empty<object>()
        }).EsperarAsync(HttpStatusCode.Created);

        Assert.Equal(12_000, cotizacion.GetProperty("descuento").GetInt32());
        Assert.Equal(10m, cotizacion.GetProperty("descuentoPorcentaje").GetDecimal());
        Assert.True(cotizacion.GetProperty("requiereInstalacion").GetBoolean());
        Assert.Equal(108_000m, cotizacion.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Cotizacion_SinInstalacionYConCosto_SeRechaza()
    {
        var admin = await AdminAsync();
        var solicitud = await api.CrearSolicitudAsync();

        var error = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{solicitud}/cotizaciones", new
        {
            costoManoObra = 100_000, otrosCostos = 0, costoInstalacion = 20_000, costoTraslado = 0, requiereInstalacion = false,
            materiales = Array.Empty<object>()
        }).EsperarAsync(HttpStatusCode.BadRequest);

        Assert.True(error.GetProperty("errores").TryGetProperty("costoInstalacion", out _));
    }

    [Fact]
    public async Task Pedido_HeredaLaInstalacionDeLaCotizacion()
    {
        var admin = await AdminAsync();
        var solicitud = await api.CrearSolicitudAsync();
        var cotizacion = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{solicitud}/cotizaciones", new
        {
            costoManoObra = 50_000, otrosCostos = 0, costoInstalacion = 0, costoTraslado = 0, requiereInstalacion = true, materiales = Array.Empty<object>()
        }).EsperarAsync(HttpStatusCode.Created);
        var id = cotizacion.GetProperty("idCotizacion").GetInt32();
        await api.ResponderCotizacionAsync(id);

        var pedido = await admin.PostAsJsonAsync($"/api/v1/cotizaciones/{id}/pedido", ApiFixture.DatosPedido(await api.IdAdminAsync()))
            .EsperarAsync(HttpStatusCode.Created);

        Assert.True(pedido.GetProperty("requiereInstalacion").GetBoolean());
    }

    // ── Pedido ──

    [Fact]
    public async Task Pedido_DeUnaCotizacion_NoCambiaElMontoDelTrabajo()
    {
        var admin = await AdminAsync();
        var pedido = await api.CrearPedidoAsync(80_000);

        var error = await ConVersion(admin, HttpMethod.Put, $"/api/v1/pedidos/{pedido.GetProperty("idPedido").GetInt32()}", Version(pedido), new
        {
            idEmpleadoResponsable = await api.IdAdminAsync(), fechaEntregaEstimada = ApiFixture.HoyChile().AddDays(5), modalidadEntrega = "retiro_local",
            requiereInstalacion = false, costoInstalacionAdicional = 0, montoBaseTrabajo = 60_000
        }).EsperarAsync(HttpStatusCode.Conflict);

        Assert.Equal("monto_bloqueado", error.GetProperty("codigo").GetString());
    }

    [Fact]
    public async Task Pedido_ConSaldo_NoSeEntrega_YConTodoPagadoSi()
    {
        var admin = await AdminAsync();
        var pedido = await api.CrearPedidoAsync(40_000);
        var terminado = await AvanzarAsync(admin, await AbonarAsync(admin, pedido, 10_000), "en_proceso", "terminado");

        var error = await ConVersion(admin, HttpMethod.Patch, $"/api/v1/pedidos/{terminado.GetProperty("idPedido").GetInt32()}/estado", Version(terminado),
            new { estado = "entregado" }).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("saldo_pendiente", error.GetProperty("codigo").GetString());
        Assert.Contains("$30.000", error.GetProperty("error").GetString());

        var entregado = await AvanzarAsync(admin, await AbonarAsync(admin, terminado, 30_000), "entregado");
        Assert.True(entregado.GetProperty("cicloCerrado").GetBoolean());
    }

    // ── Cola de correos: aviso «correos en pausa» y «Reintentar ahora» ──

    [Fact]
    public async Task ColaEnPausa_MuestraElMotivo_YReintentarAhoraLosReprograma()
    {
        var admin = await AdminAsync();
        var ahora = DateTimeOffset.UtcNow;
        var id = await api.ConsultarAsync(async db =>
        {
            var correo = new CorreoSaliente
            {
                Tipo = "estado_pedido", Destinatarios = "cliente@test.local", Asunto = "Prueba", CuerpoHtml = "<p>x</p>", CuerpoTexto = "x",
                Estado = EstadosCorreo.Pendiente, Intentos = 2, ProximoIntento = ahora.AddHours(3), FechaCreacion = ahora.AddMinutes(-10),
                UltimoError = "autenticacion: El proveedor de correo rechazó la clave de la cuenta. (código 401, unauthorized)"
            };
            db.CorreosSalientes.Add(correo);
            await db.SaveChangesAsync();
            return correo.IdCorreo;
        });

        try
        {
            var estado = await admin.GetAsync("/api/v1/correos/estado-cola").EsperarAsync(HttpStatusCode.OK);
            Assert.True(estado.GetProperty("enPausa").GetBoolean());
            Assert.Contains("rechazó la clave", estado.GetProperty("motivo").GetString());

            await admin.PostAsync("/api/v1/correos/reintentar-ahora", null).EsperarAsync(HttpStatusCode.OK);
            var proximo = await api.ConsultarAsync(db => db.CorreosSalientes.Where(c => c.IdCorreo == id).Select(c => c.ProximoIntento).SingleAsync());
            Assert.True(proximo <= DateTimeOffset.UtcNow.AddSeconds(5));
        }
        finally
        {
            await api.ConsultarAsync(db => db.CorreosSalientes.Where(c => c.IdCorreo == id).ExecuteDeleteAsync());
        }
    }

    [Fact]
    public async Task ColaEnPausa_SoloLaVeGestion()
    {
        var cliente = await api.CrearClienteConfirmadoAsync();

        await api.Cliente(cliente.Token).GetAsync("/api/v1/correos/estado-cola").EsperarAsync(HttpStatusCode.Forbidden);
        await api.Cliente(cliente.Token).PostAsync("/api/v1/correos/reintentar-ahora", null).EsperarAsync(HttpStatusCode.Forbidden);
    }
}
