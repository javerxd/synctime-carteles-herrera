using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Negocio.Ingreso;
using Microsoft.EntityFrameworkCore;

namespace LetrerosHerreraSYNCTIMEapi.Services;

// ── Fase 17: ingreso con contraseña, renovación y reenvío de la verificación (RFS03, RNFP08, RNFO10) ──
// Lo que Endpoints/AuthApi.cs consultaba directamente en la base. El endpoint ahora solo traduce a HTTP.
public sealed class ServicioIngreso(LetrerosHerreradbContext db, AuthService auth)
{
    // El empleado activo con ese correo y esa contraseña, o null. Sin cuenta también se calcula un hash:
    // la demora no revela qué correos tienen cuenta.
    public async Task<Empleado?> EmpleadoConCredencialesAsync(string email, string password, CancellationToken ct)
    {
        var correo = email.Trim();
        var empleado = await db.Empleados.FirstOrDefaultAsync(e => e.Email == correo && e.Activo, ct);
        return auth.VerificarOFingir(password, empleado?.PasswordHash) ? empleado : null;
    }

    public async Task<Cliente?> ClienteConCredencialesAsync(string email, string password, CancellationToken ct)
    {
        var correo = ReglasIngreso.NormalizarCorreo(email);
        // Fase 20: también la cuenta deshabilitada (Activo = false), para que quien llama le muestre el mensaje si la contraseña es la correcta.
        var cliente = await db.Clientes.FirstOrDefaultAsync(c => c.Email == correo, ct);
        return auth.VerificarOFingir(password, cliente?.PasswordHash) ? cliente : null;
    }

    // Titulares de una sesión que se renueva: existen porque la sesión los nombra.
    public Task<Empleado> EmpleadoAsync(int idEmpleado, CancellationToken ct) =>
        db.Empleados.AsNoTracking().FirstAsync(e => e.IdEmpleado == idEmpleado, ct);

    public Task<Cliente> ClienteAsync(int idCliente, CancellationToken ct) =>
        db.Clientes.AsNoTracking().FirstAsync(c => c.IdCliente == idCliente, ct);

    // El cliente activo, para reenviarle el enlace de verificación, o null.
    public Task<Cliente?> ClienteActivoAsync(int idCliente, CancellationToken ct) =>
        db.Clientes.FirstOrDefaultAsync(c => c.IdCliente == idCliente && c.Activo, ct);
}
