using LetrerosHerreraSYNCTIMEapi.Negocio.Cotizaciones;
using LetrerosHerreraSYNCTIMEapi.Negocio.Solicitudes;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Correo;

// Fase 8 (decision 3 del 14-11-2026): «Tu cotizacion #N esta lista». Sale desde la casilla automatica con el
// pie de «no respondas», y el boton lleva a la solicitud en la cuenta del cliente, donde la aprueba o la
// rechaza. Todo texto se escapa al componer (PlantillaCorreo), tambien las observaciones del taller.
public static class CotizacionLista
{
    // Fase 11: es un aviso de estado (opcional): lleva el enlace de baja del cliente y su cabecera.
    public static MensajeCorreo Componer(FichaCotizacion cotizacion, string para, string correoContacto, string? urlPublica, string? tokenBaja = null)
    {
        var nombre = AvisoSolicitudNueva.Linea(cotizacion.Cliente.Nombre);
        var total = FormatoChile.Pesos(cotizacion.TotalRedondeado);
        // Fase 18 (G, decidido el 9-12): el correo lleva siempre el detalle de cada partida y el total; una partida en 0 dice «Sin costo».
        var cuerpo = new CuerpoCorreo()
            .Parrafo($"Hola, {nombre}. Tu cotización {cotizacion.Numero} para la solicitud {cotizacion.NumeroSolicitud} está lista.")
            .Datos(
                new DatoCorreo("Cotización", cotizacion.Numero),
                new DatoCorreo("Solicitud", cotizacion.NumeroSolicitud),
                new DatoCorreo("Materiales", Partida(ValidacionCotizacion.Redondear(cotizacion.CostoMaterialesTotal))),
                new DatoCorreo("Mano de obra", Partida(cotizacion.CostoManoObra)),
                new DatoCorreo("Otros costos", Partida(cotizacion.OtrosCostos)),
                new DatoCorreo("Instalación", Partida(cotizacion.CostoInstalacion)),
                new DatoCorreo("Traslado", Partida(cotizacion.CostoTraslado)),
                // Fase 19 (E): el descuento ya va restado del total.
                new DatoCorreo("Descuento", Descuento(cotizacion)),
                new DatoCorreo("Total", $"{total} (IVA incluido)"));

        if (cotizacion.Items.Count > 0)
            cuerpo.Lista("Lo que cotizamos", cotizacion.Items.Select(Item));
        if (!string.IsNullOrWhiteSpace(cotizacion.Observaciones))
            cuerpo.Cita("Observaciones", AvisoSolicitudNueva.Linea(cotizacion.Observaciones));
        cuerpo.Parrafo("Puedes aprobarla o rechazarla desde tu cuenta. Si tienes dudas, escríbenos antes de decidir.");
        if (UrlSolicitud(urlPublica, cotizacion.IdSolicitud) is { } url)
            cuerpo.Boton("Ver cotización", url);

        return CorreoParaCliente.Componer(
            TiposCorreo.CotizacionLista,
            para,
            $"Tu cotización {cotizacion.Numero} está lista",
            "Tu cotización está lista",
            $"Cotización {cotizacion.Numero} por {total}: apruébala o recházala desde tu cuenta.",
            cuerpo,
            correoContacto,
            referencia: $"cotizacion:{cotizacion.IdCotizacion}",
            baja: EnlaceBaja.Enlaces(urlPublica, tokenBaja));
    }

    public const string SinCosto = "Sin costo";

    // Fase 20: un descuento dado en porcentaje se muestra en «%», como en la cotización del cliente.
    private static string Descuento(FichaCotizacion cotizacion) => cotizacion.Descuento <= 0 ? "Sin descuento"
        : cotizacion.DescuentoPorcentaje is decimal porcentaje
            ? $"−{porcentaje.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture).Replace('.', ',')} %"
            : $"−{FormatoChile.Pesos(cotizacion.Descuento)}";

    private static string Partida(int monto) => monto > 0 ? FormatoChile.Pesos(monto) : SinCosto;

    // «2 × Letrero luminoso, con logo, 100 × 200 cm, 4 m²», igual que en la confirmacion de la solicitud.
    private static string Item(ItemCotizacion item) =>
        AvisoSolicitudNueva.Detalle(new DetalleComprobante(0, item.Producto, item.Descripcion, item.AnchoMm, item.AltoMm, item.Cantidad, item.AreaM2));

    // La solicitud en la cuenta del cliente; si no hay sesion, la pagina pide ingresar y vuelve a ella.
    private static string? UrlSolicitud(string? urlPublica, int idSolicitud)
    {
        if (string.IsNullOrWhiteSpace(urlPublica))
            return null;
        return Uri.TryCreate($"{urlPublica.Trim().TrimEnd('/')}/cuenta/solicitudes/{idSolicitud}", UriKind.Absolute, out var url)
               && (url.Scheme == Uri.UriSchemeHttps || url.Scheme == Uri.UriSchemeHttp)
            ? url.ToString()
            : null;
    }
}
