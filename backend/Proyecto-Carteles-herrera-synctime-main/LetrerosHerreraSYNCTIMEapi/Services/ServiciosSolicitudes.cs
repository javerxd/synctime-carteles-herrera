using System.Globalization;
using LetrerosHerreraSYNCTIMEapi.Datos;
using LetrerosHerreraSYNCTIMEapi.Datos.Auditoria;
using LetrerosHerreraSYNCTIMEapi.Datos.Correo;
using LetrerosHerreraSYNCTIMEapi.Infraestructura.Adjuntos;
using LetrerosHerreraSYNCTIMEapi.Infraestructura.Correo;
using LetrerosHerreraSYNCTIMEapi.Infraestructura.Imagenes;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Negocio;
using LetrerosHerreraSYNCTIMEapi.Negocio.Consentimientos;
using LetrerosHerreraSYNCTIMEapi.Negocio.Correo;
using LetrerosHerreraSYNCTIMEapi.Negocio.Cuentas;
using LetrerosHerreraSYNCTIMEapi.Negocio.Cotizaciones;
using LetrerosHerreraSYNCTIMEapi.Negocio.Local;
using LetrerosHerreraSYNCTIMEapi.Negocio.Pedidos;
using LetrerosHerreraSYNCTIMEapi.Negocio.Solicitudes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Options;

namespace LetrerosHerreraSYNCTIMEapi.Services;

// ── Fase 7: solicitudes, adjuntos y clientes (RFS04, RFS09, RFU06, RFU10, RFU11, RFU19) ──

public sealed record EntradaSolicitud(string? DescripcionGeneral, IReadOnlyList<EntradaDetalle>? Detalles, IReadOnlyList<int>? Adjuntos);

// Fase 20: la solicitud sin cuenta, con los datos de contacto y las versiones de los términos y la privacidad que se leyeron.
public sealed record EntradaSolicitudPublica(ContactoSolicitudPublica Contacto, EntradaSolicitud Solicitud, string? VersionTerminos, string? VersionPrivacidad);

public sealed record FiltroSolicitudes(string? Estado, string? Origen, DateOnly? Desde, DateOnly? Hasta, string? Orden);

public abstract record ResultadoSolicitud
{
    public sealed record Correcta(ComprobanteSolicitud Comprobante, FichaSolicitud Ficha) : ResultadoSolicitud;
    public sealed record Invalida(IReadOnlyDictionary<string, string[]> Errores) : ResultadoSolicitud;
    public sealed record CuentaDeshabilitada : ResultadoSolicitud;
    public sealed record ContactoDirecto : ResultadoSolicitud;
    public sealed record TopeDiario(int Maximo) : ResultadoSolicitud;
    public sealed record NoEncontrada : ResultadoSolicitud;
    public sealed record Conflicto(string Mensaje) : ResultadoSolicitud;
    public sealed record SinVersion : ResultadoSolicitud;
    public sealed record VersionObsoleta : ResultadoSolicitud;
    public sealed record Eliminada : ResultadoSolicitud;
}

