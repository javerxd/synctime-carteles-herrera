using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 18: correcciones de la revisión con la profesora y de las observaciones del usuario (9-12-2026).
[Collection(ApiCollection.Name)]
public sealed class Fase18CorreccionesTests(ApiFixture api)
{
    // Observación 2: ocho espacios se guardaban al recuperar y después no servían para entrar.
    [Fact]
    public async Task Restablecer_ConSoloEspacios_SeRechazaConElMotivo()
    {
        var respuesta = await api.Cliente().PostAsJsonAsync("/api/v1/auth/restablecer",
            new { tipo = "cliente", correo = $"r{api.Siguiente()}@test.local", codigo = "123456", password = "        " }).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Equal(AuthService.MensajeSoloEspacios, respuesta.GetProperty("error").GetString());
    }

    // Observación 1: «admin123» en el alta mostraba «la contraseña actual no es correcta»; ahora dice qué tiene de malo.
    [Fact]
    public async Task AltaDePersonal_ConContraseñaComun_DiceQueEsComun()
    {
        var token = await api.TokenAdminAsync();
        var respuesta = await api.Cliente(token).PostAsJsonAsync("/api/v1/empleados", new
        {
            rut = api.Rut(), nombre = "Ana", apellido = "Rojas", telefono = api.Telefono(), email = $"e{api.Siguiente()}@test.local",
            password = "admin123", rol = Roles.Operario, passwordActual = ApiFixture.AdminPassword,
        }).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Equal(AuthService.MensajeComun, respuesta.GetProperty("error").GetString());
    }

    // ── Bloque B: mantenedores ──

    private static string Version(JsonElement registro) => registro.GetProperty("rowVersion").GetString()!;

