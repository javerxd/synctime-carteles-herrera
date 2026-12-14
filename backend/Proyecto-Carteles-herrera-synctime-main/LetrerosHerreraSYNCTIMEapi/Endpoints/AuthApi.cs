using LetrerosHerreraSYNCTIMEapi.Api;
using System.Security.Claims;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Negocio.Ingreso;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace LetrerosHerreraSYNCTIMEapi.Endpoints;

// Ingreso, sesion y recuperacion de cuentas (fase 6, RFS03). Cada ingreso entrega un token de acceso
// corto (Jwt:ExpirationMinutes, 15 por defecto) y deja en cookies el de renovacion (CookiesSesion).
public static class AuthApi
{
    // Un inicio de sesion son dos textos cortos: no hay motivo para aceptar cuerpos grandes sin autenticar.
    private const int TamanoMaximoLogin = 8 * 1024;
    private const string TipoPersonal = "personal";
    private const string TipoCliente = "cliente";
    public const string MensajeElegirCuenta = "Este correo tiene una cuenta del personal y una de cliente. Elige con cuál quieres entrar.";

    private static readonly TimeSpan TiempoMinimoRecuperacion = TimeSpan.FromMilliseconds(400);

    public static void MapAuthApi(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/auth").WithTags("Autenticacion");

        // ── Ingreso del personal ──
        group.MapPost("/login", async (LoginRequest req, HttpContext contexto, ServicioIngreso ingreso, AuthService auth,
            ServicioSesiones sesiones, LimitadorPorCuenta limite, ServicioRostros rostros, CancellationToken ct) =>
        {
            if (ReglasIngreso.RevisarCredenciales(req.Email, req.Password) is { } mensaje)
                return ErrorApi.Invalido(mensaje);
            // Se revisa antes de mirar la base, y cuentan los fallos exista o no la cuenta: el limite no revela nada.
            var cuenta = ReglasIngreso.ClavePersonal(req.Email);
            if (limite.EstaBloqueada(cuenta))
                return ErrorApi.DemasiadosIntentos();

            var empleado = await ingreso.EmpleadoConCredencialesAsync(req.Email, req.Password, ct);
            if (empleado is null)
            {
                limite.RegistrarFallo(cuenta);
                return Results.Unauthorized();
            }

            limite.Olvidar(cuenta);
            // Fase 18 (D1): con la contraseña, este equipo queda autorizado para entrar con el rostro.
            var tokenEquipo = await rostros.TokenEquipoAlIngresarAsync(empleado, ct);
            return await SesionEmpleadoAsync(contexto, empleado, auth, sesiones, ct, tokenEquipo: tokenEquipo);
        })
        .AllowAnonymous()
        .RequireRateLimiting("Login")
        .WithMetadata(new RequestSizeLimitAttribute(TamanoMaximoLogin));

        // ── Ingreso del cliente: con su correo (RFS03) ──
        group.MapPost("/login-cliente", async (ClienteLoginRequest req, HttpContext contexto, ServicioIngreso ingreso, AuthService auth,
            ServicioSesiones sesiones, LimitadorPorCuenta limite, CancellationToken ct) =>
        {
            if (ReglasIngreso.RevisarCredenciales(req.Correo, req.Password) is { } mensaje)
                return ErrorApi.Invalido(mensaje);
            var cuenta = ReglasIngreso.ClaveCliente(req.Correo);
            if (limite.EstaBloqueada(cuenta))
                return ErrorApi.DemasiadosIntentos();

            var cliente = await ingreso.ClienteConCredencialesAsync(req.Correo, req.Password, ct);
            if (cliente is null)
            {
                limite.RegistrarFallo(cuenta);
                return Results.Unauthorized();
            }

            limite.Olvidar(cuenta);
            // Fase 20: con la contraseña correcta, una cuenta deshabilitada por el personal recibe el mensaje (con la equivocada, el 401 de siempre).
            if (!cliente.Activo)
                return CuentaDeshabilitadaResultado();
            return await SesionClienteAsync(contexto, cliente, auth, sesiones, StatusCodes.Status200OK, ct);
        })
        .AllowAnonymous()
        .RequireRateLimiting("Login")
        .WithMetadata(new RequestSizeLimitAttribute(TamanoMaximoLogin));

        // ── Fase 18 (I): un solo ingreso para el personal y los clientes ──
        // Busca el correo en las dos cuentas con la misma contraseña. Si coincide en una sola, entra con ella; si coincide en las dos
        // (el mismo correo y la misma contraseña), pregunta con cual (409 elegir_cuenta) y se repite con `tipo`. Los fallos cuentan
        // para el limite de las dos cuentas (asi las rutas antiguas no suman intentos) y el 401 es el mismo exista o no el correo.
        group.MapPost("/ingresar", async (IngresoUnicoRequest req, HttpContext contexto, ServicioIngreso ingreso, AuthService auth,
            ServicioSesiones sesiones, LimitadorPorCuenta limite, ServicioRostros rostros, CancellationToken ct) =>
        {
            if (ReglasIngreso.RevisarCredenciales(req.Correo, req.Password) is { } mensaje)
                return ErrorApi.Invalido(mensaje);
            if (req.Tipo is not (null or TipoPersonal or TipoCliente))
                return ErrorApi.Invalido("El tipo de cuenta debe ser «personal» o «cliente».");
            var clavePersonal = ReglasIngreso.ClavePersonal(req.Correo);
            var claveCliente = ReglasIngreso.ClaveCliente(req.Correo);
            if (limite.EstaBloqueada(clavePersonal) || limite.EstaBloqueada(claveCliente))
                return ErrorApi.DemasiadosIntentos();

            var empleado = req.Tipo == TipoCliente ? null : await ingreso.EmpleadoConCredencialesAsync(req.Correo, req.Password, ct);
            var cliente = req.Tipo == TipoPersonal ? null : await ingreso.ClienteConCredencialesAsync(req.Correo, req.Password, ct);
            // Fase 20: la cuenta deshabilitada no entra; si la contraseña era la correcta y no hay otra cuenta, recibe el mensaje.
            var clienteDeshabilitado = cliente is { Activo: false };
            if (clienteDeshabilitado)
                cliente = null;
            if (empleado is null && clienteDeshabilitado)
            {
                limite.Olvidar(clavePersonal);
                limite.Olvidar(claveCliente);
                return CuentaDeshabilitadaResultado();
            }
            if (empleado is null && cliente is null)
            {
                limite.RegistrarFallo(clavePersonal);
                limite.RegistrarFallo(claveCliente);
                return Results.Unauthorized();
            }
            if (empleado is not null && cliente is not null)
                return ErrorApi.Crear(StatusCodes.Status409Conflict, "elegir_cuenta", MensajeElegirCuenta);

            limite.Olvidar(clavePersonal);
            limite.Olvidar(claveCliente);
            if (empleado is not null)
            {
                var tokenEquipo = await rostros.TokenEquipoAlIngresarAsync(empleado, ct);
                return await SesionEmpleadoAsync(contexto, empleado, auth, sesiones, ct, tokenEquipo: tokenEquipo);
            }
            return await SesionClienteAsync(contexto, cliente!, auth, sesiones, StatusCodes.Status200OK, ct);
        })
        .AllowAnonymous()
        .RequireRateLimiting("Login")
        .WithMetadata(new RequestSizeLimitAttribute(TamanoMaximoLogin));

        // ── Registro de cliente (RFU04, E23) ──
        // Un telefono ya existente no se puede reclamar desde aqui: daria acceso a pedidos ajenos
        // conociendo solo el numero. Ese caso lo activa el personal con PUT /clientes/{id}/credenciales.
        group.MapPost("/registro-cliente", async (RegistroClienteRequest req, HttpContext contexto, ServicioMiCuenta cuentas,
            AuthService auth, ServicioSesiones sesiones, CancellationToken ct) =>
        {
            var resultado = await cuentas.RegistrarAsync(new DatosRegistro(req.Rut, req.Nombre, req.Apellido, req.Telefono, req.Correo,
                req.Direccion, req.Password, req.AceptaTerminosYPrivacidad, req.AceptaMarketing, req.VersionTerminos, req.VersionPrivacidad,
                req.VersionMarketing), ct);
            return resultado switch
            {
                ResultadoCuenta.Lista lista => await SesionClienteAsync(contexto, lista.Cliente, auth, sesiones, StatusCodes.Status201Created, ct),
                ResultadoCuenta.Invalida invalida => ErrorApi.Invalido("Revisa los datos del formulario.", invalida.Errores),
                ResultadoCuenta.Conflicto conflicto => ErrorApi.Crear(StatusCodes.Status409Conflict, conflicto.Codigo, conflicto.Mensaje),
                _ => Results.Problem()
            };
        })
        .AllowAnonymous()
        .RequireRateLimiting("Publico")
        .WithMetadata(new RequestSizeLimitAttribute(16 * 1024));

        // ── Renovacion silenciosa (RNFP08) ──
        group.MapPost("/renovar", async (HttpContext contexto, ServicioSesiones sesiones, ServicioIngreso ingreso, AuthService auth, CancellationToken ct) =>
        {
            if (!CookiesSesion.CsrfValido(contexto))
                return ErrorApi.Invalido("Falta la verificación de origen de la sesión (cabecera X-CSRF-Token). Vuelve a ingresar.");
            switch (await sesiones.RenovarAsync(CookiesSesion.Leer(contexto), ct))
            {
                case ResultadoRenovacion.Renovada renovada:
                    CookiesSesion.Escribir(contexto, renovada.Sesion.TokenRenovacion, renovada.Sesion.Expira);
                    if (renovada.Titular.EsCliente)
                    {
                        var cliente = await ingreso.ClienteAsync(renovada.Titular.IdCliente!.Value, ct);
                        return Results.Ok(RespuestaCliente(auth.CreateTokenCliente(cliente), cliente));
                    }
                    var empleado = await ingreso.EmpleadoAsync(renovada.Titular.IdEmpleado!.Value, ct);
                    return Results.Ok(RespuestaEmpleado(auth.CreateTokenEmpleado(empleado), empleado));
                case ResultadoRenovacion.EnCurso:
                    return ErrorApi.Conflicto("La sesión se está renovando en otra pestaña. Vuelve a intentarlo.");
                default:
                    CookiesSesion.Borrar(contexto);
                    return Results.Unauthorized();
            }
        })
        .AllowAnonymous()
        .RequireRateLimiting("ApiGeneral");

        // ── Cierre de sesion ──
        group.MapPost("/salir", async (HttpContext contexto, ServicioSesiones sesiones, CancellationToken ct) =>
        {
            if (!CookiesSesion.CsrfValido(contexto))
                return ErrorApi.Invalido("Falta la verificación de origen de la sesión (cabecera X-CSRF-Token).");
            await sesiones.CerrarAsync(CookiesSesion.Leer(contexto), ct);
            CookiesSesion.Borrar(contexto);
            return Results.NoContent();
        })
        .AllowAnonymous()
        .RequireRateLimiting("ApiGeneral");

        // ── Correo verificado ──
        group.MapPost("/verificar-correo", async (VerificarCorreoRequest req, ServicioCodigosCuenta codigos, CancellationToken ct) =>
            await codigos.VerificarCorreoAsync(req.Token, ct)
                ? Results.Ok(new { Verificado = true })
                : ErrorApi.Invalido("El enlace no es válido o ya venció. Ingresa a tu cuenta y pide uno nuevo."))
        .AllowAnonymous()
        .RequireRateLimiting("Login");

        group.MapPost("/reenviar-verificacion", async (ClaimsPrincipal user, ServicioIngreso ingreso, ServicioCodigosCuenta codigos, CancellationToken ct) =>
        {
            var cliente = await ingreso.ClienteActivoAsync(user.IdUsuario(), ct);
            if (cliente is null)
                return Results.NotFound();
            if (cliente.FechaVerificacionCorreo is null)
                await codigos.EnviarVerificacionAsync(cliente, ct);
            return Results.Accepted(value: new { Mensaje = "Si tu correo aún no está confirmado, te enviamos un enlace nuevo." });
        })
        .RequireAuthorization(Politicas.Cliente)
        .RequireRateLimiting("Login");

        // ── Recuperacion de la contraseña (RNFP13) ──
        // La respuesta es la misma exista o no la cuenta: no revela quien tiene cuenta.
        group.MapPost("/recuperar", async (RecuperarRequest req, ServicioCodigosCuenta codigos, CancellationToken ct) =>
        {
            if (!ReglasIngreso.TipoDeRecuperacionValido(req.Tipo))
                return ErrorApi.Invalido("Tipo de cuenta no válido.");
            var tipo = ReglasIngreso.TipoDeRecuperacion(req.Tipo);
            // Exista o no la cuenta, la respuesta tarda lo mismo: el tiempo no revela quien tiene cuenta.
            var inicio = System.Diagnostics.Stopwatch.GetTimestamp();
            await codigos.SolicitarRecuperacionAsync(tipo, req.Correo, ct);
            var restante = TiempoMinimoRecuperacion - System.Diagnostics.Stopwatch.GetElapsedTime(inicio);
            if (restante > TimeSpan.Zero)
                await Task.Delay(restante, ct);
            return Results.Accepted(value: new { Mensaje = ReglasIngreso.MensajeRecuperacion(tipo, ServicioCodigosCuenta.MinutosRecuperacion) });
        })
        .AllowAnonymous()
        .RequireRateLimiting("Login")
        .WithMetadata(new RequestSizeLimitAttribute(TamanoMaximoLogin));

        group.MapPost("/restablecer", async (RestablecerRequest req, ServicioCodigosCuenta codigos, LimitadorPorCuenta limite, CancellationToken ct) =>
        {
            if (!ReglasIngreso.TipoDeRecuperacionValido(req.Tipo))
                return ErrorApi.Invalido("Tipo de cuenta no válido.");
            var tipo = ReglasIngreso.TipoDeRecuperacion(req.Tipo);
            var cuenta = ReglasIngreso.ClaveRecuperacion(tipo, req.Correo);
            if (limite.EstaBloqueada(cuenta))
                return ErrorApi.DemasiadosIntentos();

            switch (await codigos.RestablecerAsync(tipo, req.Correo, req.Codigo, req.Password, ct))
            {
                case ResultadoRestablecer.Restablecida:
                    limite.Olvidar(cuenta);
                    return Results.NoContent();
                case ResultadoRestablecer.PasswordInvalida invalida:
                    return ErrorApi.Invalido(invalida.Mensaje,
                        new Dictionary<string, string[]> { ["password"] = [invalida.Mensaje] });
                default:
                    limite.RegistrarFallo(cuenta);
                    return ErrorApi.Invalido(ServicioCodigosCuenta.MensajeCodigoInvalido,
                        new Dictionary<string, string[]> { ["codigo"] = [ServicioCodigosCuenta.MensajeCodigoInvalido] });
            }
        })
        .AllowAnonymous()
        .RequireRateLimiting("Login")
        .WithMetadata(new RequestSizeLimitAttribute(TamanoMaximoLogin));

        // El alta de empleado paso a POST /api/v1/empleados (fase 9).

        // ── Who am I? ──
        group.MapGet("/me", (HttpContext ctx) =>
        {
            var claims = ctx.User.Claims.Select(c => new { c.Type, c.Value });
            return Results.Ok(claims);
        })
        .RequireAuthorization();
    }