public sealed class ServicioSolicitudes(
    LetrerosHerreradbContext db,
    ColaEnTransaccion cola,
    IAvisosDelTaller avisos,
    AvisosAlCliente avisosAlCliente,
    IServicioConsentimientos consentimientos,
    IAuditoria auditoria,
    IOptions<OpcionesCorreo> opcionesCorreo,
    IConfiguration configuracion,
    TimeProvider reloj,
    ILogger<ServicioSolicitudes> logger,
    ServicioAdjuntos servicioAdjuntos)
{
    public const string MensajeVersionObsoleta = "Otra persona modificó esta solicitud mientras la veías. Vuelve a cargarla para ver los cambios.";
    public const string MensajeVersionVencida =
        "Los términos y condiciones o la política de privacidad cambiaron. Vuelve a cargar la página, léelos y envía de nuevo.";
    private const string Pendiente = "pendiente";
    private const string Rechazada = "rechazada";

    // ── Crear ──

    // Solicitud en linea del cliente con sesion (RFS04). Todo en una transaccion: la solicitud, sus items,
    // su historial, el vinculo de los adjuntos y los dos correos (aviso al taller y confirmacion). Si la
    // regla contra solicitudes falsas la frena, no se escribe nada.
    public async Task<ResultadoSolicitud> CrearEnLineaAsync(int idCliente, EntradaSolicitud entrada, string? ip, CancellationToken ct)
    {
        var cliente = await db.Clientes.AsNoTracking().FirstOrDefaultAsync(c => c.IdCliente == idCliente && c.Activo && c.InhabilitadoEn == null, ct);
        // Fase 20 (revisión de la profesora Morelia): ya no se exige el correo confirmado; la regla contra solicitudes
        // falsas y los límites por IP siguen igual.
        if (cliente is null)
            return new ResultadoSolicitud.NoEncontrada();

        // Fase 20, fase 7: los archivos llegan por letrero (y, de un formulario anterior, de la solicitud completa); el tope es el total.
        entrada = entrada with { Adjuntos = TodosLosAdjuntos(entrada) };
        var errores = await ValidarAsync(entrada.DescripcionGeneral, entrada.Detalles, entrada.Adjuntos, idCliente, ct, exigirDiseno: true);
        if (errores.Count > 0)
            return new ResultadoSolicitud.Invalida(errores);

        // Sin IP (por ejemplo, detras de un proxy mal configurado) las reglas por IP no se pueden aplicar.
        if (ip is null)
            logger.LogWarning("Una solicitud en linea llego sin IP: las reglas por IP de la regla contra solicitudes falsas no se aplican a este envio.");
        var huella = HuellaIp.Calcular(ip, ClaveHuella());
        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        // Dos envios simultaneos (doble clic, dos pestañas, un robot) no pueden pasar los dos la regla:
        // los envios en linea se revisan y guardan de a uno.
        await BloqueoDeAplicacion.TomarAsync(db, "synctime_solicitudes_en_linea", BloqueoDeAplicacion.Espera(configuracion), ct);

        var maxPorIp = configuracion.GetValue("Solicitudes:MaxEnLineaPorIp", ReglaContraSolicitudesFalsas.MaxEnLineaPorIpPredeterminado);
        var maxPorDia = MaxPorDia();
        var hechos = await HechosAsync(cliente, huella, ct);
        // Fase 20, fase 7: a la propia cuenta se le dice que llegó al tope del día (no revela nada de otra persona).
        if (ReglaContraSolicitudesFalsas.LlegoAlTopeDiario(hechos, maxPorDia))
        {
            logger.LogInformation("El cliente {IdCliente} llegó al tope diario de solicitudes en línea.", idCliente);
            return new ResultadoSolicitud.TopeDiario(maxPorDia);
        }
        if (ReglaContraSolicitudesFalsas.Frena(hechos, maxPorIp, maxPorDia: maxPorDia))
        {
            // Sin datos personales en el registro: solo el numero de cliente.
            logger.LogInformation("La regla contra solicitudes falsas freno un envio en linea del cliente {IdCliente}.", idCliente);
            return new ResultadoSolicitud.ContactoDirecto();
        }

        return await GuardarAsync(cliente, idEmpleado: null, entrada, huella, transaccion, ct);
    }

    // Fase 20: solicitud de quien no tiene sesión. Se une a un cliente por correo o por teléfono, o se crea un cliente sin cuenta
    // (decisión A); el correo o el teléfono de una cuenta deshabilitada la rechazan (decisión B). Las mismas reglas contra
    // solicitudes falsas que con sesión, más un tope por correo escrito. Adjuntos (opcionales, hasta 3): llegan con el envío, en
    // la misma petición, y se guardan solo si la solicitud se guarda; no hay borradores sin cuenta.
    public async Task<ResultadoSolicitud> CrearPublicaAsync(EntradaSolicitudPublica entrada, string? ip, CancellationToken ct,
        IReadOnlyList<ArchivoEntrante>? archivos = null)
    {
        var errores = new Dictionary<string, string[]>(ValidacionSolicitudPublica.Validar(entrada.Contacto));
        foreach (var (campo, mensajes) in await ValidarAsync(entrada.Solicitud.DescripcionGeneral, entrada.Solicitud.Detalles, adjuntos: null, idCliente: null, ct,
                     exigirDiseno: true))
            errores[campo] = mensajes;
        if (errores.Count > 0)
            return new ResultadoSolicitud.Invalida(errores);
        if (entrada.VersionTerminos != DocumentosLegales.VersionVigente(DocumentosLegales.Terminos)
            || entrada.VersionPrivacidad != DocumentosLegales.VersionVigente(DocumentosLegales.Privacidad))
            return new ResultadoSolicitud.Conflicto(MensajeVersionVencida);

        if (archivos is not { Count: > 0 })
            return await CrearPublicaValidadaAsync(entrada, ip, [], ct);
        // Fase 20, fase 7: un número de letrero que no existe deja el archivo como de la solicitud completa.
        var cuantos = entrada.Solicitud.Detalles!.Count;
        archivos = archivos.Select(a => a.Letrero is { } n && (n < 1 || n > cuantos) ? a with { Letrero = null } : a).ToList();

        // Los archivos se leen, revisan, procesan y guardan en el almacén antes del bloqueo (solo después de validar los datos):
        // una foto grande no hace esperar a las demás solicitudes. Si la solicitud no queda guardada, se retiran.
        var (listos, rechazo) = await servicioAdjuntos.PrepararVariosAsync(archivos, ServicioAdjuntos.MaxPublicos, ct);
        if (listos is null)
            return new ResultadoSolicitud.Invalida(new Dictionary<string, string[]> { ["adjuntos"] = [rechazo!] });
        var guardados = await servicioAdjuntos.GuardarArchivosAsync(listos, ct);
        try
        {
            var resultado = await CrearPublicaValidadaAsync(entrada, ip, guardados, ct);
            if (resultado is not ResultadoSolicitud.Correcta)
                await servicioAdjuntos.RetirarSinRegistroAsync(guardados);
            return resultado;
        }
        catch
        {
            await servicioAdjuntos.RetirarSinRegistroAsync(guardados);
            throw;
        }
    }

    private async Task<ResultadoSolicitud> CrearPublicaValidadaAsync(EntradaSolicitudPublica entrada, string? ip,
        IReadOnlyList<AdjuntoGuardado> guardados, CancellationToken ct)
    {
        var contacto = entrada.Contacto;
        var correo = ServicioCodigosCuenta.NormalizarCorreo(contacto.Correo);
        var telefono = ValidacionCuenta.NormalizarTelefono(contacto.Telefono)!;
        var nombre = contacto.Nombre!.Trim();
        var apellido = contacto.Apellido!.Trim();

        if (ip is null)
            logger.LogWarning("Una solicitud sin cuenta llego sin IP: las reglas por IP de la regla contra solicitudes falsas no se aplican a este envio.");
        var huella = HuellaIp.Calcular(ip, ClaveHuella());
        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        await BloqueoDeAplicacion.TomarAsync(db, "synctime_solicitudes_en_linea", BloqueoDeAplicacion.Espera(configuracion), ct);

        var candidatos = await db.Clientes.AsNoTracking()
            .Where(c => c.Email == correo || c.Telefono == telefono)
            .Select(c => new AsociacionSolicitudPublica.Candidato(c.IdCliente, c.Activo, c.Email, c.Telefono))
            .ToListAsync(ct);
        var decision = AsociacionSolicitudPublica.Decidir(
            candidatos.FirstOrDefault(c => string.Equals(c.Correo, correo, StringComparison.OrdinalIgnoreCase)),
            candidatos.FirstOrDefault(c => c.Telefono == telefono), correo, telefono);

        Cliente cliente;
        bool correoDistinto = false, telefonoDistinto = false;
        switch (decision)
        {
            case AsociacionSolicitudPublica.Decision.CuentaDeshabilitada:
                logger.LogInformation("Una solicitud sin cuenta uso el correo o el telefono de una cuenta deshabilitada: no se guardo.");
                return new ResultadoSolicitud.CuentaDeshabilitada();
            case AsociacionSolicitudPublica.Decision.UsarCliente usar:
                cliente = await db.Clientes.AsNoTracking().SingleAsync(c => c.IdCliente == usar.IdCliente, ct);
                (correoDistinto, telefonoDistinto) = (usar.CorreoDistinto, usar.TelefonoDistinto);
                break;
            default:
                cliente = new Cliente
                {
                    Nombre = nombre,
                    Apellido = apellido,
                    Telefono = telefono,
                    Email = correo,
                    Registrado = false,
                    FechaRegistro = FechaChile(reloj.GetUtcNow())
                };
                break;
        }

        var maxPorIp = configuracion.GetValue("Solicitudes:MaxEnLineaPorIp", ReglaContraSolicitudesFalsas.MaxEnLineaPorIpPredeterminado);
        var maxPorCorreo = configuracion.GetValue("Solicitudes:MaxPublicasPorCorreo", ReglaContraSolicitudesFalsas.MaxPublicasPorCorreoPredeterminado);
        if (ReglaContraSolicitudesFalsas.Frena(await HechosAsync(cliente, huella, ct, correo), maxPorIp, maxPorCorreo, MaxPorDia()))
        {
            logger.LogInformation("La regla contra solicitudes falsas freno un envio sin cuenta (cliente {IdCliente}).", cliente.IdCliente);
            return new ResultadoSolicitud.ContactoDirecto();
        }

        if (cliente.IdCliente == 0)
        {
            db.Clientes.Add(cliente);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException e) when (ViolacionUnica.Es(e))
            {
                // Otra persona se registró con ese correo o teléfono en este mismo instante (fuera del bloqueo de solicitudes).
                return new ResultadoSolicitud.Conflicto("No pudimos guardar tu solicitud en este momento. Inténtalo de nuevo en unos segundos.");
            }
            db.Entry(cliente).State = EntityState.Detached;
        }

        var solicitante = new SolicitanteDeclarado($"{nombre} {apellido}", correo, telefono, correoDistinto, telefonoDistinto);
        return await GuardarAsync(cliente, idEmpleado: null, entrada.Solicitud with { Adjuntos = null }, huella, transaccion, ct, solicitante,
            guardados);
    }

    // Registro presencial del personal: sin regla contra falsas y con confirmacion al cliente si tiene correo. Fase 11
    // (decision 1): avisa al taller solo a los destinos que eligieron recibir las presenciales.
    public async Task<ResultadoSolicitud> CrearPresencialAsync(int idEmpleado, int idCliente, EntradaSolicitud entrada, CancellationToken ct)
    {
        var errores = await ValidarAsync(entrada.DescripcionGeneral, entrada.Detalles, adjuntos: null, idCliente: null, ct);
        var cliente = await db.Clientes.AsNoTracking().FirstOrDefaultAsync(c => c.IdCliente == idCliente, ct);
        if (cliente is null)
            errores["idCliente"] = ["El cliente no existe."];
        else if (!cliente.Activo)
            errores["idCliente"] = ["El cliente está desactivado: actívalo antes de registrarle una solicitud."];
        if (errores.Count > 0)
            return new ResultadoSolicitud.Invalida(errores);

        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        return await GuardarAsync(cliente!, idEmpleado, entrada with { Adjuntos = null }, huella: null, transaccion, ct);
    }

    private async Task<ResultadoSolicitud> GuardarAsync(Cliente cliente, int? idEmpleado, EntradaSolicitud entrada, string? huella,
        IDbContextTransaction transaccion, CancellationToken ct, SolicitanteDeclarado? solicitante = null,
        IReadOnlyList<AdjuntoGuardado>? nuevos = null)
    {
        var ahora = reloj.GetUtcNow();
        var solicitud = new Solicitud
        {
            IdCliente = cliente.IdCliente,
            IdEmpleadoRegistra = idEmpleado,
            DescripcionGeneral = ValidacionSolicitud.Limpiar(entrada.DescripcionGeneral),
            FechaSolicitud = FechaChile(ahora),
            Estado = EstadosSolicitud.Solicitado,
            HuellaIp = huella,
            SolicitanteNombre = solicitante?.Nombre,
            SolicitanteCorreo = solicitante?.Correo,
            SolicitanteCorreoClave = solicitante is null ? null : ReglaContraSolicitudesFalsas.ClaveCorreo(solicitante.Correo),
            SolicitanteTelefono = solicitante?.Telefono,
            CorreoDistinto = solicitante?.CorreoDistinto ?? false,
            TelefonoDistinto = solicitante?.TelefonoDistinto ?? false,
            Detalles = Detalles(entrada.Detalles!)
        };
        solicitud.Historial.Add(new SolicitudHistorial
        {
            EstadoNuevo = EstadosSolicitud.Solicitado,
            IdEmpleado = idEmpleado,
            IdCliente = idEmpleado is null ? cliente.IdCliente : null,
            Fecha = ahora
        });
        db.Solicitudes.Add(solicitud);
        await db.SaveChangesAsync(ct);

        var ids = entrada.Adjuntos?.Distinct().ToList() ?? [];
        if (ids.Count > 0)
        {
            // Solo borradores del mismo cliente: un id ajeno o ya usado no se puede vincular.
            var vinculados = await db.AdjuntosSolicitud
                .Where(a => ids.Contains(a.IdAdjunto) && a.IdCliente == cliente.IdCliente && a.IdSolicitud == null)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(a => a.IdSolicitud, (int?)solicitud.IdSolicitud)
                    .SetProperty(a => a.FechaVinculo, (DateTimeOffset?)ahora), ct);
            if (vinculados != ids.Count)
                return new ResultadoSolicitud.Invalida(ErrorAdjuntos());
            // Fase 20, fase 7: cada archivo queda con el letrero que acompaña (el primero que lo nombre, si se repite).
            var letreros = (entrada.Detalles ?? []).Select((d, i) => (Numero: i + 1, Ids: d.Adjuntos ?? []))
                .SelectMany(d => d.Ids.Select(idAdjunto => (idAdjunto, d.Numero)))
                .GroupBy(x => x.idAdjunto).Select(g => g.First()).ToList();
            foreach (var grupo in letreros.GroupBy(x => x.Numero))
            {
                var deEste = grupo.Select(x => x.idAdjunto).ToList();
                var numero = (int?)grupo.Key;
                await db.AdjuntosSolicitud.Where(a => deEste.Contains(a.IdAdjunto) && a.IdSolicitud == solicitud.IdSolicitud)
                    .ExecuteUpdateAsync(s => s.SetProperty(a => a.NumeroLetrero, numero), ct);
            }
        }
        // Fase 20: los adjuntos del formulario sin cuenta (ya en el almacén) quedan a nombre del cliente al que se unió la solicitud,
        // vinculados. Solo los ve el personal: quien los envió no demostró ser el dueño del correo (ServicioAdjuntos.AbrirAsync).
        if (nuevos is { Count: > 0 })
            await servicioAdjuntos.RegistrarEnSolicitudAsync(nuevos, cliente.IdCliente, solicitud.IdSolicitud, ahora, ct);

        var leida = (await LeerAsync(solicitud.IdSolicitud, idClienteDueno: null, ct))!;

        if (solicitante is not null)
        {
            // Fase 20: quien envía sin cuenta acepta los términos y la privacidad al enviar; quedan registrados con la solicitud.
            var titular = TitularConsentimiento.Envio($"solicitud:{solicitud.IdSolicitud}");
            foreach (var tipo in new[] { DocumentosLegales.Terminos, DocumentosLegales.Privacidad })
                if ((await consentimientos.RegistrarAsync(titular, tipo, DocumentosLegales.VersionVigente(tipo)!, ct)).Error is not null)
                    throw new InvalidOperationException("No se pudo registrar el consentimiento de la solicitud sin cuenta.");
        }

        // Fase 20: en una solicitud sin cuenta, el acuse y el aviso al taller muestran lo que escribió quien la envió, no la ficha
        // del cliente al que se unió (que puede ser otra persona con el mismo teléfono).
        var paraCorreos = solicitante is null ? leida.Comprobante
            : leida.Comprobante with { Cliente = new ClienteComprobante(solicitante.Nombre, "", solicitante.Telefono, solicitante.Correo) };
        // Fase 20, fase 7: el cliente ve su propia numeración («Solicitud 3»), nunca el número interno; el taller sigue con «#id».
        var numeroPropio = MedidasSolicitud.NumeroPropio(await NumeroPropioAsync(leida.Comprobante.IdSolicitud, ct));
        var paraElCliente = paraCorreos with { Numero = numeroPropio };

        // Outbox: los correos se escriben en la cola con el mismo COMMIT que la solicitud. El aviso al taller es
        // operativo: sale aunque el cliente se haya dado de baja de los correos o de la cuenta.
        await avisos.SolicitudNuevaAsync(cola, paraCorreos, registradaPor: idEmpleado is null ? null : leida.RegistradaPor, ct);
        if (solicitante is not null)
        {
            // Fase 20: el acuse va al correo que se escribió, con los datos que se escribieron (no los de la ficha del cliente).
            var seguimiento = solicitante.CorreoDistinto ? ConfirmacionSolicitud.Seguimiento.Ninguno
                : cliente.PasswordHash is not null || await db.IdentidadesExternas.AnyAsync(i => i.IdCliente == cliente.IdCliente, ct)
                    ? ConfirmacionSolicitud.Seguimiento.MisSolicitudes
                    : ConfirmacionSolicitud.Seguimiento.CrearAcceso;
            await cola.EncolarAsync(ConfirmacionSolicitud.Componer(paraElCliente, solicitante.Correo, opcionesCorreo.Value.ContactoTaller,
                configuracion["Sitio:UrlPublica"], seguimiento), ct);
        }
        // Solo a un correo confirmado (el personal puede haber escrito mal el de un cliente presencial) y a una
        // cuenta que no se dio de baja.
        else if (Reglas.EsCorreo(cliente.Email) && cliente.FechaVerificacionCorreo is not null && cliente.InhabilitadoEn is null)
            await cola.EncolarAsync(ConfirmacionSolicitud.Componer(leida.Comprobante with { Numero = numeroPropio }, cliente.Email!, opcionesCorreo.Value.ContactoTaller,
                configuracion["Sitio:UrlPublica"]), ct);
        await db.SaveChangesAsync(ct);
        // Sin el token de la peticion: si ya se llego aqui, la solicitud y sus avisos quedan guardados juntos.
        await transaccion.CommitAsync(CancellationToken.None);
        cola.AvisarAlTrabajador();

        // Ya guardada: aunque quien la envio cierre la pagina, la respuesta se arma igual. Al cliente, con su numeración.
        var comprobante = idEmpleado is null ? leida.Comprobante with { Numero = numeroPropio } : leida.Comprobante;
        return new ResultadoSolicitud.Correcta(comprobante, await FichaAsync(leida, CancellationToken.None));
    }

    // Fase 20, fase 7: el lugar de la solicitud entre las del mismo cliente (cuenta las eliminadas, así no cambia). Si llegó
    // con un correo distinto al de la ficha, se cuenta entre las de ese correo, para no revelar cuántas tiene el dueño.
    private async Task<int> NumeroPropioAsync(int idSolicitud, CancellationToken ct)
    {
        var esta = await db.Solicitudes.AsNoTracking().Where(s => s.IdSolicitud == idSolicitud)
            .Select(s => new { s.IdCliente, s.FechaSolicitud, s.CorreoDistinto, s.SolicitanteCorreoClave }).SingleAsync(ct);
        var mismas = esta.CorreoDistinto
            ? db.Solicitudes.Where(o => o.SolicitanteCorreoClave == esta.SolicitanteCorreoClave)
            : db.Solicitudes.Where(o => o.IdCliente == esta.IdCliente && !o.CorreoDistinto);
        return await mismas.CountAsync(o => o.FechaSolicitud < esta.FechaSolicitud
            || (o.FechaSolicitud == esta.FechaSolicitud && o.IdSolicitud <= idSolicitud), ct);
    }

    private static IReadOnlyList<int>? TodosLosAdjuntos(EntradaSolicitud entrada)
    {
        var porLetrero = (entrada.Detalles ?? []).SelectMany(d => d.Adjuntos ?? []);
        var todos = (entrada.Adjuntos ?? []).Concat(porLetrero).Distinct().ToList();
        return todos.Count == 0 ? entrada.Adjuntos : todos;
    }

    private int MaxPorDia() => configuracion.GetValue("Solicitudes:MaxPorDia", ReglaContraSolicitudesFalsas.MaxPorDiaPredeterminado);

    private async Task<ReglaContraSolicitudesFalsas.Hechos> HechosAsync(Cliente cliente, string? huella, CancellationToken ct, string? correoPublico = null)
    {
        // Fase 20: sin cuenta, lo de hoy se cuenta por el correo escrito (su clave, sin alias), no por el cliente al que se
        // unió por correo o teléfono: así nadie gasta el cupo de otro con sus datos ni averigua qué envió un teléfono.
        // Fase 7: ya no frena tener otra solicitud en revisión; frena el tope diario.
        var claveCorreo = correoPublico is null ? null : ReglaContraSolicitudesFalsas.ClaveCorreo(correoPublico);
        var inicioDelDia = TiempoChile.Hoy(reloj).ToDateTime(TimeOnly.MinValue);
        var enLinea = db.Solicitudes.AsNoTracking().Where(s => s.IdEmpleadoRegistra == null && s.FechaSolicitud >= inicioDelDia);
        var enviosHoy = claveCorreo is not null
            ? await enLinea.CountAsync(s => s.SolicitanteCorreoClave == claveCorreo, ct)
            : cliente.IdCliente == 0 ? 0 : await enLinea.CountAsync(s => s.IdCliente == cliente.IdCliente && s.SolicitanteCorreoClave == null, ct);
        var ventana = TimeSpan.FromMinutes(Math.Max(1, configuracion.GetValue("Solicitudes:VentanaIpMinutos",
            ReglaContraSolicitudesFalsas.VentanaIpMinutosPredeterminada)));
        var desde = FechaChile(reloj.GetUtcNow() - ventana);
        // Con cuenta, la ráfaga de la conexión cuenta solo otras cuentas: los envíos propios ya tienen su tope diario.
        var deLaIp = db.Solicitudes.AsNoTracking().Where(s => s.HuellaIp == huella && s.IdEmpleadoRegistra == null && s.FechaSolicitud >= desde);
        if (claveCorreo is null && cliente.IdCliente != 0)
            deLaIp = deLaIp.Where(s => s.IdCliente != cliente.IdCliente);
        var enviosIp = huella is null ? 0 : await deLaIp.CountAsync(ct);
        // Fase 20, fase 2: los alias del mismo buzón (+etiqueta, puntos de Gmail) cuentan juntos: se busca por la clave
        // guardada, con índice (clave, fecha).
        var enviosCorreo = claveCorreo is null ? 0 : await db.Solicitudes.AsNoTracking()
            .CountAsync(s => s.SolicitanteCorreoClave == claveCorreo && s.FechaSolicitud >= desde, ct);
        return new ReglaContraSolicitudesFalsas.Hechos(enviosHoy, enviosIp, enviosCorreo);
    }

    // ── Leer ──

    // El comprobante (para el cliente, solo si es suyo).
    public async Task<ComprobanteSolicitud?> ComprobanteAsync(int id, int? idClienteDueno, CancellationToken ct) =>
        (await LeerAsync(id, idClienteDueno, ct))?.Comprobante;

    public async Task<FichaSolicitud?> FichaAsync(int id, CancellationToken ct, bool incluirEliminados = false) =>
        await LeerAsync(id, idClienteDueno: null, ct) is { } leida ? await FichaAsync(leida, ct, incluirEliminados) : null;

    private sealed record Leida(ComprobanteSolicitud Comprobante, int IdCliente, string? RegistradaPor, SolicitanteDeclarado? Solicitante);

    private async Task<Leida?> LeerAsync(int id, int? idClienteDueno, CancellationToken ct)
    {
        var fila = await db.Solicitudes.AsNoTracking()
            // Fase 20: el cliente no ve las solicitudes que otra persona envió sin cuenta con su teléfono y otro correo.
            .Where(s => s.IdSolicitud == id && !s.EliminadoLogico && (idClienteDueno == null || (s.IdCliente == idClienteDueno && !s.CorreoDistinto)))
            .Select(s => new
            {
                s.IdSolicitud,
                s.FechaSolicitud,
                s.Origen,
                s.Estado,
                s.MotivoRechazo,
                s.IdCliente,
                s.DescripcionGeneral,
                s.RowVersion,
                s.SolicitanteNombre,
                s.SolicitanteCorreo,
                s.SolicitanteTelefono,
                s.CorreoDistinto,
                s.TelefonoDistinto,
                Cliente = new ClienteComprobante(s.Cliente!.Nombre, s.Cliente.Apellido, s.Cliente.Telefono, s.Cliente.Email),
                RegistradaPor = s.EmpleadoRegistra == null ? null : s.EmpleadoRegistra.Nombre + " " + s.EmpleadoRegistra.Apellido,
                Detalles = s.Detalles.OrderBy(d => d.IdSolicitudDetalle)
                    .Select(d => new { d.IdProducto, Producto = d.Producto!.Nombre, d.Descripcion, d.AnchoMm, d.AltoMm, d.Cantidad, d.Opciones })
                    .ToList(),
                // Fase 20: al cliente no se le muestran los archivos del formulario sin cuenta (ver ServicioAdjuntos.AbrirAsync).
                Adjuntos = s.Adjuntos.Where(a => !a.EliminadoLogico && (idClienteDueno == null || a.IdEmpleado != null || s.SolicitanteCorreo == null))
                    .OrderBy(a => a.IdAdjunto)
                    .Select(a => new { a.IdAdjunto, a.Tipo, a.NombreOriginal, a.Bytes, a.Ancho, a.Alto, a.NumeroLetrero, EsDelCliente = a.IdEmpleado == null })
                    .ToList()
            })
            .AsSplitQuery()
            .SingleOrDefaultAsync(ct);
        if (fila is null)
            return null;

        var detalles = fila.Detalles.Select(d => new DetalleComprobante(d.IdProducto, d.Producto, string.IsNullOrWhiteSpace(d.Descripcion) ? null : d.Descripcion,
            d.AnchoMm, d.AltoMm, d.Cantidad, MedidasSolicitud.AreaM2(d.AnchoMm, d.AltoMm, d.Cantidad), ReglasCatalogo.Leer(d.Opciones))).ToList();
        var adjuntos = fila.Adjuntos.Select(a => new AdjuntoComprobante(a.IdAdjunto, a.Tipo, a.NombreOriginal, a.Bytes, a.Ancho, a.Alto,
            a.Tipo == AdjuntoSolicitud.TipoImagen ? Adjuntos.UrlMiniatura(a.IdAdjunto) : null, Adjuntos.UrlArchivo(a.IdAdjunto),
            a.NumeroLetrero is { } n && n <= detalles.Count ? n : null, a.EsDelCliente)).ToList();

        var solicitante = fila.SolicitanteCorreo is null ? null
            : new SolicitanteDeclarado(fila.SolicitanteNombre ?? "", fila.SolicitanteCorreo, fila.SolicitanteTelefono ?? "", fila.CorreoDistinto, fila.TelefonoDistinto);
        var comprobante = new ComprobanteSolicitud(fila.IdSolicitud, MedidasSolicitud.Numero(fila.IdSolicitud), fila.FechaSolicitud, fila.Origen,
            fila.Estado, fila.MotivoRechazo, fila.Cliente, detalles, MedidasSolicitud.AreaTotal(detalles.Select(d => d.AreaM2)),
            fila.DescripcionGeneral, adjuntos, fila.RowVersion);
        return new Leida(comprobante, fila.IdCliente, fila.RegistradaPor, solicitante);
    }

    private async Task<FichaSolicitud> FichaAsync(Leida leida, CancellationToken ct, bool incluirEliminados = false)
    {
        var historial = await db.SolicitudesHistorial.AsNoTracking()
            .Where(h => h.IdSolicitud == leida.Comprobante.IdSolicitud)
            .OrderBy(h => h.Fecha).ThenBy(h => h.IdHistorial)
            .Select(h => new
            {
                h.EstadoAnterior,
                h.EstadoNuevo,
                h.Motivo,
                h.Fecha,
                h.IdEmpleado,
                h.IdCliente,
                Empleado = h.Empleado == null ? null : h.Empleado.Nombre + " " + h.Empleado.Apellido,
                Cliente = h.Cliente == null ? null : h.Cliente.Nombre + " " + h.Cliente.Apellido
            })
            .ToListAsync(ct);

        var cambios = historial.Select(h => new CambioDeEstado(h.EstadoAnterior, h.EstadoNuevo, h.Motivo, HoraChile.Convertir(h.Fecha),
            h.IdEmpleado is not null ? "personal" : h.IdCliente is not null ? "cliente" : "sistema",
            h.Empleado ?? h.Cliente)).ToList();
        // Fase 8: sus cotizaciones, con el pedido que dio cada una (tambien si despues se elimino).
        var cotizaciones = (await db.Cotizaciones.AsNoTracking()
            .Where(c => c.IdSolicitud == leida.Comprobante.IdSolicitud && !c.EliminadoLogico)
            .OrderByDescending(c => c.FechaCotizacion).ThenByDescending(c => c.IdCotizacion)
            .Select(c => new
            {
                c.IdCotizacion,
                c.FechaCotizacion,
                c.TotalCotizacion,
                c.Estado,
                Pedido = db.Pedidos.Where(p => p.IdCotizacion == c.IdCotizacion).Select(p => new { p.IdPedido, p.EliminadoLogico }).FirstOrDefault()
            })
            .ToListAsync(ct))
            .Select(c => new CotizacionDeLaSolicitud(c.IdCotizacion, ValidacionCotizacion.Numero(c.IdCotizacion), c.FechaCotizacion, c.TotalCotizacion,
                c.Estado, c.Pedido?.IdPedido, c.Pedido?.EliminadoLogico == true))
            .ToList();
        IReadOnlyList<AdjuntoEliminadoComprobante>? eliminados = null;
        if (incluirEliminados)
        {
            var diasRetencion = Math.Max(1, configuracion.GetValue("Adjuntos:DiasRetencionEliminados", 30));
            var limite = reloj.GetUtcNow().AddDays(-diasRetencion);
            var filasElim = await db.AdjuntosSolicitud.AsNoTracking()
                .Where(a => a.IdSolicitud == leida.Comprobante.IdSolicitud && a.EliminadoLogico
                    && a.FechaEliminacionLogica != null && a.FechaEliminacionLogica >= limite)
                .OrderByDescending(a => a.FechaEliminacionLogica)
                .Select(a => new
                {
                    a.IdAdjunto,
                    a.Tipo,
                    a.NombreOriginal,
                    a.Bytes,
                    EsDelCliente = a.IdEmpleado == null,
                    Fecha = a.FechaEliminacionLogica!.Value,
                    EliminadoPor = a.EmpleadoElimina == null ? null : a.EmpleadoElimina.Nombre + " " + a.EmpleadoElimina.Apellido,
                    a.MotivoEliminacion
                })
                .ToListAsync(ct);
            eliminados = filasElim.Select(a => new AdjuntoEliminadoComprobante(
                a.IdAdjunto, a.Tipo, a.NombreOriginal, a.Bytes, a.EsDelCliente,
                HoraChile.Convertir(a.Fecha), a.EliminadoPor, a.MotivoEliminacion)).ToList();
        }
        return FichaSolicitud.Desde(leida.Comprobante, leida.IdCliente, leida.RegistradaPor, cambios, cotizaciones)
            with { Solicitante = leida.Solicitante, AdjuntosEliminados = eliminados };
    }

    // Bandeja del personal: filtros por estado, origen y fecha (de Chile), busqueda por numero, nombre,
    // telefono o RUT, orden por fecha y paginacion.
    public Task<ResultadoPaginado<FilaSolicitud>> ListarAsync(FiltroSolicitudes filtro, ParametrosListado parametros, CancellationToken ct)
    {
        var consulta = db.Solicitudes.AsNoTracking().Where(s => !s.EliminadoLogico);

        if (EstadosSolicitud.Existe(filtro.Estado))
            consulta = consulta.Where(s => s.Estado == filtro.Estado);
        if (filtro.Origen == "online")
            consulta = consulta.Where(s => s.IdEmpleadoRegistra == null);
        else if (filtro.Origen == "presencial")
            consulta = consulta.Where(s => s.IdEmpleadoRegistra != null);
        if (filtro.Desde is DateOnly desde)
        {
            var inicio = desde.ToDateTime(TimeOnly.MinValue);
            consulta = consulta.Where(s => s.FechaSolicitud >= inicio);
        }
        if (filtro.Hasta is DateOnly hasta && hasta < DateOnly.MaxValue)
        {
            var fin = hasta.AddDays(1).ToDateTime(TimeOnly.MinValue);
            consulta = consulta.Where(s => s.FechaSolicitud < fin);
        }

        if (parametros.Buscar is { } buscar)
        {
            var numero = int.TryParse(buscar.TrimStart('#').Trim(), out var n) ? n : -1;
            var digitos = new string(buscar.Where(char.IsDigit).ToArray());
            var rut = buscar.Replace(".", "").Trim().ToUpperInvariant();
            consulta = consulta.Where(s => s.IdSolicitud == numero
                || (s.Cliente!.Nombre + " " + s.Cliente.Apellido).Contains(buscar)
                || (digitos.Length >= 3 && s.Cliente.Telefono.Contains(digitos))
                || (s.Cliente.Rut != null && s.Cliente.Rut.Contains(rut)));
        }

        consulta = filtro.Orden == "fecha_asc"
            ? consulta.OrderBy(s => s.FechaSolicitud).ThenBy(s => s.IdSolicitud)
            : consulta.OrderByDescending(s => s.FechaSolicitud).ThenByDescending(s => s.IdSolicitud);

        return consulta
            .Select(s => new FilaSolicitud(
                s.IdSolicitud,
                "#" + s.IdSolicitud.ToString(),
                s.FechaSolicitud,
                new ClienteFila(s.IdCliente, s.Cliente!.Nombre, s.Cliente.Apellido, s.Cliente.Telefono),
                s.Origen,
                s.Estado,
                s.Detalles.Count(),
                s.Adjuntos.Count(a => !a.EliminadoLogico),
                s.EmpleadoRegistra == null ? null : s.EmpleadoRegistra.Nombre + " " + s.EmpleadoRegistra.Apellido,
                // Fase 12D: el primer letrero (para las filas cortas de «Solicitudes por atender»).
                s.Detalles.OrderBy(d => d.IdSolicitudDetalle).Select(d => d.Producto!.Nombre).FirstOrDefault()))
            .PaginarAsync(parametros, ct);
    }

    // «Mis solicitudes»: solo las del cliente del token. Fase 8 (S04): cada una con su cotizacion vigente (la
    // ultima no eliminada) y su pedido, si los tiene.
    public async Task<ResultadoPaginado<ResumenSolicitud>> ListarDelClienteAsync(int idCliente, ParametrosListado parametros, CancellationToken ct)
    {
        var pagina = await db.Solicitudes.AsNoTracking()
            .Where(s => s.IdCliente == idCliente && !s.EliminadoLogico && !s.CorreoDistinto)
            .OrderByDescending(s => s.FechaSolicitud).ThenByDescending(s => s.IdSolicitud)
            .Select(s => new
            {
                s.IdSolicitud,
                s.FechaSolicitud,
                s.Origen,
                s.Estado,
                s.MotivoRechazo,
                Resumen = s.DescripcionGeneral == null ? null : s.DescripcionGeneral.Substring(0, 160),
                Items = s.Detalles.Count(),
                Adjuntos = s.Adjuntos.Count(a => !a.EliminadoLogico),
                // Fase 20, fase 7: la numeración propia del cliente (1 = su primera solicitud); cuenta también las eliminadas, así no cambia.
                Propio = db.Solicitudes.Count(o => o.IdCliente == idCliente && !o.CorreoDistinto
                    && (o.FechaSolicitud < s.FechaSolicitud || (o.FechaSolicitud == s.FechaSolicitud && o.IdSolicitud <= s.IdSolicitud))),
                Cotizacion = s.Cotizaciones.Where(c => !c.EliminadoLogico).OrderByDescending(c => c.IdCotizacion)
                    .Select(c => new FilaSeguimientoCotizacion(c.IdCotizacion, c.TotalCotizacion, c.Estado)).FirstOrDefault(),
                Pedido = db.Pedidos.Where(p => p.IdSolicitud == s.IdSolicitud)
                    .Select(p => new FilaSeguimientoPedido(p.IdPedido, p.EstadoPedido, p.EstadoPago, p.SaldoPendiente, p.FechaEntregaEstimada, p.ModalidadEntrega, p.EliminadoLogico))
                    .FirstOrDefault()
            })
            .PaginarAsync(parametros, ct);

        var filas = pagina.Elementos.Select(f => new ResumenSolicitud(f.IdSolicitud, MedidasSolicitud.NumeroPropio(f.Propio), f.FechaSolicitud,
            f.Origen, f.Estado, f.MotivoRechazo, f.Resumen, f.Items, f.Adjuntos, f.Cotizacion?.Seguimiento(), f.Pedido?.Seguimiento())).ToList();
        return new ResultadoPaginado<ResumenSolicitud>(filas, pagina.Total, pagina.Pagina, pagina.Tamano);
    }

    // «Mis solicitudes» por id: el comprobante con su cotizacion y su pedido. Lo ajeno no existe (null).
    public async Task<MiSolicitud?> MiSolicitudAsync(int id, int idCliente, CancellationToken ct)
    {
        if (await LeerAsync(id, idCliente, ct) is not { } leida)
            return null;
        var cotizacion = await db.Cotizaciones.AsNoTracking()
            .Where(c => c.IdSolicitud == id && !c.EliminadoLogico).OrderByDescending(c => c.IdCotizacion)
            .Select(c => new FilaSeguimientoCotizacion(c.IdCotizacion, c.TotalCotizacion, c.Estado))
            .FirstOrDefaultAsync(ct);
        var pedido = await db.Pedidos.AsNoTracking()
            .Where(p => p.IdSolicitud == id)
            .Select(p => new FilaSeguimientoPedido(p.IdPedido, p.EstadoPedido, p.EstadoPago, p.SaldoPendiente, p.FechaEntregaEstimada, p.ModalidadEntrega, p.EliminadoLogico))
            .FirstOrDefaultAsync(ct);
        var fecha = leida.Comprobante.FechaChile;
        var propio = await db.Solicitudes.CountAsync(o => o.IdCliente == idCliente && !o.CorreoDistinto
            && (o.FechaSolicitud < fecha || (o.FechaSolicitud == fecha && o.IdSolicitud <= id)), ct);
        return MiSolicitud.Desde(leida.Comprobante with { Numero = MedidasSolicitud.NumeroPropio(propio) }, cotizacion?.Seguimiento(), pedido?.Seguimiento());
    }

    private sealed record FilaSeguimientoCotizacion(int IdCotizacion, decimal Total, string Estado)
    {
        public SeguimientoCotizacion Seguimiento() => new(IdCotizacion, ValidacionCotizacion.Numero(IdCotizacion), Total, Estado);
    }

    // Un pedido eliminado (anulado y borrado de forma logica) se sigue mostrando, marcado: el cliente ve que se anulo.
    private sealed record FilaSeguimientoPedido(int IdPedido, string EstadoPedido, string EstadoPago, int SaldoPendiente, DateTime FechaEntregaEstimada,
        string ModalidadEntrega, bool Eliminado)
    {
        public SeguimientoPedido Seguimiento() => new(IdPedido, ReglasPedido.Numero(IdPedido), EstadoPedido, EstadoPago, SaldoPendiente,
            DateOnly.FromDateTime(FechaEntregaEstimada), ModalidadEntrega, ReglasPedido.CicloCerrado(EstadoPedido, EstadoPago), Eliminado);
    }

    public async Task<IReadOnlyList<MetricaConversionOnline>> MetricasConversionAsync(CancellationToken ct) =>
        await db.MetricasConversionOnline.AsNoTracking()
            .OrderByDescending(m => m.Anio).ThenByDescending(m => m.Mes)
            .ToListAsync(ct);

    // ── Editar, cambiar de estado y eliminar ──

    // Solo en «solicitado» o «cotizado», con la version que vio quien edita (If-Match). Editar en
    // «cotizado» deja la cotizacion pendiente como «rechazada» y la solicitud vuelve a «solicitado».
    public async Task<ResultadoSolicitud> EditarAsync(int id, int idEmpleado, string? descripcion, IReadOnlyList<EntradaDetalle>? detalles,
        byte[]? version, CancellationToken ct)
    {
        if (version is null or { Length: 0 })
            return new ResultadoSolicitud.SinVersion();

        var solicitud = await db.Solicitudes.Include(s => s.Detalles).FirstOrDefaultAsync(s => s.IdSolicitud == id && !s.EliminadoLogico, ct);
        if (solicitud is null)
            return new ResultadoSolicitud.NoEncontrada();
        if (!version.AsSpan().SequenceEqual(solicitud.RowVersion))
            return new ResultadoSolicitud.VersionObsoleta();
        if (!EstadosSolicitud.EsEditable(solicitud.Estado))
            return new ResultadoSolicitud.Conflicto($"Una solicitud «{solicitud.Estado}» ya no se puede editar: solo «solicitado» o «cotizado».");

        var errores = new Dictionary<string, string[]>();
        ValidacionSolicitud.ValidarDescripcion(descripcion, errores);
        if (detalles is not null)
            errores = Unir(errores, await ValidarAsync(descripcion, detalles, adjuntos: null, idCliente: null, ct));
        if (errores.Count > 0)
            return new ResultadoSolicitud.Invalida(errores);

        // Solo hace falta una transaccion si tambien cambia la cotizacion; si no, basta el SaveChanges.
        await using var transaccion = solicitud.Estado == EstadosSolicitud.Cotizado ? await db.Database.BeginTransactionAsync(ct) : null;
        var ahora = reloj.GetUtcNow();
        if (solicitud.Estado == EstadosSolicitud.Cotizado)
        {
            await RechazarCotizacionPendienteAsync(id, idEmpleado, "Se editó la solicitud.", ahora, ct);
            Registrar(solicitud, EstadosSolicitud.Solicitado, "Se editó la solicitud: la cotización pendiente quedó rechazada.", idEmpleado, ahora);
        }

        solicitud.DescripcionGeneral = ValidacionSolicitud.Limpiar(descripcion);
        // Toda edicion cambia la version, aunque solo cambien los items.
        db.Entry(solicitud).Property(s => s.DescripcionGeneral).IsModified = true;
        if (detalles is not null)
        {
            // Fase 20, fase 7: si los letreros cambian de tipo, orden o cantidad, los archivos ya no se pueden atar a uno con
            // seguridad: pasan a ser de la solicitud completa (antes que quedar en un letrero equivocado).
            var antes = solicitud.Detalles.OrderBy(d => d.IdSolicitudDetalle).Select(d => d.IdProducto).ToList();
            var mismosLetreros = antes.SequenceEqual(detalles.Select(d => d.IdProducto));
            db.SolicitudDetalles.RemoveRange(solicitud.Detalles);
            foreach (var detalle in Detalles(detalles))
                solicitud.Detalles.Add(detalle);
            if (!mismosLetreros)
                foreach (var adjunto in await db.AdjuntosSolicitud.Where(a => a.IdSolicitud == id && !a.EliminadoLogico && a.NumeroLetrero != null).ToListAsync(ct))
                    adjunto.NumeroLetrero = null;
        }

        return await GuardarCambiosAsync(solicitud, version, transaccion, ct);
    }

    // PATCH /estado (todo el personal, RFU11): rechazar con motivo, o devolver una «cotizado» a «solicitado».
    // Exige la version que vio quien decide (If-Match o rowVersion), igual que la edicion.
    public async Task<ResultadoSolicitud> CambiarEstadoAsync(int id, int idEmpleado, string? estado, string? motivo, byte[]? version, CancellationToken ct)
    {
        if (!EstadosSolicitud.Existe(estado))
            return new ResultadoSolicitud.Invalida(new Dictionary<string, string[]>
            {
                ["estado"] = [$"Estado inválido. Valores: {string.Join(", ", EstadosSolicitud.Todos)}."]
            });

        if (version is null or { Length: 0 })
            return new ResultadoSolicitud.SinVersion();

        var solicitud = await db.Solicitudes.FirstOrDefaultAsync(s => s.IdSolicitud == id && !s.EliminadoLogico, ct);
        if (solicitud is null)
            return new ResultadoSolicitud.NoEncontrada();
        if (!version.AsSpan().SequenceEqual(solicitud.RowVersion))
            return new ResultadoSolicitud.VersionObsoleta();

        if (TransicionesSolicitud.Explicar(solicitud.Estado, estado!, ActorEstado.Personal) is { } explicacion)
            return new ResultadoSolicitud.Conflicto(explicacion);
        if (estado == EstadosSolicitud.Rechazado && ValidacionSolicitud.ValidarMotivo(motivo) is { } errorMotivo)
            return new ResultadoSolicitud.Invalida(new Dictionary<string, string[]> { ["motivo"] = [errorMotivo] });

        // Solo hace falta una transaccion si tambien cambia la cotizacion; si no, basta el SaveChanges.
        await using var transaccion = solicitud.Estado == EstadosSolicitud.Cotizado ? await db.Database.BeginTransactionAsync(ct) : null;
        var motivoLimpio = estado == EstadosSolicitud.Rechazado ? motivo!.Trim() : null;
        var ahora = reloj.GetUtcNow();
        if (solicitud.Estado == EstadosSolicitud.Cotizado)
            await RechazarCotizacionPendienteAsync(id, idEmpleado,
                motivoLimpio is null ? "La solicitud volvió a «solicitado»." : "Se rechazó la solicitud.", ahora, ct);
        Registrar(solicitud, estado!, motivoLimpio, idEmpleado, ahora);
        solicitud.MotivoRechazo = motivoLimpio;
        // Fase 11 (S09): el cliente recibe el aviso de su solicitud rechazada, en el mismo guardado.
        var avisa = estado == EstadosSolicitud.Rechazado
            && await avisosAlCliente.EstadoSolicitudAsync(cola, id, solicitud.IdCliente, EstadosSolicitud.Rechazado, motivoLimpio, ct);
        var resultado = await GuardarCambiosAsync(solicitud, version, transaccion, ct);
        if (avisa && resultado is ResultadoSolicitud.Correcta)
            cola.AvisarAlTrabajador();
        return resultado;
    }

    // Borrado logico (no desaparece de la base ni de la metrica), solo en «solicitado» o «rechazado», sin
    // pedido y con la version que vio quien borra. Todo se comprueba en el mismo UPDATE: un pedido creado
    // o un cambio de estado justo antes no se cuelan entre la revision y el borrado.
    public async Task<ResultadoSolicitud> EliminarLogicoAsync(int id, byte[]? version, CancellationToken ct)
    {
        if (version is null or { Length: 0 })
            return new ResultadoSolicitud.SinVersion();

        var fecha = FechaChile(reloj.GetUtcNow());
        // El borrado y su registro en la bitacora van juntos (el interceptor no ve un ExecuteUpdate).
        await using (var transaccion = await db.Database.BeginTransactionAsync(ct))
        {
            var eliminadas = await db.Solicitudes
                .Where(s => s.IdSolicitud == id && !s.EliminadoLogico
                    && (s.Estado == EstadosSolicitud.Solicitado || s.Estado == EstadosSolicitud.Rechazado)
                    && s.RowVersion == version
                    && !db.Pedidos.Any(p => p.IdSolicitud == id))
                .ExecuteUpdateAsync(s => s
                    .SetProperty(x => x.EliminadoLogico, true)
                    .SetProperty(x => x.FechaEliminacionLogica, (DateTime?)fecha), ct);
            if (eliminadas == 1)
            {
                await auditoria.RegistrarAsync("solicitud", id.ToString(CultureInfo.InvariantCulture), AccionesAuditoria.Eliminar,
                    DetalleAuditoria.Libre(new Dictionary<string, object?> { ["borradoLogico"] = true }), ct);
                await transaccion.CommitAsync(CancellationToken.None);
                return new ResultadoSolicitud.Eliminada();
            }
        }

        // No se borro: se explica por que, sin haber cambiado nada.
        var actual = await db.Solicitudes.AsNoTracking().Where(s => s.IdSolicitud == id && !s.EliminadoLogico)
            .Select(s => new { s.Estado, s.RowVersion }).FirstOrDefaultAsync(ct);
        if (actual is null)
            return new ResultadoSolicitud.NoEncontrada();
        if (await db.Pedidos.AnyAsync(p => p.IdSolicitud == id, ct))
            return new ResultadoSolicitud.Conflicto("La solicitud ya tiene un pedido y no se puede eliminar.");
        if (!actual.RowVersion.AsSpan().SequenceEqual(version))
            return new ResultadoSolicitud.VersionObsoleta();
        if (!EstadosSolicitud.PuedeEliminarse(actual.Estado))
            return new ResultadoSolicitud.Conflicto($"Una solicitud «{actual.Estado}» no se puede eliminar: solo «solicitado» o «rechazado».");
        return new ResultadoSolicitud.VersionObsoleta();
    }

    private void Registrar(Solicitud solicitud, string nuevo, string? motivo, int idEmpleado, DateTimeOffset ahora)
    {
        db.SolicitudesHistorial.Add(new SolicitudHistorial
        {
            IdSolicitud = solicitud.IdSolicitud,
            EstadoAnterior = solicitud.Estado,
            EstadoNuevo = nuevo,
            Motivo = motivo,
            IdEmpleado = idEmpleado,
            Fecha = ahora
        });
        solicitud.Estado = nuevo;
    }

    // Una sola cotizacion «pendiente» a la vez: al editar, rechazar o devolver la solicitud, la vigente
    // queda «rechazada» y se conserva como historial. Fase 8: la respuesta la registra quien lo hizo, en el
    // local, con el motivo (ck_cotizaciones_respuesta exige fecha y via en toda cotizacion respondida).
    // Fase 11: el interceptor no ve este UPDATE; cada cotizacion rechazada se anota a mano y se guarda con el mismo
    // SaveChanges (y la misma transaccion) que el cambio de la solicitud.
    private async Task<int> RechazarCotizacionPendienteAsync(int idSolicitud, int idEmpleado, string motivo, DateTimeOffset ahora, CancellationToken ct)
    {
        var pendientes = await db.Cotizaciones.AsNoTracking().Where(c => c.IdSolicitud == idSolicitud && c.Estado == Pendiente && !c.EliminadoLogico)
            .Select(c => c.IdCotizacion).ToListAsync(ct);
        if (pendientes.Count == 0)
            return 0;
        var rechazadas = await db.Cotizaciones.Where(c => pendientes.Contains(c.IdCotizacion) && c.Estado == Pendiente && !c.EliminadoLogico)
            .ExecuteUpdateAsync(s => s
                .SetProperty(c => c.Estado, Rechazada)
                .SetProperty(c => c.FechaRespuesta, (DateTimeOffset?)ahora)
                .SetProperty(c => c.ViaRespuesta, ViasRespuesta.Presencial)
                .SetProperty(c => c.IdEmpleadoRespuesta, (int?)idEmpleado)
                .SetProperty(c => c.MotivoRechazo, motivo), ct);
        foreach (var idCotizacion in pendientes)
            auditoria.Anotar("cotizacion", idCotizacion.ToString(CultureInfo.InvariantCulture), AccionesAuditoria.Modificar,
                DetalleAuditoria.Libre(new Dictionary<string, object?>
                {
                    ["campos"] = new[] { "estado", "fechaRespuesta", "viaRespuesta", "idEmpleadoRespuesta", "motivoRechazo" },
                    ["estado"] = $"{Pendiente} → {Rechazada}"
                }));
        return rechazadas;
    }

    private async Task<ResultadoSolicitud> GuardarCambiosAsync(Solicitud solicitud, byte[] version,
        IDbContextTransaction? transaccion, CancellationToken ct)
    {
        // La base compara con la version que vio quien edita: si otra persona guardo entre la lectura y
        // este UPDATE, no se pisa su trabajo.
        db.Entry(solicitud).Property(s => s.RowVersion).OriginalValue = version;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoSolicitud.VersionObsoleta();
        }
        if (transaccion is not null)
            await transaccion.CommitAsync(CancellationToken.None);
        // Ya guardado: la respuesta se arma aunque se cancele la peticion.
        var leida = (await LeerAsync(solicitud.IdSolicitud, idClienteDueno: null, CancellationToken.None))!;
        return new ResultadoSolicitud.Correcta(leida.Comprobante, await FichaAsync(leida, CancellationToken.None));
    }

    // ── Apoyo ──

    // exigirDiseno: fase 20 (revisión), el formulario del cliente y el público piden el diseño en los productos que lo ofrecen.
    // El registro presencial, la edición del personal y el pedido directo no: ahí lo define la oficina.
    private async Task<Dictionary<string, string[]>> ValidarAsync(string? descripcion, IReadOnlyList<EntradaDetalle>? detalles,
        IReadOnlyList<int>? adjuntos, int? idCliente, CancellationToken ct, bool exigirDiseno = false)
    {
        var errores = ValidacionSolicitud.Validar(descripcion, detalles, adjuntos);

        await ValidadorCatalogo.ValidarAsync(db, detalles, errores, ct, exigirDiseno);

        if (idCliente is int dueno && adjuntos is { Count: > 0 } && !errores.ContainsKey("adjuntos"))
        {
            var ids = adjuntos.Distinct().ToList();
            var propios = await db.AdjuntosSolicitud.AsNoTracking()
                .CountAsync(a => ids.Contains(a.IdAdjunto) && a.IdCliente == dueno && a.IdSolicitud == null, ct);
            if (propios != ids.Count)
                errores = Unir(errores, ErrorAdjuntos());
        }
        return errores;
    }

    private static Dictionary<string, string[]> ErrorAdjuntos() => new()
    {
        ["adjuntos"] = ["Uno de los archivos ya no está disponible. Quítalo y vuelve a adjuntarlo."]
    };

    private static Dictionary<string, string[]> Unir(Dictionary<string, string[]> a, Dictionary<string, string[]> b)
    {
        foreach (var (clave, valor) in b)
            a[clave] = valor;
        return a;
    }

    private static List<SolicitudDetalle> Detalles(IReadOnlyList<EntradaDetalle> detalles) =>
        detalles.Select(d => new SolicitudDetalle
        {
            IdProducto = d.IdProducto,
            // La columna es NOT NULL: sin descripcion del item se guarda vacia (el comprobante la muestra null).
            Descripcion = d.Descripcion?.Trim() ?? "",
            AnchoMm = d.AnchoMm,
            AltoMm = d.AltoMm,
            Cantidad = d.Cantidad,
            Opciones = ReglasCatalogo.Serializar(d.Opciones)
        }).ToList();

    // fecha_solicitud es datetime2(0) en hora de Chile: se trunca a segundos para que lo guardado y lo
    // devuelto coincidan.
    private static DateTime FechaChile(DateTimeOffset instante)
    {
        var chile = HoraChile.Convertir(instante);
        return new DateTime(chile.Ticks - chile.Ticks % TimeSpan.TicksPerSecond, DateTimeKind.Unspecified);
    }

    // Clave propia de la huella: Solicitudes:ClaveHuella si existe; si no, una derivada de Jwt:Key con
    // HKDF (etiqueta «synctime:huella-ip»). Asi la clave que firma los tokens nunca se usa tal cual aqui.
    private byte[] ClaveHuella()
    {
        if (configuracion["Solicitudes:ClaveHuella"] is { Length: > 0 } propia)
            return System.Text.Encoding.UTF8.GetBytes(propia);
        return configuracion["Jwt:Key"] is { Length: > 0 } jwt
            ? HuellaIp.DerivarClave(jwt)
            : throw new InvalidOperationException("No se configuro Jwt:Key.");
    }
}

