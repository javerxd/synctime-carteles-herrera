using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace LetrerosHerreraSYNCTIMEapi.Services;

public class AuthService
{
    private readonly IConfiguration _configuration;

    public AuthService(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public const string MensajePasswordInvalida =
        "La contraseña debe tener entre 8 y 72 caracteres (cada letra con tilde o ñ cuenta como dos), al menos una letra y un número, "
        + "no empezar ni terminar con un espacio y no ser una contraseña común.";
    public const string MensajeVacia = "Escribe una contraseña.";
    public const string MensajeSoloEspacios = "La contraseña no puede ser solo espacios.";
    public const string MensajeEspacioEnBorde = "La contraseña no puede empezar ni terminar con un espacio.";
    public const string MensajeCorta = "La contraseña debe tener al menos 8 caracteres.";
    public const string MensajeLarga = "La contraseña puede tener hasta 72 caracteres (cada letra con tilde o ñ cuenta como dos).";
    public const string MensajeFaltaLetra = "A la contraseña le falta al menos una letra.";
    public const string MensajeFaltaNumero = "A la contraseña le falta al menos un número.";
    public const string MensajeFaltanAmbas = "A la contraseña le faltan al menos una letra y un número.";
    public const string MensajeComun = "Esa contraseña es muy común y fácil de adivinar. Elige otra.";

    // Las más usadas (y las del propio sistema), en minúsculas. Corta a propósito: basta para frenar lo obvio.
    private static readonly HashSet<string> PasswordsComunes =
    [
        "admin123", "admin1234", "administrador1", "password1", "password123", "contraseña1", "contrasena1", "contraseña123",
        "contrasena123", "12345678a", "a12345678", "123456789a", "qwerty123", "qwerty12", "abc12345", "abcd1234", "usuario123",
        "letreros1", "letreros123", "synctime1", "synctime123", "herrera123", "cliente123", "dueno123", "dueño123", "1q2w3e4r",
    ];

    // Una sola regla para todo el sistema (fase 18). Devuelve null si sirve, o el mensaje de lo que falta.
    // BCrypt solo considera los primeros 72 bytes: el maximo se cuenta en bytes UTF-8 (fase 17, revision de seguridad L5). Si se
    // contaran letras, lo que pasa de 72 bytes se ignoraria sin aviso y dos contraseñas con el mismo comienzo abririan la cuenta.
    // Los espacios del medio se permiten; al inicio o al final no, porque el ingreso rechaza la contraseña en blanco y un
    // espacio de mas al copiarla dejaria a la persona fuera sin saber por que. No se recorta: se guardaria otra contraseña.
    public static string? ProblemaPassword(string? password)
    {
        if (string.IsNullOrEmpty(password))
            return MensajeVacia;
        if (string.IsNullOrWhiteSpace(password))
            return MensajeSoloEspacios;
        if (char.IsWhiteSpace(password[0]) || char.IsWhiteSpace(password[^1]))
            return MensajeEspacioEnBorde;
        if (password.Length < 8)
            return MensajeCorta;
        if (Encoding.UTF8.GetByteCount(password) > 72)
            return MensajeLarga;
        var tieneLetra = password.Any(char.IsLetter);
        var tieneNumero = password.Any(char.IsDigit);
        if (!tieneLetra && !tieneNumero)
            return MensajeFaltanAmbas;
        if (!tieneLetra)
            return MensajeFaltaLetra;
        if (!tieneNumero)
            return MensajeFaltaNumero;
        if (PasswordsComunes.Contains(password.ToLowerInvariant()))
            return MensajeComun;
        return null;
    }

    public static bool EsPasswordValida(string? password) => ProblemaPassword(password) is null;

    public string HashPassword(string password) =>
        BCrypt.Net.BCrypt.HashPassword(password);

    public bool VerifyPassword(string password, string passwordHash) =>
        BCrypt.Net.BCrypt.Verify(password, passwordHash);

    // Hash de una contraseña que nadie tiene, para gastar el mismo tiempo cuando la cuenta no existe.
    private static readonly Lazy<string> HashFicticio = new(() => BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString("N")));

    // true solo si hay hash y la contraseña coincide; sin hash igual se calcula uno (tiempo parejo).
    public bool VerificarOFingir(string password, string? passwordHash)
    {
        if (passwordHash is null)
        {
            BCrypt.Net.BCrypt.Verify(password, HashFicticio.Value);
            return false;
        }
        return BCrypt.Net.BCrypt.Verify(password, passwordHash);
    }

    public string CreateTokenEmpleado(Models.Empleado empleado)
    {
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, empleado.IdEmpleado.ToString()),
            new Claim(ClaimTypes.NameIdentifier, empleado.IdEmpleado.ToString()),
            new Claim(ClaimTypes.Name, $"{empleado.Nombre} {empleado.Apellido}"),
            new Claim(ClaimTypes.Email, empleado.Email),
            new Claim(ClaimTypes.Role, empleado.Rol),
            new Claim("user_type", "empleado")
        };
        return GenerateToken(claims);
    }

    public string CreateTokenCliente(Models.Cliente cliente)
    {
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, cliente.IdCliente.ToString()),
            new Claim(ClaimTypes.NameIdentifier, cliente.IdCliente.ToString()),
            new Claim(ClaimTypes.Name, $"{cliente.Nombre} {cliente.Apellido}"),
            new Claim(ClaimTypes.Email, cliente.Email ?? ""),
            new Claim(ClaimTypes.Role, "cliente"),
            new Claim("user_type", "cliente")
        };
        return GenerateToken(claims);
    }

    private string GenerateToken(Claim[] claims)
    {
        var key = _configuration["Jwt:Key"] ?? throw new InvalidOperationException("Jwt:Key not configured.");
        var issuer = _configuration["Jwt:Issuer"] ?? throw new InvalidOperationException("Jwt:Issuer not configured.");
        var audience = _configuration["Jwt:Audience"] ?? throw new InvalidOperationException("Jwt:Audience not configured.");
        // Fase 6 (RNFP08): token de acceso corto; la sesion continua con el token de renovacion.
        var expMinutes = int.TryParse(_configuration["Jwt:ExpirationMinutes"], out var m) && m > 0 ? m : 15;

        var securityKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key));
        var credentials = new SigningCredentials(securityKey, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(expMinutes),
            signingCredentials: credentials);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
