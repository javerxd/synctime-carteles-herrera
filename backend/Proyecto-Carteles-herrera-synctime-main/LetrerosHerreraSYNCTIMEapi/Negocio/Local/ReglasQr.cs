using System.Security.Cryptography;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Local;

// Fase 20 (Personal): el QR de la puerta lleva un codigo propio. Regenerarlo cambia el codigo y el impreso antes deja
// de servir. No es un secreto (va pegado en la puerta): solo sirve para retirar un QR que ya no se quiere.
public static class ReglasQr
{
    // Intercalacion que distingue mayusculas, para comparar el codigo en la base.
    public const string Intercalacion = "Latin1_General_100_CS_AS";

    public const int Largo = 16;
    private const string Alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

    public static string NuevoCodigo() => RandomNumberGenerator.GetString(Alfabeto, Largo);

    public static bool FormatoValido(string? codigo) =>
        codigo is { Length: Largo } && codigo.All(char.IsAsciiLetterOrDigit);
}
