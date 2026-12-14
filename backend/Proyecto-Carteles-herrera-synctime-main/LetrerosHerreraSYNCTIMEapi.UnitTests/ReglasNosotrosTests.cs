using LetrerosHerreraSYNCTIMEapi.Negocio.Portada;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 20 (Fase 3 del prompt): las reglas de «Sobre nosotros», la trayectoria y los testimonios, sin base de datos.
public class ReglasNosotrosTests
{
    [Fact]
    public void LasTarjetasIniciales_SonLasTresAprobadas_SinCifrasNiTrayectoria()
    {
        Assert.Equal(["Misión", "Nuestra Historia", "Visión"], ReglasNosotros.TarjetasIniciales.Select(t => t.Titulo));
        Assert.Equal(["01 / PROPÓSITO", "02 / EL TALLER", "03 / FUTURO"], ReglasNosotros.TarjetasIniciales.Select(t => t.Etiqueta));
        Assert.All(ReglasNosotros.TarjetasIniciales, t => Assert.InRange(t.Texto.Length, 1, ReglasNosotros.LargoTextoTarjeta));
        // Los textos de las tarjetas no llevan años ni cifras: la trayectoria va en su propio bloque.
        Assert.All(ReglasNosotros.TarjetasIniciales, t => Assert.DoesNotContain(t.Texto, char.IsDigit));
    }

    [Theory]
    [InlineData(1949, false)]
    [InlineData(1950, true)]
    [InlineData(2026, true)]
    [InlineData(2027, false)]
    public void ElAño_VaDe1950AlActual(int anio, bool valido)
    {
        Assert.Equal(valido, ReglasNosotros.AnioValido(anio, 2026));
        Assert.Equal(valido, !ReglasNosotros.Trayectoria(new EntradaTrayectoria("x", anio), 2026).ContainsKey("anioInicioOficio"));
        Assert.Equal(valido, !ReglasNosotros.Hito(new EntradaHito(anio, "Título", "Frase", null), 2026).ContainsKey("anio"));
    }

    [Fact]
    public void LaTrayectoria_SeGuardaIncompleta_PeroNoMasLargaDeLoPermitido()
    {
        Assert.Empty(ReglasNosotros.Trayectoria(new EntradaTrayectoria(null, null), 2026));
        Assert.True(ReglasNosotros.Trayectoria(new EntradaTrayectoria(new string('a', ReglasNosotros.LargoFormacion + 1), null), 2026).ContainsKey("formacion"));
    }

    [Fact]
    public void UnHito_PideAñoTituloYFrase_ConSusLargos()
    {
        var errores = ReglasNosotros.Hito(new EntradaHito(null, " ", null, null), 2026);
        Assert.Equal(["anio", "frase", "titulo"], errores.Keys.Order());
        Assert.True(ReglasNosotros.Hito(new EntradaHito(2000, new string('t', ReglasNosotros.LargoTituloHito + 1), "f", null), 2026).ContainsKey("titulo"));
        Assert.True(ReglasNosotros.Hito(new EntradaHito(2000, "t", new string('f', ReglasNosotros.LargoFraseHito + 1), null), 2026).ContainsKey("frase"));
    }

    [Fact]
    public void UnaTarjeta_PideSusTextos_YUnEncuadreConocido()
    {
        Assert.Empty(ReglasNosotros.Tarjeta(new EntradaTarjetaNosotros("01", "Misión", "Texto", null, "arriba")));
        Assert.Equal(["encuadre", "etiqueta", "texto", "titulo"],
            ReglasNosotros.Tarjeta(new EntradaTarjetaNosotros("", "", new string('x', ReglasNosotros.LargoTextoTarjeta + 1), null, "izquierda")).Keys.Order());
    }

    [Fact]
    public void ElBloque_SeMuestraSoloConLasTresCeldas()
    {
        Assert.True(ReglasNosotros.TrayectoriaCompleta("Aprendió en un taller.", 1995, 3));
        Assert.False(ReglasNosotros.TrayectoriaCompleta(" ", 1995, 3));
        Assert.False(ReglasNosotros.TrayectoriaCompleta("Aprendió en un taller.", null, 3));
        Assert.False(ReglasNosotros.TrayectoriaCompleta("Aprendió en un taller.", 1995, 0));
    }

