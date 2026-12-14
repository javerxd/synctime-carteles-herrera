using LetrerosHerreraSYNCTIMEapi.Negocio.Correo;
using LetrerosHerreraSYNCTIMEapi.Negocio.Cuentas;
using LetrerosHerreraSYNCTIMEapi.Negocio.Solicitudes;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 20 (revisión de la profesora Morelia): cotizar sin cuenta y cuentas deshabilitadas, sin base de datos.
public class Fase20SolicitudPublicaTests
{
    private static AsociacionSolicitudPublica.Candidato Activo(int id, string? correo = null, string telefono = "912345678") =>
        new(id, Activo: true, correo, telefono);

    private static AsociacionSolicitudPublica.Candidato Deshabilitado(int id, string? correo = null, string telefono = "912345678") =>
        new(id, Activo: false, correo, telefono);

    // ── Decisión A: a qué cliente se une una solicitud sin cuenta ──

    [Fact]
    public void SinCoincidencias_SeCreaUnClienteSinCuenta()
    {
        var decision = AsociacionSolicitudPublica.Decidir(porCorreo: null, porTelefono: null, "ana@correo.cl", "912345678");

        Assert.IsType<AsociacionSolicitudPublica.Decision.CrearCliente>(decision);
    }

    [Fact]
    public void ConElCorreoDeUnCliente_SeUneAEse_YElCorreoCoincide()
    {
        var decision = AsociacionSolicitudPublica.Decidir(Activo(7, "ana@correo.cl", "912345678"), porTelefono: null, "ana@correo.cl", "912345678");

        var usar = Assert.IsType<AsociacionSolicitudPublica.Decision.UsarCliente>(decision);
        Assert.Equal(7, usar.IdCliente);
        Assert.False(usar.CorreoDistinto);
        Assert.False(usar.TelefonoDistinto);
    }

    [Fact]
    public void ConElCorreoDeUnCliente_YOtroTelefono_MarcaElTelefonoDistinto()
    {
        var decision = AsociacionSolicitudPublica.Decidir(Activo(7, "ana@correo.cl", "911111111"), porTelefono: null, "ana@correo.cl", "922222222");

        var usar = Assert.IsType<AsociacionSolicitudPublica.Decision.UsarCliente>(decision);
        Assert.False(usar.CorreoDistinto);
        Assert.True(usar.TelefonoDistinto);
    }

    [Fact]
    public void SoloConElTelefonoDeOtroCliente_SeUneAEse_ConElCorreoDistinto()
    {
        var decision = AsociacionSolicitudPublica.Decidir(porCorreo: null, Activo(9, "otra@correo.cl", "912345678"), "ana@correo.cl", "912345678");

        var usar = Assert.IsType<AsociacionSolicitudPublica.Decision.UsarCliente>(decision);
        Assert.Equal(9, usar.IdCliente);
        Assert.True(usar.CorreoDistinto);
        Assert.False(usar.TelefonoDistinto);
    }

    [Fact]
    public void SoloConElTelefonoDeUnClienteSinCorreo_ElCorreoTambienCuentaComoDistinto()
    {
        var decision = AsociacionSolicitudPublica.Decidir(porCorreo: null, Activo(9, correo: null), "ana@correo.cl", "912345678");

        Assert.True(Assert.IsType<AsociacionSolicitudPublica.Decision.UsarCliente>(decision).CorreoDistinto);
    }

    // ── Decisión B: el correo o el teléfono de una cuenta deshabilitada ──

    [Fact]
    public void ElCorreoDeUnaCuentaDeshabilitada_SeRechaza() =>
        Assert.IsType<AsociacionSolicitudPublica.Decision.CuentaDeshabilitada>(
            AsociacionSolicitudPublica.Decidir(Deshabilitado(3, "ana@correo.cl"), porTelefono: null, "ana@correo.cl", "912345678"));

    [Fact]
    public void ElTelefonoDeUnaCuentaDeshabilitada_SeRechaza_AunqueElCorreoSeaDeOtraActiva() =>
        Assert.IsType<AsociacionSolicitudPublica.Decision.CuentaDeshabilitada>(
            AsociacionSolicitudPublica.Decidir(Activo(1, "ana@correo.cl", "911111111"), Deshabilitado(2, "otro@correo.cl", "912345678"),
                "ana@correo.cl", "912345678"));