    // Misma respuesta para el ingreso con contraseña, con rostro y la renovacion.
    // conNombreYRol (fase 10, S15): el ingreso con rostro dice ademas quien entro, con su nombre y su rol.
    internal static async Task<IResult> SesionEmpleadoAsync(HttpContext contexto, Empleado empleado, AuthService auth, ServicioSesiones sesiones, CancellationToken ct,
        bool conNombreYRol = false, string? tokenEquipo = null)
    {
        // Si este equipo tenia otra sesion abierta (por ejemplo, alguien que no salio), se cierra.
        await sesiones.CerrarAsync(CookiesSesion.Leer(contexto), ct);
        var sesion = await sesiones.IniciarAsync(TitularSesion.DeEmpleado(empleado.IdEmpleado), ct);
        CookiesSesion.Escribir(contexto, sesion.TokenRenovacion, sesion.Expira);
        var token = auth.CreateTokenEmpleado(empleado);
        if (tokenEquipo is not null)
            return Results.Ok(new { token, tipo = "empleado", usuario = Usuario(empleado), tokenEquipo });
        return Results.Ok(conNombreYRol ? RespuestaEmpleadoConNombreYRol(token, empleado) : RespuestaEmpleado(token, empleado));
    }

    private static object Usuario(Empleado empleado) => new { empleado.IdEmpleado, empleado.Nombre, empleado.Apellido, empleado.Email, empleado.Rol };

