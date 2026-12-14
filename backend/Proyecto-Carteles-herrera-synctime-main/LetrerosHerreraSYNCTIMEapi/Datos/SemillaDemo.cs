using LetrerosHerreraSYNCTIMEapi.Infraestructura.Imagenes;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Negocio;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;
using Microsoft.EntityFrameworkCore;

namespace LetrerosHerreraSYNCTIMEapi.Datos;

// Datos sinteticos minimos para probar la aplicacion (RNFO12, reducido por decision del usuario).
// Ninguna persona es real: los nombres son inventados, los correos usan el dominio reservado ".test"
// y los RUT se eligieron en un rango alto (45 y 46 millones) para reducir la posibilidad de coincidir con el de alguien.
// Cada fase amplia esta semilla con lo que construye.
//
// Uso: dotnet run --project LetrerosHerreraSYNCTIMEapi -- sembrar-demo
public static class SemillaDemo
{
    public const string Comando = "sembrar-demo";
    public const string DominioCorreo = "@letreria.test";

    public static async Task<int> EjecutarAsync(IServiceProvider services, IConfiguration configuration, string nombreBase, ILogger logger)
    {
        // La semilla nunca escribe en la base real: solo acepta una cuyo nombre termine en "_Demo".
        if (!BasesDeDatos.EsDemo(nombreBase))
        {
            logger.LogError("La semilla solo se carga en una base cuyo nombre termine en {Sufijo}. La conexion actual apunta a {Base}.", BasesDeDatos.SufijoDemo, nombreBase);
            return 1;
        }

        // La contraseña de los usuarios de demostracion la define quien administra el equipo, nunca el codigo.
        var password = configuration["Demo:Password"];
        if (!AuthService.EsPasswordValida(password))
        {
            logger.LogError("Falta Demo:Password, o no es valida. {Regla} El README del backend indica como definirla sin que se muestre en pantalla.", AuthService.MensajePasswordInvalida);
            return 1;
        }

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LetrerosHerreradbContext>();
        await db.Database.MigrateAsync();

        var creada = await SembrarAsync(db, scope.ServiceProvider.GetRequiredService<AuthService>(), password!);
        if (creada)
            logger.LogInformation("Semilla de demostracion cargada en {Base}. Usuarios: dueno, admin, disenador (operaria), operario y cliente, todos {Dominio}.", nombreBase, DominioCorreo);
        else
            logger.LogInformation("La base {Base} ya tenia la semilla de demostracion: no se cambio nada.", nombreBase);

        // Los pedidos se cargan aparte, para que una base demo ya sembrada tambien los reciba.
        if (await SembrarPedidosAsync(db))
            logger.LogInformation("Pedidos de demostracion cargados en {Base}: todos los estados del pedido y de pago, con abonos.", nombreBase);

        // Fase 5: la vitrina con fotos reales de trabajos del taller, ya recortadas al formato de la tarjeta.
        var carpeta = CarpetaFotosVitrina(configuration);
        if (carpeta is null)
        {
            logger.LogWarning("No se encontro la carpeta de fotos de la vitrina ({Carpeta}): la vitrina queda sin trabajos. Indica otra con Demo:CarpetaFotosVitrina.", RutaFotosPorDefecto);
            return 0;
        }
        var publicadas = await SembrarVitrinaAsync(db, scope.ServiceProvider.GetRequiredService<AlmacenImagenes>(), carpeta);
        if (publicadas > 0)
            logger.LogInformation("Vitrina de demostracion: {Cantidad} trabajo(s) con foto real.", publicadas);
        return 0;
    }

    // Las fotos viven en el repositorio, fuera de la API: se buscan hacia arriba desde la carpeta de la API.
    private const string RutaFotosPorDefecto = "docs/imagenes-trabajos/vitrina";

