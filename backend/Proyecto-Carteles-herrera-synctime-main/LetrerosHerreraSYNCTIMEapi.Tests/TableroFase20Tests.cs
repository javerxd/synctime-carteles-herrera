using System.Net;
using System.Text.Json;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Security;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 20 (revision de la profesora Morelia, Fase 4): el dashboard con storytelling contra SQL Server, con datos CONOCIDOS y cada
// cifra calculada a mano. Reemplaza al dashboard de la fase 12B: una sola consulta (GET /indicadores/tablero) calcula todos los
// bloques sobre los MISMOS pedidos (los no anulados con fecha de pedido en el periodo), para que ninguna cifra contradiga a otra.
// Los datos viven en 2021 (ninguna otra prueba usa ese año).
//
//   Productos: 1 (categoria 1, «Impresión y publicidad gráfica») y 9 (categoria 2, «Letreros y estructuras»).
//
//   Solicitud            origen      fecha       items               cotizacion   pedido
//   S1  cliente A        online      03-03-02    1×(1)               aprobada     P1
//   S2  cliente B        online      03-03-03    1×(9)               aprobada     P2 (ANULADO)
//   S3  cliente A        presencial  03-03-06    1×(1) + 3×(9)       —            P3
//   S4  cliente B        presencial  03-03-10    1×(9)               —            P4
//   S5  cliente A        online      03-03-05    1×(1)               —            —
//   S6  cliente B        online      03-03-07    1×(1)               rechazada    —
//   S7  cliente A        presencial  03-01-15    1×(9)               —            P5
//   S8  cliente A        online      03-02-10    1×(1)               aprobada     P6
//   S9  cliente B        online      03-02-11    2×(9)               rechazada    —
//
//   Pedido  creado    estado      monto    abonado  saldo   pago
//   P1      03-04     entregado   100.000  100.000  0       pagado_total
//   P2      03-05     anulado      50.000        0  50.000  no_pagado      (anulado: nunca cuenta)
//   P3      03-06     entregado    80.000        0  80.000  no_pagado
//   P4      03-10     en_proceso   60.000   20.000  40.000  abonado
//   P5      01-15     terminado    90.000        0  90.000  no_pagado
//   P6      02-12     entregado   120.000   40.000  80.000  abonado
[Collection(ApiCollection.Name)]
public sealed class TableroFase20Tests(ApiFixture api)
{
    private static readonly SemaphoreSlim Candado = new(1, 1);
    private static bool _sembrado;

    private async Task DatosAsync()
    {
        await Candado.WaitAsync();
        try
        {
            if (!_sembrado)
                await SembrarAsync();
            _sembrado = true;
        }
        finally
        {
            Candado.Release();
        }
    }