    // Fase 20: el texto exacto que pidió el dueño, el mismo del correo que recibe el cliente al deshabilitarlo.
    internal static IResult CuentaDeshabilitadaResultado() =>
        ErrorApi.Crear(StatusCodes.Status403Forbidden, Negocio.Cuentas.CuentaDeshabilitada.Codigo, Negocio.Cuentas.CuentaDeshabilitada.Mensaje);

    internal static async Task<IResult> SesionClienteAsync(HttpContext contexto, Cliente cliente, AuthService auth, ServicioSesiones sesiones, int estado, CancellationToken ct)
    {
        await sesiones.CerrarAsync(CookiesSesion.Leer(contexto), ct);
        var sesion = await sesiones.IniciarAsync(TitularSesion.DeCliente(cliente.IdCliente), ct);
        CookiesSesion.Escribir(contexto, sesion.TokenRenovacion, sesion.Expira);
        var cuerpo = RespuestaCliente(auth.CreateTokenCliente(cliente), cliente);
        return estado == StatusCodes.Status201Created ? Results.Created("/api/v1/mi-cuenta", cuerpo) : Results.Ok(cuerpo);
    }

    private static object RespuestaEmpleado(string token, Empleado empleado) => new
    {
        token,
        tipo = "empleado",
        usuario = new { empleado.IdEmpleado, empleado.Nombre, empleado.Apellido, empleado.Email, empleado.Rol }
    };