// ── Adjuntos privados ──

// Fase 20: un archivo recibido en un formulario (nombre declarado); sus bytes se leen solo cuando se van a revisar.
// Fase 20, fase 7: Letrero es el número del letrero al que acompaña (1 = el primero), o null.
public sealed record ArchivoEntrante(string? Nombre, Func<CancellationToken, Task<byte[]>> LeerAsync, int? Letrero = null);

// Un archivo revisado y ya guardado en el almacén con su clave, todavía sin registro.
public sealed record AdjuntoGuardado(string Clave, AdjuntoPreparado Listo);

// Un archivo ya revisado y listo para guardar. Pdf: los bytes tal cual de un PDF o de un original; Tipo: el de adjuntos_solicitud.
public sealed record AdjuntoPreparado(FormatoAdjunto Formato, string Nombre, int Bytes, ImagenProcesada? Imagen, byte[]? Pdf, string Tipo, int? Letrero = null);

public sealed record AdjuntoSubido(int IdAdjunto, string Tipo, string Nombre, int Bytes, int? Ancho, int? Alto, string? UrlMiniatura);

// El archivo ya abierto para enviarlo (fase 16C-1: en la nube vive en Blob y no hay ruta de disco). Quien lo recibe cierra el flujo.
public sealed record ArchivoAdjunto(LetrerosHerreraSYNCTIMEapi.Infraestructura.Almacen.ArchivoAbierto Archivo, string TipoContenido, string? NombreDescarga);

