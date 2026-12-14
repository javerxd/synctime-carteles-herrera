namespace LetrerosHerreraSYNCTIMEapi.Negocio.Ingreso;

// Fase 17 (RFS03, RNFP13): reglas del ingreso con contraseña y de la recuperación de la cuenta. Salieron de
// Endpoints/AuthApi.cs al pasarlo a capas; los mensajes, los largos y las claves del límite son los de siempre.
public static class ReglasIngreso
{
    public const string TipoCliente = "cliente";
    public const string TipoPersonal = "personal";

    // Largos razonables de un correo y de una contraseña. Lo que los supera se rechaza sin consultar nada.
    public const int LargoMaximoCuenta = 254;
    public const int LargoMaximoPassword = 200;

    public const string MensajeFaltanDatos = "Escribe tu correo y tu contraseña.";
    public const string MensajeDemasiadoLargo = "El correo o la contraseña superan el largo permitido.";

    // null si se puede intentar el ingreso; si no, el mensaje para la persona.
    public static string? RevisarCredenciales(string? cuenta, string? password)
    {
        if (string.IsNullOrWhiteSpace(cuenta) || string.IsNullOrWhiteSpace(password))
            return MensajeFaltanDatos;
        if (cuenta.Length > LargoMaximoCuenta || password.Length > LargoMaximoPassword)
            return MensajeDemasiadoLargo;
        return null;
    }

    public static string NormalizarCorreo(string? correo) => (correo ?? "").Trim().ToLowerInvariant();

    public static bool TipoDeCuentaValido(string? tipo) => tipo is TipoCliente or TipoPersonal;

    // Fase 20: la recuperacion es una sola para todos; sin tipo se busca primero en el personal y luego en los clientes.
    // El tipo sigue aceptandose para los enlaces antiguos.
    public static bool TipoDeRecuperacionValido(string? tipo) => string.IsNullOrWhiteSpace(tipo) || TipoDeCuentaValido(tipo);

    public static string? TipoDeRecuperacion(string? tipo) => string.IsNullOrWhiteSpace(tipo) ? null : tipo;

    // Fase 18 (observación 4): la respuesta sigue siendo la misma exista o no la cuenta (RNFP13: no revela quién tiene una),
    // pero dice en qué tipo de cuenta se buscó y dónde recuperar la otra. Un correo del personal en la recuperación de
    // clientes no recibía nada y la persona no sabía por qué.
    public static string MensajeRecuperacion(string? tipo, int minutosVigencia) => tipo switch
    {
        TipoPersonal => $"Si ese correo pertenece a una cuenta del personal del taller, te enviamos un código. Revisa tu bandeja de entrada y la de correo no deseado; vence en {minutosVigencia} minutos. Si eres cliente, recupera tu contraseña desde «Ingresar» de clientes.",
        TipoCliente => $"Si ese correo pertenece a una cuenta de cliente, te enviamos un código. Revisa tu bandeja de entrada y la de correo no deseado; vence en {minutosVigencia} minutos. Si eres del taller, usa la recuperación del personal.",
        _ => $"Si ese correo pertenece a una cuenta, te enviamos un código. Revisa tu bandeja de entrada y la de correo no deseado; vence en {minutosVigencia} minutos."
    };

    // Claves del límite por cuenta. Cuentan los fallos exista o no la cuenta, así el límite no revela quién tiene una.
    public static string ClavePersonal(string? correo) => $"empleado:{NormalizarCorreo(correo)}";
    public static string ClaveCliente(string? correo) => $"cliente:{NormalizarCorreo(correo)}";
    public static string ClaveRecuperacion(string? tipo, string? correo) => $"recuperacion:{TipoDeRecuperacion(tipo) ?? "todas"}:{NormalizarCorreo(correo)}";
}
