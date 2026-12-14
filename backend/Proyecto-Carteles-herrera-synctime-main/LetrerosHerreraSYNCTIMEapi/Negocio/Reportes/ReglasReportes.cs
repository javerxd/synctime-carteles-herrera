using System.Globalization;
using LetrerosHerreraSYNCTIMEapi.Negocio.Indicadores;
using LetrerosHerreraSYNCTIMEapi.Security;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Reportes;

// Fase 13A (RFS10, RNFP18, E16, S24): reglas puras de las exportaciones. Fase 20 (Fase 11): lo unico que se exporta es el
// dashboard, con sus mismos filtros (ReglasTablero), para que el archivo lleve exactamente lo que el dashboard muestra. Los
// reportes operativo, gerencial y parametrizable, y el CSV, se eliminaron.

public static class TiposReporte
{
    public const string Dashboard = "dashboard";

    public static readonly string[] Todos = [Dashboard];

    public static bool Existe(string? reporte) => reporte is not null && Todos.Contains(reporte);

    /// <summary>Como el dashboard, solo lo exportan el dueño y el administrador.</summary>
    public static bool PuedeVer(string? reporte, string? rol) => reporte == Dashboard && rol is Roles.Dueno or Roles.Administrador;
}

public static class FormatosReporte
{
    public const string Xlsx = "xlsx";
    public const string Pdf = "pdf";

    public static readonly string[] Todos = [Xlsx, Pdf];

    public static bool Existe(string? formato) => formato is not null && Todos.Contains(formato);

    public static string TipoMime(string formato) => formato switch
    {
        Xlsx => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        Pdf => "application/pdf",
        _ => throw new ArgumentOutOfRangeException(nameof(formato), formato, "Formato desconocido.")
    };
}

/// <summary>
/// Los filtros ya validados. <paramref name="Canonico"/> es lo que se guarda en el trabajo y en la bitacora: solo lo que la persona
/// pidio, recortado y en orden fijo.
/// </summary>
public sealed record FiltroReporte(string Reporte, FiltroTablero Tablero, IReadOnlyDictionary<string, string> Canonico);

public static class ReglasReportes
{
    // Los filtros del dashboard, en el orden en que se guardan (igual para cualquier orden de llegada).
    private static readonly string[] Orden = ["periodo", "anio", "mes", "semana", "meses", "desde", "hasta"];

    /// <summary>
    /// Valida los filtros de la exportacion (los vacios cuentan como ausentes): los mismos del dashboard, con sus mismas reglas. Un
    /// filtro que el dashboard no tiene se rechaza con su nombre: nada se ignora en silencio.
    /// </summary>
    public static (FiltroReporte? Filtro, Dictionary<string, string[]> Errores) Validar(string reporte, IReadOnlyDictionary<string, string?> consulta)
    {
        if (!TiposReporte.Existe(reporte))
            return (null, new Dictionary<string, string[]> { ["reporte"] = [$"El reporte no existe. Valores: {string.Join(", ", TiposReporte.Todos)}."] });

        var presentes = consulta.Where(p => !string.IsNullOrWhiteSpace(p.Value)).ToDictionary(p => p.Key, p => p.Value!.Trim(), StringComparer.Ordinal);

        var errores = new Dictionary<string, string[]>();
        foreach (var clave in presentes.Keys.Where(k => !Orden.Contains(k)))
            errores[clave] = [$"El filtro «{clave}» no existe en el dashboard."];

        var (tablero, erroresTablero) = ReglasTablero.Validar(
            presentes.Where(p => Orden.Contains(p.Key)).ToDictionary(p => p.Key, p => (string?)p.Value, StringComparer.Ordinal));
        foreach (var (campo, mensajes) in erroresTablero)
            errores[campo] = mensajes;
        if (errores.Count > 0 || tablero is null)
            return (null, errores);

        var canonico = new Dictionary<string, string>();
        // Lo guardado es el valor ya normalizado (sin espacios ni ceros a la izquierda), no el texto crudo: asi cabe siempre en la columna.
        foreach (var clave in Orden.Where(presentes.ContainsKey))
            canonico[clave] = Normalizar(clave, presentes[clave]);
        return (new FiltroReporte(reporte, tablero, canonico), errores);
    }

    private static string Normalizar(string clave, string valor) => clave switch
    {
        "anio" or "mes" => int.Parse(valor, NumberStyles.None, CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture),
        "meses" => string.Join(',', valor.Split(',', StringSplitOptions.TrimEntries).Select(m => int.Parse(m, CultureInfo.InvariantCulture)).Order()),
        _ => valor
    };

