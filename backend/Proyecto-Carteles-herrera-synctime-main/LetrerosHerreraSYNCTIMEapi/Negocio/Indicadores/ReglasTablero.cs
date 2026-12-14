using System.Globalization;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;

// Fase 20 (revision de la profesora Morelia, Fase 4): las reglas puras del dashboard con storytelling. Un solo periodo, elegido con
// listas (semana, mes o año), sobre el que se calcula TODO. La comparacion solo mide lo comparable: si el periodo esta en curso, el
// anterior se corta en los mismos dias transcurridos (el 1 al 12 de diciembre contra el 1 al 12 de noviembre, no contra noviembre entero).

/// <summary>
/// El periodo pedido, ya validado: semana (con su lunes), mes (con su año) o año. Los nulos son «el de hoy». Fase 20 (Fase 11): también
/// varios meses del año (`Meses`) o un rango propio («rango», con `Desde` y `Hasta`).
/// </summary>
public sealed record FiltroTablero(string Periodo, int? Anio, int? Mes, DateOnly? Semana, IReadOnlyList<int>? Meses = null, DateOnly? Desde = null, DateOnly? Hasta = null);

/// <summary>Un mes de la tendencia anual. `Futuro`: todavia no empieza (no se dibuja como un cero).</summary>
public sealed record MesTendencia(int Mes, string Etiqueta, DateOnly Desde, DateOnly Hasta, bool Futuro);

public static class ReglasTablero
{
    public const int AnioMinimo = 2020;
    public const int AnioMaximo = 2100;

    /// <summary>Valida los parametros (los vacios cuentan como ausentes). Devuelve el filtro o los errores por campo.</summary>
    public static (FiltroTablero? Filtro, Dictionary<string, string[]> Errores) Validar(IReadOnlyDictionary<string, string?> consulta)
    {
        var errores = new Dictionary<string, string[]>();
        string? Valor(string campo) => consulta.TryGetValue(campo, out var v) && !string.IsNullOrWhiteSpace(v) ? v.Trim() : null;

        var periodo = Valor("periodo") ?? "mes";
        if (periodo is not ("semana" or "mes" or "anio" or "rango"))
            errores["periodo"] = ["Período inválido. Valores: semana, mes, anio, rango."];

        int? Entero(string campo, int minimo, int maximo, string mensaje)
        {
            if (Valor(campo) is not { } texto)
                return null;
            if (int.TryParse(texto, NumberStyles.None, CultureInfo.InvariantCulture, out var n) && n >= minimo && n <= maximo)
                return n;
            errores[campo] = [mensaje];
            return null;
        }
        var anio = Entero("anio", AnioMinimo, AnioMaximo, $"El año debe estar entre {AnioMinimo} y {AnioMaximo}.");
        var mes = Entero("mes", 1, 12, "El mes debe estar entre 1 y 12.");
        if (Valor("mes") is not null && Valor("anio") is null)
            errores["mes"] = ["El mes necesita el año."];
        // Un año sin mes no puede caer en silencio al mes en curso: se presentaría como pedido un período que no lo fue.
        var meses = ReglasIndicadores.MesesDe(Valor("meses"), (campo, mensaje) => errores[campo] = [mensaje]);
        if (meses is not null && Valor("anio") is null)
            errores["meses"] = ["Los meses necesitan el año."];
        else if (meses is not null && Valor("mes") is not null)
            errores["meses"] = ["Elige «mes» o «meses», no los dos."];
        if (periodo == "mes" && Valor("anio") is not null && Valor("mes") is null && Valor("meses") is null)
            errores["mes"] = ["Indica el mes del año elegido."];

        DateOnly? Fecha(string campo)
        {
            if (Valor(campo) is not { } texto)
                return null;
            if (DateOnly.TryParseExact(texto, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var f))
                return f;
            errores[campo] = ["Usa la fecha como aaaa-mm-dd."];
            return null;
        }
        var desde = Fecha("desde");
        var hasta = Fecha("hasta");
        if (periodo == "rango" && !errores.ContainsKey("desde") && !errores.ContainsKey("hasta"))
        {
            if (desde is null || hasta is null)
                errores[desde is null ? "desde" : "hasta"] = ["El rango necesita «desde» y «hasta»."];
            else if (desde > hasta)
                errores["hasta"] = ["«Hasta» debe ser igual o posterior a «desde»."];
            else if (desde < ReglasIndicadores.RangoMinimo || hasta > ReglasIndicadores.RangoMaximo
                || hasta.Value.DayNumber - desde.Value.DayNumber + 1 > ReglasIndicadores.DiasMaximosDeRango)
                errores["hasta"] = [$"El rango debe estar entre el {ReglasIndicadores.RangoMinimo:dd-MM-yyyy} y el {ReglasIndicadores.RangoMaximo:dd-MM-yyyy}, y abarcar como máximo {ReglasIndicadores.DiasMaximosDeRango / 365} años."];
        }

        DateOnly? semana = null;
        if (Valor("semana") is { } textoSemana)
        {
            if (DateOnly.TryParseExact(textoSemana, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var lunes)
                && lunes.DayOfWeek == DayOfWeek.Monday && lunes.Year >= AnioMinimo && lunes.Year <= AnioMaximo)
                semana = lunes;
            else
                errores["semana"] = ["Indica la semana con la fecha de su lunes (aaaa-mm-dd)."];
        }

        return errores.Count > 0 ? (null, errores) : (new FiltroTablero(periodo, anio, mes, semana, meses, desde, hasta), errores);
    }