    private static string? CarpetaFotosVitrina(IConfiguration configuration)
    {
        if (configuration["Demo:CarpetaFotosVitrina"] is { Length: > 0 } indicada)
            return Directory.Exists(indicada) ? indicada : null;
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidata = Path.Combine(dir.FullName, RutaFotosPorDefecto);
            if (Directory.Exists(candidata))
                return candidata;
        }
        return null;
    }

    // ConLogo: la foto muestra el nombre o el logotipo del cliente. La semilla deja registrada la
    // autorizacion del cliente (RNFO17), a nombre del dueño, para que se pueda mostrar.
    private sealed record TrabajoReal(string Archivo, string Titulo, string Descripcion, string Producto, string Categoria, bool ConLogo);

    // En el orden en que aparecen en la vitrina: la primera pagina mezcla los distintos tipos de trabajo.
    private static readonly TrabajoReal[] Vitrina =
    [
        new("entre-esquinas-luminoso", "Letrero luminoso para comida rápida", "Letrero circular con iluminación interior y gráfica impresa.", "Letreros luminosos", "Letreros y estructuras", true),
        new("glocar-fachada", "Letrero de fachada para lubricentro", "Letrero de gran formato sobre la entrada del taller mecánico.", "Letreros luminosos", "Letreros y estructuras", true),
        new("md-auto", "Rotulación de auto para escuela de conductores", "Vinilo impreso en las puertas, con el logo y los datos de contacto.", "Rotulación vehicular y general", "Letreros y estructuras", true),
        new("carrito-rojo-caballete", "Caballete para venta de mote con huesillo", "Letrero de pie, de doble cara, para la vereda.", "Caballete publicitario / Paloma", "Letreros y estructuras", true),
        new("la-travesia-delantal", "Delantal estampado para restaurante", "Logo estampado en blanco sobre delantal de cocina.", "Estampados", "Estampados y personalización", true),
        new("sushi-vitrina", "Gráfica para vitrina de local de sushi", "Vinilo impreso en la vitrina con fotos de los productos.", "Adhesivos y vinilos", "Impresión y publicidad gráfica", true),
        new("redmat-cierre", "Lona para cierre perimetral de ferretería", "Gigantografía en lona tensada a lo largo del cierre.", "Impresión en tela PVC / Gigantografías", "Impresión y publicidad gráfica", true),
        new("calcomania-vinilo-corte", "Calcomanía en vinilo de corte", "Logo recortado en vinilo, listo para aplicar.", "Adhesivos y vinilos", "Impresión y publicidad gráfica", true),
        new("los-cima-fachada", "Letrero y vitrinas para pescadería", "Letrero de fachada y vinilos impresos en las puertas de vidrio.", "Letreros luminosos", "Letreros y estructuras", true),
        new("campo-nativo-luminoso", "Letrero luminoso para carnicería", "Caja de luz con texto calado para verse de noche.", "Letreros luminosos", "Letreros y estructuras", true),
        new("cacharrito-pendon", "Pendón de ofertas para tienda de repuestos", "Pendón impreso con estructura, para el interior del local.", "Pendones", "Impresión y publicidad gráfica", true),
        new("nueva-express-bus", "Rotulación de bus de transporte", "Franja con el nombre de la empresa en el costado del bus.", "Rotulación vehicular y general", "Letreros y estructuras", true),
        new("independiente-estampado", "Estampado de escudo para club deportivo", "Escudo y nombre del club estampados a todo color.", "Estampados", "Estampados y personalización", true),
        new("lluvia-hamburguesas", "Decoración en vinilo para hamburguesería", "Letras, ilustraciones y guardapolvo en vinilo para el local.", "Adhesivos y vinilos", "Impresión y publicidad gráfica", true),
        new("vallmir-lona", "Lona publicitaria para comida rápida", "Gigantografía con fotos de los productos para la fachada.", "Impresión en tela PVC / Gigantografías", "Impresión y publicidad gráfica", true),
        new("entre-tiempo-fachada", "Letreros de fachada para restaurante", "Dos letreros impresos sobre la entrada y el ventanal.", "Letreros luminosos", "Letreros y estructuras", true),
        new("gasceliot-caballete", "Caballete para almacén de barrio", "Letrero de pie con la lista de productos.", "Caballete publicitario / Paloma", "Letreros y estructuras", true),
        new("night-monsters-troquelados", "Autoadhesivos troquelados para salón de juegos", "Gráfica impresa y recortada a la forma del diseño.", "Adhesivos y vinilos", "Impresión y publicidad gráfica", true),
        new("rochmal-luminoso", "Letrero luminoso para centro terapéutico", "Caja de luz con gráfica impresa de bienvenida.", "Letreros luminosos", "Letreros y estructuras", true),
        new("el-balcon-volantes", "Volantes y calendarios para sanguchería", "Impresión a todo color con el menú y los datos de contacto.", "Flyers / Folletería", "Papelería e impresión pequeña", true),
        new("cafeteria-fachada", "Letrero y vinilos para cafetería", "Letrero sobre la vitrina y vinilos decorativos en los vidrios.", "Letreros luminosos", "Letreros y estructuras", true),
        new("senaletica-estacionamiento", "Señalética de estacionamiento", "Letreros de prohibición y de calles en planchas impresas.", "Señalizaciones", "Letreros y estructuras", false),
    ];

    // Trabajos de la vitrina con su foto real. Repetirla solo completa lo que falta: agrega los trabajos
    // y tipos de letrero que no existen y la foto a los que aun no la tienen. Las ilustraciones de las
    // versiones anteriores de la semilla dejan de mostrarse.
    public static async Task<int> SembrarVitrinaAsync(LetrerosHerreradbContext db, AlmacenImagenes almacen, string carpetaFotos)
    {
        ExigirBaseDeDemostracion(db);
        var dueno = await db.Empleados.Where(e => e.Email == $"dueno{DominioCorreo}").Select(e => (int?)e.IdEmpleado).FirstOrDefaultAsync();
        if (dueno is null)
            return 0;

        // Fase 11: con seguimiento (no ExecuteUpdate), para que el cambio quede en la bitacora.
        foreach (var ejemplo in await db.Catalogos.Where(c => c.Imagen != null && c.Imagen.EsEjemplo && c.Visible).ToListAsync())
            ejemplo.Visible = false;
        await db.SaveChangesAsync();

        var ahora = DateTimeOffset.UtcNow;
        var completados = 0;
        for (var i = 0; i < Vitrina.Length; i++)
        {
            var real = Vitrina[i];
            var ruta = Path.Combine(carpetaFotos, $"{real.Archivo}.jpg");
            if (!File.Exists(ruta))
                continue;

            var categoria = await db.Categorias.FirstOrDefaultAsync(c => c.Nombre == real.Categoria)
                ?? db.Categorias.Add(new Categoria { Nombre = real.Categoria }).Entity;
            var producto = await db.Productos.FirstOrDefaultAsync(p => p.Nombre == real.Producto)
                ?? db.Productos.Add(new Producto { Nombre = real.Producto, Categoria = categoria }).Entity;
            var trabajo = await db.Catalogos.FirstOrDefaultAsync(c => c.Titulo == real.Titulo)
                ?? db.Catalogos.Add(new Catalogo
                {
                    Producto = producto, IdEmpleadoCreador = dueno, Titulo = real.Titulo, Descripcion = real.Descripcion,
                    // Sin medidas ni precio: son trabajos reales y cada uno se cotizo a la medida.
                    FechaPublicacion = Negocio.Local.HoraChile.Convertir(ahora.AddMinutes(-i))
                }).Entity;
            if (trabajo.IdImagen is not null)
            {
                // Ya cargado: solo se corrige el tipo de letrero si la semilla lo cambio.
                if (trabajo.IdProducto != producto.IdProducto || producto.IdProducto == 0)
                {
                    trabajo.Producto = producto;
                    await db.SaveChangesAsync();
                }
                continue;
            }

            var procesada = ProcesadorImagenes.Procesar(await File.ReadAllBytesAsync(ruta));
            var clave = AlmacenImagenes.NuevaClave();
            await almacen.GuardarAsync(clave, procesada, CancellationToken.None);
            trabajo.ImagenUrl = null;
            trabajo.Imagen = new Imagen
            {
                Clave = clave, Ancho = procesada.Ancho, Alto = procesada.Alto, BytesGrande = procesada.Grande.Length,
                BytesMiniatura = procesada.Miniatura.Length, EsEjemplo = false, IdEmpleadoSube = dueno.Value, FechaSubida = ahora
            };
            trabajo.IncluyeLogoCliente = real.ConLogo;
            if (real.ConLogo)
            {
                trabajo.IdEmpleadoAutorizaLogo = dueno;
                trabajo.FechaAutorizacionLogo = ahora;
            }
            trabajo.Visible = true;
            await db.SaveChangesAsync();
            completados++;
        }
        return completados;
    }

    // Devuelve false, sin cambiar nada, si la semilla ya estaba cargada.
    public static async Task<bool> SembrarAsync(LetrerosHerreradbContext db, AuthService auth, string password)
    {
        ExigirBaseDeDemostracion(db);
        if (await db.Empleados.AnyAsync(e => e.Email.EndsWith(DominioCorreo)))
            return false;

        var hash = auth.HashPassword(password);

        var dueno = Empleado(45000001, "Marta", "Fuentes", "900000101", "dueno", Roles.Dueno, hash);
        var administrador = Empleado(45000002, "Pablo", "Rojas", "900000102", "admin", Roles.Administrador, hash);
        // Fase 20: sin el rol diseñador; Daniela es operaria (su usuario de prueba sigue siendo «disenador»).
        var disenador = Empleado(45000003, "Daniela", "Soto", "900000103", "disenador", Roles.Operario, hash);
        var operario = Empleado(45000004, "Hugo", "Vera", "900000104", "operario", Roles.Operario, hash);
        db.Empleados.AddRange(dueno, administrador, disenador, operario);

        // Tres clientes: uno con cuenta web, y dos que solo existen porque el personal los registro.
        var conCuenta = new Cliente
        {
            Rut = RutDe(46000001), Nombre = "Rosa", Apellido = "Pino", Telefono = "900000201",
            Email = $"cliente{DominioCorreo}", Direccion = "Av. Alemania 100, Los Ángeles", PasswordHash = hash
        };
        var presencial = new Cliente { Rut = RutDe(46000002), Nombre = "Luis", Apellido = "Araya", Telefono = "900000202" };
        var sinRut = new Cliente { Nombre = "Camila", Apellido = "Reyes", Telefono = "900000203" };
        db.Clientes.AddRange(conCuenta, presencial, sinRut);

        // Publicaciones inventadas de las primeras fases, ocultas: la vitrina muestra las fotos reales
        // que carga SembrarVitrinaAsync.
        db.Catalogos.AddRange(
            new Catalogo
            {
                IdProducto = 9, EmpleadoCreador = dueno, Titulo = "Cartel metálico para ferretería",
                Descripcion = "Estructura metálica con gráfica impresa y terminación mate.",
                ImagenUrl = "/imagenes/demo/cartel-metalico.webp", Visible = false, AnchoMm = 2400, AltoMm = 1200, PrecioReferencial = 180000
            },
            new Catalogo
            {
                IdProducto = 1, EmpleadoCreador = dueno, Titulo = "Lienzo publicitario para evento",
                Descripcion = "Lienzo de PVC con ojetillos en todo el perímetro.",
                ImagenUrl = "/imagenes/demo/lienzo-evento.webp", Visible = false, AnchoMm = 3000, AltoMm = 1000, PrecioReferencial = 45000
            },
            new Catalogo
            {
                IdProducto = 12, EmpleadoCreador = administrador, Titulo = "Letrero tipo palomita para cafetería",
                Descripcion = "Letrero plegable de doble cara para la vereda.",
                ImagenUrl = "/imagenes/demo/palomita-cafeteria.webp", Visible = false, AnchoMm = 600, AltoMm = 900, PrecioReferencial = 60000
            });

        // Solicitudes en estado inicial: dos registradas en el local y una enviada desde la web.
        db.Solicitudes.AddRange(
            new Solicitud
            {
                Cliente = presencial, EmpleadoRegistra = operario, DescripcionGeneral = "Cartel para el frente del local.",
                Detalles = { new SolicitudDetalle { IdProducto = 9, Descripcion = "Cartel con el nombre del negocio", AnchoMm = 2000, AltoMm = 1000, Cantidad = 1 } }
            },
            new Solicitud
            {
                Cliente = sinRut, EmpleadoRegistra = operario, DescripcionGeneral = "Dos letreros para la vereda.",
                Detalles = { new SolicitudDetalle { IdProducto = 12, Descripcion = "Palomita con la carta del día", AnchoMm = 600, AltoMm = 900, Cantidad = 2 } }
            },
            new Solicitud
            {
                Cliente = conCuenta, DescripcionGeneral = "Lienzo para una feria.",
                Detalles = { new SolicitudDetalle { IdProducto = 1, Descripcion = "Lienzo con logo y fecha", AnchoMm = 3000, AltoMm = 1000, Cantidad = 1 } }
            });

        await db.SaveChangesAsync();
        return true;
    }

    private sealed record PedidoDemo(
        string Cliente, int Producto, string Trabajo, int Monto, int Instalacion, string Origen, string Estado,
        int MesesAtras, int Dia, int DiasEntrega, int? DiasEntregaReal, string? Factura, (int Monto, string Medio, int DiasDespues)[] Abonos);

    // Datos inventados para la revision: cubren cada estado del pedido y de pago, los dos origenes
    // (cotizacion y presencial directo), entregados siempre pagados (fase 20) y entregas a
    // tiempo y atrasadas, repartidos en los ultimos seis meses.
    private static readonly PedidoDemo[] Pedidos =
    [
        new("trigal", 9, "Letrero metálico de fachada", 185000, 0, "cotizacion", "en_proceso", 0, 4, 12, null, null, [(100000, "transferencia", 0)]),
        new("biobio", 1, "Lienzos para liquidación de temporada", 96000, 0, "cotizacion", "entregado", 0, 2, 5, 4, null, [(96000, "efectivo", 4)]),
        new("sonrie", 9, "Letras metálicas para la recepción", 240000, 35000, "cotizacion", "terminado", 1, 28, 10, null, null, [(275000, "transferencia", 1)]),
        new("lucho", 12, "Palomita de doble cara para la vereda", 54000, 0, "directo", "aceptado", 0, 6, 7, null, null, []),
        new("ruiz", 9, "Cartel metálico para la bodega", 410000, 0, "cotizacion", "entregado", 1, 15, 14, 13, "F-1021", [(200000, "transferencia", 0), (210000, "transferencia", 13)]),
        new("900000202", 12, "Palomita para cafetería", 72000, 0, "cotizacion", "anulado", 2, 1, 7, null, null, []),
        new("900000201", 1, "Lienzo con logo para una feria", 128000, 0, "cotizacion", "entregado", 2, 10, 6, 8, null, [(100000, "efectivo", 0), (28000, "efectivo", 8)]),
        new("biobio", 9, "Cartel de horario de atención", 64000, 0, "directo", "entregado", 3, 5, 4, 4, "F-0998", [(64000, "tarjeta_debito", 4)]),
        new("trigal", 1, "Lienzo de temporada", 45000, 0, "cotizacion", "entregado", 4, 12, 5, 5, "F-0975", [(45000, "efectivo", 5)]),
        new("sonrie", 12, "Señalética para el estacionamiento", 88000, 0, "cotizacion", "en_proceso", 0, 1, 3, null, null, []),
        new("900000203", 9, "Cartel para el almacén", 150000, 25000, "directo", "entregado", 5, 20, 10, 12, null, [(175000, "transferencia", 12)]),
        new("ruiz", 1, "Lienzos para la feria del transporte", 99000, 0, "cotizacion", "terminado", 0, 3, 6, null, null, [(30000, "efectivo", 0)]),
    ];

    /// <summary>
    /// Pedidos de demostracion con su solicitud, su cotizacion aprobada y sus abonos. Devuelve false, sin
    /// cambiar nada, si ya hay pedidos o si falta la semilla del personal.
    /// </summary>
    public static async Task<bool> SembrarPedidosAsync(LetrerosHerreradbContext db)
    {
        ExigirBaseDeDemostracion(db);
        if (await db.Pedidos.AnyAsync())
            return false;
        var personal = await db.Empleados.Where(e => e.Email.EndsWith(DominioCorreo)).ToDictionaryAsync(e => e.Email);
        if (!personal.TryGetValue($"dueno{DominioCorreo}", out var dueno)
            || !personal.TryGetValue($"operario{DominioCorreo}", out var operario)
            || !personal.TryGetValue($"disenador{DominioCorreo}", out var disenador))
            return false;

        var clientes = new Dictionary<string, Cliente>();
        foreach (var (clave, nombre, apellido, telefono, rut) in new[]
        {
            ("trigal", "Panadería", "El Trigal", "900000211", 46000011),
            ("biobio", "Ferretería", "Biobío", "900000212", 46000012),
            ("sonrie", "Clínica Dental", "Sonríe", "900000213", 46000013),
            ("lucho", "Minimarket", "Don Lucho", "900000214", 46000014),
            ("ruiz", "Transportes", "Ruiz", "900000215", 46000015),
        })
        {
            clientes[clave] = await db.Clientes.FirstOrDefaultAsync(c => c.Telefono == telefono)
                ?? new Cliente { Rut = RutDe(rut), Nombre = nombre, Apellido = apellido, Telefono = telefono };
        }
        foreach (var telefono in new[] { "900000201", "900000202", "900000203" })
        {
            var cliente = await db.Clientes.FirstOrDefaultAsync(c => c.Telefono == telefono);
            if (cliente is not null)
                clientes[telefono] = cliente;
        }

        // Fecha de Chile, no la del servidor (en un contenedor o en Render es UTC).
        var hoy = Negocio.Local.HoraChile.Convertir(DateTimeOffset.UtcNow).Date;
        DateTime Tope(DateTime fecha) => fecha > hoy ? hoy : fecha;
        // Fase 8: las fechas con zona (respuesta, anulacion, historial) en hora de Chile.
        DateTimeOffset ConZona(DateTime chile) => new(chile, Negocio.Local.HoraChile.ZonaHoraria.GetUtcOffset(chile));

        foreach (var d in Pedidos.Where(d => clientes.ContainsKey(d.Cliente)))
        {
            var inicioMes = new DateTime(hoy.Year, hoy.Month, 1).AddMonths(-d.MesesAtras);
            var fecha = Tope(inicioMes.AddDays(d.Dia - 1).AddHours(10));
            var directo = d.Origen == "directo";
            var enLinea = d.Cliente == "900000201";
            var solicitud = new Solicitud
            {
                Cliente = clientes[d.Cliente],
                // La de Rosa Pino llega desde la web (sin empleado); las demas, desde el mostrador.
                EmpleadoRegistra = enLinea ? null : operario,
                Estado = "aceptado",
                FechaSolicitud = fecha.AddDays(directo ? 0 : -3),
                DescripcionGeneral = d.Trabajo,
                Detalles = { new SolicitudDetalle { IdProducto = d.Producto, Descripcion = d.Trabajo, Cantidad = 1 } },
            };
            // Fase 8 (ck_cotizaciones_respuesta): toda cotizacion aprobada dice cuando, por que via y quien la
            // marco. Rosa Pino aprobo la suya desde la web; las demas se aprobaron en el local.
            var cotizacion = new Cotizacion
            {
                Solicitud = solicitud,
                Empleado = disenador,
                FechaCotizacion = fecha.AddDays(directo ? 0 : -1),
                CostoManoObra = d.Monto,
                Estado = "aprobada",
                FechaRespuesta = ConZona(fecha),
                ViaRespuesta = enLinea ? "cliente_web" : "presencial",
                EmpleadoRespuesta = enLinea ? null : operario,
                Observaciones = directo ? "Generada en el mostrador junto con el pedido." : null,
            };
            var pedido = new Pedido
            {
                Solicitud = solicitud,
                Cotizacion = cotizacion,
                Origen = d.Origen,
                EmpleadoResponsable = operario,
                FechaPedido = fecha,
                FechaEntregaEstimada = fecha.AddDays(d.DiasEntrega),
                FechaEntregaReal = d.Estado == "entregado" && d.DiasEntregaReal is { } real ? Tope(fecha.AddDays(real)) : null,
                ModalidadEntrega = d.Instalacion > 0 ? "instalacion_terreno" : "retiro_local",
                RequiereInstalacion = d.Instalacion > 0,
                DireccionInstalacion = d.Instalacion > 0 ? "Dirección del cliente, Los Ángeles" : null,
                CostoInstalacionAdicional = d.Instalacion,
                MontoBaseTrabajo = d.Monto,
                EstadoPedido = d.Estado,
                NumeroFactura = d.Factura,
                // Fase 8 (ck_pedidos_anulacion): un pedido anulado dice por que y cuando.
                MotivoAnulacion = d.Estado == "anulado" ? "El cliente desistió antes de empezar el trabajo." : null,
                FechaAnulacion = d.Estado == "anulado" ? ConZona(fecha.AddDays(1) > hoy ? fecha : fecha.AddDays(1)) : null,
            };
            // Fase 8: el historial del pedido, desde su creacion hasta su estado actual.
            var anterior = (string?)null;
            foreach (var paso in PasosHasta(d.Estado))
            {
                pedido.Historial.Add(new PedidoHistorial
                {
                    EstadoAnterior = anterior,
                    EstadoNuevo = paso,
                    Nota = paso == "anulado" ? pedido.MotivoAnulacion : anterior is null && directo ? "Pedido directo en el taller" : null,
                    Empleado = operario,
                    Fecha = ConZona(fecha)
                });
                anterior = paso;
            }
            db.Pedidos.Add(pedido);
            foreach (var abono in d.Abonos)
            {
                db.Pagos.Add(new Pago
                {
                    Pedido = pedido,
                    Monto = abono.Monto,
                    MedioPago = abono.Medio,
                    FechaPago = DateOnly.FromDateTime(Tope(fecha.AddDays(abono.DiasDespues))),
                    EmpleadoRegistra = dueno,
                });
            }
        }

        await db.SaveChangesAsync();
        return true;
    }

    // Los estados por los que paso un pedido de la semilla, en orden, desde «aceptado».
    private static readonly string[] Avance = ["aceptado", "en_proceso", "terminado", "entregado"];

    private static IEnumerable<string> PasosHasta(string estado) =>
        estado == "anulado" ? ["aceptado", "anulado"] : Avance.Take(Array.IndexOf(Avance, estado) + 1);

    // Segunda barrera, por si alguien llama a la semilla sin pasar por EjecutarAsync: solo bases demo o de pruebas.
    private static void ExigirBaseDeDemostracion(LetrerosHerreradbContext db)
    {
        var nombre = db.Database.GetDbConnection().Database;
        if (!BasesDeDatos.EsDemo(nombre) && !BasesDeDatos.EsDePruebas(nombre))
            throw new InvalidOperationException($"La semilla de demostracion no se carga en la base {nombre}.");
    }

    private static Empleado Empleado(int cuerpoRut, string nombre, string apellido, string telefono, string usuario, string rol, string hash) => new()
    {
        Rut = RutDe(cuerpoRut), Nombre = nombre, Apellido = apellido, Telefono = telefono,
        Email = $"{usuario}{DominioCorreo}", PasswordHash = hash, Rol = rol
    };

    private static string RutDe(int cuerpo) => $"{cuerpo}-{Rut.DigitoVerificador(cuerpo.ToString())}";
}
