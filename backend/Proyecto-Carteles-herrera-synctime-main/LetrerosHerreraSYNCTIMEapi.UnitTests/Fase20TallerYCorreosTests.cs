using LetrerosHerreraSYNCTIMEapi.Infraestructura.Correo;
using LetrerosHerreraSYNCTIMEapi.Negocio.Correo;
using LetrerosHerreraSYNCTIMEapi.Negocio.Cotizaciones;
using LetrerosHerreraSYNCTIMEapi.Negocio.Pedidos;

namespace LetrerosHerreraSYNCTIMEapi.UnitTests;

// Fase 20, Fase 8 (taller y correos): descuento en porcentaje, instalación en la cotización, monto bloqueado,
// entrega con todo pagado, textos de los correos de estado y prioridad de la cola. Sin base de datos.
public class Fase20TallerYCorreosTests
{
    private static EntradaCotizacion Cotizacion(decimal manoObra = 100_000, decimal instalacion = 0, decimal descuento = 0,
        decimal? porcentaje = null, bool? requiereInstalacion = null) =>
        new([], manoObra, 0, null, instalacion, 0, descuento, porcentaje, requiereInstalacion);

    // ── Descuento en porcentaje o en monto fijo ──

    [Fact]
    public void DescuentoEnMonto_SeRestaTalCual()
    {
        Assert.Equal(90_000, ValidacionCotizacion.Total(Cotizacion(descuento: 10_000)));
        Assert.Equal(10_000, ValidacionCotizacion.DescuentoEnPesos(Cotizacion(descuento: 10_000)));
    }

    [Fact]
    public void DescuentoEnPorcentaje_SeCalculaSobreLaSumaYSeRedondeaAlPeso()
    {
        // 12,5 % de $100.001 = $12.500,125 → $12.500.
        var entrada = Cotizacion(manoObra: 100_001, porcentaje: 12.5m);

        Assert.Equal(12_500, ValidacionCotizacion.DescuentoEnPesos(entrada));
        Assert.Equal(87_501, ValidacionCotizacion.Total(entrada));
        Assert.Empty(ValidacionCotizacion.Validar(entrada));
    }

    [Fact]
    public void DescuentoEnPorcentaje_IgnoraElMontoQueVengaEscrito()
    {
        Assert.Equal(10_000, ValidacionCotizacion.DescuentoEnPesos(Cotizacion(descuento: 55_555, porcentaje: 10)));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(100)]
    [InlineData(-5)]
    [InlineData(120)]
    [InlineData(10.555)]
    public void DescuentoEnPorcentaje_FueraDeRango_EsUnErrorDelDescuento(double porcentaje)
    {
        var errores = ValidacionCotizacion.Validar(Cotizacion(porcentaje: (decimal)porcentaje));

        Assert.True(errores.ContainsKey("descuento"));
    }

    // ── «Requiere instalación» pasa a la cotización ──

    [Fact]
    public void SinInstalacion_ElCostoDeInstalacionDebeSerCero()
    {
        var errores = ValidacionCotizacion.Validar(Cotizacion(instalacion: 20_000, requiereInstalacion: false));

        Assert.Equal("Sin instalación, el costo de instalación es $0.", errores["costoInstalacion"][0]);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(15_000, true)]
    public void SinIndicarlo_LaInstalacionSeDeduceDelCosto(int costo, bool esperado)
    {
        Assert.Equal(esperado, ValidacionCotizacion.RequiereInstalacion(Cotizacion(instalacion: costo)));
    }

    [Fact]
    public void ConInstalacionMarcada_SePuedeCotizarEnCero()
    {
        var entrada = Cotizacion(requiereInstalacion: true);

        Assert.True(ValidacionCotizacion.RequiereInstalacion(entrada));
        Assert.Empty(ValidacionCotizacion.Validar(entrada));
    }

    // ── Pedido: monto bloqueado y entrega con todo pagado ──

