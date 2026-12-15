using LetrerosHerreraSYNCTIMEapi.Models;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Portada;

// ── Fase 20 (Fase 3 del prompt): «Sobre nosotros», la trayectoria y los testimonios ──
// Sin HTTP ni base de datos: se prueban solas en LetrerosHerreraSYNCTIMEapi.UnitTests. Los errores van por campo, con el nombre
// que usa el formulario del panel.

public sealed record EntradaTarjetaNosotros(string? Etiqueta, string? Titulo, string? Texto, int? IdImagen, string? Encuadre);
public sealed record EntradaTrayectoria(string? Formacion, int? AnioInicioOficio);
public sealed record EntradaHito(int? Anio, string? Titulo, string? Frase, int? IdImagen);
// Fase 20 (Fase 10): una reseña de Google copiada a mano, y la nota promedio y el total que muestra Google.
public sealed record EntradaResenaGoogle(string? Autor, DateOnly? Fecha, string? Texto, int? Estrellas, bool? Publicado);
public sealed record EntradaResumenGoogle(decimal? NotaPromedio, int? TotalResenas);

public static class ReglasNosotros
{
    public const int LargoEtiqueta = 40;
    public const int LargoTituloTarjeta = 60;
    // El título se ve en una línea, grande, aun con la tarjeta cerrada: más largo se cortaría. La columna admite 60.
    public const int LargoTituloVisible = 28;
    public const int LargoTextoTarjeta = 400;
    public const int LargoFormacion = 400;
    public const int LargoTituloHito = 80;
    public const int LargoTituloHitoVisible = 40;
    public const int LargoFraseHito = 200;
    public const int MaximoHitos = 5;
    public const int AnioMinimo = 1950;

    public const int LargoAutor = 80;
    public const int LargoAutorVisible = 40;
    public const int LargoTestimonio = 600;
    public const int MaximoTestimoniosPublicos = 6;

    // Los textos aprobados de las tres tarjetas (llegan con la migración y el taller los puede ajustar en el panel).
    public static readonly (byte Orden, string Etiqueta, string Titulo, string Texto)[] TarjetasIniciales =
    [
        (1, "01 / PROPÓSITO", "Misión",
            "Diseñamos y fabricamos publicidad gráfica, letreros, carteles metálicos y lienzos personalizados de alta calidad para empresas y particulares. Ofrecemos soluciones visuales duraderas con una atención directa, cercana y confiable en Los Ángeles."),
        (2, "02 / EL TALLER", "Nuestra Historia",
            "Detrás de Letreros Herrera está Miguel Herrera, su fundador y maestro a cargo. Desde nuestros inicios en Los Ángeles, supervisa personalmente cada etapa: desde la cotización y el diseño hasta la fabricación en taller, asegurando un trato directo y resultados a la medida de cada cliente."),
        (3, "03 / FUTURO", "Visión",
            "Consolidarnos como el taller de publicidad gráfica referente en la zona, impulsando nuestro crecimiento mediante herramientas digitales que agilicen la gestión y garanticen una atención continua, rápida y sin límites para cada proyecto."),
    ];

    public static Dictionary<string, string[]> Tarjeta(EntradaTarjetaNosotros e)
    {
        var errores = new Dictionary<string, string[]>();
        Texto(errores, "etiqueta", e.Etiqueta, LargoEtiqueta, "La etiqueta");
        Texto(errores, "titulo", e.Titulo, LargoTituloVisible, "El título");
        Texto(errores, "texto", e.Texto, LargoTextoTarjeta, "El texto");
        if (e.Encuadre is not null && !EncuadresImagen.Todos.Contains(e.Encuadre))
            errores["encuadre"] = ["Elige arriba, centro o abajo."];
        return errores;
    }

    // La trayectoria se puede guardar incompleta (el taller la va llenando); la portada la muestra solo cuando está completa.
    public static Dictionary<string, string[]> Trayectoria(EntradaTrayectoria e, int anioActual)
    {
        var errores = new Dictionary<string, string[]>();
        if ((e.Formacion?.Trim().Length ?? 0) > LargoFormacion)
            errores["formacion"] = [$"Puede tener hasta {LargoFormacion} caracteres."];
        if (e.AnioInicioOficio is int anio && !AnioValido(anio, anioActual))
            errores["anioInicioOficio"] = [MensajeAnio(anioActual)];
        return errores;
    }