public abstract record ResultadoAdjunto
{
    public sealed record Subido(AdjuntoSubido Adjunto) : ResultadoAdjunto;
    public sealed record Invalido(string Codigo, string Mensaje) : ResultadoAdjunto;
    public sealed record SinVersion : ResultadoAdjunto;
    public sealed record VersionObsoleta : ResultadoAdjunto;
    public sealed record SoloGestion(string Mensaje) : ResultadoAdjunto;
    public sealed record Tope : ResultadoAdjunto;
    public sealed record NoEncontrado : ResultadoAdjunto;
    public sealed record Conflicto(string Mensaje) : ResultadoAdjunto;
    public sealed record Borrado(byte[]? RowVersion = null) : ResultadoAdjunto;
    public sealed record Restaurado(byte[]? RowVersion = null) : ResultadoAdjunto;
}

// Quien pide un adjunto: un cliente (solo ve los suyos) o el personal (gestion puede ver papelera).
public sealed record LectorAdjunto(int? IdCliente, bool EsGestion = false)
{
    public static LectorAdjunto Personal => new((int?)null, false);
    public static LectorAdjunto DeCliente(int id) => new(id, false);
}

public sealed class ServicioAdjuntos(LetrerosHerreradbContext db, AlmacenAdjuntos almacen, IAuditoria auditoria, IConfiguration configuracion, TimeProvider reloj)
{
    // Procesar una foto grande ocupa memoria y procesador: como mucho dos a la vez.
    private static readonly SemaphoreSlim Procesando = new(2, 2);