    private async Task SembrarAsync()
    {
        var a = await api.CrearClienteAsync();
        var b = await api.CrearClienteAsync();
        var admin = await api.IdAdminAsync();

        await api.ConsultarAsync(async db =>
        {
            async Task<int> Solicitud(int cliente, string origen, string fecha, (int Producto, int Cantidad)[] items, string? cotizacion)
            {
                var solicitud = new Solicitud
                {
                    IdCliente = cliente, Origen = origen, FechaSolicitud = DateTime.Parse($"2021-{fecha}T10:00:00"), DescripcionGeneral = "Datos del dashboard",
                    Estado = cotizacion == "aprobada" ? "aceptado" : cotizacion == "rechazada" ? "rechazado" : "solicitado",
                    MotivoRechazo = cotizacion == "rechazada" ? "No se concretó en la prueba" : null,
                    IdEmpleadoRegistra = origen == "presencial" ? admin : null
                };
                foreach (var (producto, cantidad) in items)
                    solicitud.Detalles.Add(new SolicitudDetalle { IdProducto = producto, Descripcion = "", Cantidad = cantidad });
                if (cotizacion is not null)
                {
                    solicitud.Cotizaciones.Add(new Cotizacion
                    {
                        IdEmpleado = admin, FechaCotizacion = solicitud.FechaSolicitud, Estado = cotizacion, FechaRespuesta = DateTimeOffset.Parse($"2021-{fecha}T12:00:00-03:00"),
                        ViaRespuesta = "presencial", CostoManoObra = 1000
                    });
                }
                db.Solicitudes.Add(solicitud);
                await db.SaveChangesAsync();
                return solicitud.IdSolicitud;
            }

            async Task Pedido(int solicitud, string creado, string estimada, string? real, string estado, int baseTrabajo, int abonado)
            {
                // monto_abonado lo mantiene un trigger a partir de los pagos: el abono se registra como un pago real.
                var pedido = new Pedido
                {
                    IdSolicitud = solicitud, IdEmpleadoResponsable = admin, Origen = "directo", EstadoPedido = estado, MontoBaseTrabajo = baseTrabajo,
                    FechaPedido = DateTime.Parse($"2021-{creado}T10:00:00"), FechaEntregaEstimada = DateTime.Parse($"2021-{estimada}T00:00:00"),
                    FechaEntregaReal = real is null ? null : DateTime.Parse($"2021-{real}T00:00:00"),
                    MotivoAnulacion = estado == "anulado" ? "Anulado en la prueba" : null,
                    FechaAnulacion = estado == "anulado" ? DateTimeOffset.Parse("2021-03-06T10:00:00-03:00") : null
                };
                if (abonado > 0)
                {
                    pedido.Pagos.Add(new Pago
                    {
                        Monto = abonado, FechaPago = DateOnly.Parse($"2021-{creado}"), MedioPago = "transferencia", IdEmpleadoRegistra = admin, FechaRegistro = pedido.FechaPedido
                    });
                }
                db.Pedidos.Add(pedido);
                await db.SaveChangesAsync();
            }

            var s1 = await Solicitud(a, "online", "03-02", [(1, 1)], "aprobada");
            var s2 = await Solicitud(b, "online", "03-03", [(9, 1)], "aprobada");
            var s3 = await Solicitud(a, "presencial", "03-06", [(1, 1), (9, 3)], null);
            var s4 = await Solicitud(b, "presencial", "03-10", [(9, 1)], null);
            await Solicitud(a, "online", "03-05", [(1, 1)], null);
            await Solicitud(b, "online", "03-07", [(1, 1)], "rechazada");
            var s7 = await Solicitud(a, "presencial", "01-15", [(9, 1)], null);
            var s8 = await Solicitud(a, "online", "02-10", [(1, 1)], "aprobada");
            await Solicitud(b, "online", "02-11", [(9, 2)], "rechazada");

            await Pedido(s1, "03-04", "03-10", "03-09", "entregado", 100_000, 100_000);
            await Pedido(s2, "03-05", "03-20", null, "anulado", 50_000, 0);
            await Pedido(s3, "03-06", "03-12", "03-14", "entregado", 80_000, 0);
            await Pedido(s4, "03-10", "03-25", null, "en_proceso", 60_000, 20_000);
            await Pedido(s7, "01-15", "01-30", null, "terminado", 90_000, 0);
            await Pedido(s8, "02-12", "02-20", "02-20", "entregado", 120_000, 40_000);
            return 0;
        });
    }

    // ── Utilidades ──

    private const string Marzo = "periodo=mes&anio=2021&mes=3";

    private async Task<JsonElement> TableroAsync(string consulta = Marzo, HttpStatusCode esperado = HttpStatusCode.OK)
    {
        await DatosAsync();
        return await api.Cliente(await api.TokenAdminAsync()).GetAsync($"/api/v1/indicadores/tablero?{consulta}").EsperarAsync(esperado);
    }

    private static decimal? Numero(JsonElement elemento, string campo) =>
        elemento.GetProperty(campo) is { ValueKind: not JsonValueKind.Null } v ? v.GetDecimal() : null;

    // ── Acceso ──

