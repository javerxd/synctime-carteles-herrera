using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;
using LetrerosHerreraSYNCTIMEapi.Negocio.Local;
using Microsoft.EntityFrameworkCore;

namespace LetrerosHerreraSYNCTIMEapi.Datos.Indicadores;

// Fase 12B (RNFO11, RNFP26): las consultas del dashboard. Cada una es UNA consulta agregada (GROUP BY / SUM / COUNT) sobre
// las vistas vw_indicadores_*: nunca se traen pedidos a memoria para sumarlos aqui. Los pedidos anulados nunca cuentan.

public sealed record FilaDemanda(int Id, string Nombre, decimal Monto, int Cantidad, int Pedidos);

/// <summary>Fase 20: las ventas de un mes y una categoria (el monto de los pedidos repartido entre sus items) y cuantos pedidos las forman.</summary>
public sealed record VentaMesCategoria(int Anio, int Mes, int IdCategoria, decimal Monto, int Trabajos);

/// <summary>Fase 20: las solicitudes de un origen en el periodo y cuantas pasaron a un pedido no anulado.</summary>
public sealed record SolicitudesDeOrigen(string Origen, int Solicitudes, int Concretadas);

public sealed class ConsultasIndicadores(LetrerosHerreradbContext db)
{
    // ── Filtros combinables ──

    /// <summary>
    /// Pedidos vigentes y no anulados que cumplen los filtros (no las fechas: esas las pone cada indicador). Los anulados solo
    /// entran si se piden con <paramref name="incluirAnulados"/>.
    /// </summary>
    public IQueryable<VistaIndicadorPedido> Pedidos(FiltroIndicadores f, bool incluirAnulados = false)
    {
        var consulta = db.IndicadoresPedidos.AsNoTracking();
        if (!incluirAnulados)
            consulta = consulta.Where(p => p.EstadoPedido != "anulado");
        if (f.EstadosPedido.Count > 0)
        {
            var estados = f.EstadosPedido.ToList();
            consulta = consulta.Where(p => estados.Contains(p.EstadoPedido));
        }
        if (f.EstadosPago.Count > 0)
        {
            var pagos = f.EstadosPago.ToList();
            consulta = consulta.Where(p => pagos.Contains(p.EstadoPago));
        }
        if (f.Origen is { } origen)
            consulta = consulta.Where(p => p.OrigenSolicitud == origen);
        if (f.Cliente is int cliente)
            consulta = consulta.Where(p => p.IdCliente == cliente);
        // Un pedido entra si alguno de sus items es de la categoria.
        if (f.Categoria is int categoria)
            consulta = consulta.Where(p => db.IndicadoresItems.Any(i => i.IdPedido == p.IdPedido && i.IdCategoria == categoria));
        return consulta;
    }

    /// <summary>
    /// Solicitudes vigentes. Las filtran categoria (la del producto principal), cliente y origen; el estado del pedido
    /// y el del pago no, porque son de los pedidos.
    /// </summary>
    private IQueryable<VistaIndicadorSolicitud> Solicitudes(FiltroIndicadores f)
    {
        var consulta = db.IndicadoresSolicitudes.AsNoTracking();
        if (f.Origen is { } origen)
            consulta = consulta.Where(s => s.Origen == origen);
        if (f.Cliente is int cliente)
            consulta = consulta.Where(s => s.IdCliente == cliente);
        if (f.Categoria is int categoria)
            consulta = consulta.Where(s => s.IdCategoriaPrincipal == categoria);
        return consulta;
    }

    // Fase 20 (Fase 11): con meses sueltos (p.Meses), solo cuentan las fechas de esos meses.
    public static IQueryable<VistaIndicadorPedido> CreadosEn(IQueryable<VistaIndicadorPedido> pedidos, Periodo p)
    {
        var consulta = pedidos.Where(x => x.FechaPedido >= p.Desde && x.FechaPedido <= p.Hasta);
        return p.Meses is { } meses ? consulta.Where(x => meses.Contains(x.FechaPedido.Month)) : consulta;
    }

    public static IQueryable<VistaIndicadorPedido> EntregadosEn(IQueryable<VistaIndicadorPedido> pedidos, Periodo p)
    {
        var consulta = pedidos.Where(x => x.EstadoPedido == "entregado" && x.FechaEntregaReal >= p.Desde && x.FechaEntregaReal <= p.Hasta);
        return p.Meses is { } meses ? consulta.Where(x => meses.Contains(x.FechaEntregaReal!.Value.Month)) : consulta;
    }

