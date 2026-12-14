using LetrerosHerreraSYNCTIMEapi.Negocio.Cuentas;

namespace LetrerosHerreraSYNCTIMEapi.Negocio.Solicitudes;

// ── Fase 20 (revisión de la profesora Morelia): solicitar una cotización sin cuenta ──

// Los datos de contacto que escribe quien solicita sin sesión. Aceptar los términos y la privacidad es una sola casilla.
public sealed record ContactoSolicitudPublica(
    string? Nombre, string? Apellido, string? Telefono, string? Correo, bool AceptaTerminos, bool AceptaPrivacidad);

// Lo que el personal ve de quien envió una solicitud sin sesión: lo que escribió y si no coincide con la ficha del cliente.
public sealed record SolicitanteDeclarado(string Nombre, string Correo, string Telefono, bool CorreoDistinto, bool TelefonoDistinto);

public static class ValidacionSolicitudPublica
{
    public static IReadOnlyDictionary<string, string[]> Validar(ContactoSolicitudPublica contacto)
    {
        // El teléfono es obligatorio (ValidacionCuenta lo exige): el taller llama o escribe por WhatsApp para conversar el precio.
        var errores = ValidacionCuenta.Validar(rut: null, contacto.Nombre, contacto.Apellido, contacto.Telefono, direccion: null);
        var correo = contacto.Correo?.Trim().ToLowerInvariant() ?? "";
        if (!Reglas.EsCorreo(correo) || correo.Length > ValidacionCuenta.LargoCorreo)
            errores["correo"] = ["Escribe un correo válido, por ejemplo nombre@correo.cl. Ahí te enviamos el número de tu solicitud."];
        if (!contacto.AceptaTerminos || !contacto.AceptaPrivacidad)
            errores["aceptaTerminosYPrivacidad"] = ["Para enviar la solicitud debes aceptar los términos y condiciones y la política de privacidad."];
        return errores;
    }
}

/// <summary>
/// Decisión A: a qué cliente se une una solicitud sin cuenta. Se busca primero por correo y después por teléfono (los dos son
/// únicos en clientes). Nunca se cambian los datos de un cliente que ya existe: la solicitud guarda lo que se escribió y el
/// panel avisa si no coincide. Decisión B: si el correo o el teléfono son de una cuenta deshabilitada, se rechaza.
/// </summary>
public static class AsociacionSolicitudPublica
{
    public sealed record Candidato(int IdCliente, bool Activo, string? Correo, string Telefono);

    public abstract record Decision
    {
        public sealed record CrearCliente : Decision;
        public sealed record UsarCliente(int IdCliente, bool CorreoDistinto, bool TelefonoDistinto) : Decision;
        public sealed record CuentaDeshabilitada : Decision;
    }

    public static Decision Decidir(Candidato? porCorreo, Candidato? porTelefono, string correo, string telefono)
    {
        if (porCorreo is { Activo: false } || porTelefono is { Activo: false })
            return new Decision.CuentaDeshabilitada();
        if (porCorreo is not null)
            return new Decision.UsarCliente(porCorreo.IdCliente, CorreoDistinto: false, TelefonoDistinto: porCorreo.Telefono != telefono);
        if (porTelefono is not null)
            return new Decision.UsarCliente(porTelefono.IdCliente,
                CorreoDistinto: !string.Equals(porTelefono.Correo, correo, StringComparison.OrdinalIgnoreCase), TelefonoDistinto: false);
        return new Decision.CrearCliente();
    }
}