    [Fact]
    public async Task SoloGestionVeElDashboard_OtrosRolesRecibenRechazo()
    {
        await DatosAsync();
        const string ruta = "/api/v1/indicadores/tablero";
        await api.Cliente().GetAsync(ruta).EsperarAsync(HttpStatusCode.Unauthorized);
        await api.Cliente((await api.RegistrarClienteAsync()).Token).GetAsync(ruta).EsperarAsync(HttpStatusCode.Forbidden);
        await api.Cliente(await api.TokenEmpleadoAsync(Roles.Operario)).GetAsync(ruta).EsperarAsync(HttpStatusCode.Forbidden);
        await api.Cliente(await api.TokenEmpleadoAsync(Roles.Operario)).GetAsync(ruta).EsperarAsync(HttpStatusCode.Forbidden);
        await api.Cliente(await api.TokenAdminAsync()).GetAsync(ruta).EsperarAsync(HttpStatusCode.OK);
    }

    [Fact]
    public async Task LasRutasDelDashboardAnterior_YaNoExisten()
    {
        await DatosAsync();
        var admin = api.Cliente(await api.TokenAdminAsync());
        foreach (var ruta in new[] { "resumen", "evolucion", "cobranza", "embudo", "demanda", "por-cobrar" })
            await admin.GetAsync($"/api/v1/indicadores/{ruta}").EsperarAsync(HttpStatusCode.NotFound);
    }

    // ── 1. Trabajos del periodo ──

    [Fact]
    public async Task LosTrabajos_SonLosPedidosNoAnuladosDelPeriodo_YSuDesgloseCuadraConElTotal()
    {
        var tablero = await TableroAsync();

        // Marzo: P1, P3 y P4 (P2 esta anulado). Febrero: P6. Variacion: (3 − 1) ÷ 1 × 100 = 200.
        var trabajos = tablero.GetProperty("trabajos");
        Assert.Equal(3, trabajos.GetProperty("total").GetInt32());
        Assert.Equal(1m, Numero(trabajos, "anterior"));
        Assert.Equal(200m, Numero(trabajos, "variacion"));
        var porEstado = trabajos.GetProperty("porEstado").EnumerateArray().Select(e => (e.GetProperty("estado").GetString(), e.GetProperty("cantidad").GetInt32())).ToList();
        Assert.Equal([("aceptado", 0), ("en_proceso", 1), ("terminado", 0), ("entregado", 2)], porEstado);
        Assert.Equal(trabajos.GetProperty("total").GetInt32(), porEstado.Sum(e => e.Item2));
    }

    [Fact]
    public async Task LaVariacion_SoloAparece_CuandoElPeriodoAnteriorTieneDatos()
    {
        // Semana del 1 al 7 de marzo: P1 y P3. La semana anterior (22 al 28 de febrero) no tiene pedidos: sin variacion.
        var tablero = await TableroAsync("periodo=semana&semana=2021-03-01");

        var trabajos = tablero.GetProperty("trabajos");
        Assert.Equal(2, trabajos.GetProperty("total").GetInt32());
        Assert.Equal(0m, Numero(trabajos, "anterior"));
        Assert.Null(Numero(trabajos, "variacion"));
        Assert.Null(Numero(tablero.GetProperty("dinero"), "variacionMonto"));
        Assert.Equal("la semana del 01-03-2021 al 07-03-2021", tablero.GetProperty("periodo").GetProperty("etiqueta").GetString());
    }

    // ── 2. Por categoria ──

    [Fact]
    public async Task PorCategoria_CuentaLosTrabajos_YRepartesLasVentas_QueSumanElMontoDelPeriodo()
    {
        var tablero = await TableroAsync();

        // P1: 100.000 a la categoria 1. P3 (80.000) se reparte por cantidad: 1 de 4 a la 1 (20.000) y 3 de 4 a la 2 (60.000). P4: 60.000 a la 2.
        var categorias = tablero.GetProperty("categorias").EnumerateArray()
            .Select(c => (c.GetProperty("nombre").GetString(), c.GetProperty("trabajos").GetInt32(), c.GetProperty("monto").GetDecimal())).ToList();
        Assert.Equal([("Impresión y publicidad gráfica", 2, 120_000m), ("Letreros y estructuras", 2, 120_000m)], categorias);
        Assert.Equal(tablero.GetProperty("dinero").GetProperty("monto").GetDecimal(), categorias.Sum(c => c.Item3));
    }

