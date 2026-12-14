using LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;
using LetrerosHerreraSYNCTIMEapi.Negocio.Reportes;
using LetrerosHerreraSYNCTIMEapi.Services;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 20 (Fase 11): el Excel y el PDF del dashboard llevan exactamente lo que el dashboard muestra, bloque por bloque y con las
// mismas cifras: los trabajos por estado, las categorias, el dinero, la tendencia del año y el origen de las solicitudes.
public class DocumentoDelDashboardTests
{
    private static readonly DateTimeOffset Emitido = new(2026, 11, 20, 14, 35, 0, TimeSpan.FromHours(-3));

    private static RespuestaTablero Tablero(Periodo? comparacion = null) => new(
        new Periodo("mes", new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 30), "noviembre de 2026"),
        comparacion,
        new TrabajosTablero(7, 5, 40m, [new("aceptado", 1), new("en_proceso", 2), new("terminado", 1), new("entregado", 3)]),
        [new CategoriaTablero(1, "Letreros", 4, 300_000m), new CategoriaTablero(2, "Rotulación", 3, 150_000m)],
        new DineroTablero(450_000m, 270_000m, 60m, 180_000m, 2, 300_000m, 50m),
        new TendenciaTablero(2026, [new CategoriaTendencia(1, "Letreros"), new CategoriaTendencia(2, "Rotulación")],
        [
            new MesTablero(10, "Octubre", 300_000m, [200_000m, 100_000m], false),
            new MesTablero(11, "Noviembre", 450_000m, [300_000m, 150_000m], false),
            new MesTablero(12, "Diciembre", 0m, [0m, 0m], true)
        ]),
        new OrigenTablero(new ConversionOrigen(6, 3, 50m), new ConversionOrigen(4, 4, 100m), new ConversionOrigen(10, 7, 70m), 5, 1, 20m));

    private static TablaReporte Tabla(DocumentoReporte documento, string clave) => documento.Tablas.Single(t => t.Clave == clave);

    [Fact]
    public void ElDocumento_EsElDelDashboard_ConElPeriodoYLaComparacion()
    {
        var anterior = new Periodo("mes", new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31), "octubre de 2026");

        var documento = DocumentoDelDashboard.Construir(Tablero(anterior), Emitido);

        Assert.Equal(TiposReporte.Dashboard, documento.Reporte);
        Assert.Equal("Dashboard", documento.Titulo);
        Assert.Equal(Emitido, documento.EmitidoEn);
        Assert.Equal([new FiltroAplicado("periodo", "Período", "noviembre de 2026"), new FiltroAplicado("comparacion", "Comparado con", "octubre de 2026")],
            documento.Filtros);
    }

    [Fact]
    public void SinComparacion_NoSeInventaUna()
    {
        var documento = DocumentoDelDashboard.Construir(Tablero(), Emitido);

        Assert.Equal(["periodo"], documento.Filtros.Select(f => f.Clave));
        Assert.Equal(5, Tabla(documento, "dinero").Columnas.Count);
        Assert.DoesNotContain("frente", Tabla(documento, "trabajos").Nota);
    }

    [Fact]
    public void ConComparacion_LlevaLasMismasCifrasQueLaPantalla_ElPeriodoAnteriorYLaVariacion()
    {
        var anterior = new Periodo("mes", new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31), "octubre de 2026");

        var documento = DocumentoDelDashboard.Construir(Tablero(anterior), Emitido);

        // Trabajos: 7 frente a 5 (+40 %), como «+40 % frente a octubre de 2026» en la pantalla.
        Assert.Contains("Total: 7. En octubre de 2026: 5 (+40,0 %).", Tabla(documento, "trabajos").Nota);
        // Dinero: el monto anterior y la variación, al final de la fila (las primeras columnas no cambian).
        var dinero = Tabla(documento, "dinero");
        Assert.Equal(["Monto del período", "Pagado", "% pagado", "Saldo por cobrar", "Pedidos con saldo", "Monto de octubre de 2026", "Variación del monto"],
            dinero.Columnas.Select(c => c.Titulo));
        Assert.Equal(TiposColumna.Porcentaje, dinero.Columnas[6].Tipo);
        Assert.Equal("Sin base", dinero.Columnas[6].TextoNulo);
        Assert.Equal<object?>([450_000m, 270_000m, 60m, 180_000m, 2, 300_000m, 50m], Assert.Single(dinero.Filas));
    }

    [Fact]
    public void ConComparacion_SinBase_NoInventaUnaVariacion()
    {
        var anterior = new Periodo("mes", new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31), "octubre de 2026");
        var sinBase = Tablero(anterior) with
        {
            Trabajos = Tablero().Trabajos with { Anterior = 0, Variacion = null },
            Dinero = Tablero().Dinero with { MontoAnterior = 0m, VariacionMonto = null }
        };

        var documento = DocumentoDelDashboard.Construir(sinBase, Emitido);

        Assert.Contains("En octubre de 2026: 0 (sin base para la variación).", Tabla(documento, "trabajos").Nota);
        Assert.Equal<object?>([450_000m, 270_000m, 60m, 180_000m, 2, 0m, null], Assert.Single(Tabla(documento, "dinero").Filas));
    }

    [Fact]
    public void LosBloquesVanEnElOrdenDelDashboard()
    {
        var documento = DocumentoDelDashboard.Construir(Tablero(), Emitido);

        Assert.Equal(["trabajos", "categorias", "dinero", "tendencia", "origen"], documento.Tablas.Select(t => t.Clave));
        Assert.Equal(["Trabajos del período", "Por categoría de servicio", "Dinero del período", "Tendencia mensual de 2026", "Origen y conversión"],
            documento.Tablas.Select(t => t.Titulo));
    }

    [Fact]
    public void Trabajos_UnaFilaPorEstado_ConSusNombres_YElTotalEsElDelDashboard()
    {
        var trabajos = Tabla(DocumentoDelDashboard.Construir(Tablero(), Emitido), "trabajos");

        Assert.Equal(["Aceptado", "En proceso", "Terminado", "Entregado"], trabajos.Filas.Select(f => f[0]));
        Assert.Equal(7m, trabajos.Totales[1]);
    }

    [Fact]
    public void Categorias_SusMontosSumanElMontoDelPeriodo()
    {
        var documento = DocumentoDelDashboard.Construir(Tablero(), Emitido);
        var categorias = Tabla(documento, "categorias");

        Assert.Equal(["Letreros", "Rotulación"], categorias.Filas.Select(f => f[0]));
        Assert.Equal([null, 7m, 450_000m], categorias.Totales);
    }

    [Fact]
    public void Dinero_Monto_Pagado_Saldo_YLosPedidosQueLoForman()
    {
        var dinero = Tabla(DocumentoDelDashboard.Construir(Tablero(), Emitido), "dinero");

        Assert.Equal(["Monto del período", "Pagado", "% pagado", "Saldo por cobrar", "Pedidos con saldo"], dinero.Columnas.Select(c => c.Titulo));
        Assert.Equal([TiposColumna.Pesos, TiposColumna.Pesos, TiposColumna.Porcentaje, TiposColumna.Pesos, TiposColumna.Entero], dinero.Columnas.Select(c => c.Tipo));
        Assert.Equal<object?>([450_000m, 270_000m, 60m, 180_000m, 2], Assert.Single(dinero.Filas));
    }

    [Fact]
    public void Tendencia_UnaColumnaPorCategoria_YElTotal_SinLosMesesQueAunNoLlegan()
    {
        var tendencia = Tabla(DocumentoDelDashboard.Construir(Tablero(), Emitido), "tendencia");

        Assert.Equal(["Mes", "Letreros", "Rotulación", "Total"], tendencia.Columnas.Select(c => c.Titulo));
        Assert.Equal<object?>(["Octubre", 200_000m, 100_000m, 300_000m], tendencia.Filas[0]);
        Assert.Equal(2, tendencia.Filas.Count);   // diciembre todavia no llega
        Assert.Equal([null, 500_000m, 250_000m, 750_000m], tendencia.Totales);
    }

    [Fact]
    public void Origen_EnLineaPresencialesYTotal_ConLaTasa_YElRechazoEnUnaNota()
    {
        var origen = Tabla(DocumentoDelDashboard.Construir(Tablero(), Emitido), "origen");

        Assert.Equal(["Origen", "Solicitudes", "Pasaron a pedido", "Tasa de conversión"], origen.Columnas.Select(c => c.Titulo));
        Assert.Equal<object?>(["En línea", 6, 3, 50m], origen.Filas[0]);
        Assert.Equal<object?>(["Presenciales", 4, 4, 100m], origen.Filas[1]);
        Assert.Equal<object?>(["Total", 10, 7, 70m], origen.Filas[2]);
        Assert.Contains("1 de 5", origen.Nota);
        Assert.Contains("20,0 %", origen.Nota);
    }

    [Fact]
    public void LosGraficos_SonLaTendenciaYLasCategorias_ConLasMismasCifras()
    {
        var documento = DocumentoDelDashboard.Construir(Tablero(), Emitido);

        var tendencia = documento.Graficos.Single(g => g.Clave == "tendencia");
        Assert.Equal(["Octubre", "Noviembre"], tendencia.Etiquetas);
        Assert.Equal([300_000m, 450_000m], tendencia.Series.Single().Valores);

        var categorias = documento.Graficos.Single(g => g.Clave == "categorias");
        Assert.Equal("barras-horizontales", categorias.Forma);
        Assert.Equal(["Letreros", "Rotulación"], categorias.Etiquetas);
        Assert.Equal([300_000m, 150_000m], categorias.Series.Single().Valores);
    }

    [Fact]
    public void UnPeriodoSinMovimiento_SigueSiendoUnDocumento_ConSusTablasVacias()
    {
        var vacio = Tablero() with
        {
            Trabajos = new TrabajosTablero(0, null, null, [new("aceptado", 0), new("en_proceso", 0), new("terminado", 0), new("entregado", 0)]),
            Categorias = [],
            Dinero = new DineroTablero(0, 0, null, 0, 0, null, null)
        };

        var documento = DocumentoDelDashboard.Construir(vacio, Emitido);

        Assert.Empty(Tabla(documento, "categorias").Filas);
        Assert.Equal<object?>([0m, 0m, null, 0m, 0], Assert.Single(Tabla(documento, "dinero").Filas));
        Assert.Equal("Sin dato", Tabla(documento, "dinero").Columnas[2].TextoNulo);
    }
}
