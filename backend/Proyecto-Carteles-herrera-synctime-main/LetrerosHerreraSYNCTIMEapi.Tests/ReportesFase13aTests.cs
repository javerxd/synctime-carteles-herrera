using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;
using LetrerosHerreraSYNCTIMEapi.Datos.Auditoria;
using LetrerosHerreraSYNCTIMEapi.Infraestructura.Reportes;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using UglyToad.PdfPig;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 13A (RFS10, RFS12, RFU28, RNFP18, E16, E20, S20, S24): las exportaciones contra SQL Server, con datos CONOCIDOS. Fase 20
// (Fase 11): los reportes operativo, gerencial y parametrizable se eliminaron; lo unico que se exporta es el dashboard, en Excel y
// PDF, con sus mismas cifras. Los datos viven en marzo y febrero de 2022 (ninguna otra
// prueba usa ese año). El proceso en segundo plano esta apagado en las pruebas: cada una lo ejecuta cuando lo necesita.
//
//   Periodo: marzo de 2022.            Comparacion: febrero de 2022.            Clientes: A, B y C (sin pedidos).
//   Productos: 1 (categoria 1) y 9 (categoria 2).
//
//   Solicitud            origen      fecha       items             cotizacion  pedido
//   S1  cliente A        online      03-02       1×(1)             aprobada    P1
//   S2  cliente B        online      03-03       1×(9)             aprobada    P2 (ANULADO)
//   S3  cliente A        presencial  03-06       1×(1) + 3×(9)     —           P3 (directo, SIN costo)
//   S4  cliente B        presencial  03-10       1×(9)             aprobada    P4
//   S5  cliente A        online      03-05       1×(1)             —           —
//   S6  cliente B        online      03-07       1×(1)             rechazada   —
//   S7  cliente A        presencial  01-15       1×(9)             —           P5 (directo, SIN costo)
//   S8  cliente A        online      02-10       1×(1)             aprobada    P6
//
//   Pedido  creado  estimada  real   estado      base     abonado  saldo   pago          costo de la cotizacion
//   P1      03-04   03-10     03-09  entregado   100.000  100.000  0       pagado_total  20.000 mat + 30.000 mo + 5.000 otros = 55.000
//   P2      03-05   03-20     —      anulado      50.000        0  50.000  no_pagado     (anulado: nunca suma)
//   P3      03-06   03-12     03-14  entregado    80.000        0  80.000  no_pagado     —  (sin cotizacion: «Sin costo»)
//   P4      03-10   03-25     —      en_proceso   60.000   20.000  40.000  abonado       10.000
//   P5      01-15   01-30     —      terminado    90.000        0  90.000  no_pagado     —
//   P6      02-12   02-20     02-20  entregado   120.000   40.000  80.000  abonado       7.501,50 mat (→ 7.502) + 40.000 mo = 47.502
//
//   El dashboard de marzo cuenta los pedidos del periodo (no anulados, por su fecha de pedido): P1, P3 y P4.
//   Monto = 100.000 + 80.000 + 60.000 = 240.000; saldo por cobrar = 80.000 (P3) + 40.000 (P4) = 120.000, en 2 pedidos.
[Collection(ApiCollection.Name)]
public sealed class ReportesFase13aTests(ApiFixture api)
{
    private sealed record Datos(int ClienteA, int ClienteB, int ClienteSinPedidos, IReadOnlyDictionary<string, int> Pedidos);

    private static readonly SemaphoreSlim Candado = new(1, 1);
    private static Datos? _datos;

    private async Task<Datos> DatosAsync()
    {
        await Candado.WaitAsync();
        try
        {
            return _datos ??= await SembrarAsync();
        }
        finally
        {
            Candado.Release();
        }
    }

    // Una solicitud con su cotizacion (si la lleva) y, aparte, su pedido: la misma forma que usa la API al aprobar una cotizacion.
    private async Task<(int Solicitud, int? Cotizacion)> NuevaSolicitudAsync(LetrerosHerreradbContext db, int admin, int cliente, string origen, string fecha,
        (int Producto, int Cantidad)[] items, string? cotizacion, decimal materialesCantidad = 0, decimal materialesCosto = 0, decimal manoObra = 1000, decimal otros = 0, int anio = 2022)
    {
        var solicitud = new Solicitud
        {
            IdCliente = cliente, Origen = origen, FechaSolicitud = DateTime.Parse($"{anio}-{fecha}T10:00:00"), DescripcionGeneral = "Datos de los reportes",
            Estado = cotizacion == "aprobada" ? "aceptado" : cotizacion == "rechazada" ? "rechazado" : "solicitado",
            MotivoRechazo = cotizacion == "rechazada" ? "No se concretó en la prueba" : null,
            IdEmpleadoRegistra = origen == "presencial" ? admin : null
        };
        foreach (var (producto, cantidad) in items)
            solicitud.Detalles.Add(new SolicitudDetalle { IdProducto = producto, Descripcion = "", Cantidad = cantidad });
        Cotizacion? cot = null;
        if (cotizacion is not null)
        {
            cot = new Cotizacion
            {
                IdEmpleado = admin, FechaCotizacion = solicitud.FechaSolicitud, Estado = cotizacion, FechaRespuesta = DateTimeOffset.Parse($"{anio}-{fecha}T12:00:00-03:00"),
                ViaRespuesta = "presencial", CostoManoObra = manoObra, OtrosCostos = otros
            };
            if (materialesCantidad > 0)
                cot.Materiales.Add(new CotizacionMaterial { IdMaterial = 1, MedidaAplicada = "2 x 1", Cantidad = materialesCantidad, CostoUnitario = materialesCosto });
            solicitud.Cotizaciones.Add(cot);
        }
        db.Solicitudes.Add(solicitud);
        await db.SaveChangesAsync();
        return (solicitud.IdSolicitud, cot?.IdCotizacion);
    }