    // ── 3. Dinero ──

    [Fact]
    public async Task ElDinero_EsElMontoDeLosPedidosDelPeriodo_LoPagado_YElSaldoConSusPedidos()
    {
        var dinero = (await TableroAsync()).GetProperty("dinero");

        // 100.000 + 80.000 + 60.000 = 240.000; pagado: 100.000 + 20.000 = 120.000 (50 %); saldo: P3 80.000 + P4 40.000 = 120.000, en 2 pedidos.
        Assert.Equal(240_000m, Numero(dinero, "monto"));
        Assert.Equal(120_000m, Numero(dinero, "pagado"));
        Assert.Equal(50m, Numero(dinero, "porcentajePagado"));
        Assert.Equal(120_000m, Numero(dinero, "saldo"));
        Assert.Equal(2, dinero.GetProperty("pedidosConSaldo").GetInt32());
        Assert.Equal(Numero(dinero, "monto"), Numero(dinero, "pagado") + Numero(dinero, "saldo"));
        // Febrero: P6 = 120.000. (240.000 − 120.000) ÷ 120.000 = +100 %.
        Assert.Equal(120_000m, Numero(dinero, "montoAnterior"));
        Assert.Equal(100m, Numero(dinero, "variacionMonto"));
    }

    // ── 4. Tendencia mensual ──

    [Fact]
    public async Task LaTendencia_MuestraLasVentasDeCadaMesDelAnio_PorCategoria()
    {
        var tendencia = (await TableroAsync()).GetProperty("tendencia");

        Assert.Equal(2021, tendencia.GetProperty("anio").GetInt32());
        var categorias = tendencia.GetProperty("categorias").EnumerateArray().Select(c => c.GetProperty("idCategoria").GetInt32()).ToList();
        Assert.Equal([1, 2], categorias);
        var meses = tendencia.GetProperty("meses").EnumerateArray().ToList();
        Assert.Equal(12, meses.Count);
        decimal[] Montos(int i) => meses[i].GetProperty("montos").EnumerateArray().Select(m => m.GetDecimal()).ToArray();
        Assert.Equal([0m, 90_000m], Montos(0));          // enero: P5, letrero (categoria 2)
        Assert.Equal([120_000m, 0m], Montos(1));         // febrero: P6
        Assert.Equal([120_000m, 120_000m], Montos(2));   // marzo: lo mismo que el bloque por categoria
        Assert.Equal(240_000m, meses[2].GetProperty("total").GetDecimal());
        Assert.All(meses.Skip(3), m => Assert.Equal(0m, m.GetProperty("total").GetDecimal()));
        Assert.All(meses, m => Assert.False(m.GetProperty("futuro").GetBoolean()));
    }

    [Fact]
    public async Task ElAnio_SumaLosDoceMeses_YCuadraConLaTendencia()
    {
        var tablero = await TableroAsync("periodo=anio&anio=2021");

        // P5 + P6 + P1 + P3 + P4 = 90.000 + 120.000 + 100.000 + 80.000 + 60.000 = 450.000; 2020 no tiene pedidos: sin variacion.
        Assert.Equal(5, tablero.GetProperty("trabajos").GetProperty("total").GetInt32());
        Assert.Equal(450_000m, Numero(tablero.GetProperty("dinero"), "monto"));
        Assert.Null(Numero(tablero.GetProperty("dinero"), "variacionMonto"));
        Assert.Equal(450_000m, tablero.GetProperty("tendencia").GetProperty("meses").EnumerateArray().Sum(m => m.GetProperty("total").GetDecimal()));
        Assert.Equal(450_000m, tablero.GetProperty("categorias").EnumerateArray().Sum(c => c.GetProperty("monto").GetDecimal()));
    }

    // ── 5. Origen y conversion ──