    // Fase 20: los que se adjuntan al enviar sin cuenta (en la misma petición).
    public const int MaxPublicos = 3;
    public const string MensajeTopePublico = "Puedes adjuntar hasta 3 archivos.";

    // Revisa y procesa varios archivos; al primero que no sirve, el mensaje «nombre: motivo» y ninguno.
    public async Task<(IReadOnlyList<AdjuntoPreparado>? Listos, string? Rechazo)> PrepararVariosAsync(IReadOnlyList<ArchivoEntrante> archivos,
        int maximo, CancellationToken ct)
    {
        if (archivos.Count > maximo)
            return (null, MensajeTopePublico);
        var listos = new List<AdjuntoPreparado>();
        foreach (var archivo in archivos)
        {
            // Los bytes se leen recién aquí: después de validar los datos y el campo trampa.
            var (listo, rechazo) = await PrepararAsync(await archivo.LeerAsync(ct), archivo.Nombre, ct);
            if (listo is null)
            {
                var mensaje = rechazo is ResultadoAdjunto.Invalido { Mensaje: var m } ? m : ReglasAdjunto.MensajeFormato;
                return (null, $"«{ReglasAdjunto.SanearNombre(archivo.Nombre, FormatoAdjunto.Desconocido)}»: {mensaje}");
            }
            listos.Add(listo with { Letrero = archivo.Letrero });
        }
        return (listos, null);
    }

