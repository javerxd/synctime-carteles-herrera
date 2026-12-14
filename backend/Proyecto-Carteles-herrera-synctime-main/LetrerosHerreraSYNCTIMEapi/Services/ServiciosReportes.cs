using LetrerosHerreraSYNCTIMEapi.Negocio.Reportes;

namespace LetrerosHerreraSYNCTIMEapi.Services;

// Fase 13A (RFS10, E16, S24): arma lo que se exporta. Fase 20 (Fase 11): es el dashboard, con las MISMAS cifras que muestra (la
// misma consulta del tablero), en un DocumentoReporte que escriben los generadores de Excel y PDF.

public sealed class ServicioReportes(ServicioIndicadores indicadores)
{
    /// <param name="hoy">El dia en que se pidio, en Chile: el periodo relativo («este mes») no cambia si el archivo se genera despues.</param>
    public async Task<DocumentoReporte> ConstruirAsync(FiltroReporte filtro, DateOnly hoy, DateTimeOffset emitido, CancellationToken ct) =>
        DocumentoDelDashboard.Construir(await indicadores.TableroAsync(filtro.Tablero, hoy, ct), emitido);
}

/// <summary>
/// El dashboard como documento: un bloque por tabla, en el orden de la pantalla (trabajos, categorias, dinero, tendencia y origen),
/// y sus dos graficos (la tendencia del año y las ventas por categoria), con los nombres que la pantalla les da.
/// </summary>
public static class DocumentoDelDashboard
{
    public static DocumentoReporte Construir(RespuestaTablero t, DateTimeOffset emitido)
    {
        ArgumentNullException.ThrowIfNull(t);
        var filtros = new List<FiltroAplicado> { new("periodo", "Período", t.Periodo.Etiqueta) };
        if (t.Comparacion is { } comparacion)
            filtros.Add(new("comparacion", "Comparado con", comparacion.Etiqueta));

        var meses = t.Tendencia.Meses.Where(m => !m.Futuro).ToList();
        var tablas = new List<TablaReporte>
        {
            new("trabajos", "Trabajos del período",
                [new("estado", "Estado", TiposColumna.Texto), new("trabajos", "Trabajos", TiposColumna.Entero, Suma: true)],
                t.Trabajos.PorEstado.Select(e => new object?[] { EtiquetasDeEstado.Pedido(e.Estado), e.Cantidad }).ToList(),
                Principal: true,
                Nota: NotaTrabajos(t)),
            new("categorias", "Por categoría de servicio",
                [new("categoria", "Categoría", TiposColumna.Texto), new("trabajos", "Trabajos", TiposColumna.Entero, Suma: true),
                 new("monto", "Monto", TiposColumna.Pesos, Suma: true)],
                t.Categorias.Select(c => new object?[] { c.Nombre, c.Trabajos, c.Monto }).ToList()),
            new("dinero", "Dinero del período",
                [new("monto", "Monto del período", TiposColumna.Pesos), new("pagado", "Pagado", TiposColumna.Pesos),
                 new("porcentajePagado", "% pagado", TiposColumna.Porcentaje, TextoNulo: "Sin dato"), new("saldo", "Saldo por cobrar", TiposColumna.Pesos),
                 new("pedidosConSaldo", "Pedidos con saldo", TiposColumna.Entero),
                 // Con comparación, lo mismo que dice la pantalla («+X % frente a …»): el monto anterior y la variación, al final.
                 .. (t.Comparacion is { } c
                     ? new ColumnaReporte[] { new("montoAnterior", $"Monto de {c.Etiqueta}", TiposColumna.Pesos),
                                              new("variacionMonto", "Variación del monto", TiposColumna.Porcentaje, TextoNulo: "Sin base") }
                     : [])],
                [[t.Dinero.Monto, t.Dinero.Pagado, t.Dinero.PorcentajePagado, t.Dinero.Saldo, t.Dinero.PedidosConSaldo,
                  .. (t.Comparacion is null ? Array.Empty<object?>() : [t.Dinero.MontoAnterior ?? 0m, t.Dinero.VariacionMonto])]]),
            new("tendencia", $"Tendencia mensual de {t.Tendencia.Anio}",
                [new("mes", "Mes", TiposColumna.Texto),
                 .. t.Tendencia.Categorias.Select(c => new ColumnaReporte($"categoria{c.IdCategoria}", c.Nombre, TiposColumna.Pesos, Suma: true)),
                 new("total", "Total", TiposColumna.Pesos, Suma: true)],
                meses.Select(m => (object?[])[m.Etiqueta, .. m.Montos.Cast<object?>(), m.Total]).ToList(),
                Nota: "Las ventas de cada mes del año, por categoría; los meses que aún no llegan no se muestran."),
            new("origen", "Origen y conversión",
                [new("origen", "Origen", TiposColumna.Texto), new("solicitudes", "Solicitudes", TiposColumna.Entero),
                 new("concretadas", "Pasaron a pedido", TiposColumna.Entero), new("tasa", "Tasa de conversión", TiposColumna.Porcentaje, TextoNulo: "Sin dato")],
                [Fila("En línea", t.Origen.EnLinea), Fila("Presenciales", t.Origen.Presenciales), Fila("Total", t.Origen.Total)],
                Nota: Rechazo(t.Origen))
        };

        var graficos = new List<GraficoReporte>
        {
            new("tendencia", $"Ventas por mes de {t.Tendencia.Anio}", "barras", meses.Select(m => m.Etiqueta).ToList(),
                [new SerieGrafico("Ventas", meses.Select(m => m.Total).ToList())]),
            new("categorias", "Ventas por categoría de servicio", "barras-horizontales", t.Categorias.Select(c => c.Nombre).ToList(),
                [new SerieGrafico("Monto", t.Categorias.Select(c => c.Monto).ToList())])
        };

        return new DocumentoReporte(TiposReporte.Dashboard, "Dashboard", emitido, filtros, tablas, graficos, []);
    }

    private static object?[] Fila(string origen, ConversionOrigen c) => [origen, c.Solicitudes, c.Concretadas, c.Tasa];

    /// <summary>
    /// La nota de los trabajos y, si hay comparación, lo mismo que dice la pantalla: el total, el del período anterior y la
    /// variación (sin base, si el anterior no tuvo trabajos: nunca un porcentaje inventado).
    /// </summary>
    private static string NotaTrabajos(RespuestaTablero t)
    {
        const string Base = "Los pedidos concretados en el período (sin los anulados), por su estado actual.";
        if (t.Comparacion is not { } c) return Base;
        var anterior = t.Trabajos.Anterior ?? 0;
        var variacion = t.Trabajos.Variacion is { } v
            ? $"({(v > 0 ? "+" : "")}{FormatoReporte.Porcentaje(v)})"
            : "(sin base para la variación)";
        return $"{Base} Total: {t.Trabajos.Total}. En {c.Etiqueta}: {anterior} {variacion}.";
    }

    private static string Rechazo(OrigenTablero o) => o.Respondidas == 0
        ? "Ninguna cotización se respondió en el período."
        : $"Rechazadas: {o.Rechazadas} de {o.Respondidas} cotizaciones respondidas ({FormatoReporte.Porcentaje(o.PorcentajeRechazo ?? 0)}).";
}
