using LetrerosHerreraSYNCTIMEapi.Negocio.Ingreso;
using LetrerosHerreraSYNCTIMEapi.Negocio.Local;
using LetrerosHerreraSYNCTIMEapi.Negocio.Mantenedores;
using LetrerosHerreraSYNCTIMEapi.Security;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 20, parte 9 (Personal): un solo dueño, sin diseñador, permisos por rol, recuperación única y QR regenerable.
public class Fase20PersonalTests
{
    [Fact]
    public void LosRolesDelPersonal_SonDuenoAdministradorYOperario()
    {
        Assert.Equal([Roles.Administrador, Roles.Dueno, Roles.Operario], Roles.Empleados);
        Assert.DoesNotContain("diseñador", Roles.Empleados);
    }

    // Alta: rolActual null.
    [Theory]
    [InlineData(Roles.Dueno, null, Roles.Administrador, null)]
    [InlineData(Roles.Dueno, null, Roles.Operario, null)]
    [InlineData(Roles.Administrador, null, Roles.Operario, null)]
    [InlineData(Roles.Administrador, null, Roles.Administrador, CodigosMantenedores.SoloDueno)]
    [InlineData(Roles.Dueno, null, Roles.Dueno, CodigosMantenedores.UnSoloDueno)]
    [InlineData(Roles.Administrador, null, Roles.Dueno, CodigosMantenedores.UnSoloDueno)]
    // Cambios sobre alguien que ya existe.
    [InlineData(Roles.Dueno, Roles.Operario, Roles.Administrador, null)]
    [InlineData(Roles.Dueno, Roles.Administrador, Roles.Operario, null)]
    [InlineData(Roles.Administrador, Roles.Operario, Roles.Operario, null)]
    [InlineData(Roles.Administrador, Roles.Operario, Roles.Administrador, CodigosMantenedores.SoloDueno)]
    [InlineData(Roles.Administrador, Roles.Administrador, Roles.Administrador, CodigosMantenedores.SoloDueno)]
    [InlineData(Roles.Administrador, Roles.Dueno, Roles.Dueno, CodigosMantenedores.SoloDueno)]
    [InlineData(Roles.Dueno, Roles.Operario, Roles.Dueno, CodigosMantenedores.UnSoloDueno)]
    [InlineData(Roles.Operario, Roles.Operario, Roles.Operario, CodigosMantenedores.SoloDueno)]
    public void SoloElDueno_GestionaAdministradores_YElAdministradorSoloAOperarios(string quien, string? rolActual, string rolNuevo, string? esperado) =>
        Assert.Equal(esperado, ReglasPersonal.RevisarPermiso(quien, rolActual, rolNuevo));

    [Fact]
    public void LosMensajesDePermiso_DicenQuienPuede()
    {
        Assert.Contains("dueño", ReglasPersonal.MensajeSoloDueno);
        Assert.Contains("un solo dueño", ReglasPersonal.MensajeUnSoloDueno);
    }

    [Fact]
    public void LaRecuperacionUnica_AceptaSinTipo_YDiceLoMismoParaTodos()
    {
        Assert.True(ReglasIngreso.TipoDeRecuperacionValido(null));
        Assert.True(ReglasIngreso.TipoDeRecuperacionValido(""));
        Assert.True(ReglasIngreso.TipoDeRecuperacionValido("personal"));
        Assert.False(ReglasIngreso.TipoDeRecuperacionValido("jefe"));
        var mensaje = ReglasIngreso.MensajeRecuperacion(null, 15);
        Assert.Contains("15 minutos", mensaje);
        Assert.DoesNotContain("personal", mensaje);
        Assert.Equal(ReglasIngreso.ClaveRecuperacion(null, "A@b.cl"), ReglasIngreso.ClaveRecuperacion(null, "a@b.cl "));
    }

    [Fact]
    public void ElCodigoQr_EsLargoAleatorio_YSoloAceptaSuFormato()
    {
        var a = ReglasQr.NuevoCodigo();
        var b = ReglasQr.NuevoCodigo();
        Assert.NotEqual(a, b);
        Assert.Equal(ReglasQr.Largo, a.Length);
        Assert.True(ReglasQr.FormatoValido(a));
        Assert.False(ReglasQr.FormatoValido(null));
        Assert.False(ReglasQr.FormatoValido("corto"));
        Assert.False(ReglasQr.FormatoValido(new string('!', ReglasQr.Largo)));
    }
}
