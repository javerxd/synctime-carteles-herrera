using LetrerosHerreraSYNCTIMEapi.Negocio.Correo;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Cotizaciones;

// ── Fase 8: reglas de las cotizaciones (RFS05, RFU08, RFU12, E06, E07) ──
// Sin HTTP ni base de datos: se prueban solas en LetrerosHerreraSYNCTIMEapi.UnitTests.
// Montos en pesos chilenos con IVA incluido (decision 1 del 14-11-2026): todo entero salvo la cantidad de
// un material. Fase 20 (Fase 5): la cantidad admite los decimales de su unidad (4 en m² y m, 2 en L y g, 0 en unidad)
// y cada linea se redondea al peso, con la mitad hacia arriba.

public static class EstadosCotizacion
{
    public const string Pendiente = "pendiente";
    public const string Aprobada = "aprobada";
    public const string Rechazada = "rechazada";

    public static readonly string[] Todos = [Pendiente, Aprobada, Rechazada];

    public static bool Existe(string? estado) => estado is not null && Todos.Contains(estado);

    // Una aprobada ya dio (o dara) un pedido: queda como historial y no se borra.
    public static bool PuedeEliminarse(string estado) => estado is Pendiente or Rechazada;
}

// Por donde llego la respuesta del cliente. El personal registra las tres ultimas; la primera es la del
// propio cliente en «Mis solicitudes».
public static class ViasRespuesta
{
    public const string ClienteWeb = "cliente_web";
    public const string Telefono = "telefono";
    public const string Whatsapp = "whatsapp";
    public const string Presencial = "presencial";

    public static readonly string[] DelPersonal = [Telefono, Whatsapp, Presencial];
}

// Lo que llega para emitir o editar una cotizacion, ya separado del formato de la peticion.
// Los montos y la cantidad son obligatorios: null (no vino en la peticion) es un error del campo, nunca un 0.
// Fase 19 (E): con Piezas la linea se calcula por medidas (Ancho, Alto, UnidadMedidas cm o m) segun el Tipo del material
// (m2, ml o unidad, que sale de su unidad de medida): la cantidad y la medida aplicada las arma el servidor, nunca el navegador.
public sealed record EntradaMaterial(int IdMaterial, string? MedidaAplicada, decimal? Cantidad, decimal? CostoUnitario,
    decimal? Ancho = null, decimal? Alto = null, string? UnidadMedidas = null, decimal? Piezas = null, string? Tipo = null)
{
    public bool PorMedidas => Piezas is not null;
}

// Fase 18 (G): la instalacion y el traslado son obligatorios como los demas montos ($0 si no hay).
public sealed record EntradaCotizacion(IReadOnlyList<EntradaMaterial>? Materiales, decimal? CostoManoObra, decimal? OtrosCostos, string? Observaciones,
    decimal? CostoInstalacion, decimal? CostoTraslado, decimal? Descuento = 0,
    // Fase 20 (Fase 8): el descuento puede ir en porcentaje (se calcula en pesos sobre la suma) y la cotizacion dice si
    // requiere instalacion (null: se deduce del costo, para las peticiones de antes).
    decimal? DescuentoPorcentaje = null, bool? RequiereInstalacion = null);

// ── Fase 19 (E): calculo automatico por material y medidas ──
// El tipo de calculo sale de la unidad de medida del material: m2 (area), ml (metro lineal), L (volumen), g (masa) o unidad.
// Fase 20 (Fase 5): el area y el largo se redondean hacia arriba a 4 decimales (223 × 650 cm = 14,495 m²; nunca quedan en 0).
public static class CalculoMedidas
{
    public const string Area = "m2";
    public const string Lineal = "ml";
    public const string Volumen = "L";
    public const string Masa = "g";
    public const string Unidad = "unidad";
    public const string Centimetros = "cm";
    public const string Metros = "m";
    public const decimal MaxMedida = 100_000;

