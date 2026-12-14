using LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;
using LetrerosHerreraSYNCTIMEapi.Negocio.Reportes;
using LetrerosHerreraSYNCTIMEapi.Security;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 13A (RFS10, RNFP18, E16, E20, S24): reglas puras de las exportaciones. Fase 20 (Fase 11): lo unico que se exporta es el
// dashboard, en Excel y PDF. Sin base de datos ni HTTP. Los archivos reales (Excel, PDF) se abren en ArchivosDeReportesTests.
public class ReportesTests
{
    private static Dictionary<string, string?> Consulta(params (string Clave, string? Valor)[] pares) =>
        pares.ToDictionary(p => p.Clave, p => p.Valor, StringComparer.Ordinal);

    // ── Filtros: los mismos del dashboard (fase 20, Fase 11) ──

    [Fact]
    public void SinFiltros_EsElMesEnCurso_ComoEnElDashboard()
    {
        var (filtro, errores) = ReglasReportes.Validar(TiposReporte.Dashboard, Consulta());

        Assert.Empty(errores);
        Assert.NotNull(filtro);
        Assert.Equal("mes", filtro.Tablero.Periodo);
        Assert.Empty(filtro.Canonico);
    }

    [Theory]
    [InlineData("mes", "5", null, null, "mes")]                                   // mes sin año
    [InlineData("anio", "2019", null, null, "anio")]                              // año por debajo del rango
    [InlineData("anio", "2101", null, null, "anio")]                              // año por encima del rango
    [InlineData("mes", "13", "anio", "2026", "mes")]                              // mes fuera de 1 a 12
    [InlineData("semana", "2026-11-18", null, null, "semana")]                    // la semana se indica por su lunes
    [InlineData("periodo", "decada", null, null, "periodo")]
    [InlineData("anio", "2026", "periodo", "mes", "mes")]                         // un año sin mes no cae en silencio al mes en curso
    public void UnFiltroInvalido_SeRechazaConElErrorPorCampo(string campo, string valor, string? campo2, string? valor2, string campoConError)
    {
        var pares = new List<(string, string?)> { (campo, valor) };
        if (campo2 is not null)
            pares.Add((campo2, valor2));

        var (filtro, errores) = ReglasReportes.Validar(TiposReporte.Dashboard, Consulta([.. pares]));

        Assert.Null(filtro);
        Assert.True(errores.ContainsKey(campoConError), $"Se esperaba un error en «{campoConError}»; hubo: {string.Join(", ", errores.Keys)}");
        Assert.All(errores.Values, mensajes => Assert.All(mensajes, m => Assert.False(string.IsNullOrWhiteSpace(m))));
    }

    [Theory]
    [InlineData("estadoPago", "por_cobrar")]         // los filtros de los reportes que ya no existen
    [InlineData("cliente", "7")]
    [InlineData("comparar", "ninguno")]
    [InlineData("estadoPedidoo", "entregado")]       // ni uno mal escrito
    public void UnFiltroQueElDashboardNoTiene_NoSeIgnoraEnSilencio(string campo, string valor)
    {
        var (filtro, errores) = ReglasReportes.Validar(TiposReporte.Dashboard, Consulta((campo, valor)));

        Assert.Null(filtro);
        Assert.Contains(campo, errores.Keys);
    }

    [Fact]
    public void LosPeriodosDelDashboard_SeAceptan()
    {
        Assert.Equal("semana", ReglasReportes.Validar(TiposReporte.Dashboard, Consulta(("periodo", "semana"), ("semana", "2026-11-16"))).Filtro!.Tablero.Periodo);
        Assert.Equal("anio", ReglasReportes.Validar(TiposReporte.Dashboard, Consulta(("periodo", "anio"), ("anio", "2025"))).Filtro!.Tablero.Periodo);
        Assert.Equal(3, ReglasReportes.Validar(TiposReporte.Dashboard, Consulta(("anio", "2026"), ("mes", "3"))).Filtro!.Tablero.Mes);
    }

    [Fact]
    public void ElFiltroGuardado_EsElValorNormalizado_SinEspaciosYEnOrdenFijo()
    {
        var (filtro, errores) = ReglasReportes.Validar(TiposReporte.Dashboard,
            Consulta(("mes", " 0011 "), ("anio", "002026"), ("periodo", "mes"), ("semana", "")));

        // Los vacios cuentan como ausentes; el orden no depende del orden en que llegaron.
        Assert.Empty(errores);
        Assert.Equal(["periodo", "anio", "mes"], filtro!.Canonico.Keys);
        Assert.Equal("2026", filtro.Canonico["anio"]);
        Assert.Equal("11", filtro.Canonico["mes"]);
    }

    [Fact]
    public void ElFiltroGuardado_AlValidarseDeNuevo_DaElMismoFiltro()
    {
        var (primero, _) = ReglasReportes.Validar(TiposReporte.Dashboard, Consulta(("periodo", "semana"), ("semana", "2026-11-16")));
        var (segundo, errores) = ReglasReportes.Validar(TiposReporte.Dashboard, primero!.Canonico.ToDictionary(p => p.Key, p => (string?)p.Value));

        Assert.Empty(errores);
        Assert.Equal(primero.Canonico, segundo!.Canonico);
        Assert.Equal(primero.Tablero, segundo.Tablero);
    }

    [Theory]
    [InlineData("operativo")]                         // fase 20, Fase 11: los tres reportes se eliminaron
    [InlineData("gerencial")]
    [InlineData("parametrizable")]
    [InlineData("secreto")]
    public void UnReporteQueNoExiste_NoTieneFiltros(string reporte)
    {
        var (filtro, errores) = ReglasReportes.Validar(reporte, Consulta());

        Assert.Null(filtro);
        Assert.Contains("reporte", errores.Keys);
    }

