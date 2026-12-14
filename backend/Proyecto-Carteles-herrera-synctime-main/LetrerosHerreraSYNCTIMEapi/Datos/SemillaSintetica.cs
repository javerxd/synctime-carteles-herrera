using System.Linq.Expressions;
using System.Security.Cryptography;
using System.Text.Json;
using LetrerosHerreraSYNCTIMEapi.Datos.Auditoria;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Negocio;
using LetrerosHerreraSYNCTIMEapi.Negocio.Cotizaciones;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;
using Microsoft.EntityFrameworkCore;

namespace LetrerosHerreraSYNCTIMEapi.Datos;

// Datos sinteticos para mostrar los paneles e indicadores con movimiento: seis meses de solicitudes, cotizaciones, pedidos y abonos,
// con el volumen de un taller chico (de 5 a 8 solicitudes al mes; fase 18, bloque F). Todo lo inventado lleva una marca fija y se borra con el comando inverso:
//   - clientes con telefono 91000xxxx y direccion «Calle Colón …» generados aqui (los dos tienen que coincidir), RUT en el
//     rango 47 millones, sin correo ni cuenta y con los avisos apagados, asi el sistema nunca le escribe a nadie;
//   - personal con correo «@sintetico.test» y una contraseña al azar que nadie conoce (no se puede entrar).
// La base real solo se toca si se pide de forma explicita con «--confirmo-base-real».
//
// Uso: dotnet run --project LetrerosHerreraSYNCTIMEapi -- sembrar-sintetico [--confirmo-base-real]
//      dotnet run --project LetrerosHerreraSYNCTIMEapi -- borrar-sintetico [--confirmo-base-real]
public static class SemillaSintetica
{
    public const string ComandoSembrar = "sembrar-sintetico";
    public const string ComandoBorrar = "borrar-sintetico";
    public const string ConfirmacionBaseReal = "--confirmo-base-real";
    public const string PrefijoTelefono = "91000";
    public const string DominioPersonal = "@sintetico.test";
    public const string EntidadAuditoria = "datos_sinteticos";
    public const int Meses = 6;
    public const int MinimoPorMes = 5;
    public const int MaximoPorMes = 8;
    public const int Clientes = 20;