    // Desde la lista cerrada (y, por si queda alguna, desde los nombres de antes de ella).
    public static string TipoDe(string? unidadMedida) => Mantenedores.UnidadesMaterial.Mapear(unidadMedida) switch
    {
        Mantenedores.UnidadesMaterial.MetroCuadrado => Area,
        Mantenedores.UnidadesMaterial.Metro => Lineal,
        Mantenedores.UnidadesMaterial.Litro => Volumen,
        Mantenedores.UnidadesMaterial.Gramo => Masa,
        _ => Unidad,
    };

    // Cuantos decimales admite la cantidad de cada tipo; sin tipo conocido, los de la columna.
    public static int Decimales(string? tipo) => tipo switch
    {
        Volumen or Masa => 2,
        Unidad => 0,
        _ => 4,
    };

    public static decimal RedondearArriba(decimal valor) => Math.Ceiling(valor * 10_000m) / 10_000m;

    // null si faltan datos. Las medidas van en cm o m; el resultado, en m2, m o piezas.
    public static decimal? Cantidad(string tipo, decimal? ancho, decimal? alto, string? unidad, decimal? piezas)
    {
        if (piezas is not decimal n) return null;
        var factor = unidad == Centimetros ? 0.01m : 1m;
        return tipo switch
        {
            Area when ancho is decimal a && alto is decimal h => RedondearArriba(a * factor * h * factor * n),
            Lineal when ancho is decimal l => RedondearArriba(l * factor * n),
            Unidad => n,
            _ => null,
        };
    }

    private static string Num(decimal valor) => valor.ToString("#,0.####", System.Globalization.CultureInfo.GetCultureInfo("es-CL"));

    // El texto que queda en la cotizacion (y que ve el cliente): «40 × 20 cm × 3 = 0,24 m²».
    public static string Medida(string tipo, decimal? ancho, decimal? alto, string? unidad, decimal piezas, decimal cantidad) => tipo switch
    {
        Area => $"{Num(ancho ?? 0)} × {Num(alto ?? 0)} {unidad} × {Num(piezas)} = {Num(cantidad)} m²",
        Lineal => $"{Num(ancho ?? 0)} {unidad} × {Num(piezas)} = {Num(cantidad)} m",
        _ => MedidaSimple(Unidad, cantidad),
    };

    // Fase 20 (Fase 5): «2,5 L», «250 g», «3 unidades». Ya no se escribe a mano.
    public static string MedidaSimple(string tipo, decimal cantidad) => tipo switch
    {
        Volumen => $"{Num(cantidad)} L",
        Masa => $"{Num(cantidad)} g",
        _ => $"{Num(cantidad)} {(cantidad == 1 ? "unidad" : "unidades")}",
    };

    // La linea con la cantidad y la medida calculadas; igual si los datos no alcanzan (Validar lo explica). Una linea
    // antigua de m² o m escrita a mano (sin medidas) conserva su cantidad y su medida.
    public static EntradaMaterial Resolver(EntradaMaterial linea)
    {
        if (linea.Tipo is null) return linea;
        // Los litros y los gramos no se calculan con medidas: si llegan medidas o piezas, se ignoran y vale la cantidad.
        if (linea.Tipo is Volumen or Masa) linea = linea with { Ancho = null, Alto = null, UnidadMedidas = null, Piezas = null };
        if (!linea.PorMedidas)
        {
            return linea.Tipo is Volumen or Masa or Unidad && linea.Cantidad is decimal q && q > 0
                ? linea with { MedidaAplicada = MedidaSimple(linea.Tipo, q) }
                : linea;
        }
        if (!MedidasValidas(linea)) return linea with { Cantidad = null };
        var cantidad = Cantidad(linea.Tipo, linea.Ancho, linea.Alto, linea.UnidadMedidas, linea.Piezas);
        if (cantidad is not decimal c) return linea with { Cantidad = null };
        return linea with { Cantidad = c, MedidaAplicada = Medida(linea.Tipo, linea.Ancho, linea.Alto, linea.UnidadMedidas, linea.Piezas!.Value, c) };
    }

    private static bool EnRango(decimal? v) => v is decimal x && x > 0 && x <= MaxMedida && x == Math.Round(x, 2);

