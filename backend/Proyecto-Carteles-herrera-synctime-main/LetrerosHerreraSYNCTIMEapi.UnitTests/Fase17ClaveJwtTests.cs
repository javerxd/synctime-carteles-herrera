using LetrerosHerreraSYNCTIMEapi.Api;
using Microsoft.Extensions.Configuration;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 17 (revisión de seguridad, M1; decisión del usuario en la parada A, 6-12-2026): la clave que firma los tokens se revisa al
// arrancar. Una clave corta o el texto de ejemplo de una plantilla permitirían falsificar sesiones; es preferible que la API no arranque.
public class Fase17ClaveJwtTests
{
    private static IConfiguration Con(string? clave) =>
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Jwt:Key"] = clave }).Build();

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void SinClave_NoArranca(string? clave) =>
        Assert.Contains("Jwt:Key", Assert.Throws<InvalidOperationException>(() => ConfiguracionDespliegue.ClaveJwt(Con(clave))).Message);

    [Fact]
    public void UnaClaveDeMenosDe32Bytes_NoArranca()
    {
        var corta = new string('k', 31);
        var error = Assert.Throws<InvalidOperationException>(() => ConfiguracionDespliegue.ClaveJwt(Con(corta)));
        Assert.Contains("32 bytes", error.Message);
        Assert.DoesNotContain(corta, error.Message);
    }

    [Fact]
    public void LosBytesSeCuentanEnUtf8_NoEnLetras()
    {
        // 16 letras con tilde son 32 bytes en UTF-8: alcanza.
        Assert.Equal(new string('é', 16), ConfiguracionDespliegue.ClaveJwt(Con(new string('é', 16))));
    }

    [Theory]
    [InlineData("CAMBIE_ESTA_CLAVE_POR_UNA_DE_AL_MENOS_32_CARACTERES")]
    [InlineData("cambie-por-una-clave-larga-y-aleatoria-de-produccion")]
    public void ElTextoDeEjemplo_NoArranca(string ejemplo)
    {
        var error = Assert.Throws<InvalidOperationException>(() => ConfiguracionDespliegue.ClaveJwt(Con(ejemplo)));
        Assert.DoesNotContain(ejemplo, error.Message);
    }

    [Fact]
    public void UnaClaveAlAzarDe48Bytes_Sirve()
    {
        var clave = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(48));
        Assert.Equal(clave, ConfiguracionDespliegue.ClaveJwt(Con(clave)));
    }
}
