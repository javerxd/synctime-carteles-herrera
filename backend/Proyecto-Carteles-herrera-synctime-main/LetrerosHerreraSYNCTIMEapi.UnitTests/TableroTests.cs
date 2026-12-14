using LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 20 (revision de la profesora Morelia, Fase 4): las reglas puras del dashboard. Un solo periodo (semana, mes o año),
// elegido con listas, y una comparacion que solo mide lo comparable: si el periodo esta en curso, el anterior se corta en
// los mismos dias transcurridos.
public class TableroTests
{
    private static readonly DateOnly Hoy = new(2026, 12, 12);   // sabado

    private static FiltroTablero Filtro(params (string, string)[] parametros)
    {
        var (filtro, errores) = ReglasTablero.Validar(parametros.ToDictionary(p => p.Item1, p => (string?)p.Item2));
        Assert.Empty(errores);
        return filtro!;
    }

    private static Dictionary<string, string[]> Errores(params (string, string)[] parametros) =>
        ReglasTablero.Validar(parametros.ToDictionary(p => p.Item1, p => (string?)p.Item2)).Errores;

    // ── Periodo ──

    [Fact]
    public void SinParametros_EsElMesEnCurso()
    {
        var periodo = ReglasTablero.Resolver(Filtro(), Hoy);

        Assert.Equal(("mes", new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 31), "diciembre de 2026"), (periodo.Tipo, periodo.Desde, periodo.Hasta, periodo.Etiqueta));
    }

    [Fact]
    public void ElMesElegido_VaDelPrimeroAlUltimoDia()
    {
        var periodo = ReglasTablero.Resolver(Filtro(("periodo", "mes"), ("anio", "2024"), ("mes", "2")), Hoy);

        Assert.Equal(("mes", new DateOnly(2024, 2, 1), new DateOnly(2024, 2, 29), "febrero de 2024"), (periodo.Tipo, periodo.Desde, periodo.Hasta, periodo.Etiqueta));
    }

    [Fact]
    public void ElAnio_SinAnio_EsElAnioEnCurso_YConAnio_EsEseAnio()
    {
        var actual = ReglasTablero.Resolver(Filtro(("periodo", "anio")), Hoy);
        var elegido = ReglasTablero.Resolver(Filtro(("periodo", "anio"), ("anio", "2025")), Hoy);

        Assert.Equal((new DateOnly(2026, 1, 1), new DateOnly(2026, 12, 31), "2026"), (actual.Desde, actual.Hasta, actual.Etiqueta));
        Assert.Equal((new DateOnly(2025, 1, 1), new DateOnly(2025, 12, 31)), (elegido.Desde, elegido.Hasta));
    }

    [Fact]
    public void LaSemana_SinSemana_EsLaDeHoy_DeLunesADomingo()
    {
        var periodo = ReglasTablero.Resolver(Filtro(("periodo", "semana")), Hoy);

        Assert.Equal(("semana", new DateOnly(2026, 12, 7), new DateOnly(2026, 12, 13)), (periodo.Tipo, periodo.Desde, periodo.Hasta));
        Assert.Equal("la semana del 07-12-2026 al 13-12-2026", periodo.Etiqueta);
    }

    [Fact]
    public void LaSemanaElegida_EmpiezaEnSuLunes()
    {
        var periodo = ReglasTablero.Resolver(Filtro(("periodo", "semana"), ("semana", "2026-11-02")), Hoy);

        Assert.Equal((new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 8)), (periodo.Desde, periodo.Hasta));
    }

    // ── Comparacion ──

    [Fact]
    public void UnMesCerrado_SeCompara_ConElMesAnteriorCompleto()
    {
        var comparacion = ReglasTablero.Comparacion(ReglasTablero.Resolver(Filtro(("anio", "2026"), ("mes", "3")), Hoy), Hoy)!;

        Assert.Equal((new DateOnly(2026, 2, 1), new DateOnly(2026, 2, 28), "febrero de 2026"), (comparacion.Desde, comparacion.Hasta, comparacion.Etiqueta));
    }

    [Fact]
    public void ElMesEnCurso_SeCompara_ConLosMismosDiasDelMesAnterior()
    {
        // Hoy es 12 de diciembre: se compara con el 1 al 12 de noviembre, no con noviembre entero (que siempre ganaria).
        var comparacion = ReglasTablero.Comparacion(ReglasTablero.Resolver(Filtro(), Hoy), Hoy)!;

        Assert.Equal((new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 12)), (comparacion.Desde, comparacion.Hasta));
        Assert.Equal("del 01-11-2026 al 12-11-2026", comparacion.Etiqueta);
    }

    [Fact]
    public void ElAnioEnCurso_SeCompara_HastaElMismoDiaDelAnioPasado()
    {
        var comparacion = ReglasTablero.Comparacion(ReglasTablero.Resolver(Filtro(("periodo", "anio")), Hoy), Hoy)!;

        Assert.Equal((new DateOnly(2025, 1, 1), new DateOnly(2025, 12, 12)), (comparacion.Desde, comparacion.Hasta));
    }

    [Fact]
    public void LaSemanaEnCurso_SeCompara_ConLosMismosDiasDeLaSemanaAnterior()
    {
        var comparacion = ReglasTablero.Comparacion(ReglasTablero.Resolver(Filtro(("periodo", "semana")), Hoy), Hoy)!;

        Assert.Equal((new DateOnly(2026, 11, 30), new DateOnly(2026, 12, 5)), (comparacion.Desde, comparacion.Hasta));
    }

    [Fact]
    public void ElUltimoDiaDeMarzo_SeComparaConFebreroEntero_SinPasarse()
    {
        var hoy = new DateOnly(2026, 3, 31);
        var comparacion = ReglasTablero.Comparacion(ReglasTablero.Resolver(Filtro(), hoy), hoy)!;

        Assert.Equal((new DateOnly(2026, 2, 1), new DateOnly(2026, 2, 28)), (comparacion.Desde, comparacion.Hasta));
    }

    [Fact]
    public void UnPeriodoFuturo_NoTieneComparacion()
    {
        Assert.Null(ReglasTablero.Comparacion(ReglasTablero.Resolver(Filtro(("anio", "2027"), ("mes", "1")), Hoy), Hoy));
    }

    // ── Tendencia ──

    [Fact]
    public void LaTendencia_EsDelAnioDelPeriodo_YMarcaLosMesesQueNoHanLlegado()
    {
        var meses = ReglasTablero.MesesDeLaTendencia(ReglasTablero.Resolver(Filtro(("periodo", "semana"), ("semana", "2026-11-02")), Hoy), Hoy);

        Assert.Equal(12, meses.Count);
        Assert.Equal((1, "ene", false), (meses[0].Mes, meses[0].Etiqueta, meses[0].Futuro));
        Assert.Equal((12, "dic", false), (meses[11].Mes, meses[11].Etiqueta, meses[11].Futuro));
        Assert.All(ReglasTablero.MesesDeLaTendencia(ReglasTablero.Resolver(Filtro(("periodo", "anio"), ("anio", "2027")), Hoy), Hoy), m => Assert.True(m.Futuro));
        var noviembre = new DateOnly(2026, 11, 30);
        Assert.Equal(11, ReglasTablero.MesesDeLaTendencia(ReglasTablero.Resolver(Filtro(("periodo", "anio")), noviembre), noviembre).Count(m => !m.Futuro));
    }

    // ── Validacion ──

    [Theory]
    [InlineData("periodo", "trimestre")]
    [InlineData("anio", "2019")]
    [InlineData("anio", "dosmil")]
    [InlineData("mes", "13")]
    [InlineData("semana", "2026-11-03")]   // martes
    [InlineData("semana", "03-11-2026")]
    public void UnValorInvalido_SeRechaza_EnSuCampo(string campo, string valor)
    {
        var errores = campo == "mes" ? Errores(("anio", "2026"), (campo, valor)) : Errores((campo, valor));

        Assert.True(errores.ContainsKey(campo), $"Se esperaba un error en «{campo}».");
    }

    [Fact]
    public void ElMes_ExigeElAnio()
    {
        Assert.Equal(["El mes necesita el año."], Errores(("mes", "4"))["mes"]);
    }

    [Theory]
    [InlineData("2025-12-29", 2026)]   // del 29-12-2025 al 04-01-2026: su jueves es el 1 de enero
    [InlineData("2026-12-28", 2026)]   // del 28-12-2026 al 03-01-2027: su jueves es el 31 de diciembre
    [InlineData("2020-12-28", 2020)]   // la semana 53 de 2020
    [InlineData("2019-12-30", 2020)]
    public void LaTendenciaDeUnaSemana_EsLaDelAnioDeSuJueves(string lunes, int anio)
    {
        var hoy = new DateOnly(2026, 12, 12);
        var semana = ReglasTablero.Resolver(new FiltroTablero("semana", null, null, DateOnly.Parse(lunes, System.Globalization.CultureInfo.InvariantCulture)), hoy);

        Assert.Equal(anio, ReglasTablero.AnioDeLaTendencia(semana));
        Assert.Equal(new DateOnly(anio, 1, 1), ReglasTablero.MesesDeLaTendencia(semana, hoy)[0].Desde);
    }

    [Fact]
    public void ElAnioSinMes_NoCaeAlMesEnCurso()
    {
        Assert.Equal(["Indica el mes del año elegido."], Errores(("periodo", "mes"), ("anio", "2025"))["mes"]);
        Assert.Equal(["Indica el mes del año elegido."], Errores(("anio", "2025"))["mes"]);
    }

    [Fact]
    public void ElReporte_ComparaUnMesEnCursoConLosMismosDiasDelAnterior()
    {
        var hoy = new DateOnly(2026, 12, 12);
        var diciembre = ReglasTablero.Resolver(new FiltroTablero("mes", 2026, 12, null), hoy);

        var anterior = ReglasTablero.ComparacionDeReporte(diciembre, "anterior", hoy)!;
        Assert.Equal((new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 12)), (anterior.Desde, anterior.Hasta));
        Assert.Equal(ReglasTablero.Comparacion(diciembre, hoy), anterior);

        var cerrado = ReglasTablero.ComparacionDeReporte(ReglasTablero.Resolver(new FiltroTablero("mes", 2026, 10, null), hoy), "anterior", hoy)!;
        Assert.Equal((new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 30)), (cerrado.Desde, cerrado.Hasta));
        Assert.Equal(new DateOnly(2025, 12, 1), ReglasTablero.ComparacionDeReporte(diciembre, "anio_anterior", hoy)!.Desde);
        Assert.Null(ReglasTablero.ComparacionDeReporte(diciembre, "ninguno", hoy));
    }

    [Fact]
    public void LaSemana_SeIndicaConSuLunes()
    {
        Assert.Equal(["Indica la semana con la fecha de su lunes (aaaa-mm-dd)."], Errores(("periodo", "semana"), ("semana", "2026-11-04"))["semana"]);
    }
}