    [Fact]
    public async Task ElOrigen_SeparaLasSolicitudesEnLineaDeLasPresenciales_ConSuTasaDeConcrecion()
    {
        var origen = (await TableroAsync()).GetProperty("origen");

        // En linea: S1, S2, S5 y S6 = 4; concretada solo S1 (el pedido de S2 se anulo): 25 %.
        var enLinea = origen.GetProperty("enLinea");
        Assert.Equal((4, 1, 25m), (enLinea.GetProperty("solicitudes").GetInt32(), enLinea.GetProperty("concretadas").GetInt32(), Numero(enLinea, "tasa")));
        // Presenciales: S3 y S4, las dos con pedido: 100 %. En total, 3 de 6: 50 %.
        var presenciales = origen.GetProperty("presenciales");
        Assert.Equal((2, 2, 100m), (presenciales.GetProperty("solicitudes").GetInt32(), presenciales.GetProperty("concretadas").GetInt32(), Numero(presenciales, "tasa")));
        var total = origen.GetProperty("total");
        Assert.Equal((6, 3, 50m), (total.GetProperty("solicitudes").GetInt32(), total.GetProperty("concretadas").GetInt32(), Numero(total, "tasa")));
        // Cotizaciones respondidas en marzo: S1 y S2 aprobadas, S6 rechazada: 1 de 3 = 33,3 %.
        Assert.Equal((3, 1, 33.3m), (origen.GetProperty("respondidas").GetInt32(), origen.GetProperty("rechazadas").GetInt32(), Numero(origen, "porcentajeRechazo")));
    }

    [Fact]
    public async Task UnPeriodoSinMovimiento_DaCeroONulo_NuncaUnaDivisionPorCero()
    {
        var tablero = await TableroAsync("periodo=mes&anio=2021&mes=7");

        Assert.Equal(0, tablero.GetProperty("trabajos").GetProperty("total").GetInt32());
        Assert.Null(Numero(tablero.GetProperty("dinero"), "porcentajePagado"));
        Assert.Empty(tablero.GetProperty("categorias").EnumerateArray());
        Assert.Null(Numero(tablero.GetProperty("origen").GetProperty("total"), "tasa"));
        Assert.Null(Numero(tablero.GetProperty("origen"), "porcentajeRechazo"));
    }

    // ── Periodo y validacion ──

    [Fact]
    public async Task ElPeriodoYLaComparacion_SeInforman_ConSusFechas()
    {
        var tablero = await TableroAsync();

        var periodo = tablero.GetProperty("periodo");
        Assert.Equal(("mes", "2021-03-01", "2021-03-31", "marzo de 2021"),
            (periodo.GetProperty("tipo").GetString(), periodo.GetProperty("desde").GetString(), periodo.GetProperty("hasta").GetString(), periodo.GetProperty("etiqueta").GetString()));
        Assert.Equal("febrero de 2021", tablero.GetProperty("comparacion").GetProperty("etiqueta").GetString());
    }

    [Theory]
    [InlineData("periodo=trimestre", "periodo")]
    [InlineData("periodo=mes&mes=3", "mes")]
    [InlineData("periodo=mes&anio=2021", "mes")]
    [InlineData("periodo=semana&semana=2021-03-02", "semana")]
    [InlineData("periodo=anio&anio=1999", "anio")]
    public async Task UnFiltroInvalido_Responde400_ConElErrorPorCampo(string consulta, string campo)
    {
        var error = await TableroAsync(consulta, HttpStatusCode.BadRequest);

        Assert.True(error.GetProperty("errores").TryGetProperty(campo, out _));
    }

    [Fact]
    public async Task LasConsultas_SonAgregadasEnSql_SobreLasVistas()
    {
        // RNFP26: los pedidos y las solicitudes se suman en la base. Las vistas existen y se consultan por GROUP BY.
        await DatosAsync();
        var vistas = await api.ConsultarAsync(async db =>
            await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM sys.views WHERE name LIKE 'vw_indicadores_%' ORDER BY name").ToListAsync());

        Assert.Equal(["vw_indicadores_items", "vw_indicadores_pedidos", "vw_indicadores_solicitudes"], vistas);
    }
}