    // ── Quien exporta: como el dashboard, solo la gestion ──

    [Theory]
    [InlineData("dashboard", Roles.Dueno, true)]
    [InlineData("dashboard", Roles.Administrador, true)]
    [InlineData("dashboard", Roles.Operario, false)]
    [InlineData("dashboard", Roles.Cliente, false)]
    [InlineData("dashboard", null, false)]
    [InlineData("operativo", Roles.Dueno, false)]
    [InlineData("gerencial", Roles.Dueno, false)]
    [InlineData("parametrizable", Roles.Dueno, false)]
    public void ElDashboard_LoExportaSoloLaGestion(string reporte, string? rol, bool esperado) =>
        Assert.Equal(esperado, TiposReporte.PuedeVer(reporte, rol));

    // ── Formatos y nombres ──

    [Theory]
    [InlineData("xlsx", "dashboard-2026-11-20.xlsx")]
    [InlineData("pdf", "dashboard-2026-11-20.pdf")]
    public void ElNombreDelArchivo_EsElDashboardYLaFecha_SinDatosPersonales(string formato, string esperado) =>
        Assert.Equal(esperado, ReglasReportes.NombreArchivo(TiposReporte.Dashboard, formato, new DateOnly(2026, 11, 20)));

    // Pendiente de la Fase 11: el nombre lleva tambien el periodo elegido, para distinguir dos archivos bajados el mismo dia.
    [Theory]
    [InlineData("mes", "dashboard-2026-10-emitido-2026-11-20.pdf")]
    [InlineData("anio", "dashboard-2025-emitido-2026-11-20.pdf")]
    [InlineData("semana", "dashboard-semana-2026-11-16-emitido-2026-11-20.pdf")]
    public void ElNombreDelArchivo_LlevaElPeriodo(string tipo, string esperado)
    {
        var filtro = tipo switch
        {
            "mes" => new FiltroTablero("mes", 2026, 10, null),
            "anio" => new FiltroTablero("anio", 2025, null, null),
            _ => new FiltroTablero("semana", null, null, new DateOnly(2026, 11, 16))
        };
        var periodo = ReglasTablero.Resolver(filtro, new DateOnly(2026, 11, 20));
        Assert.Equal(esperado, ReglasReportes.NombreArchivo(TiposReporte.Dashboard, "pdf", new DateOnly(2026, 11, 20), periodo));
    }

    [Fact]
    public void SoloHayExcelYPdf_ElCsvYaNoSeOfrece()
    {
        Assert.Equal(["xlsx", "pdf"], FormatosReporte.Todos);
        Assert.Equal("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", FormatosReporte.TipoMime("xlsx"));
        Assert.Equal("application/pdf", FormatosReporte.TipoMime("pdf"));
        Assert.False(FormatosReporte.Existe("csv"));
        Assert.False(FormatosReporte.Existe("docx"));
        Assert.False(FormatosReporte.Existe("../xlsx"));
        Assert.False(FormatosReporte.Existe(null));
    }

    // ── Totales de una tabla ──

    private static TablaReporte TablaDePedidos(params object?[][] filas) => new("pedidos", "Pedidos",
        [
            new ColumnaReporte("estado", "Estado", TiposColumna.Texto),
            new ColumnaReporte("monto", "Monto", TiposColumna.Pesos, Suma: true),
            new ColumnaReporte("saldo", "Saldo", TiposColumna.Pesos, Suma: true)
        ], filas, Principal: true, Exclusion: new ExclusionDeTotales(0, "Anulado"));

    [Fact]
    public void LosTotales_SumanLasColumnasMarcadas_YDejanFueraLosAnulados()
    {
        var tabla = TablaDePedidos(["Entregado", 100_000, 0], ["Anulado", 50_000, 50_000], ["En proceso", 60_000, 40_000]);

        Assert.Equal([null, 160_000m, 40_000m], tabla.Totales);
    }

    [Fact]
    public void UnaTablaSinFilas_TieneTotalesEnCero_NoNulos()
    {
        Assert.Equal([null, 0m, 0m], TablaDePedidos().Totales);
    }

    [Fact]
    public void UnaCeldaVacia_NoSuma()
    {
        var tabla = TablaDePedidos(["Entregado", 100_000, null], ["En proceso", null, 40_000]);

        Assert.Equal([null, 100_000m, 40_000m], tabla.Totales);
    }

    // ── Formato de lo que se muestra ──

    [Fact]
    public void Fechas_DiaMesAnio()
    {
        Assert.Equal("20-11-2026", FormatoReporte.Fecha(new DateOnly(2026, 11, 20)));
        Assert.Equal("20-11-2026 14:35", FormatoReporte.FechaHora(new DateTime(2026, 11, 20, 14, 35, 59)));
    }

    [Theory]
    [InlineData(0, "$0")]
    [InlineData(999, "$999")]
    [InlineData(1_000, "$1.000")]
    [InlineData(1_234_567, "$1.234.567")]
    [InlineData(-5_000, "-$5.000")]
    public void Pesos_ConPuntoComoSeparadorDeMiles(int monto, string esperado) =>
        Assert.Equal(esperado, FormatoReporte.Pesos(monto));

    [Fact]
    public void Porcentaje_ConUnDecimalYComa() =>
        Assert.Equal("25,5 %", FormatoReporte.Porcentaje(25.5m));
}