    public static Dictionary<string, string[]> Hito(EntradaHito e, int anioActual)
    {
        var errores = new Dictionary<string, string[]>();
        if (e.Anio is not int anio)
            errores["anio"] = ["Indica el año."];
        else if (!AnioValido(anio, anioActual))
            errores["anio"] = [MensajeAnio(anioActual)];
        Texto(errores, "titulo", e.Titulo, LargoTituloHitoVisible, "El título");
        Texto(errores, "frase", e.Frase, LargoFraseHito, "La frase");
        return errores;
    }

    // Fase 20 (Fase 10): autor, fecha (no futura) y estrellas de 1 a 5; el texto es opcional (en Google se reseña solo con estrellas).
    public static Dictionary<string, string[]> ResenaGoogle(EntradaResenaGoogle e, DateOnly hoy)
    {
        var errores = new Dictionary<string, string[]>();
        Texto(errores, "autor", e.Autor, LargoAutorVisible, "El nombre");
        if (e.Fecha is null)
            errores["fecha"] = ["Indica la fecha de la reseña."];
        else if (e.Fecha > hoy)
            errores["fecha"] = ["La fecha no puede ser futura."];
        if (e.Estrellas is not (>= 1 and <= 5))
            errores["estrellas"] = ["Elige de 1 a 5 estrellas."];
        if ((e.Texto?.Trim().Length ?? 0) > LargoTestimonio)
            errores["texto"] = [$"La reseña puede tener hasta {LargoTestimonio} caracteres."];
        if (e.Publicado is null)
            errores["publicado"] = ["Indica si la reseña se muestra en la portada."];
        return errores;
    }

    /// <summary>Pendiente de la Fase 10: el tope del total de reseñas de Google (el campo del panel acepta hasta 5 cifras).</summary>
    public const int TotalResenasMaximo = 99_999;

    // La nota de Google va de 1,0 a 5,0 con un decimal, y el total es de al menos una reseña. Los dos, o ninguno (sin resumen).
    public static Dictionary<string, string[]> ResumenGoogle(EntradaResumenGoogle e)
    {
        var errores = new Dictionary<string, string[]>();
        if (e.NotaPromedio is null && e.TotalResenas is null)
            return errores;
        if (e.NotaPromedio is not { } nota || nota < 1m || nota > 5m || decimal.Round(nota, 1) != nota)
            errores["notaPromedio"] = ["Escribe la nota de Google, de 1,0 a 5,0 (con un decimal)."];
        if (e.TotalResenas is not > 0)
            errores["totalResenas"] = ["Escribe cuántas reseñas tiene el taller en Google."];
        else if (e.TotalResenas > TotalResenasMaximo)
            errores["totalResenas"] = ["Escribe un total de 1 a 99.999 reseñas."];
        return errores;
    }

    public static bool AnioValido(int anio, int anioActual) => anio >= AnioMinimo && anio <= anioActual;

    // El bloque de la portada se muestra completo o no se muestra: formación, año de inicio y al menos un hito.
    public static bool TrayectoriaCompleta(string? formacion, int? anioInicio, int hitos) =>
        !string.IsNullOrWhiteSpace(formacion) && anioInicio is not null && hitos > 0;

    // Los años en el oficio, para el resumen del panel; la portada hace la misma cuenta con el año del visitante.
    public static int AniosExperiencia(int anioInicio, int anioActual) => Math.Max(0, anioActual - anioInicio);

    private static string MensajeAnio(int anioActual) => $"Indica un año entre {AnioMinimo} y {anioActual}.";

    private static void Texto(Dictionary<string, string[]> errores, string campo, string? valor, int maximo, string nombre)
    {
        var largo = valor?.Trim().Length ?? 0;
        if (largo == 0)
            errores[campo] = [$"Falta {char.ToLowerInvariant(nombre[0])}{nombre[1..]}."]; // «Falta la etiqueta.», «Falta el título.»
        else if (largo > maximo)
            errores[campo] = [$"Puede tener hasta {maximo} caracteres."];
    }
}
