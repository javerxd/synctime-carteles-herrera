using LetrerosHerreraSYNCTIMEapi.Negocio.Cotizaciones;
using LetrerosHerreraSYNCTIMEapi.Negocio.Mantenedores;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 20 (Fase 5 del prompt maestro): unidades cerradas de los materiales, cantidades con 4 decimales y cada línea
// redondeada al peso entero, con la mitad hacia arriba.
public class UnidadesYRedondeoFase20Tests
{
    [Fact]
    public void LasUnidades_SonCincoYCerradas()
    {
        Assert.Equal(["m", "m²", "L", "g", "unidad"], UnidadesMaterial.Todas);
        Assert.True(UnidadesMaterial.Existe("m²"));
        Assert.False(UnidadesMaterial.Existe("m2"));
        Assert.False(UnidadesMaterial.Existe("l"));
        Assert.False(UnidadesMaterial.Existe(null));
    }

    [Theory]
    [InlineData("m2", "m²")]
    [InlineData(" M2 ", "m²")]
    [InlineData("metros cuadrados", "m²")]
    [InlineData("litro", "L")]
    [InlineData("lts", "L")]
    [InlineData("ml", "m")]
    [InlineData("metro lineal", "m")]
    [InlineData("gramos", "g")]
    [InlineData("unidades", "unidad")]
    [InlineData("rollo", null)]
    [InlineData("caja", null)]
    public void ElMapeo_SoloReconoceLoSeguro(string anterior, string? nueva) => Assert.Equal(nueva, UnidadesMaterial.Mapear(anterior));

    [Fact]
    public void ElMantenedor_RechazaUnaUnidadFueraDeLaLista()
    {
        Assert.Contains("unidadMedida", ValidacionMantenedores.Material(new EntradaMaterialMantenedor("Lienzo", "m2", 6500)).Keys);
        Assert.Empty(ValidacionMantenedores.Material(new EntradaMaterialMantenedor("Lienzo", "m²", 6500)));
        Assert.Empty(ValidacionMantenedores.Material(new EntradaMaterialMantenedor("Pegamento", "g", 15)));
    }

    [Theory]
    [InlineData("m²", "m2")]
    [InlineData("m", "ml")]
    [InlineData("L", "L")]
    [InlineData("litro", "L")]
    [InlineData("g", "g")]
    [InlineData("unidad", "unidad")]
    public void ElTipoDeCalculo_SaleDeLaUnidad(string unidad, string tipo) => Assert.Equal(tipo, CalculoMedidas.TipoDe(unidad));

    [Fact]
    public void ElArea_LlevaHasta4Decimales()
    {
        Assert.Equal(14.495m, CalculoMedidas.Cantidad("m2", 223, 650, "cm", 1));
        Assert.Equal(0.004m, CalculoMedidas.Cantidad("m2", 5, 8, "cm", 1));
        // Lo que no cabe en 4 decimales sube a la diez milésima (nunca queda en 0).
        Assert.Equal(0.0001m, CalculoMedidas.Cantidad("m2", 0.5m, 0.5m, "cm", 1));
    }

    [Fact]
    public void ElSubtotal_EsLaLineaRedondeadaAlPeso_ConLaMitadHaciaArriba()
    {
        Assert.Equal(94218m, ValidacionCotizacion.Subtotal(new EntradaMaterial(3, null, 14.495m, 6500)));
        Assert.Equal(44641m, ValidacionCotizacion.Subtotal(new EntradaMaterial(3, null, 4464.09m, 10)));
        Assert.Equal(44640m, ValidacionCotizacion.Subtotal(new EntradaMaterial(3, null, 4464.04m, 10)));
    }

    [Fact]
    public void ElTotal_SumaLasLineasYaRedondeadas()
    {
        // 0,5 + 0,5 sin redondear sería $1; redondeada cada línea, $2.
        var lineas = new[] { new EntradaMaterial(2, null, 0.05m, 10, Tipo: "L"), new EntradaMaterial(2, null, 0.05m, 10, Tipo: "L") };
        Assert.Equal(1002m, ValidacionCotizacion.Total(new EntradaCotizacion(lineas, 1000, 0, null, 0, 0)));
    }

    [Theory]
    [InlineData("L", "2,55", true)]
    [InlineData("L", "2,555", false)]
    [InlineData("g", "250", true)]
    [InlineData("unidad", "3", true)]
    [InlineData("unidad", "1,5", false)]
    [InlineData("m2", "1,2345", true)] // una línea antigua de m² escrita a mano conserva su cantidad
    [InlineData("m2", "1,23456", false)]
    public void LaCantidad_AdmiteLosDecimalesDeSuUnidad(string tipo, string cantidad, bool valida)
    {
        var c = decimal.Parse(cantidad, System.Globalization.CultureInfo.GetCultureInfo("es-CL"));
        var errores = ValidacionCotizacion.Validar(new EntradaCotizacion([new EntradaMaterial(2, null, c, 100, Tipo: tipo)], 1000, 0, null, 0, 0));
        Assert.Equal(valida, !errores.ContainsKey("materiales[0].cantidad"));
    }

    [Theory]
    [InlineData("L", "2.5", "2,5 L")]
    [InlineData("g", "250", "250 g")]
    [InlineData("unidad", "1", "1 unidad")]
    [InlineData("unidad", "3", "3 unidades")]
    public void LaMedidaAplicada_SeGeneraSola(string tipo, string cantidad, string medida)
    {
        var linea = CalculoMedidas.Resolver(new EntradaMaterial(2, "lo que escribió el navegador", decimal.Parse(cantidad, System.Globalization.CultureInfo.InvariantCulture), 100, Tipo: tipo));
        Assert.Equal(medida, linea.MedidaAplicada);
    }

    [Fact]
    public void LaMedidaPorArea_MuestraLos4Decimales()
    {
        var linea = CalculoMedidas.Resolver(new EntradaMaterial(3, null, null, 6500, 223, 650, "cm", 1, "m2"));
        Assert.Equal("223 × 650 cm × 1 = 14,495 m²", linea.MedidaAplicada);
    }

    [Fact]
    public void LosLitros_IgnoranMedidasYPiezas_YValeLaCantidad()
    {
        var linea = CalculoMedidas.Resolver(new EntradaMaterial(2, null, 2.5m, 8901, 100, 50, "cm", 3, "L"));
        Assert.Equal((2.5m, "2,5 L", (decimal?)null), (linea.Cantidad!.Value, linea.MedidaAplicada!, linea.Piezas));
    }
}
