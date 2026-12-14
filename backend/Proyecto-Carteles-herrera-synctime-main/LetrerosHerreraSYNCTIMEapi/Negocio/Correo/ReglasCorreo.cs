using System.Globalization;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Correo;

// Una lista de direcciones escrita a mano ("a@b.cl; c@d.cl"), como la de los avisos del taller.
public static class ListaDeCorreos
{
    private static readonly char[] Separadores = [';', ','];

    // Devuelve las direcciones validas, sin repetir (sin distinguir mayusculas), en el orden escrito.
    // Las invalidas se cuentan para avisar, pero no se devuelven: un error de tipeo no debe impedir
    // que el aviso llegue a las demas.
    public static IReadOnlyList<string> Separar(string? texto, out int invalidos)
    {
        invalidos = 0;
        var validas = new List<string>();
        if (string.IsNullOrWhiteSpace(texto))
            return validas;

        foreach (var parte in texto.Split(Separadores, StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            if (!Reglas.EsCorreo(parte))
                invalidos++;
            else if (!validas.Contains(parte, StringComparer.OrdinalIgnoreCase))
                validas.Add(parte);
        }
        return validas;
    }
}

// Cuanto esperar antes de volver a intentar un envio fallido. Crece con cada intento, para no insistir
// contra un servidor caido ni hacer que la cuenta parezca sospechosa por demasiados intentos seguidos.
public static class PoliticaReintentos
{
    private static readonly TimeSpan[] Esperas =
    [
        TimeSpan.FromMinutes(1),
        TimeSpan.FromMinutes(5),
        TimeSpan.FromMinutes(15),
        TimeSpan.FromMinutes(60),
        TimeSpan.FromMinutes(180)
    ];

    // null: no queda otro intento. Si el problema es del servidor o de la cuenta (caido, sin conexion,
    // contraseña cambiada), el correo no tiene la culpa: se sigue intentando cada 3 horas sin agotar
    // los intentos, para que el aviso salga en cuanto se arregle. Solo un fallo propio del mensaje los agota.
    // Fase 20 (Fase 8): un codigo de verificacion o de recuperacion es urgente (la persona lo espera en pantalla):
    // se reintenta al minuto y despues cada 2 minutos, tambien con el servidor caido.
    private static readonly TimeSpan[] EsperasUrgentes = [TimeSpan.FromMinutes(1), TimeSpan.FromMinutes(2)];

    // Pasada esta vigencia (la del codigo de recuperacion), un codigo ya no sirve: no se manda tarde.
    public static readonly TimeSpan VigenciaUrgente = TimeSpan.FromMinutes(15);

    public static TimeSpan? Espera(int intentosRealizados, int maximoIntentos, bool problemaDelServidor = false, bool urgente = false,
        TimeSpan? antiguedad = null)
    {
        if (intentosRealizados >= maximoIntentos && !problemaDelServidor)
            return null;
        if (urgente && antiguedad >= VigenciaUrgente)
            return null;
        var esperas = urgente ? EsperasUrgentes : Esperas;
        return esperas[Math.Clamp(intentosRealizados - 1, 0, esperas.Length - 1)];
    }
}

// Fase 20 (Fase 8): los codigos (verificacion y recuperacion) salen antes que cualquier otro correo de la cola.
public static class PrioridadCorreo
{
    private static readonly HashSet<string> Urgentes = [TiposCorreo.VerificacionCorreo, TiposCorreo.RecuperacionCuenta];

    public static IReadOnlyCollection<string> TiposUrgentes => Urgentes;

    public static bool EsUrgente(string? tipo) => tipo is not null && Urgentes.Contains(tipo);

    // 0 primero.
    public static int Orden(string? tipo) => EsUrgente(tipo) ? 0 : 1;
}

// Fase 20 (Fase 8): el aviso rojo «correos en pausa» del panel. Hay pausa si el enviador no esta configurado o si un correo
// pendiente quedo esperando por un problema del servidor o de la cuenta (no por un fallo del propio mensaje).
public static class PausaCorreo
{
    // Las categorias de ClasificadorFallos que detienen la cola.
    private static readonly string[] DeLaCuenta = ["autenticacion", "remitente", "servidor", "conexion", "tiempo_agotado"];

    public static bool DetieneLaCola(string? ultimoError) =>
        ultimoError is not null && DeLaCuenta.Any(c => ultimoError.StartsWith(c + ":", StringComparison.Ordinal));

    // null: no hay pausa. Si no, el motivo para mostrar (sin la categoria tecnica del principio).
    public static string? Motivo(bool listo, string? motivoNoListo, string? ultimoErrorPendiente)
    {
        if (!listo)
            return $"El correo no está configurado: {motivoNoListo}";
        if (!DetieneLaCola(ultimoErrorPendiente))
            return null;
        var separador = ultimoErrorPendiente!.IndexOf(':');
        return ultimoErrorPendiente[(separador + 1)..].Trim();
    }

    // Con varios pendientes (del mas reciente al mas antiguo): el primero que detiene la cola da el motivo.
    public static string? MotivoDe(bool listo, string? motivoNoListo, IEnumerable<string?> erroresPendientes) =>
        Motivo(listo, motivoNoListo, erroresPendientes.FirstOrDefault(DetieneLaCola));
}

// Telefono chileno de 9 digitos, para mostrarlo legible y ofrecer llamar o escribir por WhatsApp.
public sealed record TelefonoChile(string Legible, string Internacional, bool EsCelular)
{
    public static TelefonoChile? Interpretar(string? telefono)
    {
        if (!Reglas.EsTelefono(telefono))
            return null;

        var digitos = new string(telefono!.Where(char.IsAsciiDigit).ToArray());
        if (digitos.Length == 11 && digitos.StartsWith("56", StringComparison.Ordinal))
            digitos = digitos[2..];

        // Los celulares empiezan con 9 (+56 9 1234 5678); los fijos, con el codigo de area (+56 2 2234 5678).
        var legible = $"+56 {digitos[0]} {digitos[1..5]} {digitos[5..]}";
        return new TelefonoChile(legible, $"+56{digitos}", digitos[0] == '9');
    }

    public string EnlaceWhatsApp => $"https://wa.me/{Internacional[1..]}";
    public string EnlaceLlamada => $"tel:{Internacional}";
}

// Fechas y horas como se escriben en Chile (RNFO05).
public static class FormatoChile
{
    private static readonly CultureInfo Cultura = CultureInfo.GetCultureInfo("es-CL");

    public static string Fecha(DateTime fecha) => fecha.ToString("dd-MM-yyyy", Cultura);
    public static string Hora(DateTime fecha) => fecha.ToString("HH:mm", Cultura);

    // Medidas guardadas en milimetros, mostradas en centimetros como en la portada.
    public static string Centimetros(int milimetros) => (milimetros / 10m).ToString("0.#", Cultura);

    // Fase 8: pesos chilenos enteros, con punto de miles: «$1.234.567».
    public static string Pesos(long monto) => $"${monto.ToString("#,0", Cultura)}";
}