    public static bool MedidasValidas(EntradaMaterial l) => l.Tipo switch
    {
        Area => EnRango(l.Ancho) && EnRango(l.Alto) && l.UnidadMedidas is Centimetros or Metros && EnRango(l.Piezas),
        Lineal => EnRango(l.Ancho) && l.UnidadMedidas is Centimetros or Metros && EnRango(l.Piezas),
        _ => EnRango(l.Piezas),
    };
}

public static class ValidacionCotizacion
{
    public const int MaxLineas = 30;
    public const int MaxMedida = 100;
    public const decimal MaxCantidad = 100_000;
    public const decimal MaxCosto = 100_000_000;
    public const decimal MaxTotal = 2_000_000_000;
    public const int MaxObservaciones = 2000;
    public const int MaxMotivo = 500;

    public const string Aprobar = EstadosCotizacion.Aprobada;
    public const string Rechazar = EstadosCotizacion.Rechazada;

    public const string MensajeMaterial = "Uno de los materiales no existe o no está activo.";

    // Errores por campo, con las claves del formulario: materiales, materiales[0].cantidad, costoManoObra,
    // otrosCostos, costoInstalacion, costoTraslado, observaciones y total. Vacio si todo esta bien (los materiales se revisan contra la base).
    public static Dictionary<string, string[]> Validar(EntradaCotizacion entrada)
    {
        var errores = new Dictionary<string, string[]>();
        var lineas = entrada.Materiales ?? [];
        if (lineas.Count > MaxLineas)
            errores["materiales"] = [$"Una cotización admite hasta {MaxLineas} materiales."];
        else
        {
            for (var i = 0; i < lineas.Count; i++)
                ValidarLinea(lineas[i], $"materiales[{i}]", errores);
        }

        if (entrada.CostoManoObra is null)
            errores["costoManoObra"] = ["Indica el costo de mano de obra ($0 si no tiene)."];
        else if (!EsPesoEnRango(entrada.CostoManoObra.Value))
            errores["costoManoObra"] = [$"La mano de obra va en pesos, sin decimales, de $0 a {FormatoChile.Pesos((long)MaxCosto)}."];
        if (entrada.OtrosCostos is null)
            errores["otrosCostos"] = ["Indica los otros costos ($0 si no hay)."];
        else if (!EsPesoEnRango(entrada.OtrosCostos.Value))
            errores["otrosCostos"] = [$"Los otros costos van en pesos, sin decimales, de $0 a {FormatoChile.Pesos((long)MaxCosto)}."];
        if (entrada.CostoInstalacion is null)
            errores["costoInstalacion"] = ["Indica el costo de instalación ($0 si no tiene)."];
        else if (!EsPesoEnRango(entrada.CostoInstalacion.Value))
            errores["costoInstalacion"] = [$"La instalación va en pesos, sin decimales, de $0 a {FormatoChile.Pesos((long)MaxCosto)}."];
        if (entrada.CostoTraslado is null)
            errores["costoTraslado"] = ["Indica el costo de traslado ($0 si no tiene)."];
        else if (!EsPesoEnRango(entrada.CostoTraslado.Value))
            errores["costoTraslado"] = [$"El traslado va en pesos, sin decimales, de $0 a {FormatoChile.Pesos((long)MaxCosto)}."];
        if (entrada.DescuentoPorcentaje is decimal porcentaje)
        {
            if (porcentaje <= 0 || porcentaje >= 100 || porcentaje != Math.Round(porcentaje, 2))
                errores["descuento"] = ["El descuento en porcentaje va de 0,01 % a 99,99 %, con hasta 2 decimales."];
        }
        else if (entrada.Descuento is not decimal descuento || !EsPesoEnRango(descuento))
            errores["descuento"] = [$"El descuento va en pesos, sin decimales, de $0 a {FormatoChile.Pesos((long)MaxCosto)}."];
        if (entrada.RequiereInstalacion == false && entrada.CostoInstalacion is > 0 && !errores.ContainsKey("costoInstalacion"))
            errores["costoInstalacion"] = ["Sin instalación, el costo de instalación es $0."];
        if (entrada.Observaciones?.Trim().Length > MaxObservaciones)
            errores["observaciones"] = [$"Las observaciones admiten hasta {MaxObservaciones} caracteres."];

        // El total solo se calcula con montos validos: con valores fuera de rango la suma no tiene sentido.
        if (errores.Count == 0)
        {
            var total = Total(entrada);
            if (total <= 0)
                errores["total"] = ["El total de la cotización debe ser mayor que $0."];
            else if (total > MaxTotal)
                errores["total"] = [$"El total de la cotización no puede superar {FormatoChile.Pesos((long)MaxTotal)}."];
        }
        return errores;
    }

