using LetrerosHerreraSYNCTIMEapi.Negocio.Ingreso;
using LetrerosHerreraSYNCTIMEapi.Services;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 17 (RFS03, RNFP13, RNFO10): reglas del ingreso con contraseña y de la recuperación de la cuenta, que salieron
// de Endpoints/AuthApi.cs al pasarlo a capas. El comportamiento no cambia: mismos mensajes, mismos largos y mismas
// claves del límite por cuenta.
public class IngresoTests
{
    private const string FaltanDatos = "Escribe tu correo y tu contraseña.";
    private const string DemasiadoLargo = "El correo o la contraseña superan el largo permitido.";

    [Theory]
    [InlineData(null, "clave")]
    [InlineData("", "clave")]
    [InlineData("   ", "clave")]
    [InlineData("ana@correo.test", null)]
    [InlineData("ana@correo.test", "")]
    [InlineData("ana@correo.test", "   ")]
    public void SinCorreoOSinContraseña_PideEscribirlos(string? cuenta, string? password) =>
        Assert.Equal(FaltanDatos, ReglasIngreso.RevisarCredenciales(cuenta, password));

    [Fact]
    public void UnCorreoMasLargoQueElPermitido_SeRechazaSinConsultarNada() =>
        Assert.Equal(DemasiadoLargo, ReglasIngreso.RevisarCredenciales(new string('a', ReglasIngreso.LargoMaximoCuenta + 1), "clave"));

    [Fact]
    public void UnaContraseñaMasLargaQueLaPermitida_SeRechazaSinConsultarNada() =>
        Assert.Equal(DemasiadoLargo, ReglasIngreso.RevisarCredenciales("ana@correo.test", new string('x', ReglasIngreso.LargoMaximoPassword + 1)));

    [Fact]
    public void LosLargosJustoEnElLimite_SeAceptan() =>
        Assert.Null(ReglasIngreso.RevisarCredenciales(new string('a', ReglasIngreso.LargoMaximoCuenta), new string('x', ReglasIngreso.LargoMaximoPassword)));

    [Fact]
    public void LosLargosSonLosDeSiempre()
    {
        Assert.Equal(254, ReglasIngreso.LargoMaximoCuenta);
        Assert.Equal(200, ReglasIngreso.LargoMaximoPassword);
    }

    [Theory]
    [InlineData(" Ana.Perez@Correo.TEST ", "ana.perez@correo.test")]
    [InlineData("ana@correo.test", "ana@correo.test")]
    [InlineData(null, "")]
    public void ElCorreoSeNormaliza_SinEspaciosYEnMinusculas(string? correo, string esperado) =>
        Assert.Equal(esperado, ReglasIngreso.NormalizarCorreo(correo));

    // ── Claves del límite por cuenta: cuentan los fallos exista o no la cuenta ──

    [Fact]
    public void LaClaveDelPersonal_UsaElCorreoNormalizado() =>
        Assert.Equal("empleado:ana@correo.test", ReglasIngreso.ClavePersonal(" Ana@Correo.TEST "));

    [Fact]
    public void LaClaveDelCliente_UsaElCorreoNormalizado() =>
        Assert.Equal("cliente:ana@correo.test", ReglasIngreso.ClaveCliente(" Ana@Correo.TEST "));

    [Fact]
    public void ElMismoCorreo_TieneLimitesSeparadosParaPersonalClienteYRecuperacion()
    {
        var claves = new[]
        {
            ReglasIngreso.ClavePersonal("ana@correo.test"),
            ReglasIngreso.ClaveCliente("ana@correo.test"),
            ReglasIngreso.ClaveRecuperacion(ReglasIngreso.TipoCliente, "ana@correo.test"),
            ReglasIngreso.ClaveRecuperacion(ReglasIngreso.TipoPersonal, "ana@correo.test")
        };
        Assert.Equal(claves.Length, claves.Distinct().Count());
    }

    [Fact]
    public void LaClaveDeRecuperacion_LlevaElTipoYElCorreoNormalizado() =>
        Assert.Equal("recuperacion:personal:ana@correo.test", ReglasIngreso.ClaveRecuperacion("personal", " ANA@correo.test"));

    // ── Tipo de cuenta en la recuperación ──

    [Theory]
    [InlineData("cliente")]
    [InlineData("personal")]
    public void LosDosTiposDeCuenta_SonValidos(string tipo) => Assert.True(ReglasIngreso.TipoDeCuentaValido(tipo));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Cliente")]
    [InlineData("empleado")]
    [InlineData("admin")]
    public void OtroTipoDeCuenta_NoEsValido(string? tipo) => Assert.False(ReglasIngreso.TipoDeCuentaValido(tipo));

    // ── Una sola fuente: los servicios de la cuenta usan las mismas constantes y la misma normalización ──

    [Fact]
    public void LosServiciosDeLaCuenta_UsanLasMismasReglas()
    {
        Assert.Equal(ReglasIngreso.TipoCliente, ServicioCodigosCuenta.TipoCliente);
        Assert.Equal(ReglasIngreso.TipoPersonal, ServicioCodigosCuenta.TipoPersonal);
        Assert.Equal(ReglasIngreso.NormalizarCorreo(" A@B.TEST "), ServicioCodigosCuenta.NormalizarCorreo(" A@B.TEST "));
    }
}
