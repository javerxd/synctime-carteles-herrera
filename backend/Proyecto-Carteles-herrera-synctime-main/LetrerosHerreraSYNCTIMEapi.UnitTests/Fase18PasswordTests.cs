using LetrerosHerreraSYNCTIMEapi.Services;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 18 (revisión con la profesora y observaciones del usuario, 9-12-2026): una sola regla de contraseña para todo el
// sistema, con un mensaje que dice qué falta. Ocho espacios se aceptaban al recuperar y después no servían para entrar.
public class Fase18PasswordTests
{
    [Theory]
    [InlineData("Letreros2026")]
    [InlineData("mi clave 2026")]          // los espacios del medio se permiten
    [InlineData("ñandú-azul-7")]
    public void LasQueCumplenSirven(string password)
    {
        Assert.True(AuthService.EsPasswordValida(password));
        Assert.Null(AuthService.ProblemaPassword(password));
    }

    [Theory]
    [InlineData("        ")]
    [InlineData("\t\t\t\t\t\t\t\t")]
    public void SoloEspacios_SeRechaza(string password) =>
        Assert.Equal(AuthService.MensajeSoloEspacios, AuthService.ProblemaPassword(password));

    [Theory]
    [InlineData(" Letreros2026")]
    [InlineData("Letreros2026 ")]
    public void EspacioAlInicioOAlFinal_SeRechaza(string password) =>
        Assert.Equal(AuthService.MensajeEspacioEnBorde, AuthService.ProblemaPassword(password));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Vacia_PideEscribirla(string? password) =>
        Assert.Equal(AuthService.MensajeVacia, AuthService.ProblemaPassword(password));

    [Fact]
    public void Corta_DiceElMinimo() =>
        Assert.Equal(AuthService.MensajeCorta, AuthService.ProblemaPassword("abc12"));

    [Fact]
    public void SinNumero_DiceQueFaltaUnNumero() =>
        Assert.Equal(AuthService.MensajeFaltaNumero, AuthService.ProblemaPassword("solo-letras"));

    [Fact]
    public void SinLetra_DiceQueFaltaUnaLetra() =>
        Assert.Equal(AuthService.MensajeFaltaLetra, AuthService.ProblemaPassword("12345678-90"));

    [Fact]
    public void SinLetraNiNumero_DiceLasDos() =>
        Assert.Equal(AuthService.MensajeFaltanAmbas, AuthService.ProblemaPassword("-.-.-.-.-"));

    [Theory]
    [InlineData("admin123")]
    [InlineData("ADMIN123")]
    [InlineData("password1")]
    [InlineData("12345678a")]
    public void Comun_SeRechazaSinImportarMayusculas(string password) =>
        Assert.Equal(AuthService.MensajeComun, AuthService.ProblemaPassword(password));

    [Fact]
    public void Larga_DiceElMaximoEnBytes() =>
        Assert.Equal(AuthService.MensajeLarga, AuthService.ProblemaPassword(new string('ñ', 36) + "1"));

    [Fact]
    public void LaReglaGeneralNombraTodo()
    {
        Assert.Contains("letra", AuthService.MensajePasswordInvalida);
        Assert.Contains("número", AuthService.MensajePasswordInvalida);
        Assert.Contains("espacio", AuthService.MensajePasswordInvalida);
    }
}

// Fase 18 (observación 4): la recuperación responde igual exista o no la cuenta, pero dice en qué tipo de cuenta buscó.
public class Fase18RecuperacionTests
{
    [Fact]
    public void ElMensajeDelClienteMandaAlPersonalASuRecuperacion()
    {
        var mensaje = LetrerosHerreraSYNCTIMEapi.Negocio.Ingreso.ReglasIngreso.MensajeRecuperacion("cliente", 15);
        Assert.Contains("cuenta de cliente", mensaje);
        Assert.Contains("recuperación del personal", mensaje);
        Assert.Contains("15 minutos", mensaje);
    }

    [Fact]
    public void ElMensajeDelPersonalMandaAlClienteASuRecuperacion()
    {
        var mensaje = LetrerosHerreraSYNCTIMEapi.Negocio.Ingreso.ReglasIngreso.MensajeRecuperacion("personal", 15);
        Assert.Contains("personal del taller", mensaje);
        Assert.Contains("Si eres cliente", mensaje);
    }
}

// Fase 18, bloque B: nombres repetidos sin importar mayúsculas, tildes ni espacios, y el motivo de una desactivación.
public sealed class Fase18MantenedoresTests
{
    [Theory]
    [InlineData("Acrílico", "acrilico")]
    [InlineData("ACRÍLICO  Azul", "acrilico azul")]
    [InlineData("  Vinílico ", "VINILICO")]
    public void NombresIguales_SinImportarMayusculasTildesNiEspacios(string a, string b) =>
        Assert.True(LetrerosHerreraSYNCTIMEapi.Negocio.Mantenedores.ValidacionMantenedores.MismoNombre(a, b));

    [Theory]
    [InlineData("Señal", "Senal")]
    [InlineData("Acrílico", "Acrílicos")]
    public void NombresDistintos(string a, string b) =>
        Assert.False(LetrerosHerreraSYNCTIMEapi.Negocio.Mantenedores.ValidacionMantenedores.MismoNombre(a, b));

    [Theory]
    [InlineData(null, false)]
    [InlineData("    ", false)]
    [InlineData("ab", false)]
    [InlineData(" Ya no se ofrece ", true)]
    public void Motivo(string? motivo, bool valido) =>
        Assert.Equal(valido, LetrerosHerreraSYNCTIMEapi.Negocio.Mantenedores.ValidacionMantenedores.ProblemaMotivo(motivo) is null);

    [Fact]
    public void Motivo_DeMasDe200_SeRechaza() =>
        Assert.NotNull(LetrerosHerreraSYNCTIMEapi.Negocio.Mantenedores.ValidacionMantenedores.ProblemaMotivo(new string('a', 201)));
}