    [Fact]
    public void ElMontoDelTrabajo_SeBloqueaSiNaceDeUnaCotizacion()
    {
        Assert.True(ReglasPedido.MontoBaseBloqueado(OrigenesPedido.Cotizacion));
        Assert.False(ReglasPedido.MontoBaseBloqueado(OrigenesPedido.Directo));
    }

    [Theory]
    [InlineData("terminado", "entregado", 1, true)]
    [InlineData("terminado", "entregado", 0, false)]
    [InlineData("en_proceso", "terminado", 5000, false)]
    [InlineData("terminado", "anulado", 5000, false)]
    public void SoloSeEntregaConElTotalPagado(string desde, string hacia, int saldo, bool falta)
    {
        Assert.Equal(falta, ReglasPedido.FaltaPagoParaEntregar(desde, hacia, saldo));
    }

    [Fact]
    public void ElMensajeDeEntregaSinPagar_DiceElSaldo()
    {
        Assert.Contains("$12.000", ReglasPedido.MensajeSaldoAntesDeEntregar(12_000));
    }

    // ── Correos de «Terminado» y «Entregado» ──

    private static MensajeCorreo CorreoPedido(string estado) => CorreosDeEstado.Pedido("cliente@correo.cl", "Ana", 12, estado, null,
        new DateTime(2026, 12, 13, 10, 30, 0), "contacto@taller.cl", "https://sitio.cl", "TOKEN123");

    [Fact]
    public void CorreoTerminado_DiceListoParaRetiroOEnvio()
    {
        var correo = CorreoPedido("terminado");

        Assert.Contains("listo para retiro o envío", correo.Texto);
        Assert.Contains("listo para retiro o envío", correo.Html);
    }

    [Fact]
    public void CorreoEntregado_LlevaElBotonParaValorarEnGoogle()
    {
        var correo = CorreoPedido("entregado");

        Assert.Contains("¿Estás satisfecho? ¡Valóranos!", correo.Html);
        Assert.Contains(ResenaGoogle.Url, correo.Html);
        Assert.Contains(ResenaGoogle.Url, correo.Texto);
    }

    [Fact]
    public void CorreoEnProceso_NoLlevaElBotonDeResena()
    {
        Assert.DoesNotContain(ResenaGoogle.Url, CorreoPedido("en_proceso").Html);
    }

    // ── Cola: prioridad de los códigos ──

    [Theory]
    [InlineData(TiposCorreo.VerificacionCorreo, true)]
    [InlineData(TiposCorreo.RecuperacionCuenta, true)]
    [InlineData(TiposCorreo.EstadoPedido, false)]
    [InlineData(TiposCorreo.AvisoSolicitudNueva, false)]
    public void LosCodigos_SonUrgentes(string tipo, bool urgente)
    {
        Assert.Equal(urgente, PrioridadCorreo.EsUrgente(tipo));
        Assert.Equal(urgente ? 0 : 1, PrioridadCorreo.Orden(tipo));
    }

    [Theory]
    [InlineData(1, 1)]
    [InlineData(2, 2)]
    [InlineData(5, 2)]
    public void UnCodigoSeReintentaCadaUnoODosMinutos(int intentos, int minutos)
    {
        Assert.Equal(TimeSpan.FromMinutes(minutos), PoliticaReintentos.Espera(intentos, maximoIntentos: 10, urgente: true));
    }

    [Fact]
    public void UnCodigoConElServidorCaido_SigueCadaDosMinutos()
    {
        Assert.Equal(TimeSpan.FromMinutes(2), PoliticaReintentos.Espera(40, maximoIntentos: 10, problemaDelServidor: true, urgente: true));
    }

