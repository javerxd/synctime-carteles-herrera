using LetrerosHerreraSYNCTIMEapi.Negocio.Cotizaciones;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 19 (E): el calculo por medidas, sin base de datos.
public class CalculoMedidasTests
{
    [Theory]
    [InlineData("m2", "m2")]
    [InlineData(" M² ", "m2")]
    [InlineData("metro lineal", "ml")]
    [InlineData("ml", "ml")]
    [InlineData("litro", "L")]
    [InlineData("rollo", "unidad")]
    [InlineData(null, "unidad")]
    public void ElTipo_SaleDeLaUnidadDelMaterial(string? unidad, string tipo) => Assert.Equal(tipo, CalculoMedidas.TipoDe(unidad));

    [Fact]
    public void Area_EnCentimetros_PasaAM2()
        => Assert.Equal(0.24m, CalculoMedidas.Cantidad("m2", 40, 20, "cm", 3));

    [Fact]
    public void Area_EnMetros()
        => Assert.Equal(3m, CalculoMedidas.Cantidad("m2", 1.5m, 2, "m", 1));

    [Fact]
    public void Area_Pequena_LlevaHasta4Decimales() // fase 20 (Fase 5): antes subía a 0,01 m²
        => Assert.Equal(0.0025m, CalculoMedidas.Cantidad("m2", 5, 5, "cm", 1));

    [Fact]
    public void Lineal_UsaElLargo()
        => Assert.Equal(2.5m, CalculoMedidas.Cantidad("ml", 125, null, "cm", 2));

    [Fact]
    public void PorUnidad_EsLaCantidadDePiezas()
        => Assert.Equal(4m, CalculoMedidas.Cantidad("unidad", null, null, null, 4));

    [Fact]
    public void Resolver_ArmaLaCantidadYLaMedida_YElSubtotalLaUsa()
    {
        var linea = CalculoMedidas.Resolver(new EntradaMaterial(1, null, 999, 12500, 40, 20, "cm", 3, "m2"));
        Assert.Equal(0.24m, linea.Cantidad);
        Assert.Equal("40 × 20 cm × 3 = 0,24 m²", linea.MedidaAplicada);
        Assert.Equal(3000m, ValidacionCotizacion.Subtotal(linea));
    }

    [Fact]
    public void Validar_SinAlto_MarcaElCampo()
    {
        var linea = CalculoMedidas.Resolver(new EntradaMaterial(1, null, null, 12500, 40, null, "cm", 1, "m2"));
        var errores = ValidacionCotizacion.Validar(new EntradaCotizacion([linea], 0, 0, null, 0, 0));
        Assert.Contains("materiales[0].alto", errores.Keys);
        Assert.DoesNotContain("materiales[0].cantidad", errores.Keys);
    }

    [Fact]
    public void ElDescuento_SeRestaDelTotal()
        => Assert.Equal(1500m, ValidacionCotizacion.Total(new EntradaCotizacion([new EntradaMaterial(1, null, 1, 1000)], 1000, 0, null, 0, 0, 500)));
}
