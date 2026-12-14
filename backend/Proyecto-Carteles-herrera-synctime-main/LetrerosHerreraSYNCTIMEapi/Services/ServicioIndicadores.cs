using LetrerosHerreraSYNCTIMEapi.Datos.Indicadores;
using LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;

namespace LetrerosHerreraSYNCTIMEapi.Services;

// Fase 20 (revision de la profesora Morelia, Fase 4): el dashboard con storytelling. Una sola respuesta, de lo general a lo particular,
// con todos los bloques calculados sobre los MISMOS pedidos: los no anulados con fecha de pedido en el periodo. Asi el desglose por
// estado suma el total de trabajos, las categorias suman el monto del bloque «Dinero» y la tendencia del mes coincide con las categorias.
// Reemplaza a las seis rutas del dashboard de la fase 12B (resumen, evolucion, cobranza, embudo, demanda y por cobrar).

public sealed record EstadoTrabajos(string Estado, int Cantidad);

/// <summary>Bloque 1: los pedidos concretados en el periodo y su desglose por estado (la suma es el total).</summary>
public sealed record TrabajosTablero(int Total, int? Anterior, decimal? Variacion, IReadOnlyList<EstadoTrabajos> PorEstado);

/// <summary>Bloque 2: cuantos trabajos y cuanto vendio cada categoria (los montos suman el monto del periodo).</summary>
public sealed record CategoriaTablero(int IdCategoria, string Nombre, int Trabajos, decimal Monto);

/// <summary>Bloque 3: el monto de los pedidos del periodo, lo pagado (con su porcentaje) y el saldo, con los pedidos que lo forman.</summary>
public sealed record DineroTablero(decimal Monto, decimal Pagado, decimal? PorcentajePagado, decimal Saldo, int PedidosConSaldo, decimal? MontoAnterior, decimal? VariacionMonto);

public sealed record CategoriaTendencia(int IdCategoria, string Nombre);

/// <summary>Un mes de la tendencia: los montos van en el orden de `Categorias` de la tendencia.</summary>
public sealed record MesTablero(int Mes, string Etiqueta, decimal Total, IReadOnlyList<decimal> Montos, bool Futuro);

/// <summary>Bloque 4: las ventas de cada mes del año del periodo, por categoria.</summary>
public sealed record TendenciaTablero(int Anio, IReadOnlyList<CategoriaTendencia> Categorias, IReadOnlyList<MesTablero> Meses);

public sealed record ConversionOrigen(int Solicitudes, int Concretadas, decimal? Tasa);

/// <summary>Bloque 5: solicitudes en linea y presenciales del periodo, cuantas pasaron a pedido y el rechazo de las cotizaciones respondidas.</summary>
public sealed record OrigenTablero(ConversionOrigen EnLinea, ConversionOrigen Presenciales, ConversionOrigen Total, int Respondidas, int Rechazadas, decimal? PorcentajeRechazo);

public sealed record RespuestaTablero(
    Periodo Periodo, Periodo? Comparacion, TrabajosTablero Trabajos, IReadOnlyList<CategoriaTablero> Categorias, DineroTablero Dinero,
    TendenciaTablero Tendencia, OrigenTablero Origen);

public sealed class ServicioIndicadores(ConsultasIndicadores consultas, TimeProvider reloj)
{
    public Task<RespuestaTablero> TableroAsync(FiltroTablero f, CancellationToken ct) => TableroAsync(f, TiempoChile.Hoy(reloj), ct);