    private static bool MedidaEnRango(decimal? v) => v is decimal x && x > 0 && x <= CalculoMedidas.MaxMedida && x == Math.Round(x, 2);

    private static void ValidarLinea(EntradaMaterial linea, string campo, Dictionary<string, string[]> errores)
    {
        if (linea.IdMaterial <= 0)
            errores[$"{campo}.idMaterial"] = ["Elige el material."];
        if (linea.PorMedidas)
        {
            var antes = errores.Count;
            var tipo = linea.Tipo ?? CalculoMedidas.Unidad;
            if (tipo is CalculoMedidas.Area or CalculoMedidas.Lineal)
            {
                if (!MedidaEnRango(linea.Ancho))
                    errores[$"{campo}.ancho"] = [tipo == CalculoMedidas.Area ? "Indica el ancho, mayor que 0 y con hasta 2 decimales." : "Indica el largo, mayor que 0 y con hasta 2 decimales."];
                if (tipo == CalculoMedidas.Area && !MedidaEnRango(linea.Alto))
                    errores[$"{campo}.alto"] = ["Indica el alto, mayor que 0 y con hasta 2 decimales."];
                if (linea.UnidadMedidas is not (CalculoMedidas.Centimetros or CalculoMedidas.Metros))
                    errores[$"{campo}.unidadMedidas"] = ["Elige si las medidas van en centímetros o en metros."];
            }
            // Fase 20 (revisión): las piezas son un número entero, como en el campo numérico del editor.
            if (!MedidaEnRango(linea.Piezas) || linea.Piezas != Math.Floor(linea.Piezas!.Value))
                errores[$"{campo}.piezas"] = ["Indica cuántas piezas: un número entero mayor que 0."];
            // Con medidas mal escritas no se dice ademas que la cantidad calculada falta.
            if (errores.Count > antes)
            {
                if (linea.CostoUnitario is null)
                    errores[$"{campo}.costoUnitario"] = ["Indica el costo unitario ($0 si no tiene)."];
                return;
            }
        }
        if (linea.MedidaAplicada?.Trim().Length > MaxMedida)
            errores[$"{campo}.medidaAplicada"] = [$"La medida admite hasta {MaxMedida} caracteres."];
        var decimales = CalculoMedidas.Decimales(linea.Tipo);
        if (linea.Cantidad is not decimal cantidad || cantidad <= 0 || cantidad > MaxCantidad || cantidad != Math.Round(cantidad, decimales))
            errores[$"{campo}.cantidad"] = [decimales == 0
                ? "La cantidad es un número entero de piezas, mayor que 0 y como máximo 100.000."
                : $"La cantidad debe ser mayor que 0 y como máximo 100.000, con hasta {decimales} decimales."];
        if (linea.CostoUnitario is null)
            errores[$"{campo}.costoUnitario"] = ["Indica el costo unitario ($0 si no tiene)."];
        else if (!EsPesoEnRango(linea.CostoUnitario.Value))
            errores[$"{campo}.costoUnitario"] = [$"El costo unitario va en pesos, sin decimales, de $0 a {FormatoChile.Pesos((long)MaxCosto)}."];
    }

    private static bool EsPesoEnRango(decimal monto) => Reglas.EsMontoEnPesos(monto) && monto <= MaxCosto;