    private static IQueryable<VistaIndicadorSolicitud> EnMeses(IQueryable<VistaIndicadorSolicitud> solicitudes, Periodo p) =>
        p.Meses is { } meses ? solicitudes.Where(s => meses.Contains(s.FechaSolicitud.Month)) : solicitudes;

    // ── Dashboard (fase 20): todo sobre los pedidos del periodo ──

    /// <summary>Los filtros vacios: el dashboard no filtra por estado, cliente, origen ni categoria (solo por periodo).</summary>
    public static readonly FiltroIndicadores SinFiltros =
        new("mes", null, null, null, null, "ninguno", [], [], null, null, null, "periodo", "categoria", 1, ReglasIndicadores.TamanoPorOmision);

    /// <summary>Los pedidos no anulados creados en el periodo, por estado.</summary>
    public async Task<IReadOnlyDictionary<string, int>> TrabajosPorEstadoAsync(Periodo periodo, CancellationToken ct) =>
        (await CreadosEn(Pedidos(SinFiltros), periodo).GroupBy(p => p.EstadoPedido)
            .Select(g => new { Estado = g.Key, Cantidad = g.Count() }).ToListAsync(ct))
        .ToDictionary(e => e.Estado, e => e.Cantidad);

    /// <summary>El monto de los pedidos del periodo, el saldo que falta cobrar y cuantos pedidos lo forman.</summary>
    public async Task<(decimal Monto, decimal Saldo, int ConSaldo)> DineroAsync(Periodo periodo, CancellationToken ct)
    {
        var fila = await CreadosEn(Pedidos(SinFiltros), periodo).GroupBy(_ => 1)
            .Select(g => new
            {
                Monto = g.Sum(p => (decimal)p.MontoTotalFinal),
                Saldo = g.Sum(p => p.EstadoPago != "pagado_total" ? (decimal)p.SaldoPendiente : 0),
                ConSaldo = g.Count(p => p.EstadoPago != "pagado_total")
            }).FirstOrDefaultAsync(ct);
        return (fila?.Monto ?? 0, fila?.Saldo ?? 0, fila?.ConSaldo ?? 0);
    }

    /// <summary>
    /// Las ventas del periodo por mes y categoria: el monto de cada pedido repartido entre sus items segun su cantidad (la suma de un
    /// pedido es su monto) y los pedidos distintos de cada grupo. Un pedido tiene una sola fecha: cae en un solo mes.
    /// </summary>
    public async Task<IReadOnlyList<VentaMesCategoria>> VentasPorMesYCategoriaAsync(Periodo periodo, CancellationToken ct) =>
        await (from i in db.IndicadoresItems.AsNoTracking()
               join p in CreadosEn(Pedidos(SinFiltros), periodo) on i.IdPedido equals p.IdPedido
               group new { i.IdPedido, i.MontoAsignado } by new { p.FechaPedido.Year, p.FechaPedido.Month, i.IdCategoria } into g
               select new VentaMesCategoria(g.Key.Year, g.Key.Month, g.Key.IdCategoria, g.Sum(x => x.MontoAsignado), g.Select(x => x.IdPedido).Distinct().Count()))
            .ToListAsync(ct);

    /// <summary>Los nombres de las categorias pedidas.</summary>
    public async Task<IReadOnlyDictionary<int, string>> NombresDeCategoriasAsync(IReadOnlyCollection<int> ids, CancellationToken ct) =>
        await db.Categorias.AsNoTracking().Where(c => ids.Contains(c.IdCategoria)).ToDictionaryAsync(c => c.IdCategoria, c => c.Nombre, ct);

    /// <summary>Las solicitudes del periodo por origen, con las que ya tienen un pedido no anulado.</summary>
    public async Task<IReadOnlyList<SolicitudesDeOrigen>> SolicitudesPorOrigenAsync(Periodo periodo, CancellationToken ct) =>
        await EnMeses(Solicitudes(SinFiltros).Where(s => s.FechaSolicitud >= periodo.Desde && s.FechaSolicitud <= periodo.Hasta), periodo)
            .GroupBy(s => s.Origen)
            .Select(g => new SolicitudesDeOrigen(g.Key, g.Count(), g.Count(s => s.Concretada)))
            .ToListAsync(ct);

