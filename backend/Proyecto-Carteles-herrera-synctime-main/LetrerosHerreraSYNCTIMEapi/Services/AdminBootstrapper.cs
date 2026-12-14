using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Security;
using Microsoft.EntityFrameworkCore;

namespace LetrerosHerreraSYNCTIMEapi.Services;

// Sin empleados nadie puede iniciar sesion ni crear otros empleados. Este paso crea el primero
// desde la seccion Bootstrap:Admin, para que la password nunca quede en el codigo ni en una migracion.
public static class AdminBootstrapper
{
    // Lo que se puede revisar SIN tocar la base: una configuracion invalida impide arrancar aunque la base este dormida (fase 16C-1).
    public static void ValidarConfiguracion(IConfiguration configuration)
    {
        var admin = configuration.GetSection("Bootstrap:Admin");
        if (string.IsNullOrWhiteSpace(admin["Email"]) && string.IsNullOrWhiteSpace(admin["Password"]))
            return;

        // Despues del primer arranque hay que quitar la password: su ausencia no es un error si ya hay empleados.
        var passwordConfigurada = admin["Password"];
        if (!string.IsNullOrWhiteSpace(passwordConfigurada) && !AuthService.EsPasswordValida(passwordConfigurada))
            throw new InvalidOperationException($"Bootstrap:Admin:Password no es valida. {AuthService.MensajePasswordInvalida}");

        // Fase 20: el primer empleado es siempre el dueño (hay uno solo). Bootstrap:Admin:Rol ya no se usa: un valor
        // antiguo (administrador) se ignora para no romper el arranque de un despliegue que aun lo tenga configurado.
    }

    public static async Task CrearPrimerAdministradorAsync(IServiceProvider services, IConfiguration configuration, ILogger logger)
    {
        var admin = configuration.GetSection("Bootstrap:Admin");
        if (string.IsNullOrWhiteSpace(admin["Email"]) && string.IsNullOrWhiteSpace(admin["Password"]))
            return;

        string Requerido(string clave) => string.IsNullOrWhiteSpace(admin[clave])
            ? throw new InvalidOperationException($"Falta Bootstrap:Admin:{clave} en la configuracion.")
            : admin[clave]!;

        ValidarConfiguracion(configuration);
        const string rol = Roles.Dueno;

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LetrerosHerreradbContext>();
        if (await db.Empleados.AnyAsync())
        {
            logger.LogInformation("Bootstrap:Admin ignorado porque ya existen empleados. Se puede quitar de la configuracion.");
            return;
        }

        var password = Requerido("Password");
        var auth = scope.ServiceProvider.GetRequiredService<AuthService>();
        var email = Requerido("Email");
        db.Empleados.Add(new Empleado
        {
            Rut = Requerido("Rut"),
            Nombre = Requerido("Nombre"),
            Apellido = Requerido("Apellido"),
            Telefono = Requerido("Telefono"),
            Email = email,
            PasswordHash = auth.HashPassword(password),
            Rol = rol
        });
        await db.SaveChangesAsync();

        logger.LogWarning("Primer empleado creado ({Email}). Quite Bootstrap:Admin:Password de la configuracion.", email);
    }
}
