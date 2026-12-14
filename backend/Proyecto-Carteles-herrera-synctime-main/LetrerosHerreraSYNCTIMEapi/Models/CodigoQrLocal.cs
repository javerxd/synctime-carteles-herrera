namespace LetrerosHerreraSYNCTIMEapi.Models;

// Fase 20: el codigo vigente del QR de la puerta (una sola fila, id 1). Aparte del cartel para no cambiar su version.
public class CodigoQrLocal
{
    public int IdQr { get; set; }
    public string Codigo { get; set; } = null!;
    public DateTime FechaGeneracion { get; set; }
    public int? IdEmpleadoGenera { get; set; }
}