    /// <param name="hoy">El dia, en Chile, que define el periodo relativo («este mes»): la exportacion usa el dia en que se pidio.</param>
    public async Task<RespuestaTablero> TableroAsync(FiltroTablero f, DateOnly hoy, CancellationToken ct)
    {
        var periodo = ReglasTablero.Resolver(f, hoy);
        var comparacion = ReglasTablero.Comparacion(periodo, hoy);

        // 1. Trabajos
        var porEstado = await consultas.TrabajosPorEstadoAsync(periodo, ct);
        var desglose = ReglasIndicadores.EstadosPedido.Select(e => new EstadoTrabajos(e, porEstado.GetValueOrDefault(e))).ToList();
        var total = desglose.Sum(e => e.Cantidad);
        int? totalAnterior = comparacion is null ? null : (await consultas.TrabajosPorEstadoAsync(comparacion, ct)).Values.Sum();
        var trabajos = new TrabajosTablero(total, totalAnterior, ReglasIndicadores.VariacionPorcentual(total, totalAnterior), desglose);

        // 3. Dinero (antes que las categorias: ellas reparten este monto)
        var (monto, saldo, conSaldo) = await consultas.DineroAsync(periodo, ct);
        decimal? montoAnterior = comparacion is null ? null : (await consultas.DineroAsync(comparacion, ct)).Monto;
        var pagado = monto - saldo;
        var dinero = new DineroTablero(monto, pagado, monto == 0 ? null : Math.Round(pagado / monto * 100, 1, MidpointRounding.AwayFromZero),
            saldo, conSaldo, montoAnterior, ReglasIndicadores.VariacionPorcentual(monto, montoAnterior));

        // 2 y 4. Categorias y tendencia: las mismas ventas por mes y categoria, cada mes redondeado al peso conservando su total.
        var meses = ReglasTablero.MesesDeLaTendencia(periodo, hoy);
        var anio = new Periodo("anio", meses[0].Desde, meses[^1].Hasta, meses[0].Desde.Year.ToString(System.Globalization.CultureInfo.InvariantCulture));
        var ventasAnio = Redondeadas(await consultas.VentasPorMesYCategoriaAsync(anio, ct));
        // Un mes o un año son meses completos de la tendencia: se toman de ella (asi coinciden al peso). Una semana se consulta aparte.
        // Fase 20 (Fase 11): un rango propio tambien se consulta aparte; varios meses se toman de la tendencia, solo esos meses.
        var ventasPeriodo = periodo.Tipo is "semana" or "rango"
            ? Redondeadas(await consultas.VentasPorMesYCategoriaAsync(periodo, ct))
            : ventasAnio.Where(v => periodo.Meses?.Contains(v.Mes) ?? (v.Mes >= periodo.Desde.Month && v.Mes <= periodo.Hasta.Month)).ToList();

        var ids = ventasAnio.Select(v => v.IdCategoria).Concat(ventasPeriodo.Select(v => v.IdCategoria)).Distinct().ToList();
        var nombres = await consultas.NombresDeCategoriasAsync(ids, ct);
        string Nombre(int id) => nombres.GetValueOrDefault(id, $"Categoría N.º {id}");
        var cultura = System.Globalization.CultureInfo.GetCultureInfo("es-CL");

        // Las ventas por categoria suman el monto del bloque «Dinero» porque todo pedido viene de una solicitud con al menos un letrero
        // (validado al crearla, tambien el pedido directo) y cada letrero tiene cantidad > 0 (ck_sol_detalles_cantidad). Lo prueba
        // ReportesFase13aTests.LasVentasYElSaldoPorCobrar_SonLosMismosQueLosDelDashboard.
        var categorias = ventasPeriodo.GroupBy(v => v.IdCategoria)
            .Select(g => new CategoriaTablero(g.Key, Nombre(g.Key), g.Sum(v => v.Trabajos), g.Sum(v => v.Monto)))
            .OrderByDescending(c => c.Monto).ThenBy(c => c.Nombre, StringComparer.Create(cultura, true)).ToList();

        // La tendencia nombra sus categorias por su numero: el color sigue a la categoria, no a su puesto.
        var categoriasAnio = ventasAnio.Select(v => v.IdCategoria).Distinct().Order().Select(id => new CategoriaTendencia(id, Nombre(id))).ToList();
        var tendencia = new TendenciaTablero(anio.Desde.Year, categoriasAnio, meses.Select(m =>
        {
            var delMes = ventasAnio.Where(v => v.Mes == m.Mes).ToList();
            var montos = categoriasAnio.Select(c => delMes.Where(v => v.IdCategoria == c.IdCategoria).Sum(v => v.Monto)).ToList();
            return new MesTablero(m.Mes, m.Etiqueta, montos.Sum(), montos, m.Futuro);
        }).ToList());

        // 5. Origen y conversion
        var origenes = await consultas.SolicitudesPorOrigenAsync(periodo, ct);
        ConversionOrigen Conversion(int solicitudes, int concretadas) => new(solicitudes, concretadas, ReglasIndicadores.Porcentaje(concretadas, solicitudes));
        var enLinea = origenes.FirstOrDefault(o => o.Origen == "online") ?? new SolicitudesDeOrigen("online", 0, 0);
        var presenciales = origenes.FirstOrDefault(o => o.Origen == "presencial") ?? new SolicitudesDeOrigen("presencial", 0, 0);
        var (rechazadas, respondidas) = await consultas.RespuestasCotizacionAsync(ConsultasIndicadores.SinFiltros, periodo, ct);
        var origen = new OrigenTablero(
            Conversion(enLinea.Solicitudes, enLinea.Concretadas), Conversion(presenciales.Solicitudes, presenciales.Concretadas),
            Conversion(enLinea.Solicitudes + presenciales.Solicitudes, enLinea.Concretadas + presenciales.Concretadas),
            respondidas, rechazadas, ReglasIndicadores.Porcentaje(rechazadas, respondidas));

        return new RespuestaTablero(periodo, comparacion, trabajos, categorias, dinero, tendencia, origen);
    }

    /// <summary>Cada mes, sus categorias redondeadas al peso conservando el total del mes (metodo del mayor resto).</summary>
    private static List<VentaMesCategoria> Redondeadas(IReadOnlyList<VentaMesCategoria> ventas) =>
        ventas.GroupBy(v => (v.Anio, v.Mes)).SelectMany(g =>
        {
            var filas = g.OrderBy(v => v.IdCategoria).ToList();
            var montos = ConsultasIndicadores.Repartir(filas.Select(v => v.Monto).ToList());
            return filas.Select((v, i) => v with { Monto = montos[i] });
        }).ToList();
}
