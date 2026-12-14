using System.Text.Json.Serialization;

namespace LetrerosHerreraSYNCTIMEapi.Models;

public class Solicitud
{
    public int IdSolicitud { get; set; }
    public int IdCliente { get; set; }
    public int? IdEmpleadoRegistra { get; set; }
    public string Origen { get; set; } = null!;
    public string? DescripcionGeneral { get; set; }
    public DateTime FechaSolicitud { get; set; }
    public string Estado { get; set; } = "solicitado";
    public string? MotivoRechazo { get; set; }
    public bool EliminadoLogico { get; set; } = false;
    public DateTime? FechaEliminacionLogica { get; set; }
    public byte[] RowVersion { get; set; } = null!;

    // Fase 7: HMAC-SHA256 de la IP desde la que se envio en linea (nunca la IP en claro). Solo sirve para
    // la regla contra solicitudes falsas; null en las presenciales.
    [JsonIgnore]
    public string? HuellaIp { get; set; }

    // Fase 20: lo que escribió quien solicitó sin sesión (null en las demás). La solicitud se une a un cliente que ya existe sin
    // cambiar sus datos; si el correo o el teléfono escritos no coinciden con su ficha, el panel lo avisa. «Mis solicitudes»
    // no muestra las que llegaron con otro correo (CorreoDistinto): no las envió esa cuenta.
    public string? SolicitanteNombre { get; set; }
    public string? SolicitanteCorreo { get; set; }
    // Fase 20, fase 2: el correo escrito sin alias (ReglaContraSolicitudesFalsas.ClaveCorreo). El tope por correo y la regla
    // de una pendiente por correo buscan por esta clave, con índice: los alias del mismo buzón cuentan juntos.
    [JsonIgnore]
    public string? SolicitanteCorreoClave { get; set; }
    public string? SolicitanteTelefono { get; set; }
    public bool CorreoDistinto { get; set; }
    public bool TelefonoDistinto { get; set; }

    public virtual Cliente? Cliente { get; set; }
    public virtual Empleado? EmpleadoRegistra { get; set; }
    public virtual ICollection<SolicitudDetalle> Detalles { get; set; } = new List<SolicitudDetalle>();

    [JsonIgnore]
    public virtual ICollection<Cotizacion> Cotizaciones { get; set; } = new List<Cotizacion>();

    [JsonIgnore]
    public virtual Pedido? Pedido { get; set; }

    [JsonIgnore]
    public virtual ICollection<AdjuntoSolicitud> Adjuntos { get; set; } = new List<AdjuntoSolicitud>();

    [JsonIgnore]
    public virtual ICollection<SolicitudHistorial> Historial { get; set; } = new List<SolicitudHistorial>();
}