    // Revision ECC: un codigo vencido no se manda tarde (el servidor caido no lo reintenta para siempre).
    [Fact]
    public void UnCodigoVencido_DejaDeIntentarseAunqueElServidorSigaCaido()
    {
        Assert.Equal(TimeSpan.FromMinutes(2), PoliticaReintentos.Espera(5, 10, problemaDelServidor: true, urgente: true, antiguedad: TimeSpan.FromMinutes(12)));
        Assert.Null(PoliticaReintentos.Espera(5, 10, problemaDelServidor: true, urgente: true, antiguedad: PoliticaReintentos.VigenciaUrgente));
        // Un correo comun no vence.
        Assert.NotNull(PoliticaReintentos.Espera(5, 10, problemaDelServidor: true, antiguedad: TimeSpan.FromDays(2)));
    }

    // Revision ECC: el motivo de la pausa sale del error de cuenta mas reciente, aunque otro pendiente tenga mas intentos.
    [Fact]
    public void ElMotivoDeLaPausa_IgnoraLosErroresPropiosDelMensaje()
    {
        var motivo = PausaCorreo.MotivoDe(listo: true, motivoNoListo: null,
            ["destinatario: El servidor rechazó la dirección de destino.", "autenticacion: El proveedor rechazó la clave.", null]);
        Assert.Equal("El proveedor rechazó la clave.", motivo);
        Assert.Null(PausaCorreo.MotivoDe(true, null, ["destinatario: Rechazada.", null]));
    }

    [Fact]
    public void UnCodigoConElMensajeRechazado_DejaDeIntentarse()
    {
        Assert.Null(PoliticaReintentos.Espera(10, maximoIntentos: 10, urgente: true));
    }

    // ── Código de error de Brevo, sin datos personales ──

    [Fact]
    public void ElCodigoDeBrevo_SeLeeDelCuerpoSinElMensaje()
    {
        const string cuerpo = "{\"code\":\"unauthorized\",\"message\":\"Key not found for ana@correo.cl from 10.0.0.1\"}";

        Assert.Equal("unauthorized", CodigoProveedorCorreo.Leer(cuerpo));
    }

    [Theory]
    [InlineData("")]
    [InlineData("no es json")]
    [InlineData("{\"code\":\"ana@correo.cl\"}")]
    [InlineData("{\"code\":\"esto_es_un_codigo_demasiado_largo_para_ser_un_codigo_real_de_brevo\"}")]
    [InlineData("{\"message\":\"sin codigo\"}")]
    public void UnCodigoRaroOAusente_NoSeGuarda(string cuerpo)
    {
        Assert.Null(CodigoProveedorCorreo.Leer(cuerpo));
    }

    [Fact]
    public void ElFallo_LlevaElCodigoHttpYElDeBrevo()
    {
        var fallo = ClasificadorFallos.Clasificar(new FalloApiCorreoException(401, "unauthorized"));

        Assert.Equal("autenticacion", fallo.Categoria);
        Assert.Contains("código 401", fallo.Texto);
        Assert.Contains("unauthorized", fallo.Texto);
    }

    // ── Aviso «correos en pausa» ──

    [Fact]
    public void SinProblemas_NoHayPausa()
    {
        Assert.Null(PausaCorreo.Motivo(listo: true, motivoNoListo: null, ultimoErrorPendiente: null));
        Assert.Null(PausaCorreo.Motivo(listo: true, motivoNoListo: null, ultimoErrorPendiente: "destinatario: El servidor rechazó la dirección de destino."));
    }

    [Fact]
    public void ConLaClaveRechazada_HayPausaConElMotivo()
    {
        var motivo = PausaCorreo.Motivo(listo: true, motivoNoListo: null,
            ultimoErrorPendiente: "autenticacion: El proveedor de correo rechazó la clave de la cuenta. (código 401, unauthorized)");

        Assert.NotNull(motivo);
        Assert.Contains("rechazó la clave", motivo);
    }

    [Fact]
    public void ConElEnviadorSinConfigurar_HayPausa()
    {
        Assert.Contains("falta Correo:Api:Clave", PausaCorreo.Motivo(listo: false, motivoNoListo: "falta Correo:Api:Clave.", ultimoErrorPendiente: null));
    }
}