    // Guarda en el almacén los archivos ya revisados, todavía sin registro. Si uno falla, retira los anteriores.
    public async Task<IReadOnlyList<AdjuntoGuardado>> GuardarArchivosAsync(IReadOnlyList<AdjuntoPreparado> listos, CancellationToken ct)
    {
        var guardados = new List<AdjuntoGuardado>(listos.Count);
        try
        {
            foreach (var listo in listos)
            {
                var clave = AlmacenAdjuntos.NuevaClave();
                guardados.Add(new AdjuntoGuardado(clave, listo));
                await GuardarArchivosAsync(clave, listo, ct);
            }
            return guardados;
        }
        catch
        {
            foreach (var guardado in guardados)
                await almacen.BorrarAsync(guardado.Clave);
            throw;
        }
    }

    // Los registros de archivos ya guardados, vinculados a la solicitud, dentro de la transacción de quien llama.
    public async Task RegistrarEnSolicitudAsync(IReadOnlyList<AdjuntoGuardado> guardados, int idCliente, int idSolicitud, DateTimeOffset ahora,
        CancellationToken ct)
    {
        foreach (var (clave, listo) in guardados)
            db.AdjuntosSolicitud.Add(Registro(clave, listo, ahora, a =>
            {
                a.IdCliente = idCliente;
                a.IdSolicitud = idSolicitud;
                a.FechaVinculo = ahora;
            }));
        await db.SaveChangesAsync(ct);
    }

    // Retira del almacén los archivos que no quedaron registrados (la solicitud no se guardó). Los que sí quedaron (la solicitud se
    // confirmó y algo falló después) se conservan. Nunca lanza: lo que no se pudo borrar lo retira la purga diaria.
    public async Task RetirarSinRegistroAsync(IReadOnlyList<AdjuntoGuardado> guardados)
    {
        if (guardados.Count == 0)
            return;
        try
        {
            var claves = guardados.Select(g => g.Clave).ToList();
            db.ChangeTracker.Clear();
            var registradas = await db.AdjuntosSolicitud.AsNoTracking().Where(a => claves.Contains(a.Clave)).Select(a => a.Clave)
                .ToListAsync(CancellationToken.None);
            foreach (var clave in claves.Except(registradas))
                await almacen.BorrarAsync(clave);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // La purga diaria retira los archivos sin registro.
        }
    }

    private static AdjuntoSolicitud Registro(string clave, AdjuntoPreparado listo, DateTimeOffset ahora, Action<AdjuntoSolicitud> asignar)
    {
        var adjunto = new AdjuntoSolicitud
        {
            Clave = clave,
            Tipo = listo.Tipo,
            NombreOriginal = listo.Nombre,
            Bytes = listo.Bytes,
            Ancho = listo.Imagen?.Ancho,
            Alto = listo.Imagen?.Alto,
            FechaSubida = ahora,
            NumeroLetrero = listo.Letrero
        };
        asignar(adjunto);
        return adjunto;
    }

    // Borrador del cliente: queda sin solicitud hasta que la envie (o la purga lo borra a las 24 horas). Fase 20: ya no exige
    // el correo confirmado (tampoco enviar la solicitud); el tope por solicitud y el limite por IP del endpoint siguen.
    public async Task<ResultadoAdjunto> SubirBorradorAsync(int idCliente, byte[] datos, string? nombre, CancellationToken ct)
    {
        if (!await db.Clientes.AnyAsync(c => c.IdCliente == idCliente && c.Activo && c.InhabilitadoEn == null, ct))
            return new ResultadoAdjunto.NoEncontrado();
        if (await db.AdjuntosSolicitud.CountAsync(a => a.IdCliente == idCliente && a.IdSolicitud == null, ct) >= ReglasAdjunto.MaxPorSolicitud)
            return new ResultadoAdjunto.Tope();

        return await SubirAsync(datos, nombre, $"synctime_adjuntos_cliente_{idCliente}",
            () => db.AdjuntosSolicitud.CountAsync(a => a.IdCliente == idCliente && a.IdSolicitud == null, ct),
            (adjunto, _) => adjunto.IdCliente = idCliente, alGuardar: null, ct);
    }

    // El personal adjunta directo a una solicitud (por ejemplo, en el registro presencial).
    public async Task<ResultadoAdjunto> SubirASolicitudAsync(int idSolicitud, int idEmpleado, byte[] datos, string? nombre, CancellationToken ct)
    {
        var estado = await db.Solicitudes.AsNoTracking()
            .Where(s => s.IdSolicitud == idSolicitud && !s.EliminadoLogico).Select(s => s.Estado).FirstOrDefaultAsync(ct);
        if (estado is null)
            return new ResultadoAdjunto.NoEncontrado();
        if (!EstadosSolicitud.EsEditable(estado))
            return new ResultadoAdjunto.Conflicto("Solo se pueden adjuntar archivos a una solicitud «solicitado» o «cotizado».");
        if (await db.AdjuntosSolicitud.CountAsync(a => a.IdSolicitud == idSolicitud && !a.EliminadoLogico, ct) >= ReglasAdjunto.MaxPorSolicitud)
            return new ResultadoAdjunto.Tope();

        return await SubirAsync(datos, nombre, $"synctime_adjuntos_solicitud_{idSolicitud}",
            () => db.AdjuntosSolicitud.CountAsync(a => a.IdSolicitud == idSolicitud && !a.EliminadoLogico, ct),
            (adjunto, ahora) =>
            {
                adjunto.IdEmpleado = idEmpleado;
                adjunto.IdSolicitud = idSolicitud;
                adjunto.FechaVinculo = ahora;
            },
            // La solicitud cambio: su version tambien, para que quien la tenga abierta lo note.
            alGuardar: () => CambiarVersionAsync(idSolicitud, ct), ct);
    }