    // Fase 20 (Fase 5): la linea vale pesos enteros, con la mitad hacia arriba: 14,495 m² × $6.500 = $94.217,50 → $94.218.
    // La base calcula igual la columna subtotal (ROUND(cantidad × costo_unitario, 0)) y su trigger suma esos subtotales.
    public static decimal Subtotal(EntradaMaterial linea) =>
        Math.Round((linea.Cantidad ?? 0) * (linea.CostoUnitario ?? 0), 0, MidpointRounding.AwayFromZero);

    // La suma antes del descuento.
    public static decimal Suma(EntradaCotizacion entrada) =>
        (entrada.Materiales ?? []).Sum(Subtotal) + (entrada.CostoManoObra ?? 0) + (entrada.OtrosCostos ?? 0)
        + (entrada.CostoInstalacion ?? 0) + (entrada.CostoTraslado ?? 0);

    // Fase 20 (Fase 8): el descuento en pesos. En porcentaje se calcula sobre la suma y se redondea al peso (la mitad hacia
    // arriba); el monto que venga escrito se ignora. La base guarda siempre el monto en pesos (su total lo resta).
    public static decimal DescuentoEnPesos(EntradaCotizacion entrada) => entrada.DescuentoPorcentaje is decimal porcentaje
        ? Math.Round(Suma(entrada) * porcentaje / 100m, 0, MidpointRounding.AwayFromZero)
        : entrada.Descuento ?? 0;

    public static decimal Total(EntradaCotizacion entrada) => Suma(entrada) - DescuentoEnPesos(entrada);

    // Sin indicarlo, la requiere si se cobra instalacion.
    public static bool RequiereInstalacion(EntradaCotizacion entrada) => entrada.RequiereInstalacion ?? entrada.CostoInstalacion > 0;

    // El monto base del pedido es el total redondeado al peso, con la mitad hacia arriba.
    public static int Redondear(decimal total) => (int)Math.Round(total, 0, MidpointRounding.AwayFromZero);

    // decision: aprobada o rechazada. El personal indica por donde respondio el cliente; el cliente no
    // (siempre es la web). El motivo es opcional y solo se guarda si se rechaza.
    public static Dictionary<string, string[]> ValidarRespuesta(string? decision, string? via, string? motivo, bool delPersonal)
    {
        var errores = new Dictionary<string, string[]>();
        if (decision is not (Aprobar or Rechazar))
            errores["decision"] = ["Indica si la cotización se aprueba o se rechaza."];
        if (delPersonal && (via is null || !ViasRespuesta.DelPersonal.Contains(via)))
            errores["via"] = ["Indica por dónde respondió el cliente: teléfono, WhatsApp o en el local."];
        if (motivo?.Trim().Length > MaxMotivo)
            errores["motivo"] = [$"El motivo admite hasta {MaxMotivo} caracteres."];
        return errores;
    }

    // Filtros del listado: un valor desconocido es un error (400), no se ignora en silencio.
    public static Dictionary<string, string[]> ValidarFiltro(string? estado, string? orden)
    {
        var errores = new Dictionary<string, string[]>();
        if (!string.IsNullOrEmpty(estado) && !EstadosCotizacion.Existe(estado))
            errores["estado"] = [$"Estado inválido. Valores: {string.Join(", ", EstadosCotizacion.Todos)}."];
        if (!string.IsNullOrEmpty(orden) && orden is not ("fecha_desc" or "fecha_asc" or "total_desc"))
            errores["orden"] = ["Orden inválido. Valores: fecha_desc, fecha_asc, total_desc."];
        return errores;
    }

    public static string Numero(int idCotizacion) => $"#{idCotizacion.ToString(System.Globalization.CultureInfo.InvariantCulture)}";

    // Mensaje principal del 400: el error si hay uno solo; si no, uno general (el detalle va por campo).
    public static string Resumen(IReadOnlyDictionary<string, string[]> errores) =>
        errores.Count == 1 ? errores.First().Value[0] : "Revisa los datos de la cotización.";

    // Un texto opcional: sin espacios a los lados, y null si quedo vacio.
    public static string? Limpiar(string? texto) => string.IsNullOrWhiteSpace(texto) ? null : texto.Trim();
}