    // ── Contra solicitudes falsas: también por correo ──

    [Fact]
    public void LaRegla_FrenaAlLlegarAlTopeDelCorreo()
    {
        Assert.False(ReglaContraSolicitudesFalsas.Frena(new(0, 0, EnviosRecientesDelCorreo: 2), maxEnviosPorCorreo: 3));
        Assert.True(ReglaContraSolicitudesFalsas.Frena(new(0, 0, EnviosRecientesDelCorreo: 3), maxEnviosPorCorreo: 3));
    }

    [Fact]
    public void ElTopePorCorreo_NuncaBajaDeUno() =>
        Assert.True(ReglaContraSolicitudesFalsas.Frena(new(0, 0, EnviosRecientesDelCorreo: 1), maxEnviosPorCorreo: 0));

    // Fase 2: el tope por correo cuenta los alias como el mismo correo (+etiqueta en cualquier dominio; puntos en Gmail).
    [Theory]
    [InlineData("ana@correo.cl", "ana@correo.cl")]
    [InlineData("Ana+cotiza@Correo.cl", "ana@correo.cl")]
    [InlineData("a.n.a+1@gmail.com", "ana@gmail.com")]
    [InlineData("A.Na@GoogleMail.com", "ana@gmail.com")]
    [InlineData("a.na@correo.cl", "a.na@correo.cl")]
    [InlineData("+solo@correo.cl", "+solo@correo.cl")]
    [InlineData("ana@gmail.com.", "ana@gmail.com")]
    public void LaClaveDelCorreo_JuntaLosAlias(string correo, string clave) =>
        Assert.Equal(clave, ReglaContraSolicitudesFalsas.ClaveCorreo(correo));

    // ── Validación de los datos de contacto del formulario público ──

    [Fact]
    public void UnContactoValido_NoTieneErrores() =>
        Assert.Empty(ValidacionSolicitudPublica.Validar(new("Ana", "Pérez", "9 1234 5678", "ana@correo.cl", true, true)));

    [Theory]
    [InlineData(null, "Pérez", "912345678", "ana@correo.cl", "nombre")]
    [InlineData("Ana", "", "912345678", "ana@correo.cl", "apellido")]
    [InlineData("Ana", "Pérez", "1234", "ana@correo.cl", "telefono")]
    [InlineData("Ana", "Pérez", null, "ana@correo.cl", "telefono")]
    [InlineData("Ana", "Pérez", "912345678", "no-es-correo", "correo")]
    [InlineData("Ana", "Pérez", "912345678", null, "correo")]
    public void CadaCampoDeContacto_SeValida(string? nombre, string? apellido, string? telefono, string? correo, string campo) =>
        Assert.Contains(campo, ValidacionSolicitudPublica.Validar(new(nombre, apellido, telefono, correo, true, true)).Keys);

    [Fact]
    public void SinAceptarTerminosYPrivacidad_NoSeEnvia()
    {
        var errores = ValidacionSolicitudPublica.Validar(new("Ana", "Pérez", "912345678", "ana@correo.cl", AceptaTerminos: false, AceptaPrivacidad: false));

        Assert.Contains("aceptaTerminosYPrivacidad", errores.Keys);
    }

    // ── Cuentas deshabilitadas: el texto exacto del correo y del ingreso ──

    public const string TextoDeshabilitada =
        "Su cuenta ha sido deshabilitada en Letreros Herrera (letrerosherrera.cl). Por favor, ingrese con una nueva cuenta.";

    [Fact]
    public void ElMensajeDeCuentaDeshabilitada_EsElTextoPedido() =>
        Assert.Equal(TextoDeshabilitada, CuentaDeshabilitada.Mensaje);

    [Fact]
    public void ElCorreoDeCuentaDeshabilitada_LlevaElTextoExacto_YNingunPrecio()
    {
        var correo = CorreosDeCuenta.CuentaDeshabilitada("ana@correo.cl", "Ana", "taller@correo.test");

        Assert.Equal(TiposCorreo.CuentaDeshabilitada, correo.Tipo);
        Assert.Equal(["ana@correo.cl"], correo.Para);
        Assert.Contains(TextoDeshabilitada, correo.Texto);
        Assert.Contains("Su cuenta ha sido deshabilitada", correo.Html);
        Assert.DoesNotContain("$", correo.Texto);
    }
}