    public static async Task<int> EjecutarAsync(IServiceProvider services, string[] args, string nombreBase, ILogger logger)
    {
        var real = !BasesDeDatos.EsDemo(nombreBase) && !BasesDeDatos.EsDePruebas(nombreBase);
        if (real && !args.Contains(ConfirmacionBaseReal))
        {
            logger.LogError("La conexion apunta a la base REAL {Base}. Para cargar o borrar los datos sinteticos ahi, agrega {Bandera}.", nombreBase, ConfirmacionBaseReal);
            return 1;
        }

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LetrerosHerreradbContext>();
        if (args.Contains(ComandoBorrar))
        {
            var borrados = await BorrarAsync(db, scope.ServiceProvider.GetRequiredService<IAuditoria>());
            logger.LogInformation("Datos sinteticos borrados de {Base}: {Clientes} cliente(s), {Pedidos} pedido(s), {Solicitudes} solicitud(es).",
                nombreBase, borrados.Clientes, borrados.Pedidos, borrados.Solicitudes);
            return 0;
        }

        var hash = scope.ServiceProvider.GetRequiredService<AuthService>().HashPassword(Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)) + "Aa1!");
        var resumen = await SembrarAsync(db, hash);
        if (resumen is null)
            logger.LogInformation("La base {Base} ya tenia los datos sinteticos: no se cambio nada.", nombreBase);
        else
            logger.LogInformation("Datos sinteticos cargados en {Base}: {Clientes} clientes, {Solicitudes} solicitudes, {Pedidos} pedidos, {Pagos} abonos.",
                nombreBase, resumen.Clientes, resumen.Solicitudes, resumen.Pedidos, resumen.Pagos);
        return 0;
    }

    public sealed record Resumen(int Clientes, int Solicitudes, int Pedidos, int Pagos);

    private static readonly string[] Nombres =
    [
        "Panadería La Espiga", "Ferretería El Roble", "Clínica Dental Sonrisa", "Minimarket Don Pepe", "Transportes Sur",
        "Café del Centro", "Botillería La Esquina", "Taller Mecánico Ruta 5", "Peluquería Estilo", "Farmacia Vida",
        "Pizzería Bella Napoli", "Librería Saber", "Gimnasio Fuerza", "Veterinaria Patitas", "Óptica Visión",
        "Florería Primavera", "Carnicería El Novillo", "Sushi Kento", "Lavandería Burbuja", "Jardín Infantil Pollitos",
        "Constructora Andes", "Inmobiliaria Laja", "Colegio San Andrés", "Club Deportivo Bío", "Restaurante Fogón",
        "Botica del Sur", "Agrícola Los Robles", "Distribuidora Norte", "Tienda de Ropa Moda", "Zapatería Paso Firme",
        "Mueblería Hogar", "Heladería Polar", "Barbería Clásica", "Escuela de Conductores Vía", "Centro Médico Salud",
        "Cerrajería Llave", "Imprenta Rápida", "Bazar La Feria", "Almacén Doña Rosa", "Hostal Cordillera",
        "Lubricentro Motor", "Pastelería Dulce", "Vidriería Cristal", "Notaría Central", "Feria Artesanal Laja",
    ];

    private static readonly string[] Trabajos =
    [
        "Letrero de fachada", "Lienzo para promoción", "Pendón para el mesón", "Vinilo para vitrina", "Rotulación de vehículo",
        "Caballete para la vereda", "Señalética interior", "Gigantografía para cierre", "Letrero luminoso", "Adhesivos para productos",
        "Volantes de inauguración", "Estampado de poleras", "Placa de bronce", "Letras corpóreas", "Banner para evento",
    ];

    private static readonly string[] MotivosRechazo =
    [
        "El cliente encontró un precio más bajo.", "El cliente pospuso el proyecto.", "No se ajustaba al presupuesto del cliente.",
        "El cliente no respondió a la cotización.", "Medidas fuera de lo que el taller fabrica.",
    ];

    private static readonly string[] Medios = ["efectivo", "transferencia", "transferencia", "transferencia", "tarjeta_debito", "tarjeta_credito", "cheque"];
    private static readonly string[] Vias = ["presencial", "telefono", "whatsapp", "whatsapp", "cliente_web"];
    private static readonly string[] Avance = ["aceptado", "en_proceso", "terminado", "entregado"];
    // Fase 20 (Fase 6): las cinco primeras solicitudes del mes en curso tienen destino fijo, para que el panel muestre
    // siempre un trabajo en cada etapa abierta, cualquiera sea el dia en que se siembra. Hace cuantos dias se pidio cada una.
    private static readonly (string Destino, string? EstadoPedido, int Dias)[] Recientes =
        [("pedido", "terminado", 9), ("pedido", "en_proceso", 6), ("pedido", "aceptado", 3), ("solicitado", null, 1), ("cotizado", null, 2)];

    // La marca sintetica (fase 17, bloque H). Un movil real puede empezar en 91000, asi que un cliente solo es sintetico si
    // tiene exactamente el telefono Y la direccion que genera esta semilla, y ni correo ni contraseña ni cuenta. El personal,
    // si tiene el dominio de prueba Y uno de los cinco RUT inventados. Sembrar y borrar usan las mismas dos expresiones.
    private static string TelefonoCliente(int i) => $"{PrefijoTelefono}{i + 1:0000}";
    private static string DireccionCliente(int i) => $"Calle Colón {100 + i * 7}, Los Ángeles";
    private static string RutDe(int cuerpo) => $"{cuerpo}-{Rut.DigitoVerificador(cuerpo.ToString())}";
    private static readonly string[] TelefonosClientes = Enumerable.Range(0, Nombres.Length).Select(TelefonoCliente).ToArray();
    private static readonly string[] DireccionesClientes = Enumerable.Range(0, Nombres.Length).Select(DireccionCliente).ToArray();
    private static readonly string[] RutsPersonal = Enumerable.Range(47900001, 5).Select(RutDe).ToArray();

    // Expresiones (no consultas armadas) para que cada borrado nombre su tabla: la prueba de arquitectura las cuenta.
    private static readonly Expression<Func<Cliente, bool>> EsClienteSintetico = c =>
        TelefonosClientes.Contains(c.Telefono) && c.Direccion != null && DireccionesClientes.Contains(c.Direccion)
        && c.Email == null && c.PasswordHash == null && !c.Registrado;

    private static readonly Expression<Func<Empleado, bool>> EsPersonalSintetico = e =>
        e.Email.EndsWith(DominioPersonal) && RutsPersonal.Contains(e.Rut);

    /// <summary>Carga seis meses de datos sinteticos. Devuelve null, sin cambiar nada, si ya estaban cargados.</summary>
    // ahora: solo las pruebas lo fijan, para sembrar como si fuera otro dia del mes.
    public static async Task<Resumen?> SembrarAsync(LetrerosHerreradbContext db, string hashPersonal, int semilla = 2026, DateTimeOffset? ahora = null)
    {
        if (await db.Clientes.Where(EsClienteSintetico).AnyAsync() || await db.Empleados.Where(EsPersonalSintetico).AnyAsync())
            return null;

        var productos = await db.Productos.Where(p => p.Activo).Select(p => p.IdProducto).ToListAsync();
        var materiales = await db.Materiales.Where(m => m.Activo).Select(m => new { m.IdMaterial, m.CostoUnitarioAprox, m.UnidadMedida }).ToListAsync();
        if (productos.Count == 0)
            throw new InvalidOperationException("No hay productos activos: los datos sinteticos los necesitan.");

        var azar = new Random(semilla);
        var hoy = Negocio.Local.HoraChile.Convertir(ahora ?? DateTimeOffset.UtcNow);
        hoy = hoy.AddTicks(-(hoy.Ticks % TimeSpan.TicksPerSecond));
        DateTime Tope(DateTime f) => f > hoy ? hoy : f;
        DateTimeOffset ConZona(DateTime chile) => new(chile, Negocio.Local.HoraChile.ZonaHoraria.GetUtcOffset(chile));

        Empleado Persona(int rut, string nombre, string apellido, string usuario, string rol) => new()
        {
            Rut = RutDe(rut), Nombre = nombre, Apellido = apellido,
            Telefono = $"9100009{rut % 100:00}", Email = $"{usuario}{DominioPersonal}", PasswordHash = hashPersonal, Rol = rol,
        };
        var admin = Persona(47900001, "Valentina", "Muñoz", "vmunoz", Roles.Administrador);
        var disenadores = new[] { Persona(47900002, "Ignacio", "Torres", "itorres", Roles.Operario), Persona(47900003, "Fernanda", "Lagos", "flagos", Roles.Operario) };
        var operarios = new[] { Persona(47900004, "Matías", "Carrasco", "mcarrasco", Roles.Operario), Persona(47900005, "Joaquín", "Bravo", "jbravo", Roles.Operario) };
        db.Empleados.Add(admin);
        db.Empleados.AddRange(disenadores);
        db.Empleados.AddRange(operarios);

        // 20 clientes para unas 40 solicitudes: varios vuelven a encargar (la marca de borrado cubre toda la lista de nombres).
        var clientes = new List<Cliente>();
        for (var i = 0; i < Clientes; i++)
        {
            var partes = Nombres[i].Split(' ', 2);
            var cuerpo = 47000001 + i;
            clientes.Add(new Cliente
            {
                // Uno de cada cinco sin RUT, como los que solo dejan su telefono en el mostrador.
                Rut = i % 5 == 4 ? null : $"{cuerpo}-{Rut.DigitoVerificador(cuerpo.ToString())}",
                Nombre = partes[0], Apellido = partes.Length > 1 ? partes[1] : "-",
                Telefono = TelefonoCliente(i),
                Direccion = DireccionCliente(i),
                RecibeAvisosEstado = false,
                FechaRegistro = hoy.AddDays(-200 + i * 3).Date.AddHours(9),
            });
        }
        db.Clientes.AddRange(clientes);

        int solicitudes = 0, pedidos = 0, pagos = 0;
        // Con pocos datos el azar puede dejar fuera algun caso: los dos primeros pedidos de hace mas de un mes se fuerzan a
        // uno anulado y uno entregado con atraso, para que los paneles los muestren siempre. Fase 20 (Fase 8): todo entregado esta pagado.
        var forzadosAntiguos = 0;
        // Seis meses (el actual y los cinco anteriores), de 5 a 8 solicitudes cada uno: el volumen de un taller chico.
        for (var mes = Meses - 1; mes >= 0; mes--)
        {
            var inicio = new DateTime(hoy.Year, hoy.Month, 1).AddMonths(-mes);
            var cantidad = azar.Next(MinimoPorMes, MaximoPorMes + 1);
            for (var n = 0; n < cantidad; n++)
            {
                var fecha = inicio.AddDays(azar.Next(0, DateTime.DaysInMonth(inicio.Year, inicio.Month))).AddHours(9 + azar.Next(0, 9)).AddMinutes(azar.Next(0, 60));
                if (fecha > hoy)
                {
                    // Revisión de ECC (Fase 6): en los primeros días del mes, unas horas atrás no pueden caer en el mes anterior.
                    var horasAtras = hoy.AddHours(-azar.Next(1, 72));
                    fecha = horasAtras < inicio ? inicio : horasAtras;
                }
                var fijo = mes == 0 && n < Recientes.Length ? Recientes[n] : default;
                if (fijo.Destino is not null)
                {
                    // Sin salir del mes: el dia 1 todas caen el mismo dia.
                    var atras = hoy.AddDays(-fijo.Dias);
                    fecha = atras < inicio ? inicio : atras;
                }
                var edad = (hoy - fecha).TotalDays;
                var cliente = clientes[azar.Next(clientes.Count)];
                var producto = productos[azar.Next(productos.Count)];
                var trabajo = Trabajos[azar.Next(Trabajos.Length)];
                var enLinea = azar.NextDouble() < 0.35;
                var registra = enLinea ? null : operarios[azar.Next(operarios.Length)];
                var disenador = disenadores[azar.Next(disenadores.Length)];
                var directo = !enLinea && azar.NextDouble() < 0.18;

                var solicitud = new Solicitud
                {
                    Cliente = cliente, EmpleadoRegistra = registra, FechaSolicitud = fecha,
                    DescripcionGeneral = $"{trabajo} para {cliente.Nombre} {cliente.Apellido}.",
                };
                solicitud.Detalles.Add(new SolicitudDetalle
                {
                    IdProducto = producto, Descripcion = trabajo, Cantidad = azar.Next(1, 4),
                    AnchoMm = 500 + azar.Next(0, 30) * 100, AltoMm = 400 + azar.Next(0, 20) * 100,
                });
                solicitud.Historial.Add(new SolicitudHistorial { EstadoNuevo = "solicitado", Empleado = registra, Cliente = registra is null ? cliente : null, Fecha = ConZona(fecha) });
                db.Solicitudes.Add(solicitud);
                solicitudes++;

                // Destino de la solicitud segun su antiguedad: las recientes siguen abiertas.
                var r = azar.NextDouble();
                var destino = fijo.Destino ?? (directo ? "pedido"
                    : edad < 3 ? (r < 0.6 ? "solicitado" : "cotizado")
                    : edad < 12 ? (r < 0.2 ? "solicitado" : r < 0.55 ? "cotizado" : r < 0.65 ? "rechazado" : "pedido")
                    : (r < 0.03 ? "solicitado" : r < 0.08 ? "cotizado" : r < 0.25 ? "rechazado" : "pedido"));
                if (destino == "solicitado")
                    continue;

                var fechaCot = directo ? fecha : Tope(fecha.AddDays(azar.Next(1, 3)).AddHours(azar.Next(0, 4)));
                var cotizacion = new Cotizacion
                {
                    Solicitud = solicitud, Empleado = disenador, FechaCotizacion = fechaCot,
                    CostoManoObra = 20000 + azar.Next(0, 60) * 5000,
                    OtrosCostos = azar.NextDouble() < 0.3 ? azar.Next(1, 10) * 2000 : 0,
                    Observaciones = directo ? "Generada en el mostrador junto con el pedido." : null,
                };
                decimal costoMateriales = 0;
                foreach (var m in materiales.OrderBy(_ => azar.Next()).Take(materiales.Count == 0 ? 0 : azar.Next(1, 3)))
                {
                    // Fase 20 (Fase 6): la linea se arma como la arma la API, con la cantidad que admite cada unidad
                    // (m² y m por medidas en cm, L y g con hasta 2 decimales, unidad entera) y su subtotal al peso.
                    var costo = Math.Floor(m.CostoUnitarioAprox);
                    var tipo = CalculoMedidas.TipoDe(m.UnidadMedida);
                    var linea = CalculoMedidas.Resolver(tipo switch
                    {
                        CalculoMedidas.Area => new EntradaMaterial(m.IdMaterial, null, null, costo, 40 + azar.Next(0, 27) * 10, 30 + azar.Next(0, 18) * 10, CalculoMedidas.Centimetros, azar.Next(1, 4), tipo),
                        CalculoMedidas.Lineal => new EntradaMaterial(m.IdMaterial, null, null, costo, 100 + azar.Next(0, 11) * 50, null, CalculoMedidas.Centimetros, azar.Next(1, 3), tipo),
                        CalculoMedidas.Volumen => new EntradaMaterial(m.IdMaterial, null, 0.25m * azar.Next(1, 13), costo, Tipo: tipo),
                        CalculoMedidas.Masa => new EntradaMaterial(m.IdMaterial, null, 50m * azar.Next(1, 11), costo, Tipo: tipo),
                        _ => new EntradaMaterial(m.IdMaterial, null, azar.Next(1, 7), costo, Tipo: tipo),
                    });
                    cotizacion.Materiales.Add(new CotizacionMaterial
                    {
                        IdMaterial = m.IdMaterial, Cantidad = linea.Cantidad!.Value, CostoUnitario = costo, MedidaAplicada = linea.MedidaAplicada,
                        Ancho = linea.Ancho, Alto = linea.Alto, UnidadMedidas = linea.UnidadMedidas, Piezas = linea.Piezas,
                    });
                    costoMateriales += ValidacionCotizacion.Subtotal(linea);
                }
                cotizacion.CostoMaterialesTotal = costoMateriales;
                var total = (int)Math.Ceiling(cotizacion.CostoManoObra + cotizacion.OtrosCostos + costoMateriales);
                var fechaResp = Tope(fechaCot.AddDays(directo ? 0 : azar.Next(1, 5)).AddHours(azar.Next(1, 6)));
                if (fechaResp < fechaCot)
                    fechaResp = fechaCot;
                solicitud.Historial.Add(new SolicitudHistorial { EstadoAnterior = "solicitado", EstadoNuevo = "cotizado", Empleado = disenador, Fecha = ConZona(fechaCot) });
                db.Cotizaciones.Add(cotizacion);

                if (destino == "cotizado")
                {
                    solicitud.Estado = "cotizado";
                    continue;
                }

                var via = directo ? "presencial" : Vias[azar.Next(Vias.Length)];
                var webCliente = via == "cliente_web";
                cotizacion.FechaRespuesta = ConZona(fechaResp);
                cotizacion.ViaRespuesta = via;
                cotizacion.EmpleadoRespuesta = webCliente ? null : registra ?? operarios[0];
                if (destino == "rechazado")
                {
                    var motivo = MotivosRechazo[azar.Next(MotivosRechazo.Length)];
                    cotizacion.Estado = "rechazada";
                    cotizacion.MotivoRechazo = motivo;
                    solicitud.Estado = "rechazado";
                    solicitud.MotivoRechazo = motivo;
                    solicitud.Historial.Add(new SolicitudHistorial
                    {
                        EstadoAnterior = "cotizado", EstadoNuevo = "rechazado", Motivo = motivo,
                        Empleado = webCliente ? null : cotizacion.EmpleadoRespuesta, Cliente = webCliente ? cliente : null, Fecha = ConZona(fechaResp),
                    });
                    continue;
                }

                cotizacion.Estado = "aprobada";
                solicitud.Estado = "aceptado";
                solicitud.Historial.Add(new SolicitudHistorial
                {
                    EstadoAnterior = "cotizado", EstadoNuevo = "aceptado",
                    Empleado = webCliente ? null : cotizacion.EmpleadoRespuesta, Cliente = webCliente ? cliente : null, Fecha = ConZona(fechaResp),
                });

                var fechaPedido = fechaResp;
                var edadPedido = (hoy - fechaPedido).TotalDays;
                var dias = 4 + azar.Next(0, 12);
                var p = azar.NextDouble();
                var forzado = edadPedido > 30 && forzadosAntiguos < 2 ? ++forzadosAntiguos : 0;
                var estado = fijo.EstadoPedido ?? (forzado == 1 ? "anulado" : forzado == 2 ? "entregado"
                    : edadPedido > 30 ? (p < 0.06 ? "anulado" : p < 0.92 ? "entregado" : "terminado")
                    : edadPedido > 10 ? (p < 0.05 ? "anulado" : p < 0.5 ? "entregado" : p < 0.75 ? "terminado" : "en_proceso")
                    : (p < 0.45 ? "aceptado" : p < 0.85 ? "en_proceso" : "terminado"));
                var instalacion = azar.NextDouble() < 0.25 ? 15000 + azar.Next(0, 8) * 5000 : 0;
                var modalidad = instalacion > 0 ? "instalacion_terreno" : azar.NextDouble() < 0.15 ? "entrega_domicilio" : "retiro_local";
                var responsable = operarios[azar.Next(operarios.Length)];
                // Una de cada cuatro entregas sale atrasada.
                var diasReales = forzado == 2 || azar.NextDouble() < 0.25 ? dias + azar.Next(1, 6) : dias - azar.Next(0, 3);

                var pedido = new Pedido
                {
                    Solicitud = solicitud, Cotizacion = cotizacion, Origen = directo ? "directo" : "cotizacion", EmpleadoResponsable = responsable,
                    FechaPedido = fechaPedido, FechaEntregaEstimada = fechaPedido.AddDays(dias),
                    FechaEntregaReal = estado == "entregado" ? Tope(fechaPedido.AddDays(diasReales)) : null,
                    ModalidadEntrega = modalidad, RequiereInstalacion = instalacion > 0,
                    DireccionInstalacion = instalacion > 0 ? cliente.Direccion : null, CostoInstalacionAdicional = instalacion,
                    MontoBaseTrabajo = total, EstadoPedido = estado,
                    MotivoAnulacion = estado == "anulado" ? "El cliente desistió antes de empezar el trabajo." : null,
                    FechaAnulacion = estado == "anulado" ? ConZona(Tope(fechaPedido.AddDays(1))) : null,
                };
                var pasos = estado == "anulado" ? ["aceptado", "anulado"] : Avance.Take(Array.IndexOf(Avance, estado) + 1).ToArray();
                string? anterior = null;
                for (var k = 0; k < pasos.Length; k++)
                {
                    var cuando = pasos[k] == "entregado" && pedido.FechaEntregaReal is { } fr ? fr
                        : pasos[k] == "anulado" ? pedido.FechaAnulacion!.Value.DateTime
                        : Tope(fechaPedido.AddDays(k == 0 ? 0 : Math.Max(1, dias * k / 3)));
                    pedido.Historial.Add(new PedidoHistorial
                    {
                        EstadoAnterior = anterior, EstadoNuevo = pasos[k], Empleado = responsable, Fecha = ConZona(cuando),
                        Nota = pasos[k] == "anulado" ? pedido.MotivoAnulacion : k == 0 && directo ? "Pedido directo en el taller" : null,
                    });
                    anterior = pasos[k];
                }
                db.Pedidos.Add(pedido);
                pedidos++;

                // Pagos: los entregados pagados (fase 20: no se entrega con saldo); los en curso con abono. Fase 18 (H3): sin abono no se fabrica,
                // asi que solo un pedido «aceptado» (o anulado) puede quedar sin ningun pago.
                var montoFinal = total + instalacion;
                var q = azar.NextDouble();
                var plan = estado == "anulado" ? 0
                    : estado == "aceptado" ? (q < 0.5 ? 1 : 0)
                    : estado == "entregado" ? 2
                    : (q < 0.25 ? 2 : 1);
                if (plan == 0)
                    continue;
                var abono = plan == 2 ? montoFinal : Math.Max(1000, (int)Math.Round(montoFinal * (0.3 + azar.NextDouble() * 0.3) / 1000) * 1000);
                var primera = plan == 2 && azar.NextDouble() < 0.5 ? abono / 2 / 1000 * 1000 : abono;
                var cuotas = primera > 0 && primera < abono ? new[] { primera, abono - primera } : [abono];
                for (var c = 0; c < cuotas.Length; c++)
                {
                    var fechaPago = Tope(c == 0 ? fechaPedido : pedido.FechaEntregaReal ?? fechaPedido.AddDays(dias));
                    db.Pagos.Add(new Pago
                    {
                        Pedido = pedido, Monto = cuotas[c], MedioPago = Medios[azar.Next(Medios.Length)],
                        FechaPago = DateOnly.FromDateTime(fechaPago), FechaRegistro = fechaPago, EmpleadoRegistra = admin,
                    });
                    pagos++;
                }
                if (plan == 2 && azar.NextDouble() < 0.4)
                    pedido.NumeroFactura = $"F-{2000 + pedidos}";
            }
        }

        await db.SaveChangesAsync();
        return new Resumen(clientes.Count, solicitudes, pedidos, pagos);
    }

    public sealed record Borrado(int Clientes, int Solicitudes, int Pedidos);

    /// <summary>Borra todo lo que lleva la marca sintetica, incluido lo que alguien le haya agregado despues en la web.
    /// El borrado en masa no pasa por el interceptor de la bitacora: deja una fila a mano, en la misma transaccion.</summary>
    public static async Task<Borrado> BorrarAsync(LetrerosHerreradbContext db, IAuditoria auditoria)
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        var clientes = db.Clientes.Where(EsClienteSintetico).Select(c => c.IdCliente);
        var solicitudes = db.Solicitudes.Where(s => clientes.Contains(s.IdCliente)).Select(s => s.IdSolicitud);
        var pedidos = db.Pedidos.Where(p => solicitudes.Contains(p.IdSolicitud)).Select(p => p.IdPedido);
        var cotizaciones = db.Cotizaciones.Where(c => solicitudes.Contains(c.IdSolicitud)).Select(c => c.IdCotizacion);

        await db.Pagos.Where(p => pedidos.Contains(p.IdPedido)).ExecuteDeleteAsync();
        await db.PedidosHistorial.Where(h => pedidos.Contains(h.IdPedido)).ExecuteDeleteAsync();
        var nPedidos = await db.Pedidos.Where(p => solicitudes.Contains(p.IdSolicitud)).ExecuteDeleteAsync();
        await db.CotizacionMateriales.Where(m => cotizaciones.Contains(m.IdCotizacion)).ExecuteDeleteAsync();
        await db.Cotizaciones.Where(c => solicitudes.Contains(c.IdSolicitud)).ExecuteDeleteAsync();
        await db.SolicitudesHistorial.Where(h => solicitudes.Contains(h.IdSolicitud)).ExecuteDeleteAsync();
        await db.SolicitudDetalles.Where(d => solicitudes.Contains(d.IdSolicitud)).ExecuteDeleteAsync();
        var nSolicitudes = await db.Solicitudes.Where(s => clientes.Contains(s.IdCliente)).ExecuteDeleteAsync();
        var nClientes = await db.Clientes.Where(EsClienteSintetico).ExecuteDeleteAsync();
        var nPersonal = await db.Empleados.Where(EsPersonalSintetico).ExecuteDeleteAsync();
        var detalle = JsonSerializer.Serialize(new { clientes = nClientes, personal = nPersonal, solicitudes = nSolicitudes, pedidos = nPedidos });
        await auditoria.RegistrarAsync(EntidadAuditoria, null, AccionesAuditoria.Eliminar, detalle, CancellationToken.None, ActorAuditoria.Sistema);
        await tx.CommitAsync();
        return new Borrado(nClientes, nSolicitudes, nPedidos);
    }
}