    private async Task<(HttpClient Admin, JsonElement Categoria)> CategoriaNuevaAsync(string? nombre = null)
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var categoria = await admin.PostAsJsonAsync("/api/v1/categorias", new { nombre = nombre ?? $"CATEGORIA {api.Siguiente()}" })
            .EsperarAsync(HttpStatusCode.Created);
        return (admin, categoria);
    }

    // Lo que pidió el usuario: una CATEGORIA1 de prueba, sin tipos de letrero, se puede borrar.
    [Fact]
    public async Task Categoria_SinTiposDeLetrero_SeBorra_YQuedaEnLaAuditoria()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/categorias/{id}", Version(categoria))).EsperarAsync(HttpStatusCode.NoContent);

        await admin.GetAsync($"/api/v1/categorias/{id}").EsperarAsync(HttpStatusCode.NotFound);
        var auditada = await api.ConsultarAsync(db => db.Auditoria.AnyAsync(a => a.Entidad == "categoria" && a.IdEntidad == id.ToString() && a.Accion == AccionesAuditoria.Eliminar));
        Assert.True(auditada);
    }

    [Fact]
    public async Task Categoria_ConTiposDeLetrero_NoSeBorra_YPideDesactivarla()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();
        await admin.PostAsJsonAsync("/api/v1/productos", new { idCategoria = id, nombre = $"Tipo {api.Siguiente()}" }).EsperarAsync(HttpStatusCode.Created);

        var respuesta = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/categorias/{id}", Version(categoria))).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("en_uso", respuesta.GetProperty("codigo").GetString());
    }

    [Fact]
    public async Task TipoDeLetrero_YMaterial_SinUso_SeBorran()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var tipo = await admin.PostAsJsonAsync("/api/v1/productos", new { idCategoria = categoria.GetProperty("idCategoria").GetInt32(), nombre = $"Tipo {api.Siguiente()}" })
            .EsperarAsync(HttpStatusCode.Created);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/productos/{tipo.GetProperty("idProducto").GetInt32()}", Version(tipo)))
            .EsperarAsync(HttpStatusCode.NoContent);

        var material = await admin.PostAsJsonAsync("/api/v1/materiales", new { nombre = $"Material {api.Siguiente()}", unidadMedida = "m2", costoUnitarioAprox = 1000 })
            .EsperarAsync(HttpStatusCode.Created);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/materiales/{material.GetProperty("idMaterial").GetInt32()}", Version(material)))
            .EsperarAsync(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Borrar_SinVersion_YSinPermiso_SeRechaza()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();
        await admin.DeleteAsync($"/api/v1/categorias/{id}").EsperarAsync(HttpStatusCode.BadRequest);
        var operario = await api.CrearEmpleadoAsync(Roles.Operario);
        await api.Cliente(operario.Token).SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/categorias/{id}", Version(categoria)))
            .EsperarAsync(HttpStatusCode.Forbidden);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    [InlineData("no")]
    public async Task Desactivar_SinMotivoValido_SeRechaza(string? motivo)
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();
        var respuesta = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/categorias/{id}/activo", Version(categoria), new { activo = false, motivo }))
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(respuesta.GetProperty("errores").TryGetProperty("motivo", out _));
    }

    [Fact]
    public async Task Desactivar_ConMotivo_LoGuardaEnLaAuditoria_YReactivarNoLoPide()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();
        var desactivada = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/categorias/{id}/activo", Version(categoria),
            new { activo = false, motivo = "  Ya no se ofrece  " })).EsperarAsync(HttpStatusCode.OK);

        // El motivo se ve en la pantalla de Auditoría (el detalle es JSON, como el resto de la bitácora).
        var pagina = await admin.GetAsync($"/api/v1/auditoria?entidad=categoria&accion=modificar&q={id}&tamano=10").EsperarAsync(HttpStatusCode.OK);
        var motivos = pagina.GetProperty("elementos").EnumerateArray()
            .Where(f => f.GetProperty("detalle").ValueKind == JsonValueKind.Object && f.GetProperty("detalle").TryGetProperty("motivo", out _))
            .Select(f => f.GetProperty("detalle").GetProperty("motivo").GetString()).ToList();
        Assert.Equal(["Ya no se ofrece"], motivos);

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/categorias/{id}/activo", Version(desactivada), new { activo = true }))
            .EsperarAsync(HttpStatusCode.OK);
    }

    // La profesora: «acrilico» se aceptaba aunque ya existía «Acrílico».
    [Fact]
    public async Task NombreRepetido_SinImportarMayusculasTildesNiEspacios_SeRechaza()
    {
        var n = api.Siguiente();
        var (admin, _) = await CategoriaNuevaAsync($"Acrílico {n}");
        var repetida = await admin.PostAsJsonAsync("/api/v1/categorias", new { nombre = $"ACRILICO   {n}" }).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("ya_existe", repetida.GetProperty("codigo").GetString());
        Assert.Contains("sin importar mayúsculas ni tildes", repetida.GetProperty("error").GetString());

        var material = await admin.PostAsJsonAsync("/api/v1/materiales", new { nombre = $"Vinílico {n}", unidadMedida = "m2", costoUnitarioAprox = 1000 })
            .EsperarAsync(HttpStatusCode.Created);
        await admin.PostAsJsonAsync("/api/v1/materiales", new { nombre = $"vinilico {n}", unidadMedida = "m2", costoUnitarioAprox = 1000 })
            .EsperarAsync(HttpStatusCode.Conflict);
        Assert.True(material.GetProperty("idMaterial").GetInt32() > 0);
    }

    // ── H3: sin abono no hay fabricación (decidido el 9-12) ──

    [Fact]
    public async Task SinAbono_ElPedidoNoPasaAEnProceso_ConElAbonoSi_YVolverAtrasNoLoExige()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var pedido = await api.CrearPedidoAsync(50_000);
        var id = pedido.GetProperty("idPedido").GetInt32();
        var url = $"/api/v1/pedidos/{id}";

        var sinAbono = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"{url}/estado", Version(pedido), new { estado = "en_proceso" }))
            .EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("sin_abono", sinAbono.GetProperty("codigo").GetString());
        Assert.Equal("Registra el abono antes de empezar la fabricación.", sinAbono.GetProperty("error").GetString());

        // Un abono anulado no cuenta.
        var pago = await admin.PostAsJsonAsync($"{url}/pagos", new { monto = 10_000, medioPago = "efectivo" }).EsperarAsync(HttpStatusCode.Created);
        var idPago = pago.GetProperty("pagos").EnumerateArray().Last().GetProperty("idPago").GetInt32();
        var anulado = await admin.PostAsJsonAsync($"{url}/pagos/{idPago}/anular", new { motivo = "Se registró por error" }).EsperarAsync(HttpStatusCode.OK);
        Assert.Equal("sin_abono", (await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"{url}/estado", Version(anulado), new { estado = "en_proceso" }))
            .EsperarAsync(HttpStatusCode.Conflict)).GetProperty("codigo").GetString());

        var abonado = await admin.PostAsJsonAsync($"{url}/pagos", new { monto = 10_000, medioPago = "transferencia" }).EsperarAsync(HttpStatusCode.Created);
        var enProceso = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"{url}/estado", Version(abonado), new { estado = "en_proceso" }))
            .EsperarAsync(HttpStatusCode.OK);
        Assert.Equal("en_proceso", enProceso.GetProperty("estadoPedido").GetString());
        // Volver un paso atrás y anular no piden el abono.
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"{url}/estado", Version(enProceso), new { estado = "aceptado" })).EsperarAsync(HttpStatusCode.OK);
    }

    // ── I: un solo ingreso para el personal y los clientes (decidido el 9-12) ──

    private const string RutaIngreso = "/api/v1/auth/ingresar";

    // El cuerpo del 401 sin su traceId (cambia en cada respuesta).
    private static string SinTraza(string cuerpo) =>
        System.Text.RegularExpressions.Regex.Replace(cuerpo, "\"traceId\":\"[^\"]*\"", "");

    [Fact]
    public async Task IngresoUnico_ConElCorreoDelPersonal_EntraComoEmpleado_YConElDeUnCliente_ComoCliente()
    {
        var (_, correoEmpleado, _) = await api.CrearEmpleadoAsync(Roles.Operario);
        var personal = await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo = correoEmpleado, password = ApiFixture.AdminPassword }).EsperarAsync(HttpStatusCode.OK);
        Assert.Equal("empleado", personal.GetProperty("tipo").GetString());

        var cliente = await api.CrearClienteConfirmadoAsync();
        var deCliente = await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo = cliente.Correo.ToUpperInvariant(), password = ApiFixture.AdminPassword })
            .EsperarAsync(HttpStatusCode.OK);
        Assert.Equal("cliente", deCliente.GetProperty("tipo").GetString());
    }

    [Fact]
    public async Task IngresoUnico_ElErrorEsElMismo_ExistaONoElCorreo()
    {
        var (_, correoEmpleado, _) = await api.CrearEmpleadoAsync(Roles.Operario);
        using var malaClave = await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo = correoEmpleado, password = "otra-clave-inventada-9" });
        using var noExiste = await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo = $"nadie{api.Siguiente()}@test.local", password = "otra-clave-inventada-9" });
        Assert.Equal(HttpStatusCode.Unauthorized, malaClave.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, noExiste.StatusCode);
        Assert.Equal(SinTraza(await noExiste.Content.ReadAsStringAsync()), SinTraza(await malaClave.Content.ReadAsStringAsync()));
    }

    [Fact]
    public async Task IngresoUnico_ElMismoCorreoEnLasDosCuentas_PreguntaConCualEntrar_YRespetaLaEleccion()
    {
        var (_, correo, _) = await api.CrearEmpleadoAsync(Roles.Disenador);
        await api.CrearClienteConfirmadoAsync(correo);

        var pregunta = await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo, password = ApiFixture.AdminPassword }).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("elegir_cuenta", pregunta.GetProperty("codigo").GetString());
        Assert.False(pregunta.TryGetProperty("token", out _));

        Assert.Equal("empleado", (await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo, password = ApiFixture.AdminPassword, tipo = "personal" })
            .EsperarAsync(HttpStatusCode.OK)).GetProperty("tipo").GetString());
        Assert.Equal("cliente", (await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo, password = ApiFixture.AdminPassword, tipo = "cliente" })
            .EsperarAsync(HttpStatusCode.OK)).GetProperty("tipo").GetString());
        await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo, password = ApiFixture.AdminPassword, tipo = "otro" }).EsperarAsync(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task IngresoUnico_UnEmpleadoDesactivado_NoEntra()
    {
        var (id, correo, _) = await api.CrearEmpleadoAsync(Roles.Operario);
        await api.ConsultarAsync(db => db.Empleados.Where(e => e.IdEmpleado == id).ExecuteUpdateAsync(s => s.SetProperty(e => e.Activo, false)));
        await api.Cliente().PostAsJsonAsync(RutaIngreso, new { correo, password = ApiFixture.AdminPassword }).EsperarAsync(HttpStatusCode.Unauthorized);
    }

    // ── G: instalación y traslado en la cotización (decidido el 9-12) ──

    [Fact]
    public async Task Cotizacion_ConInstalacionYTraslado_LosSumaAlTotal_LosDevuelve_YSeEditan()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        // 1.000 de mano de obra + 2 x 500 en materiales + 15.000 de instalación + 5.000 de traslado = 22.000.
        var creada = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{await api.CrearSolicitudAsync()}/cotizaciones",
            ApiFixture.CuerpoCotizacion(instalacion: 15_000m, traslado: 5_000m)).EsperarAsync(HttpStatusCode.Created);
        Assert.Equal(22_000m, creada.GetProperty("total").GetDecimal());
        Assert.Equal(15_000, creada.GetProperty("costoInstalacion").GetInt32());
        Assert.Equal(5_000, creada.GetProperty("costoTraslado").GetInt32());

        var url = $"/api/v1/cotizaciones/{creada.GetProperty("idCotizacion").GetInt32()}";
        var editada = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, url, creada.GetProperty("rowVersion").GetString()!,
            ApiFixture.CuerpoCotizacion(instalacion: 0m, traslado: 8_000m))).EsperarAsync(HttpStatusCode.OK);
        Assert.Equal(10_000m, editada.GetProperty("total").GetDecimal());
        Assert.Equal(0, editada.GetProperty("costoInstalacion").GetInt32());
        Assert.Equal(8_000, editada.GetProperty("costoTraslado").GetInt32());
        var guardada = await api.ConsultarAsync(db => db.Cotizaciones.AsNoTracking().SingleAsync(c => c.IdCotizacion == creada.GetProperty("idCotizacion").GetInt32()));
        Assert.Equal(10_000m, guardada.TotalCotizacion);
    }

    [Fact]
    public async Task Cotizacion_InstalacionYTraslado_SonObligatorios_EnPesosEnterosYNoNegativos()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var url = $"/api/v1/solicitudes/{await api.CrearSolicitudAsync()}/cotizaciones";

        var sinPartidas = await admin.PostAsJsonAsync(url, new { costoManoObra = 1000m, otrosCostos = 0m, materiales = Array.Empty<object>() })
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Equal(["costoInstalacion", "costoTraslado"], sinPartidas.GetProperty("errores").EnumerateObject().Select(e => e.Name).Order());

        var malas = await admin.PostAsJsonAsync(url, ApiFixture.CuerpoCotizacion(instalacion: -1m, traslado: 100.5m)).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Equal(["costoInstalacion", "costoTraslado"], malas.GetProperty("errores").EnumerateObject().Select(e => e.Name).Order());
    }

    [Fact]
    public async Task ElCorreoDeLaCotizacion_TraeCadaPartidaYElTotal_ConSinCostoParaLasQueVanEnCero()
    {
        var cliente = await api.CrearClienteConfirmadoAsync();
        var idSolicitud = (await api.Cliente(cliente.Token).PostAsJsonAsync("/api/v1/mis/solicitudes", ApiFixture.CuerpoSolicitud())
            .EsperarAsync(HttpStatusCode.Created)).GetProperty("idSolicitud").GetInt32();
        var admin = api.Cliente(await api.TokenAdminAsync());
        var emitida = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{idSolicitud}/cotizaciones",
            ApiFixture.CuerpoCotizacion(instalacion: 15_000m)).EsperarAsync(HttpStatusCode.Created);
        var idCotizacion = emitida.GetProperty("idCotizacion").GetInt32();

        var correo = await api.ConsultarAsync(db => db.CorreosSalientes.AsNoTracking().SingleAsync(c => c.Referencia == $"cotizacion:{idCotizacion}"));

        foreach (var linea in new[] { "Materiales", "$1.000", "Mano de obra", "Otros costos", "Instalación", "$15.000", "Traslado", "Sin costo", "$17.000" })
            Assert.Contains(linea, correo.CuerpoTexto, StringComparison.Ordinal);
    }

    [Fact]
    public async Task ElPedidoDeUnaCotizacionConInstalacion_TraeElTotalCompleto_SinCobrarLaInstalacionDosVeces()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var emitida = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{await api.CrearSolicitudAsync()}/cotizaciones",
            ApiFixture.CuerpoCotizacion(instalacion: 15_000m, traslado: 5_000m)).EsperarAsync(HttpStatusCode.Created);
        var idCotizacion = emitida.GetProperty("idCotizacion").GetInt32();
        await api.AprobarCotizacionAsync(idCotizacion);

        var pedido = await admin.PostAsJsonAsync($"/api/v1/cotizaciones/{idCotizacion}/pedido", ApiFixture.DatosPedido(await api.IdAdminAsync()))
            .EsperarAsync(HttpStatusCode.Created);

        Assert.Equal(22_000, pedido.GetProperty("montoBaseTrabajo").GetInt32());
        Assert.Equal(0, pedido.GetProperty("costoInstalacionAdicional").GetInt32());
        Assert.Equal(22_000, pedido.GetProperty("montoTotalFinal").GetInt32());
    }
}