    [Fact]
    public void LosAñosDeExperiencia_SeCalculanConElAñoActual()
    {
        Assert.Equal(31, ReglasNosotros.AniosExperiencia(1995, 2026));
        Assert.Equal(32, ReglasNosotros.AniosExperiencia(1995, 2027));
        Assert.Equal(0, ReglasNosotros.AniosExperiencia(2026, 2026));
    }

    // Fase 20 (Fase 10, Portada): una reseña de Google copiada a mano: autor, fecha (no futura), estrellas de 1 a 5 y el
    // texto, que en Google puede faltar (solo estrellas).
    private static readonly DateOnly Hoy = new(2026, 12, 13);

    [Fact]
    public void UnaResenaDeGoogle_PideAutorFechaYEstrellas_ElTextoEsOpcional()
    {
        Assert.Empty(ReglasNosotros.ResenaGoogle(new EntradaResenaGoogle("Ana Pino", Hoy, "Quedó tal como lo pedimos.", 5, true), Hoy));
        Assert.Empty(ReglasNosotros.ResenaGoogle(new EntradaResenaGoogle("Ana Pino", Hoy.AddDays(-30), null, 4, true), Hoy));
        Assert.Equal(["autor", "estrellas", "fecha"],
            ReglasNosotros.ResenaGoogle(new EntradaResenaGoogle(" ", null, null, null, true), Hoy).Keys.Order());
        Assert.Equal(["fecha"], ReglasNosotros.ResenaGoogle(new EntradaResenaGoogle("Ana", Hoy.AddDays(1), null, 5, true), Hoy).Keys);
        Assert.Equal(["estrellas"], ReglasNosotros.ResenaGoogle(new EntradaResenaGoogle("Ana", Hoy, null, 6, true), Hoy).Keys);
        Assert.Equal(["estrellas"], ReglasNosotros.ResenaGoogle(new EntradaResenaGoogle("Ana", Hoy, null, 0, true), Hoy).Keys);
        Assert.Equal(["texto"], ReglasNosotros.ResenaGoogle(
            new EntradaResenaGoogle("Ana", Hoy, new string('t', ReglasNosotros.LargoTestimonio + 1), 5, true), Hoy).Keys);
        Assert.Equal(["publicado"], ReglasNosotros.ResenaGoogle(new EntradaResenaGoogle("Ana", Hoy, null, 5, null), Hoy).Keys);
    }

    // La nota promedio y el total que muestra Google: de 1,0 a 5,0 con un decimal, y al menos una reseña. Sin los dos, no se muestra.
    [Fact]
    public void ElResumenDeGoogle_TieneNotaDeUnoACincoYUnTotalPositivo()
    {
        Assert.Empty(ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(4.9m, 37)));
        Assert.Empty(ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(null, null)));
        Assert.Equal(["notaPromedio"], ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(5.1m, 3)).Keys);
        Assert.Equal(["notaPromedio"], ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(4.75m, 3)).Keys);
        Assert.Equal(["totalResenas"], ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(4.5m, 0)).Keys);
        Assert.Equal(["totalResenas"], ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(4.5m, null)).Keys);
        Assert.Equal(["notaPromedio"], ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(null, 10)).Keys);
    }

    // Pendiente de la Fase 10: el total tiene un tope (99.999), con su mensaje en el campo, en vez de aceptar cualquier número.
    [Fact]
    public void ElTotalDeResenas_TieneUnTope()
    {
        Assert.Empty(ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(4.9m, 99_999)));
        var errores = ReglasNosotros.ResumenGoogle(new EntradaResumenGoogle(4.9m, 100_000));
        Assert.Equal(["totalResenas"], errores.Keys);
        Assert.Contains("99.999", errores["totalResenas"][0]);
    }
}