    /// <summary>Nombre del archivo que se descarga: el dashboard y la fecha de emision; nunca texto de la persona.</summary>
    public static string NombreArchivo(string reporte, string formato, DateOnly emision)
    {
        if (!TiposReporte.Existe(reporte) || !FormatosReporte.Existe(formato))
            throw new ArgumentException("Reporte o formato desconocido.");
        return $"{reporte}-{emision.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}.{formato}";
    }

    /// <summary>
    /// Fase 20 (cierre): el nombre con el periodo elegido y la fecha de emision («dashboard-2026-10-emitido-2026-11-20.pdf»), para
    /// distinguir dos archivos bajados el mismo dia. El periodo sale de fechas, nunca de texto de la persona.
    /// </summary>
    public static string NombreArchivo(string reporte, string formato, DateOnly emision, Periodo periodo)
    {
        if (!TiposReporte.Existe(reporte) || !FormatosReporte.Existe(formato))
            throw new ArgumentException("Reporte o formato desconocido.");
        ArgumentNullException.ThrowIfNull(periodo);
        static string Dia(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var tramo = periodo.Tipo switch
        {
            "anio" => periodo.Desde.ToString("yyyy", CultureInfo.InvariantCulture),
            "mes" => periodo.Desde.ToString("yyyy-MM", CultureInfo.InvariantCulture),
            "semana" => $"semana-{Dia(periodo.Desde)}",
            _ => $"{Dia(periodo.Desde)}-al-{Dia(periodo.Hasta)}"
        };
        return $"{reporte}-{tramo}-emitido-{Dia(emision)}.{formato}";
    }
}

public static class EtiquetasDeEstado
{
    public static string Pedido(string estado) => estado switch
    {
        "aceptado" => "Aceptado",
        "en_proceso" => "En proceso",
        "terminado" => "Terminado",
        "entregado" => "Entregado",
        "anulado" => "Anulado",
        _ => estado
    };
}

/// <summary>Como se muestra lo que se escribe a mano en un archivo (el PDF y la hoja de filtros). Sin depender de la cultura del equipo.</summary>
public static class FormatoReporte
{
    public static string Fecha(DateOnly fecha) => fecha.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture);

    /// <summary>El instante en hora de Chile (no la del servidor, que puede ser UTC): «20-11-2026 14:35».</summary>
    public static string FechaHora(DateTimeOffset instante) => FechaHora(LetrerosHerreraSYNCTIMEapi.Negocio.Local.HoraChile.Convertir(instante));

    public static string FechaHora(DateTime fecha) => fecha.ToString("dd-MM-yyyy HH:mm", CultureInfo.InvariantCulture);

    /// <summary>1234567 → «1.234.567».</summary>
    public static string Miles(long numero)
    {
        var digitos = Math.Abs(numero).ToString(CultureInfo.InvariantCulture);
        var partes = new List<string>();
        for (var fin = digitos.Length; fin > 0; fin -= 3)
            partes.Insert(0, digitos[Math.Max(0, fin - 3)..fin]);
        return (numero < 0 ? "-" : "") + string.Join('.', partes);
    }

    /// <summary>Pesos chilenos sin decimales: «$1.234.567»; los negativos, «-$5.000».</summary>
    public static string Pesos(decimal monto)
    {
        var entero = (long)Math.Round(monto, 0, MidpointRounding.AwayFromZero);
        return (entero < 0 ? "-" : "") + "$" + Miles(Math.Abs(entero));
    }

    public static string Porcentaje(decimal valor) =>
        valor.ToString("0.0", CultureInfo.InvariantCulture).Replace('.', ',') + " %";

    /// <summary>El texto de una celda para el PDF; una celda vacia lleva el texto de vacio de su columna.</summary>
    public static string Celda(object? valor, ColumnaReporte columna) => valor switch
    {
        null => columna.TextoNulo,
        DateOnly fecha => Fecha(fecha),
        _ when columna.Tipo == TiposColumna.Pesos => Pesos(Convert.ToDecimal(valor, CultureInfo.InvariantCulture)),
        _ when columna.Tipo == TiposColumna.Porcentaje => Porcentaje(Convert.ToDecimal(valor, CultureInfo.InvariantCulture)),
        _ when columna.Tipo == TiposColumna.Entero => Convert.ToInt64(valor, CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture),
        _ => Convert.ToString(valor, CultureInfo.InvariantCulture) ?? ""
    };
}