    /// <summary>
    /// Fase 18 (H1): las cotizaciones RESPONDIDAS en el periodo, por su fecha de respuesta en hora de Chile (aprobadas + rechazadas;
    /// las pendientes no tienen respuesta) y cuantas de ellas se rechazaron. Las filtran el cliente, el origen y la categoria de la solicitud.
    /// </summary>
    public async Task<(int Rechazadas, int Respondidas)> RespuestasCotizacionAsync(FiltroIndicadores f, Periodo periodo, CancellationToken ct)
    {
        var desde = InicioDelDiaEnChile(periodo.Desde);
        var hasta = InicioDelDiaEnChile(periodo.Hasta.AddDays(1));
        var solicitudes = Solicitudes(f).Select(s => s.IdSolicitud);
        var filas = await db.Cotizaciones.AsNoTracking()
            .Where(c => !c.EliminadoLogico && (c.Estado == "aprobada" || c.Estado == "rechazada")
                && c.FechaRespuesta >= desde && c.FechaRespuesta < hasta && solicitudes.Contains(c.IdSolicitud))
            .Select(c => new { c.Estado, c.FechaRespuesta })
            .ToListAsync(ct);
        // Fase 20 (Fase 11): con meses sueltos, solo las respondidas en esos meses (por su fecha en hora de Chile).
        var respondidas = periodo.Meses is null ? filas
            : filas.Where(c => periodo.Incluye(DateOnly.FromDateTime(HoraChile.Convertir(c.FechaRespuesta!.Value)))).ToList();
        return (respondidas.Count(c => c.Estado == "rechazada"), respondidas.Count);
    }

    private static DateTimeOffset InicioDelDiaEnChile(DateOnly dia)
    {
        var local = dia.ToDateTime(TimeOnly.MinValue);
        return new DateTimeOffset(local, HoraChile.ZonaHoraria.GetUtcOffset(local));
    }

    // ── Demanda ──

    /// <summary>
    /// Ventas por categoria (o por tipo de letrero): el monto final de cada pedido del periodo (fase 20: por su fecha de pedido, como el
    /// dashboard), repartido entre sus items segun su cantidad (la suma coincide con las ventas), mas las unidades y los pedidos. De mayor a menor monto.
    /// </summary>
    public async Task<IReadOnlyList<FilaDemanda>> DemandaAsync(FiltroIndicadores f, Periodo periodo, CancellationToken ct)
    {
        var delPeriodo = CreadosEn(Pedidos(f), periodo);
        var items = db.IndicadoresItems.AsNoTracking().Where(i => delPeriodo.Any(p => p.IdPedido == i.IdPedido));
        if (f.Categoria is int categoria)
            items = items.Where(i => i.IdCategoria == categoria);

        var porProducto = f.Agrupar == "producto";
        var filas = await items.GroupBy(i => porProducto ? i.IdProducto : i.IdCategoria)
            .Select(g => new { Id = g.Key, Monto = g.Sum(i => i.MontoAsignado), Cantidad = g.Sum(i => i.Cantidad), Pedidos = g.Select(i => i.IdPedido).Distinct().Count() })
            .ToListAsync(ct);
        var ids = filas.Select(x => x.Id).ToList();
        var nombres = porProducto
            ? await db.Productos.AsNoTracking().Where(p => ids.Contains(p.IdProducto)).ToDictionaryAsync(p => p.IdProducto, p => p.Nombre, ct)
            : await db.Categorias.AsNoTracking().Where(c => ids.Contains(c.IdCategoria)).ToDictionaryAsync(c => c.IdCategoria, c => c.Nombre, ct);
        var cultura = System.Globalization.CultureInfo.GetCultureInfo("es-CL");
        // Cada grupo se redondea al peso, pero la suma debe ser igual a los ingresos: el resto se reparte por el metodo del mayor resto.
        var montos = Repartir(filas.Select(x => x.Monto).ToList());
        return filas.Select((x, i) => new FilaDemanda(x.Id, nombres.GetValueOrDefault(x.Id, $"N.º {x.Id}"), montos[i], x.Cantidad, x.Pedidos))
            .OrderByDescending(x => x.Monto).ThenBy(x => x.Nombre, StringComparer.Create(cultura, true)).ToList();
    }

    /// <summary>Redondea cada monto al peso conservando el total (metodo del mayor resto): la suma de lo devuelto es la suma redondeada de lo recibido.</summary>
    public static IReadOnlyList<decimal> Repartir(IReadOnlyList<decimal> montos)
    {
        var abajo = montos.Select(Math.Floor).ToArray();
        var faltan = (int)(Math.Round(montos.Sum(), 0, MidpointRounding.AwayFromZero) - abajo.Sum());
        foreach (var i in montos.Select((m, i) => (Resto: m - abajo[i], i)).OrderByDescending(x => x.Resto).ThenBy(x => x.i).Take(Math.Max(faltan, 0)).Select(x => x.i))
            abajo[i] += 1;
        return abajo;
    }
}