    private async Task<ResultadoAdjunto> SubirAsync(byte[] datos, string? nombre, string recurso, Func<Task<int>> contar,
        Action<AdjuntoSolicitud, DateTimeOffset> asignar, Func<Task<int>>? alGuardar, CancellationToken ct)
    {
        var (listo, rechazo) = await PrepararAsync(datos, nombre, ct);
        if (listo is null)
            return rechazo!;

        var clave = AlmacenAdjuntos.NuevaClave();
        try
        {
            await GuardarArchivosAsync(clave, listo, ct);

            var ahora = reloj.GetUtcNow();
            var adjunto = Registro(clave, listo, ahora, a => asignar(a, ahora));

            // El tope se revisa de nuevo dentro de la transaccion, con las subidas del mismo dueño en fila:
            // dos subidas simultaneas no pueden dejar 6 archivos.
            await using var transaccion = await db.Database.BeginTransactionAsync(ct);
            await BloqueoDeAplicacion.TomarAsync(db, recurso, BloqueoDeAplicacion.Espera(configuracion), ct);
            if (await contar() >= ReglasAdjunto.MaxPorSolicitud)
            {
                await almacen.BorrarAsync(clave);
                return new ResultadoAdjunto.Tope();
            }
            db.AdjuntosSolicitud.Add(adjunto);
            if (alGuardar is not null)
                await alGuardar();
            await db.SaveChangesAsync(ct);
            await transaccion.CommitAsync(CancellationToken.None);

            return new ResultadoAdjunto.Subido(new AdjuntoSubido(adjunto.IdAdjunto, adjunto.Tipo, adjunto.NombreOriginal, adjunto.Bytes,
                adjunto.Ancho, adjunto.Alto, adjunto.Tipo == AdjuntoSolicitud.TipoImagen ? Adjuntos.UrlMiniatura(adjunto.IdAdjunto) : null));
        }
        catch
        {
            // Sin registro en la base, los archivos quedarian huerfanos.
            await almacen.BorrarAsync(clave);
            throw;
        }
    }

    private async Task GuardarArchivosAsync(string clave, AdjuntoPreparado listo, CancellationToken ct)
    {
        if (listo.Imagen is { } imagen)
            await almacen.GuardarImagenAsync(clave, imagen, ct);
        else if (listo.Formato == FormatoAdjunto.Pdf)
            await almacen.GuardarPdfAsync(clave, listo.Pdf!, ct);
        else
            await almacen.GuardarOriginalAsync(clave, listo.Pdf!, ct);
    }

    // El formato se decide por el contenido: imagen (se vuelve a codificar sin metadatos), PDF u original (fase 20: TIFF,
    // SVG, EPS, RAW o AVIF; tal cual y sin decodificarlo). El máximo depende del formato (10 o 25 MB).
    private static async Task<(AdjuntoPreparado? Listo, ResultadoAdjunto? Rechazo)> PrepararAsync(byte[] datos, string? nombre, CancellationToken ct)
    {
        if (datos.Length == 0)
            return (null, new ResultadoAdjunto.Invalido("sin_archivo", ReglasAdjunto.MensajeSinArchivo));
        if (datos.LongLength > ReglasAdjunto.MaxBytesOriginal)
            return (null, new ResultadoAdjunto.Invalido("archivo_muy_grande", ReglasAdjunto.MensajeTamano));

        var deteccion = ReglasAdjunto.Identificar(datos, nombre);
        var formato = deteccion.Formato;
        if (formato == FormatoAdjunto.Desconocido)
            return (null, new ResultadoAdjunto.Invalido("formato_no_aceptado", ReglasAdjunto.MensajeFormato));
        if (datos.LongLength > ReglasAdjunto.MaximoPara(formato))
            return (null, new ResultadoAdjunto.Invalido("archivo_muy_grande", ReglasAdjunto.MensajeTamano));

        var limpio = ReglasAdjunto.SanearNombre(nombre, formato);
        if (formato == FormatoAdjunto.Pdf)
            return (new AdjuntoPreparado(formato, limpio, datos.Length, null, datos, AdjuntoSolicitud.TipoPdf), null);
        if (formato == FormatoAdjunto.Original)
            return (new AdjuntoPreparado(formato, ReglasAdjunto.NombreDescargaOriginal(limpio, deteccion.Original!), datos.Length, null, datos,
                deteccion.Original!), null);

        await Procesando.WaitAsync(ct);
        try
        {
            var imagen = await Task.Run(() => ProcesadorImagenes.Procesar(datos, ampliado: true), ct);
            return (new AdjuntoPreparado(formato, limpio, datos.Length, imagen, null, AdjuntoSolicitud.TipoImagen), null);
        }
        catch (ImagenInvalidaException e)
        {
            return (null, new ResultadoAdjunto.Invalido("imagen_invalida", e.Message));
        }
        finally
        {
            Procesando.Release();
        }
    }

    // El cliente quita un borrador suyo. Lo ajeno, o lo ya enviado, no existe para el (404).
    // Los borradores del cliente (aun sin solicitud), del mas antiguo al mas nuevo: el formulario los
    // recupera si el cliente salio de la pantalla. Los que ya borro la purga no aparecen.
    public async Task<IReadOnlyList<AdjuntoSubido>> BorradoresAsync(int idCliente, CancellationToken ct) =>
        (await db.AdjuntosSolicitud.AsNoTracking()
            .Where(a => a.IdCliente == idCliente && a.IdSolicitud == null)
            .OrderBy(a => a.FechaSubida).ThenBy(a => a.IdAdjunto)
            .Select(a => new { a.IdAdjunto, a.Tipo, a.NombreOriginal, a.Bytes, a.Ancho, a.Alto })
            .ToListAsync(ct))
        .Select(a => new AdjuntoSubido(a.IdAdjunto, a.Tipo, a.NombreOriginal, a.Bytes, a.Ancho, a.Alto,
            a.Tipo == AdjuntoSolicitud.TipoImagen ? Adjuntos.UrlMiniatura(a.IdAdjunto) : null))
        .ToList();

    // El borrado repite las condiciones en el DELETE: si el borrador se vinculo a una solicitud justo
    // antes, no se borra (ni su archivo).
    public async Task<bool> BorrarBorradorAsync(int idCliente, int idAdjunto, CancellationToken ct)
    {
        var clave = await db.AdjuntosSolicitud.AsNoTracking()
            .Where(a => a.IdAdjunto == idAdjunto && a.IdCliente == idCliente && a.IdSolicitud == null)
            .Select(a => a.Clave).FirstOrDefaultAsync(ct);
        if (clave is null)
            return false;
        var borrados = await db.AdjuntosSolicitud
            .Where(a => a.IdAdjunto == idAdjunto && a.IdCliente == idCliente && a.IdSolicitud == null)
            .ExecuteDeleteAsync(ct);
        if (borrados != 1)
            return false;
        await almacen.BorrarAsync(clave);
        return true;
    }

    // El personal envía un adjunto a la papelera de 30 días (borrado lógico). Nunca borra físicamente
    // ni la fila ni el archivo en almacenamiento. Si fue subido por el cliente (IdEmpleado == null), solo
    // Dueño / Administrador puede eliminarlo y se exige motivo obligatorio.
    public async Task<ResultadoAdjunto> BorrarDeSolicitudAsync(int idSolicitud, int idAdjunto, int idEmpleado, bool esGestion,
        string? motivo, byte[]? version, CancellationToken ct)
    {
        if (version is null or { Length: 0 })
            return new ResultadoAdjunto.SinVersion();
        var adjunto = await db.AdjuntosSolicitud.Include(a => a.Solicitud)
            .FirstOrDefaultAsync(a => a.IdAdjunto == idAdjunto && a.IdSolicitud == idSolicitud
                && !a.EliminadoLogico && !a.Solicitud!.EliminadoLogico, ct);
        if (adjunto is null)
            return new ResultadoAdjunto.NoEncontrado();
        if (!adjunto.Solicitud!.RowVersion.AsSpan().SequenceEqual(version))
            return new ResultadoAdjunto.VersionObsoleta();
        var estado = adjunto.Solicitud.Estado;
        if (!EstadosSolicitud.EsEditable(estado))
            return new ResultadoAdjunto.Conflicto("Solo se pueden quitar archivos de una solicitud «solicitado» o «cotizado».");

        var esDelCliente = adjunto.IdEmpleado is null;
        var motivoLimpio = string.IsNullOrWhiteSpace(motivo) ? null : motivo.Trim();
        if (motivoLimpio is { Length: > 500 })
            return new ResultadoAdjunto.Invalido("motivo_invalido", "El motivo no puede superar los 500 caracteres.");
        if (esDelCliente)
        {
            if (!esGestion)
                return new ResultadoAdjunto.SoloGestion("Solo el dueño o un administrador puede eliminar un archivo enviado por el cliente.");
            if (motivoLimpio is null)
                return new ResultadoAdjunto.Invalido("motivo_requerido", "Debes indicar el motivo para eliminar un archivo enviado por el cliente.");
        }

        byte[] nuevaVersion;
        await using (var transaccion = await db.Database.BeginTransactionAsync(ct))
        {
            adjunto.EliminadoLogico = true;
            adjunto.FechaEliminacionLogica = reloj.GetUtcNow();
            adjunto.IdEmpleadoElimina = idEmpleado;
            adjunto.MotivoEliminacion = motivoLimpio;
            var textoMotivo = motivoLimpio is null
                ? $"Se envió a papelera el adjunto {adjunto.NombreOriginal}"
                : $"Se envió a papelera el adjunto {adjunto.NombreOriginal}. Motivo: {motivoLimpio}";
            if (textoMotivo.Length > 500)
                textoMotivo = textoMotivo[..500];
            db.SolicitudesHistorial.Add(new SolicitudHistorial
            {
                IdSolicitud = idSolicitud,
                EstadoAnterior = estado,
                EstadoNuevo = estado,
                Motivo = textoMotivo,
                IdEmpleado = idEmpleado,
                Fecha = reloj.GetUtcNow()
            });
            await db.SaveChangesAsync(ct);
            await CambiarVersionAsync(idSolicitud, ct);
            nuevaVersion = await db.Solicitudes.AsNoTracking().Where(s => s.IdSolicitud == idSolicitud).Select(s => s.RowVersion).SingleAsync(ct);
            await transaccion.CommitAsync(CancellationToken.None);
        }
        return new ResultadoAdjunto.Borrado(nuevaVersion);
    }

    // Restaura un adjunto dentro del plazo de retención (solo Dueño / Administrador).
    public async Task<ResultadoAdjunto> RestaurarDeSolicitudAsync(int idSolicitud, int idAdjunto, int idEmpleado, byte[]? version, CancellationToken ct)
    {
        if (version is null or { Length: 0 })
            return new ResultadoAdjunto.SinVersion();
        var adjunto = await db.AdjuntosSolicitud.Include(a => a.Solicitud)
            .FirstOrDefaultAsync(a => a.IdAdjunto == idAdjunto && a.IdSolicitud == idSolicitud
                && a.EliminadoLogico && !a.Solicitud!.EliminadoLogico, ct);
        if (adjunto is null)
            return new ResultadoAdjunto.NoEncontrado();
        if (!adjunto.Solicitud!.RowVersion.AsSpan().SequenceEqual(version))
            return new ResultadoAdjunto.VersionObsoleta();
        var diasRetencion = Math.Max(1, configuracion.GetValue("Adjuntos:DiasRetencionEliminados", 30));
        if (adjunto.FechaEliminacionLogica is null || reloj.GetUtcNow() - adjunto.FechaEliminacionLogica.Value > TimeSpan.FromDays(diasRetencion))
            return new ResultadoAdjunto.Conflicto("El plazo de retención de este archivo ya venció y no puede restaurarse.");
        if (await db.AdjuntosSolicitud.CountAsync(a => a.IdSolicitud == idSolicitud && !a.EliminadoLogico, ct) >= ReglasAdjunto.MaxPorSolicitud)
            return new ResultadoAdjunto.Tope();

        var estado = adjunto.Solicitud.Estado;
        byte[] nuevaVersion;
        await using (var transaccion = await db.Database.BeginTransactionAsync(ct))
        {
            adjunto.EliminadoLogico = false;
            adjunto.FechaEliminacionLogica = null;
            adjunto.IdEmpleadoElimina = null;
            adjunto.MotivoEliminacion = null;
            var textoMotivo = $"Se restauró el adjunto {adjunto.NombreOriginal}";
            if (textoMotivo.Length > 500)
                textoMotivo = textoMotivo[..500];
            db.SolicitudesHistorial.Add(new SolicitudHistorial
            {
                IdSolicitud = idSolicitud,
                EstadoAnterior = estado,
                EstadoNuevo = estado,
                Motivo = textoMotivo,
                IdEmpleado = idEmpleado,
                Fecha = reloj.GetUtcNow()
            });
            await db.SaveChangesAsync(ct);
            await CambiarVersionAsync(idSolicitud, ct);
            nuevaVersion = await db.Solicitudes.AsNoTracking().Where(s => s.IdSolicitud == idSolicitud).Select(s => s.RowVersion).SingleAsync(ct);
            await transaccion.CommitAsync(CancellationToken.None);
        }
        return new ResultadoAdjunto.Restaurado(nuevaVersion);
    }