    private static async Task<int> NuevoPedidoAsync(LetrerosHerreradbContext db, int admin, (int Solicitud, int? Cotizacion) origen, string creado, string estimada, string? real,
        string estado, int baseTrabajo, int abonado, int anio = 2022)
    {
        // monto_abonado lo mantiene un trigger a partir de los pagos: el abono se registra como un pago real.
        var pedido = new Pedido
        {
            IdSolicitud = origen.Solicitud, IdCotizacion = origen.Cotizacion, IdEmpleadoResponsable = admin, Origen = origen.Cotizacion is null ? "directo" : "cotizacion",
            EstadoPedido = estado, MontoBaseTrabajo = baseTrabajo,
            FechaPedido = DateTime.Parse($"{anio}-{creado}T10:00:00"), FechaEntregaEstimada = DateTime.Parse($"{anio}-{estimada}T00:00:00"),
            FechaEntregaReal = real is null ? null : DateTime.Parse($"{anio}-{real}T00:00:00"),
            MotivoAnulacion = estado == "anulado" ? "Anulado en la prueba" : null,
            FechaAnulacion = estado == "anulado" ? DateTimeOffset.Parse($"{anio}-03-06T10:00:00-03:00") : null
        };
        if (abonado > 0)
        {
            pedido.Pagos.Add(new Pago
            {
                Monto = abonado, FechaPago = DateOnly.Parse($"{anio}-{creado}"), MedioPago = "transferencia", IdEmpleadoRegistra = admin, FechaRegistro = pedido.FechaPedido
            });
        }
        db.Pedidos.Add(pedido);
        await db.SaveChangesAsync();
        return pedido.IdPedido;
    }

    private async Task<Datos> SembrarAsync()
    {
        var a = await api.CrearClienteAsync();
        var b = await api.CrearClienteAsync();
        var c = await api.CrearClienteAsync();
        var admin = await api.IdAdminAsync();
        var pedidos = new Dictionary<string, int>();

        await api.ConsultarAsync(async db =>
        {
            var s1 = await NuevaSolicitudAsync(db, admin, a, "online", "03-02", [(1, 1)], "aprobada", materialesCantidad: 2, materialesCosto: 10_000, manoObra: 30_000, otros: 5_000);
            var s2 = await NuevaSolicitudAsync(db, admin, b, "online", "03-03", [(9, 1)], "aprobada", manoObra: 10_000);
            var s3 = await NuevaSolicitudAsync(db, admin, a, "presencial", "03-06", [(1, 1), (9, 3)], null);
            var s4 = await NuevaSolicitudAsync(db, admin, b, "presencial", "03-10", [(9, 1)], "aprobada", manoObra: 10_000);
            await NuevaSolicitudAsync(db, admin, a, "online", "03-05", [(1, 1)], null);
            await NuevaSolicitudAsync(db, admin, b, "online", "03-07", [(1, 1)], "rechazada");
            var s7 = await NuevaSolicitudAsync(db, admin, a, "presencial", "01-15", [(9, 1)], null);
            var s8 = await NuevaSolicitudAsync(db, admin, a, "online", "02-10", [(1, 1)], "aprobada", materialesCantidad: 1.5m, materialesCosto: 5_001, manoObra: 40_000);

            pedidos["P1"] = await NuevoPedidoAsync(db, admin, s1, "03-04", "03-10", "03-09", "entregado", 100_000, 100_000);
            pedidos["P2"] = await NuevoPedidoAsync(db, admin, s2, "03-05", "03-20", null, "anulado", 50_000, 0);
            pedidos["P3"] = await NuevoPedidoAsync(db, admin, s3, "03-06", "03-12", "03-14", "entregado", 80_000, 0);
            pedidos["P4"] = await NuevoPedidoAsync(db, admin, s4, "03-10", "03-25", null, "en_proceso", 60_000, 20_000);
            pedidos["P5"] = await NuevoPedidoAsync(db, admin, s7, "01-15", "01-30", null, "terminado", 90_000, 0);
            pedidos["P6"] = await NuevoPedidoAsync(db, admin, s8, "02-12", "02-20", "02-20", "entregado", 120_000, 40_000);
            return 0;
        });
        return new Datos(a, b, c, pedidos);
    }

    // ── Utilidades ──

    private const string Marzo = "anio=2022&mes=3";

    // Fase 20: el dueño es uno solo (el de las pruebas); para no compartir sus topes de archivos, la gestión es un administrador nuevo.
    private async Task<HttpClient> ComoAsync(string rol) => api.Cliente(await api.TokenEmpleadoAsync(rol == Roles.Dueno ? Roles.Administrador : rol));

    private TrabajadorExportaciones Trabajador => api.Services.GetRequiredService<TrabajadorExportaciones>();

    private static async Task<JsonElement> EstadoAsync(HttpClient cliente, string id) =>
        await cliente.GetAsync($"/api/v1/reportes/exportaciones/{id}").EsperarAsync(HttpStatusCode.OK);

    // Ejecuta el proceso en segundo plano (a mano) hasta que el trabajo termine, y devuelve su estado.
    private async Task<JsonElement> ProcesarHastaAsync(HttpClient cliente, string id)
    {
        for (var i = 0; i < 40; i++)
        {
            var estado = await EstadoAsync(cliente, id);
            if (estado.GetProperty("estado").GetString() is "listo" or "fallido")
                return estado;
            await Trabajador.ProcesarLoteAsync(default);
        }
        throw new Xunit.Sdk.XunitException("El trabajo no termino despues de 40 vueltas del proceso en segundo plano.");
    }

