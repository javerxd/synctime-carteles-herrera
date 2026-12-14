using LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 20 (Fase 11, Reportes): el dashboard y los reportes comparten un solo filtro de periodo: Mes (uno o varios meses del año,
// elegidos con casillas), Año o Rango. Varios meses sueltos (enero, marzo y mayo) no son un rango: solo cuentan esos meses.
public class ReportesFase20MesesTests
{
    private static readonly DateOnly Hoy = new(2026, 12, 12);

    private static Dictionary<string, string?> Consulta(params (string, string)[] parametros) =>
        parametros.ToDictionary(p => p.Item1, p => (string?)p.Item2);

    private static FiltroIndicadores Reporte(params (string, string)[] parametros)
    {
        var (filtro, errores) = ReglasIndicadores.Validar(Consulta(parametros));
        Assert.Empty(errores);
        return filtro!;
    }

    private static FiltroTablero Tablero(params (string, string)[] parametros)
    {
        var (filtro, errores) = ReglasTablero.Validar(Consulta(parametros));
        Assert.Empty(errores);
        return filtro!;
    }

    // ── Reportes ──

    [Fact]
    public void VariosMeses_SonSoloEsosMeses_DelAnioElegido()
    {
        var periodo = ReglasIndicadores.ResolverPeriodo(Reporte(("anio", "2026"), ("meses", "5,1,3")), Hoy);

        Assert.Equal("meses", periodo.Tipo);
        Assert.Equal(new DateOnly(2026, 1, 1), periodo.Desde);
        Assert.Equal(new DateOnly(2026, 5, 31), periodo.Hasta);
        Assert.Equal([1, 3, 5], periodo.Meses!);
        Assert.Equal("enero, marzo y mayo de 2026", periodo.Etiqueta);
        Assert.True(periodo.Incluye(new DateOnly(2026, 3, 15)));
        Assert.False(periodo.Incluye(new DateOnly(2026, 2, 15)));
    }

    [Fact]
    public void UnSoloMesEnLasCasillas_EsEseMes()
    {
        var periodo = ReglasIndicadores.ResolverPeriodo(Reporte(("anio", "2026"), ("meses", "4")), Hoy);

        Assert.Equal("mes", periodo.Tipo);
        Assert.Equal("abril de 2026", periodo.Etiqueta);
        Assert.Null(periodo.Meses);
    }

    [Theory]
    [InlineData("13")]
    [InlineData("0")]
    [InlineData("1,x")]
    [InlineData("1,1")]
    public void LosMesesInvalidos_SeRechazan(string meses)
    {
        var (_, errores) = ReglasIndicadores.Validar(Consulta(("anio", "2026"), ("meses", meses)));
        Assert.Contains("meses", errores.Keys);
    }

    [Fact]
    public void LosMeses_ExigenElAnio_YNoVanConMes()
    {
        Assert.Contains("meses", ReglasIndicadores.Validar(Consulta(("meses", "1,2"))).Errores.Keys);
        Assert.Contains("meses", ReglasIndicadores.Validar(Consulta(("anio", "2026"), ("mes", "1"), ("meses", "1,2"))).Errores.Keys);
    }

    [Fact]
    public void VariosMeses_SeComparanConLosMismosMesesDelAnioAnterior()
    {
        var periodo = ReglasIndicadores.ResolverPeriodo(Reporte(("anio", "2026"), ("meses", "1,3")), Hoy);

        foreach (var comparar in new[] { "anterior", "anio_anterior" })
        {
            var anterior = ReglasTablero.ComparacionDeReporte(periodo, comparar, Hoy)!;
            Assert.Equal([1, 3], anterior.Meses!);
            Assert.Equal(2025, anterior.Desde.Year);
        }
    }

    [Fact]
    public void LosTramosDeVariosMeses_SonSoloLosMesesElegidos()
    {
        var periodo = ReglasIndicadores.ResolverPeriodo(Reporte(("anio", "2026"), ("meses", "1,3,5")), Hoy);

        var tramos = ReglasIndicadores.Tramos(periodo, ReglasIndicadores.Granularidad(periodo));

        Assert.Equal(["ene", "mar", "may"], tramos.Select(t => t.Etiqueta));
    }

    // ── Dashboard ──

    [Fact]
    public void ElDashboard_AceptaVariosMeses()
    {
        var periodo = ReglasTablero.Resolver(Tablero(("periodo", "mes"), ("anio", "2026"), ("meses", "2,4")), Hoy);

        Assert.Equal([2, 4], periodo.Meses!);
        Assert.Equal("febrero y abril de 2026", periodo.Etiqueta);
    }

    [Fact]
    public void ElDashboard_AceptaUnRango()
    {
        var periodo = ReglasTablero.Resolver(Tablero(("periodo", "rango"), ("desde", "2026-03-10"), ("hasta", "2026-04-20")), Hoy);

        Assert.Equal("rango", periodo.Tipo);
        Assert.Equal(new DateOnly(2026, 3, 10), periodo.Desde);
        Assert.Equal(new DateOnly(2026, 4, 20), periodo.Hasta);
    }

    [Fact]
    public void ElRangoDelDashboard_ExigeDesdeYHasta_EnOrden()
    {
        Assert.NotEmpty(ReglasTablero.Validar(Consulta(("periodo", "rango"), ("desde", "2026-03-10"))).Errores);
        Assert.NotEmpty(ReglasTablero.Validar(Consulta(("periodo", "rango"), ("desde", "2026-04-10"), ("hasta", "2026-03-01"))).Errores);
    }

    [Fact]
    public void LaTendencia_DeVariosMeses_EsDeSuAnio()
    {
        var periodo = ReglasTablero.Resolver(Tablero(("periodo", "mes"), ("anio", "2025"), ("meses", "6,7")), Hoy);
        Assert.Equal(2025, ReglasTablero.AnioDeLaTendencia(periodo));
    }

    // Revisión ECC: con el último mes en curso, se compara solo lo transcurrido (como un mes o un año en curso).
    [Fact]
    public void VariosMeses_ConElUltimoEnCurso_SeComparaSoloLoTranscurrido()
    {
        var hoy = new DateOnly(2026, 12, 13);
        var periodo = ReglasIndicadores.ResolverPeriodo(Reporte(("anio", "2026"), ("meses", "11,12")), hoy);
        var anterior = ReglasTablero.Comparacion(periodo, hoy)!;
        Assert.Equal(new DateOnly(2025, 11, 1), anterior.Desde);
        Assert.Equal(new DateOnly(2025, 12, 13), anterior.Hasta);
        Assert.Equal([11, 12], anterior.Meses!);
        Assert.Equal(anterior, ReglasTablero.ComparacionDeReporte(periodo, "anterior", hoy));
    }
}