    private static DateOnly Lunes(DateOnly dia) => dia.AddDays(-(((int)dia.DayOfWeek + 6) % 7));

    /// <summary>El periodo elegido, con «hoy» en Chile para lo que no se indico.</summary>
    public static Periodo Resolver(FiltroTablero f, DateOnly hoy) => f.Periodo switch
    {
        "semana" => ReglasIndicadores.DeSemana(f.Semana ?? Lunes(hoy)),
        "anio" => ReglasIndicadores.DeAnio(f.Anio ?? hoy.Year),
        "rango" => ReglasIndicadores.DeRango(f.Desde!.Value, f.Hasta!.Value),
        _ when f.Anio is int anioMeses && f.Meses is { } meses => ReglasIndicadores.DeMeses(anioMeses, meses),
        _ => f.Anio is int anio && f.Mes is int mes ? ReglasIndicadores.DeMes(anio, mes) : ReglasIndicadores.DeMes(hoy.Year, hoy.Month)
    };

    /// <summary>
    /// El periodo anterior de igual forma. Si el elegido esta en curso, el anterior se corta en los mismos dias transcurridos (sin
    /// pasarse de su ultimo dia). Un periodo que aun no empieza no se compara.
    /// </summary>
    public static Periodo? Comparacion(Periodo periodo, DateOnly hoy)
    {
        if (periodo.Desde > hoy)
            return null;
        // Fase 20 (Fase 11): varios meses se comparan con los mismos meses del año anterior; si el último está en curso, solo hasta
        // el mismo día del año anterior (la comparación mide lo comparable).
        if (periodo.Meses is not null)
        {
            var mismos = ReglasIndicadores.PeriodoComparacion(periodo, "anterior")!;
            var tope = hoy.AddYears(-1);
            return hoy < periodo.Hasta && tope < mismos.Hasta 
                ? mismos with { Hasta = tope, Etiqueta = $"{mismos.Etiqueta} (hasta el {tope.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture)})" }
                : mismos;
        }
        var anterior = ReglasIndicadores.PeriodoComparacion(periodo, "anterior")!;
        if (hoy > periodo.Hasta)
            return anterior;
        var corte = anterior.Desde.AddDays(hoy.DayNumber - periodo.Desde.DayNumber);
        if (corte >= anterior.Hasta)
            return anterior;
        return ReglasIndicadores.DeRango(anterior.Desde, corte) with { Tipo = periodo.Tipo };
    }

    /// <summary>
    /// La comparacion de los reportes con la misma regla del dashboard: contra el periodo anterior, un periodo en curso se compara con el
    /// mismo tramo transcurrido; las demas formas (el mismo periodo del año anterior, ninguna) siguen la regla de los indicadores.
    /// </summary>
    public static Periodo? ComparacionDeReporte(Periodo periodo, string comparar, DateOnly hoy) =>
        comparar == "anterior" ? Comparacion(periodo, hoy) : ReglasIndicadores.PeriodoComparacion(periodo, comparar);

    /// <summary>
    /// El año de la tendencia: el del mes o del año elegido; el de una semana es el de su jueves (norma ISO), el mismo que el
    /// dashboard muestra en su lista «Año». Asi la semana del 29-12-2025 al 04-01-2026 se ve en la tendencia de 2026.
    /// </summary>
    public static int AnioDeLaTendencia(Periodo periodo) =>
        periodo.Tipo == "semana" ? System.Globalization.ISOWeek.GetYear(periodo.Desde.AddDays(3).ToDateTime(TimeOnly.MinValue)) : periodo.Desde.Year;

    /// <summary>Los doce meses del año de la tendencia, con los que aun no empiezan marcados.</summary>
    public static IReadOnlyList<MesTendencia> MesesDeLaTendencia(Periodo periodo, DateOnly hoy)
    {
        var anio = AnioDeLaTendencia(periodo);
        return Enumerable.Range(1, 12).Select(mes =>
        {
            var desde = new DateOnly(anio, mes, 1);
            return new MesTendencia(mes, ReglasIndicadores.Meses[mes - 1][..3], desde, desde.AddMonths(1).AddDays(-1), desde > hoy);
        }).ToList();
    }
}