    private static object RespuestaEmpleadoConNombreYRol(string token, Empleado empleado) => new
    {
        token,
        tipo = "empleado",
        usuario = new { empleado.IdEmpleado, empleado.Nombre, empleado.Apellido, empleado.Email, empleado.Rol },
        nombre = $"{empleado.Nombre} {empleado.Apellido}",
        rol = empleado.Rol
    };

    private static object RespuestaCliente(string token, Cliente cliente) => new
    {
        token,
        tipo = "cliente",
        usuario = new
        {
            cliente.IdCliente, cliente.Nombre, cliente.Apellido, cliente.Telefono, cliente.Email,
            CorreoVerificado = cliente.FechaVerificacionCorreo is not null
        }
    };
}

public record LoginRequest(string Email, string Password);
public record ClienteLoginRequest(string Correo, string Password);
// Fase 18 (I): el ingreso unico. `tipo` («personal» o «cliente») solo hace falta si el correo tiene las dos cuentas.
public record IngresoUnicoRequest(string Correo, string Password, string? Tipo = null);
public record RegistroClienteRequest(
    string? Rut, string? Nombre, string? Apellido, string? Telefono, string? Correo, string? Direccion, string? Password,
    bool AceptaTerminosYPrivacidad, bool AceptaMarketing, string? VersionTerminos, string? VersionPrivacidad, string? VersionMarketing);
public record VerificarCorreoRequest(string? Token);
public record RecuperarRequest(string? Tipo, string? Correo);
public record RestablecerRequest(string? Tipo, string? Correo, string? Codigo, string? Password);