    private async Task ProcesarTodoAsync()
    {
        for (var i = 0; i < 40 && await Trabajador.ProcesarLoteAsync(default) > 0; i++)
        {
        }
    }

    private async Task<(JsonElement Estado, string Id)> ExportarAsync(HttpClient cliente, string reporte, string formato, object? filtros = null)
    {
        var aceptado = await cliente.PostAsJsonAsync($"/api/v1/reportes/{reporte}/exportaciones", new { formato, filtros = filtros ?? new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.Accepted);
        var id = aceptado.GetProperty("id").GetString()!;
        return (await ProcesarHastaAsync(cliente, id), id);
    }

    private static async Task<byte[]> DescargarAsync(HttpClient cliente, string id)
    {
        using var respuesta = await cliente.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo");
        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        return await respuesta.Content.ReadAsByteArrayAsync();
    }

    // ── Acceso: la matriz de roles completa ──

    [Fact]
    public async Task ElDashboard_LoExportaSoloLaGestion_ComoLoVe()
    {
        await DatosAsync();
        var cliente = (await api.RegistrarClienteAsync()).Token;
        var actores = new (string Nombre, string? Token, HttpStatusCode Esperado)[]
        {
            ("visitante", null, HttpStatusCode.Unauthorized),
            ("cliente", cliente, HttpStatusCode.Forbidden),
            ("operario", await api.TokenEmpleadoAsync(Roles.Operario), HttpStatusCode.Forbidden),
            // Fase 20: el dueño es el de las pruebas (sus topes los usan otras pruebas); aquí la gestión la prueba otro administrador.
            ("administrador", await api.TokenEmpleadoAsync(Roles.Administrador), HttpStatusCode.Accepted)
        };

        foreach (var (nombre, token, esperado) in actores)
        {
            using var pedido = await api.Cliente(token).PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } });
            Assert.True(pedido.StatusCode == esperado, $"POST exportaciones como {nombre}: se esperaba {(int)esperado} y llego {(int)pedido.StatusCode}.");
        }
        await ProcesarTodoAsync();
    }

    [Theory]
    [InlineData("GET", "/api/v1/reportes/operativo")]
    [InlineData("GET", "/api/v1/reportes/gerencial")]
    [InlineData("GET", "/api/v1/reportes/parametrizable")]
    [InlineData("GET", "/api/v1/reportes/dashboard")]
    [InlineData("POST", "/api/v1/reportes/operativo/exportaciones")]
    [InlineData("POST", "/api/v1/reportes/gerencial/exportaciones")]
    [InlineData("POST", "/api/v1/reportes/parametrizable/exportaciones")]
    public async Task LosReportesOperativoGerencialYParametrizable_YaNoExisten(string metodo, string ruta)
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var antes = await api.ConsultarAsync(db => db.TrabajosExportacion.CountAsync());

        using var respuesta = metodo == "GET"
            ? await admin.GetAsync($"{ruta}?{Marzo}")
            : await admin.PostAsJsonAsync(ruta, new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } });

        Assert.True(respuesta.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed, $"{metodo} {ruta}: llego {(int)respuesta.StatusCode}.");
        Assert.Equal(antes, await api.ConsultarAsync(db => db.TrabajosExportacion.CountAsync()));
    }

    // ── Filtros: los mismos del dashboard ──

    [Theory]
    [InlineData("{\"mes\":5}", "mes")]                                   // mes sin año
    [InlineData("{\"anio\":2019,\"mes\":3}", "anio")]                   // año fuera de rango
    [InlineData("{\"periodo\":\"semana\",\"semana\":\"2022-03-09\"}", "semana")]   // la semana va por su lunes
    [InlineData("{\"anio\":2022,\"mes\":3,\"estadoPago\":\"por_cobrar\"}", "estadoPago")]   // un filtro de los reportes eliminados
    [InlineData("{\"anio\":2022,\"mes\":3,\"filtroInventado\":1}", "filtroInventado")]       // nada se ignora en silencio
    public async Task UnFiltroInvalido_Responde400_ConElErrorPorCampo(string filtros, string campo)
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var cuerpo = new { formato = "xlsx", filtros = JsonDocument.Parse(filtros).RootElement };

        var error = await admin.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", cuerpo).EsperarAsync(HttpStatusCode.BadRequest);

        Assert.Equal("datos_invalidos", error.GetProperty("codigo").GetString());
        Assert.True(error.GetProperty("errores").TryGetProperty(campo, out var mensajes), $"Falta el error de «{campo}»: {error}");
        Assert.False(string.IsNullOrWhiteSpace(mensajes[0].GetString()));
    }

    [Fact]
    public async Task AlPedirLaExportacion_LosMismosFiltros_SeValidanIgual_YNoSeCreaNingunTrabajo()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var antes = await api.ConsultarAsync(db => db.TrabajosExportacion.CountAsync());

        var error = await admin.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 13 } })
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(error.GetProperty("errores").TryGetProperty("mes", out _));

        var formato = await admin.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "docx", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(formato.GetProperty("errores").TryGetProperty("formato", out _));

        var anidado = await admin.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { mes = new { id = 1 } } })
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(anidado.GetProperty("errores").TryGetProperty("mes", out _));

        await admin.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "../../x.xlsx", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.BadRequest);

        Assert.Equal(antes, await api.ConsultarAsync(db => db.TrabajosExportacion.CountAsync()));
    }

    // Fase 20 (Fase 11): varios meses sueltos (enero y marzo) traen solo esos meses; febrero (P6, S8 y su entrega) no.
    // ── El ciclo de una exportacion ──

    [Fact]
    public async Task UnaExportacion_Responde202_SeProcesaEnSegundoPlano_YSeDescarga()
    {
        await DatosAsync();
        var cliente = await ComoAsync(Roles.Dueno);

        var aceptado = await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } });
        Assert.Equal(HttpStatusCode.Accepted, aceptado.StatusCode);
        var cuerpo = JsonDocument.Parse(await aceptado.Content.ReadAsStringAsync()).RootElement;
        var id = cuerpo.GetProperty("id").GetString()!;
        Assert.Equal($"/api/v1/reportes/exportaciones/{id}", aceptado.Headers.Location!.ToString());
        Assert.Equal("pendiente", cuerpo.GetProperty("estado").GetString());
        Assert.Equal("dashboard", cuerpo.GetProperty("reporte").GetString());
        Assert.Equal("xlsx", cuerpo.GetProperty("formato").GetString());

        // Antes de que se genere, la descarga todavia no existe.
        var antes = await cliente.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo").EsperarAsync(HttpStatusCode.Conflict);
        Assert.Contains("preparando", antes.GetProperty("error").GetString()!);

        var listo = await ProcesarHastaAsync(cliente, id);
        Assert.Equal("listo", listo.GetProperty("estado").GetString());
        Assert.False(listo.GetProperty("vencido").GetBoolean());
        Assert.Matches(@"^dashboard-[0-9a-z-]+-emitido-\d{4}-\d{2}-\d{2}\.xlsx$", listo.GetProperty("nombreArchivo").GetString());
        Assert.Equal(listo.GetProperty("fechaTermino").GetDateTimeOffset().AddHours(24), listo.GetProperty("fechaVencimiento").GetDateTimeOffset());

        using var descarga = await cliente.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo");
        Assert.Equal(HttpStatusCode.OK, descarga.StatusCode);
        Assert.Equal("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", descarga.Content.Headers.ContentType!.MediaType);
        Assert.Equal(listo.GetProperty("nombreArchivo").GetString(), descarga.Content.Headers.ContentDisposition!.FileName);
        Assert.Equal("attachment", descarga.Content.Headers.ContentDisposition.DispositionType);
        Assert.Contains("no-store", descarga.Headers.CacheControl!.ToString());
        Assert.Equal(listo.GetProperty("tamanoBytes").GetInt32(), (await descarga.Content.ReadAsByteArrayAsync()).Length);
    }

    [Fact]
    public async Task ElCsv_YaNoSePuedePedir_SoloExcelYPdf()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());

        var error = await admin.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "csv", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.BadRequest);

        Assert.True(error.GetProperty("errores").TryGetProperty("formato", out var mensajes));
        Assert.Contains("xlsx, pdf", mensajes[0].GetString());
    }

    [Fact]
    public async Task ElEstadoDeUnTrabajo_NoSeGuardaEnCaches()
    {
        var cliente = await ComoAsync(Roles.Dueno);
        var (_, id) = await ExportarAsync(cliente, "dashboard", "xlsx");

        using var estado = await cliente.GetAsync($"/api/v1/reportes/exportaciones/{id}");
        Assert.Contains("no-store", estado.Headers.CacheControl!.ToString());
    }

    [Fact]
    public async Task ElArchivo_SeGuardaConUnNombreDelServidor_NuncaConTextoDeLaPersona()
    {
        var cliente = await ComoAsync(Roles.Dueno);

        var (_, id) = await ExportarAsync(cliente, "dashboard", "xlsx");

        var archivos = Directory.EnumerateFiles(api.CarpetaExportaciones).Select(Path.GetFileName).ToList();
        Assert.Contains($"{Guid.Parse(id):N}.xlsx", archivos);
        Assert.All(archivos, nombre => Assert.Matches(@"^[0-9a-f]{32}\.(xlsx|pdf)$", nombre!));
    }

    [Fact]
    public async Task UnTercero_NoPuedeVerNiDescargar_ElTrabajoDeOtro_Recibe404()
    {
        var duenio = await ComoAsync(Roles.Dueno);
        var (_, id) = await ExportarAsync(duenio, "dashboard", "xlsx");
        var otro = await ComoAsync(Roles.Operario);
        var otroGestion = api.Cliente(await api.TokenAdminAsync());

        // 404, no 403: no se revela que el trabajo existe. Lo mismo para quien tiene mas permisos que el solicitante.
        await otro.GetAsync($"/api/v1/reportes/exportaciones/{id}").EsperarAsync(HttpStatusCode.NotFound);
        await otro.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo").EsperarAsync(HttpStatusCode.NotFound);
        await otroGestion.GetAsync($"/api/v1/reportes/exportaciones/{id}").EsperarAsync(HttpStatusCode.NotFound);
        await otroGestion.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo").EsperarAsync(HttpStatusCode.NotFound);

        // Y un identificador que no existe responde exactamente igual.
        var inexistente = await otro.GetAsync($"/api/v1/reportes/exportaciones/{Guid.NewGuid()}").EsperarAsync(HttpStatusCode.NotFound);
        var ajeno = await otro.GetAsync($"/api/v1/reportes/exportaciones/{id}").EsperarAsync(HttpStatusCode.NotFound);
        Assert.Equal(inexistente.SinTraza(), ajeno.SinTraza());

        // Un cliente de la web ni siquiera llega: es del personal.
        await api.Cliente((await api.RegistrarClienteAsync()).Token).GetAsync($"/api/v1/reportes/exportaciones/{id}").EsperarAsync(HttpStatusCode.Forbidden);
        await api.Cliente().GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo").EsperarAsync(HttpStatusCode.Unauthorized);
    }

    [Theory]
    [InlineData("no-es-un-id")]
    [InlineData("..%2F..%2Fappsettings.json")]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public async Task UnIdentificadorRaro_Responde404_SinTocarElDisco(string id)
    {
        var cliente = await ComoAsync(Roles.Dueno);

        await cliente.GetAsync($"/api/v1/reportes/exportaciones/{id}").EsperarAsync(HttpStatusCode.NotFound);
        await cliente.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo").EsperarAsync(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task UnTrabajoPorPersonaALaVez_ElSegundoPedido_EsUnConflicto()
    {
        var cliente = await ComoAsync(Roles.Dueno);
        var primero = await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.Accepted);

        var conflicto = await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "pdf", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.Conflict);
        Assert.Contains("en preparación", conflicto.GetProperty("error").GetString()!);

        // Otra persona no se ve afectada, y quien termino puede pedir otro.
        await (await ComoAsync(Roles.Administrador)).PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.Accepted);
        await ProcesarHastaAsync(cliente, primero.GetProperty("id").GetString()!);
        await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "pdf", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.Accepted);
        await ProcesarTodoAsync();
    }

    [Fact]
    public async Task DosPedidosAlMismoTiempo_ComoMuchoUnoSeAcepta_LaBaseLoImpone()
    {
        var cliente = await ComoAsync(Roles.Dueno);
        var cuerpo = new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } };

        var respuestas = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", cuerpo)));

        Assert.Equal(1, respuestas.Count(r => r.StatusCode == HttpStatusCode.Accepted));
        Assert.All(respuestas.Where(r => r.StatusCode != HttpStatusCode.Accepted), r => Assert.Equal(HttpStatusCode.Conflict, r.StatusCode));
        await ProcesarTodoAsync();
    }

    [Fact]
    public async Task PedirExportaciones_TieneSuPropioLimite_PorPersona()
    {
        await using var estricta = api.ConVariable("RateLimiting__Exportaciones", "2");
        var cliente = estricta.Cliente(await api.TokenEmpleadoAsync(Roles.Dueno));
        var cuerpo = new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } };

        Assert.Equal(HttpStatusCode.Accepted, (await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", cuerpo)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", cuerpo)).StatusCode);   // cuenta como intento
        var tercero = await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", cuerpo);

        Assert.Equal(HttpStatusCode.TooManyRequests, tercero.StatusCode);
        Assert.Equal("demasiados_intentos", JsonDocument.Parse(await tercero.Content.ReadAsStringAsync()).RootElement.GetProperty("codigo").GetString());
        // El limite es de quien lo pide: otra persona sigue pudiendo.
        var otro = estricta.Cliente(await api.TokenEmpleadoAsync(Roles.Administrador));
        Assert.Equal(HttpStatusCode.Accepted, (await otro.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", cuerpo)).StatusCode);
        await ProcesarTodoAsync();
    }

    [Fact]
    public async Task UnaPersona_NoPuedeAcumularArchivosListos_SinTope_ElDiscoNoSeLlena()
    {
        var cliente = await ComoAsync(Roles.Dueno);
        for (var i = 0; i < 5; i++)
            await ExportarAsync(cliente, "dashboard", "xlsx");

        var sexto = await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.Conflict);

        Assert.Equal(ServicioExportaciones.MensajeDemasiadosArchivos, sexto.GetProperty("error").GetString());
        // Otra persona no se ve afectada.
        await (await ComoAsync(Roles.Administrador)).PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.Accepted);
        await ProcesarTodoAsync();
    }

    [Fact]
    public async Task UnCuerpoGrande_SeRechazaAntesDeLeerlo_YNoCreaTrabajo()
    {
        var cliente = await ComoAsync(Roles.Dueno);
        var enorme = new string('a', 10_000);
        var antes = await api.ConsultarAsync(db => db.TrabajosExportacion.CountAsync());

        using var respuesta = await cliente.PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 3, relleno = enorme } });

        // El tope de 4 KB lo aplica el servidor al leer el cuerpo: se rechaza (400 o 413) y no queda ningun trabajo.
        Assert.True(respuesta.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.RequestEntityTooLarge, $"Llego {(int)respuesta.StatusCode}.");
        Assert.Equal(antes, await api.ConsultarAsync(db => db.TrabajosExportacion.CountAsync()));
    }

    [Fact]
    public async Task ElLimitePorOmision_DeLasExportaciones_EsDiezPorMinuto()
    {
        // La API de pruebas lo sube para no estorbar; el valor que rige sin configurar es el del plan.
        var fuente = await File.ReadAllTextAsync(Path.Combine(Raiz(), "LetrerosHerreraSYNCTIMEapi", "Program.cs"));

        Assert.Contains("GetValue(\"RateLimiting:Exportaciones\", 10)", fuente);
    }

    private static string Raiz()
    {
        var carpeta = new DirectoryInfo(AppContext.BaseDirectory);
        while (carpeta is not null && !File.Exists(Path.Combine(carpeta.FullName, "LetrerosHerreraSYNCTIMEapi.slnx")))
            carpeta = carpeta.Parent;
        return carpeta!.FullName;
    }

    // ── Vencimiento: 410 y borrado del contenido ──

    private sealed class RelojAdelantado(TimeSpan adelanto) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + adelanto;
    }

    [Fact]
    public async Task PasadasLas24Horas_ElArchivoVence_LaDescargaResponde410_YLaPurgaLoBorra()
    {
        var token = await api.TokenEmpleadoAsync(Roles.Dueno);
        var cliente = api.Cliente(token);
        var (listo, id) = await ExportarAsync(cliente, "dashboard", "xlsx");
        var almacen = api.Services.GetRequiredService<AlmacenExportaciones>();
        using (var presente = await almacen.AbrirAsync(Guid.Parse(id), "xlsx", default))
            Assert.NotNull(presente);

        // A las 23 horas todavia se descarga; a las 25, ya no.
        var casiVencido = api.ClienteConReloj(TimeSpan.FromHours(23), token);
        Assert.Equal(HttpStatusCode.OK, (await casiVencido.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo")).StatusCode);
        var vencido = api.ClienteConReloj(TimeSpan.FromHours(25), token);
        var gone = await vencido.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo").EsperarAsync(HttpStatusCode.Gone);
        Assert.Equal("exportacion_vencida", gone.GetProperty("codigo").GetString());
        Assert.True((await EstadoAsync(vencido, id)).GetProperty("vencido").GetBoolean());

        // La purga (con el reloj adelantado) borra el contenido y deja el registro del trabajo.
        var purga = new TrabajadorExportaciones(api.Services.GetRequiredService<IServiceScopeFactory>(), almacen,
            api.Services.GetRequiredService<IOptions<OpcionesReportes>>(), new RelojAdelantado(TimeSpan.FromHours(25)), NullLogger<TrabajadorExportaciones>.Instance);
        Assert.True(await purga.PurgarAsync(default) >= 1);
        Assert.Null(await almacen.AbrirAsync(Guid.Parse(id), "xlsx", default));
        var registro = await api.ConsultarAsync(db => db.TrabajosExportacion.AsNoTracking().SingleAsync(t => t.IdTrabajo == Guid.Parse(id)));
        Assert.Equal(EstadosExportacion.Listo, registro.Estado);
        Assert.NotNull(registro.ArchivoBorradoEn);
        Assert.Equal(listo.GetProperty("filas").GetInt32(), registro.Filas);
    }

    [Fact]
    public async Task LaPurga_TambienRetiraLosArchivosSinRegistro_SoloConNombreDeExportacion()
    {
        var carpeta = api.CarpetaExportaciones;
        Directory.CreateDirectory(carpeta);
        var huerfano = Path.Combine(carpeta, $"{Guid.NewGuid():N}.pdf");
        var ajeno = Path.Combine(carpeta, "notas-del-taller.txt");
        await File.WriteAllBytesAsync(huerfano, [1, 2, 3]);
        await File.WriteAllBytesAsync(ajeno, [1, 2, 3]);
        File.SetLastWriteTimeUtc(huerfano, DateTime.UtcNow.AddDays(-3));
        File.SetLastWriteTimeUtc(ajeno, DateTime.UtcNow.AddDays(-3));

        await Trabajador.PurgarAsync(default);

        Assert.False(File.Exists(huerfano));
        Assert.True(File.Exists(ajeno));   // lo que no tiene nombre de exportacion no se toca
        File.Delete(ajeno);
    }

    // ── Reinicio, fallos y bitacora ──

    private async Task<(Guid Id, string Token, int IdEmpleado)> InsertarTrabajoAsync(string estado, byte intentos, DateTimeOffset? bloqueadoHasta,
        string filtros = "{\"anio\":\"2022\",\"mes\":\"3\"}", string reporte = "dashboard", string formato = "xlsx")
    {
        var empleado = await api.CrearEmpleadoAsync(Roles.Administrador);
        var id = Guid.NewGuid();
        await api.ConsultarAsync(async db =>
        {
            db.TrabajosExportacion.Add(new TrabajoExportacion
            {
                IdTrabajo = id, Reporte = reporte, Formato = formato, Filtros = filtros, Estado = estado, IdEmpleado = empleado.Id, RolSolicitante = Roles.Dueno,
                FechaPedido = DateTimeOffset.UtcNow.AddMinutes(-5), FechaInicio = estado == EstadosExportacion.Procesando ? DateTimeOffset.UtcNow.AddMinutes(-4) : null,
                BloqueadoHasta = bloqueadoHasta, Intentos = intentos
            });
            await db.SaveChangesAsync();
            return 0;
        });
        return (id, empleado.Token, empleado.Id);
    }

    private Task<TrabajoExportacion> TrabajoAsync(Guid id) => api.ConsultarAsync(db => db.TrabajosExportacion.AsNoTracking().SingleAsync(t => t.IdTrabajo == id));

    [Fact]
    public async Task SiElServidorSeReiniciaAMitad_ElTrabajoVuelveAPendiente_YSeCompleta()
    {
        var (id, _, _) = await InsertarTrabajoAsync(EstadosExportacion.Procesando, intentos: 1, bloqueadoHasta: DateTimeOffset.UtcNow.AddMinutes(10));

        // Mientras su plazo no pase, nadie mas lo toca: solo al arrancar se recupera todo lo «procesando».
        await Trabajador.RecuperarInterrumpidosAsync(alIniciar: false, default);
        Assert.Equal(EstadosExportacion.Procesando, (await TrabajoAsync(id)).Estado);

        await Trabajador.RecuperarInterrumpidosAsync(alIniciar: true, default);
        Assert.Equal(EstadosExportacion.Pendiente, (await TrabajoAsync(id)).Estado);

        await ProcesarTodoAsync();
        var trabajo = await TrabajoAsync(id);
        Assert.Equal(EstadosExportacion.Listo, trabajo.Estado);
        Assert.Equal(2, trabajo.Intentos);
    }

    [Fact]
    public async Task UnTrabajoAbandonado_ConElPlazoVencido_SeRecuperaSinReiniciar()
    {
        var (id, _, _) = await InsertarTrabajoAsync(EstadosExportacion.Procesando, intentos: 1, bloqueadoHasta: DateTimeOffset.UtcNow.AddMinutes(-1));

        await Trabajador.RecuperarInterrumpidosAsync(alIniciar: false, default);

        Assert.Equal(EstadosExportacion.Pendiente, (await TrabajoAsync(id)).Estado);
        await ProcesarTodoAsync();
    }

    [Fact]
    public async Task UnTrabajoInterrumpidoDemasiadasVeces_QuedaFallido_NoSeRepiteSinFin()
    {
        var (id, _, idEmpleado) = await InsertarTrabajoAsync(EstadosExportacion.Procesando, intentos: 3, bloqueadoHasta: DateTimeOffset.UtcNow.AddMinutes(10));

        await Trabajador.RecuperarInterrumpidosAsync(alIniciar: true, default);

        var trabajo = await TrabajoAsync(id);
        Assert.Equal(EstadosExportacion.Fallido, trabajo.Estado);
        Assert.Contains("reinició", trabajo.Error!);
        // Y el motivo queda en la bitacora, a nombre de quien lo pidio.
        var fila = await api.ConsultarAsync(db => db.Auditoria.AsNoTracking().SingleAsync(a => a.Accion == AccionesAuditoria.ExportarReporte && a.IdEntidad == id.ToString("N")));
        Assert.Equal(idEmpleado, fila.IdEmpleado);
        Assert.Contains("\"estado\":\"fallido\"", fila.Detalle);
    }

    [Fact]
    public async Task UnTrabajoPendienteQueNuncaSeProcesa_SeCierraConUnMotivo_YLaPersonaPuedePedirOtro()
    {
        var (id, token, _) = await InsertarTrabajoAsync(EstadosExportacion.Pendiente, intentos: 0, bloqueadoHasta: null);
        await api.ConsultarAsync(db => db.TrabajosExportacion.Where(t => t.IdTrabajo == id)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.FechaPedido, DateTimeOffset.UtcNow.AddHours(-2))));

        await Trabajador.RecuperarInterrumpidosAsync(alIniciar: false, default);

        var trabajo = await TrabajoAsync(id);
        Assert.Equal(EstadosExportacion.Fallido, trabajo.Estado);
        Assert.Contains("no se llegó a preparar", trabajo.Error!);
        await api.Cliente(token).PostAsJsonAsync("/api/v1/reportes/dashboard/exportaciones", new { formato = "xlsx", filtros = new { anio = 2022, mes = 3 } })
            .EsperarAsync(HttpStatusCode.Accepted);
        await ProcesarTodoAsync();
    }

    [Fact]
    public async Task UnTrabajoQueFalla_QuedaFallidoConSuMotivo_YRegistradoEnLaBitacora_SinElContenido()
    {
        var (id, token, _) = await InsertarTrabajoAsync(EstadosExportacion.Pendiente, intentos: 0, bloqueadoHasta: null, filtros: "{\"mes\":\"13\",\"anio\":\"2022\"}");
        var cliente = api.Cliente(token);

        await ProcesarTodoAsync();

        var fallido = await TrabajoAsync(id);
        Assert.Equal(EstadosExportacion.Fallido, fallido.Estado);
        Assert.False(string.IsNullOrWhiteSpace(fallido.Error));
        var estado = await EstadoAsync(cliente, id.ToString());
        Assert.Equal("fallido", estado.GetProperty("estado").GetString());
        Assert.False(string.IsNullOrWhiteSpace(estado.GetProperty("error").GetString()));
        await cliente.GetAsync($"/api/v1/reportes/exportaciones/{id}/archivo").EsperarAsync(HttpStatusCode.Conflict);
        Assert.Empty(Directory.Exists(api.CarpetaExportaciones) ? Directory.EnumerateFiles(api.CarpetaExportaciones, $"{id:N}*") : []);

        var fila = await api.ConsultarAsync(db => db.Auditoria.AsNoTracking().SingleAsync(a => a.Accion == AccionesAuditoria.ExportarReporte && a.IdEntidad == id.ToString("N")));
        Assert.Contains("\"estado\":\"fallido\"", fila.Detalle);
        Assert.Contains("motivo", fila.Detalle);
    }

    [Fact]
    public async Task LaBitacora_RegistraQuienPidioElReporte_QueFormato_ConQueFiltros_YAlTerminarCuantasFilas()
    {
        await DatosAsync();
        var (id, email, token) = await api.CrearEmpleadoAsync(Roles.Administrador);
        var cliente = api.Cliente(token);

        var (listo, trabajo) = await ExportarAsync(cliente, "dashboard", "xlsx", new { periodo = "mes", anio = 2022, mes = 3 });

        var filas = await api.ConsultarAsync(db => db.Auditoria.AsNoTracking().Where(a => a.Accion == AccionesAuditoria.ExportarReporte && a.IdEntidad == Guid.Parse(trabajo).ToString("N"))
            .OrderBy(a => a.IdAuditoria).ToListAsync());
        Assert.Equal(2, filas.Count);
        Assert.All(filas, f =>
        {
            Assert.Equal(id, f.IdEmpleado);
            Assert.Null(f.IdCliente);
            Assert.Equal(Roles.Administrador, f.Rol);
            Assert.Equal("reporte", f.Entidad);
        });

        var pedido = JsonDocument.Parse(filas[0].Detalle!).RootElement;
        Assert.Equal("pedido", pedido.GetProperty("estado").GetString());
        Assert.Equal("dashboard", pedido.GetProperty("reporte").GetString());
        Assert.Equal("xlsx", pedido.GetProperty("formato").GetString());
        var filtros = pedido.GetProperty("filtros");
        Assert.Equal("2022", filtros.GetProperty("anio").GetString());
        Assert.Equal("3", filtros.GetProperty("mes").GetString());
        Assert.Equal("mes", filtros.GetProperty("periodo").GetString());
        Assert.DoesNotContain(email, filas[0].Detalle);

        var terminado = JsonDocument.Parse(filas[1].Detalle!).RootElement;
        Assert.Equal("listo", terminado.GetProperty("estado").GetString());
        Assert.Equal(listo.GetProperty("filas").GetInt32(), terminado.GetProperty("filas").GetInt32());
        Assert.DoesNotContain("Cli", filas[1].Detalle);   // nada del contenido
    }

    [Fact]
    public async Task ElVisorDeLaBitacora_MuestraLaNuevaAccion_Y_LaFiltra()
    {
        var cliente = await ComoAsync(Roles.Dueno);
        await ExportarAsync(cliente, "dashboard", "xlsx");

        var visor = await api.Cliente(await api.TokenAdminAsync()).GetAsync("/api/v1/auditoria?accion=exportar_reporte&tamano=50").EsperarAsync(HttpStatusCode.OK);

        var elementos = visor.GetProperty("elementos").EnumerateArray().ToList();
        Assert.NotEmpty(elementos);
        Assert.All(elementos, e =>
        {
            Assert.Equal("Exportó un reporte", e.GetProperty("accionTexto").GetString());
            Assert.Equal("Reporte", e.GetProperty("entidadTexto").GetString());
        });
    }

    // ── Los archivos se abren de verdad y llevan lo mismo que muestra el dashboard ──

    private static List<string[]> FilasDeLaHoja(SpreadsheetDocument libro, string hoja)
    {
        var parte = (WorksheetPart)libro.WorkbookPart!.GetPartById(libro.WorkbookPart.Workbook.Sheets!.Elements<Sheet>().Single(s => s.Name == hoja).Id!);
        return parte.Worksheet.Descendants<Row>().Select(r => r.Elements<Cell>().Select(c =>
            c.DataType?.Value == CellValues.InlineString ? c.InlineString!.InnerText : c.CellValue?.Text ?? "").ToArray()).ToList();
    }

    [Fact]
    public async Task ElExcel_LlevaUnaHojaPorBloqueDelDashboard_ConSusMismasCifras()
    {
        await DatosAsync();
        var cliente = await ComoAsync(Roles.Dueno);
        var tablero = await cliente.GetAsync($"/api/v1/indicadores/tablero?periodo=mes&{Marzo}").EsperarAsync(HttpStatusCode.OK);
        var dinero = tablero.GetProperty("dinero");

        var (listo, id) = await ExportarAsync(cliente, "dashboard", "xlsx", new { periodo = "mes", anio = 2022, mes = 3 });

        using var libro = SpreadsheetDocument.Open(new MemoryStream(await DescargarAsync(cliente, id)), false);
        Assert.Equal(["Trabajos del período", "Por categoría de servicio", "Dinero del período", "Tendencia mensual de 2022", "Origen y conversión", "Filtros"],
            libro.WorkbookPart!.Workbook.Sheets!.Elements<Sheet>().Select(s => s.Name!.Value));

        // Trabajos: una fila por estado (más encabezado y totales), y su total es el del dashboard (P1, P3 y P4; el anulado no cuenta).
        var trabajos = FilasDeLaHoja(libro, "Trabajos del período");
        Assert.Equal(["Aceptado", "En proceso", "Terminado", "Entregado"], trabajos.Skip(1).Take(4).Select(f => f[0]));
        Assert.Equal(3, tablero.GetProperty("trabajos").GetProperty("total").GetInt32());
        // Dinero: la misma fila que el bloque del dashboard.
        var fila = FilasDeLaHoja(libro, "Dinero del período")[1];
        decimal Numero(string celda) => decimal.Parse(celda, System.Globalization.CultureInfo.InvariantCulture);
        Assert.Equal(dinero.GetProperty("monto").GetDecimal(), Numero(fila[0]));
        Assert.Equal(240_000m, Numero(fila[0]));
        Assert.Equal(dinero.GetProperty("saldo").GetDecimal(), Numero(fila[3]));
        Assert.Equal(120_000m, Numero(fila[3]));
        Assert.Equal("2", fila[4]);
        // Los filtros dicen el período.
        Assert.Contains(FilasDeLaHoja(libro, "Filtros"), f => f.Contains("marzo de 2022"));
        Assert.True(listo.GetProperty("filas").GetInt32() > 0);
    }

    [Fact]
    public async Task ElPdf_LlevaLosBloquesDelDashboard_ConSusGraficos()
    {
        await DatosAsync();
        var cliente = await ComoAsync(Roles.Dueno);

        var (_, id) = await ExportarAsync(cliente, "dashboard", "pdf");

        using var pdf = PdfDocument.Open(await DescargarAsync(cliente, id));
        Assert.Equal(2, pdf.GetPages().Sum(p => p.GetImages().Count()));
        var texto = string.Join(" ", pdf.GetPages().SelectMany(p => p.GetWords().Select(w => w.Text)));
        foreach (var titulo in new[] { "Dashboard", "Trabajos", "categoría", "Dinero", "Tendencia", "Origen", "marzo", "$240.000", "$120.000" })
            Assert.Contains(titulo, texto);
    }
}
