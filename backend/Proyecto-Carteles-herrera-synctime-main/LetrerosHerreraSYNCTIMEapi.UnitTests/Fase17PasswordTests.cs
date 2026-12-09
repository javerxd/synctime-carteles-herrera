using LetrerosHerreraSYNCTIMEapi.Services;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 17 (revisión de seguridad, L5; decisión del usuario en la parada A, 6-12-2026): BCrypt solo lee los primeros 72 BYTES. Con
// tildes o ñ (2 bytes en UTF-8), una contraseña de 72 letras pasa de 72 bytes y lo que sobra se ignoraría sin aviso: dos
// contraseñas distintas que comparten el comienzo abrirían la misma cuenta. Por eso el límite se cuenta en bytes.
public class Fase17PasswordTests
{
    [Fact]
    public void SetentaYDosCaracteresSinTilde_Sirven() =>
        Assert.True(AuthService.EsPasswordValida(new string('a', 71) + "1"));

    [Fact]
    public void SetentaYDosLetrasConÑ_SonMasDe72Bytes_YSeRechazan() =>
        Assert.False(AuthService.EsPasswordValida(new string('ñ', 72)));

    [Fact]
    public void TreintaYCincoÑMasDos_Son72Bytes_YSirven() =>
        Assert.True(AuthService.EsPasswordValida(new string('ñ', 35) + "1a"));

    [Fact]
    public void TreintaYSieteLetrasConÑ_Son74Bytes_YSeRechazan() =>
        Assert.False(AuthService.EsPasswordValida(new string('ñ', 37)));

    [Theory]
    [InlineData(null)]
    [InlineData("1234567")]
    public void LasCortasSeSiguenRechazando(string? password) =>
        Assert.False(AuthService.EsPasswordValida(password));

    [Fact]
    public void ElMensajeExplicaQueLasTildesCuentanDoble() =>
        Assert.Contains("tilde", AuthService.MensajePasswordInvalida);
}