    // Un UPDATE sin cambios de datos: SQL Server renueva igual el row_version de la solicitud. Fase 11: queda en la
    // bitacora como un cambio de los adjuntos de la solicitud (el interceptor no ve este UPDATE).
    private async Task<int> CambiarVersionAsync(int idSolicitud, CancellationToken ct)
    {
        var cambiadas = await db.Solicitudes.Where(s => s.IdSolicitud == idSolicitud).ExecuteUpdateAsync(s => s.SetProperty(x => x.Estado, x => x.Estado), ct);
        await auditoria.RegistrarAsync("solicitud", idSolicitud.ToString(CultureInfo.InvariantCulture), AccionesAuditoria.Modificar,
            DetalleAuditoria.Libre(new Dictionary<string, object?> { ["campos"] = new[] { "adjuntos" } }), ct);
        return cambiadas;
    }

    // El archivo pedido si quien lo pide puede verlo: el cliente dueño (lo subio el, o es de una solicitud
    // suya) o cualquier empleado. A los demas se les responde igual que si no existiera.
    public async Task<ArchivoAdjunto?> AbrirAsync(int idAdjunto, LectorAdjunto lector, VersionAdjunto version, CancellationToken ct)
    {
        var adjunto = await db.AdjuntosSolicitud.AsNoTracking()
            .Where(a => a.IdAdjunto == idAdjunto)
            .Select(a => new
            {
                a.Clave,
                a.Tipo,
                a.NombreOriginal,
                a.IdCliente,
                a.EliminadoLogico,
                DuenoSolicitud = a.Solicitud == null ? (int?)null : a.Solicitud.IdCliente,
                SolicitudEliminada = a.Solicitud != null && a.Solicitud.EliminadoLogico,
                SolicitudAjena = a.Solicitud != null && a.Solicitud.CorreoDistinto,
                // Fase 20: lo subió quien envió sin cuenta (no el personal): no demostró ser el dueño del correo.
                DelFormularioPublico = a.IdEmpleado == null && a.Solicitud != null && a.Solicitud.SolicitanteCorreo != null
            })
            .FirstOrDefaultAsync(ct);
        if (adjunto is null)
            return null;
        if (adjunto.EliminadoLogico && !lector.EsGestion)
            return null;
        // El cliente ve lo suyo mientras la solicitud no este eliminada; el personal lo ve siempre. Fase 20: lo de una solicitud con
        // «datos distintos» (la envió otra persona con su teléfono) nunca, y tampoco lo que se adjuntó en el formulario sin cuenta:
        // cualquiera puede escribir el correo de otro, así que esos archivos (aunque queden a nombre del cliente) solo los ve el personal.
        if (lector.IdCliente is int idCliente
            && ((adjunto.IdCliente != idCliente && adjunto.DuenoSolicitud != idCliente) || adjunto.SolicitudAjena || adjunto.SolicitudEliminada
                || adjunto.DelFormularioPublico))
            return null;

        var archivo = await almacen.AbrirAsync(adjunto.Clave, adjunto.Tipo, version, ct);
        if (archivo is null)
            return null;
        // Fase 20: un original (SVG, EPS, TIFF, RAW, AVIF) sale como binario para descargar, nunca con su tipo: el navegador no
        // lo interpreta (un SVG con <script> no corre). La ruta agrega nosniff y CSP «sandbox».
        return adjunto.Tipo switch
        {
            AdjuntoSolicitud.TipoPdf => new ArchivoAdjunto(archivo, "application/pdf", ReglasAdjunto.NombreDescargaPdf(adjunto.NombreOriginal)),
            AdjuntoSolicitud.TipoImagen => new ArchivoAdjunto(archivo, "image/webp", null),
            _ => new ArchivoAdjunto(archivo, "application/octet-stream", ReglasAdjunto.NombreDescargaOriginal(adjunto.NombreOriginal, adjunto.Tipo))
        };
    }
}

// ── Clientes (RFU10, RFU19) ──

public sealed record FilaCliente(int IdCliente, string? Rut, string Nombre, string Apellido, string Telefono, string? Email,
    string? Direccion, bool Registrado, bool CorreoConfirmado, bool Activo, DateTime FechaRegistro, bool CuentaDadaDeBaja);

public sealed class ServicioClientes(LetrerosHerreradbContext db)
{
    // Listado del personal: busca por telefono, RUT o nombre; ordenado por apellido y nombre.
    // Fase 19: `activo` filtra los activos (true) o los desactivados (false); sin el, todos.
    public Task<ResultadoPaginado<FilaCliente>> ListarAsync(ParametrosListado parametros, CancellationToken ct, bool? activo = null)
    {
        var consulta = db.Clientes.AsNoTracking();
        if (activo is bool soloActivos)
            consulta = consulta.Where(c => c.Activo == soloActivos);
        if (parametros.Buscar is { } buscar)
        {
            var digitos = new string(buscar.Where(char.IsDigit).ToArray());
            // Un telefono escrito «+56 9 1234 5678» se guarda como «912345678»; un RUT, como «12345678-5» (con o sin puntos y guion al buscar).
            var telefono = ValidacionCuenta.NormalizarTelefono(buscar);
            var rutExacto = Rut.TryNormalizar(buscar, out var normalizado) ? normalizado : null;
            var rut = buscar.Replace(".", "").Trim().ToUpperInvariant();
            // Con menos de 3 caracteres un trozo de RUT o de telefono coincide con medio padron (y «.» queda vacio y coincide con todos).
            var buscaPorRut = rut.Length >= 3;
            consulta = consulta.Where(c => (c.Nombre + " " + c.Apellido).Contains(buscar)
                || (digitos.Length >= 3 && c.Telefono.Contains(digitos))
                || (telefono != null && c.Telefono.Contains(telefono))
                || (rutExacto != null && c.Rut == rutExacto)
                || (buscaPorRut && c.Rut != null && c.Rut.Contains(rut)));
        }
        return consulta
            .OrderBy(c => c.Apellido).ThenBy(c => c.Nombre).ThenBy(c => c.IdCliente)
            .Select(Fila)
            .PaginarAsync(parametros, ct);
    }

    // Fase 19: antes de «Crear cliente», los activos con el mismo nombre, el mismo apellido o el mismo telefono (hasta 20),
    // para que el personal confirme que no es alguien que ya existe.
    public async Task<IReadOnlyList<FilaCliente>> CoincidenciasAsync(string? nombre, string? apellido, string? telefono, CancellationToken ct)
    {
        var n = nombre?.Trim() ?? "";
        var a = apellido?.Trim() ?? "";
        var t = ValidacionCuenta.NormalizarTelefono(telefono ?? "");
        return await db.Clientes.AsNoTracking()
            .Where(c => c.Activo && ((n != "" && c.Nombre == n) || (a != "" && c.Apellido == a) || (t != null && c.Telefono == t)))
            // El mismo telefono es el duplicado mas probable: va primero para que nunca quede fuera del tope.
            .OrderByDescending(c => t != null && c.Telefono == t).ThenBy(c => c.Apellido).ThenBy(c => c.Nombre).ThenBy(c => c.IdCliente)
            .Take(20).Select(Fila).ToListAsync(ct);
    }

    // Para el registro presencial: antes de crear un cliente, se busca por telefono o RUT. 0 o 1 resultado.
    public async Task<IReadOnlyList<FilaCliente>> BuscarAsync(string? telefono, string? rut, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(telefono))
        {
            var escrito = telefono.Trim();
            var formas = new List<string> { escrito };
            if (ValidacionCuenta.NormalizarTelefono(escrito) is { } nueve)
                formas.AddRange([nueve, $"+56{nueve}"]);
            var porTelefono = await db.Clientes.AsNoTracking().Where(c => formas.Contains(c.Telefono))
                .OrderBy(c => c.IdCliente).Select(Fila).FirstOrDefaultAsync(ct);
            if (porTelefono is not null)
                return [porTelefono];
        }
        if (!string.IsNullOrWhiteSpace(rut))
        {
            var formas = new List<string> { rut.Trim(), rut.Trim().ToUpperInvariant() };
            if (Rut.TryNormalizar(rut, out var normalizado))
                formas.Add(normalizado);
            var porRut = await db.Clientes.AsNoTracking().Where(c => c.Rut != null && formas.Contains(c.Rut))
                .OrderBy(c => c.IdCliente).Select(Fila).FirstOrDefaultAsync(ct);
            if (porRut is not null)
                return [porRut];
        }
        return [];
    }

    private static readonly System.Linq.Expressions.Expression<Func<Cliente, FilaCliente>> Fila = c => new FilaCliente(
        c.IdCliente, c.Rut, c.Nombre, c.Apellido, c.Telefono, c.Email, c.Direccion, c.Registrado,
        c.FechaVerificacionCorreo != null, c.Activo, c.FechaRegistro, c.InhabilitadoEn != null);
}

// Bloqueo de SQL Server con nombre (sp_getapplock), atado a la transaccion en curso: pone en fila las
// operaciones que deben revisar y escribir sin que otra se cuele en medio. Se suelta solo al COMMIT o
// al ROLLBACK. Si no se consigue a tiempo, lanza (mejor un error que saltarse la regla).
internal static class BloqueoDeAplicacion
{
    // Solicitudes:EsperaBloqueoMs (15 s por defecto): cuanto se espera el turno antes de responder 503.
    public static int Espera(IConfiguration configuracion) =>
        Math.Clamp(configuracion.GetValue("Solicitudes:EsperaBloqueoMs", 15_000), 100, 60_000);

    public static async Task TomarAsync(LetrerosHerreradbContext db, string recurso, int esperaMs, CancellationToken ct)
    {
        try
        {
            await db.Database.ExecuteSqlAsync($"""
                DECLARE @resultado int;
                EXEC @resultado = sp_getapplock @Resource = {recurso}, @LockMode = N'Exclusive', @LockOwner = N'Transaction', @LockTimeout = {esperaMs};
                IF @resultado < 0 THROW 50070, N'No se pudo tomar el bloqueo de la operación.', 1;
                """, ct);
        }
        catch (Microsoft.Data.SqlClient.SqlException e) when (e.Number is 50070 or 1222)
        {
            throw new OperacionOcupadaException();
        }
    }
}

// Demasiadas operaciones iguales a la vez: el cliente puede reintentar en unos segundos (503 con Retry-After).
public sealed class OperacionOcupadaException() : Exception("El servidor está atendiendo otras solicitudes iguales. Inténtalo de nuevo en unos segundos.");
