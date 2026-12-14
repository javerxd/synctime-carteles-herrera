using System.Linq.Expressions;
using LetrerosHerreraSYNCTIMEapi.Datos;
using LetrerosHerreraSYNCTIMEapi.Datos.Correo;
using LetrerosHerreraSYNCTIMEapi.Infraestructura.Correo;
using LetrerosHerreraSYNCTIMEapi.Infraestructura.Imagenes;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Negocio.Correo;
using Microsoft.Extensions.Options;
using LetrerosHerreraSYNCTIMEapi.Negocio;
using LetrerosHerreraSYNCTIMEapi.Negocio.Mantenedores;
using Microsoft.EntityFrameworkCore;

namespace LetrerosHerreraSYNCTIMEapi.Services;

// ── Fase 9: mantenedores (RFS07, RFU17, RFU18, E12-E15, RNFP10, RNFO08) ──
// Categorias, tipos de letrero (productos), materiales y personal. No hay borrado fisico: se desactiva, y
// lo desactivado deja de ofrecerse en los formularios. Editar o desactivar exige la version vista.

// Resultado comun de los servicios de la fase 9; la API lo traduce con RespuestasGestion.
public abstract record ResultadoGestion<T>
{
    public sealed record Correcto(T Valor) : ResultadoGestion<T>;
    public sealed record Invalido(IReadOnlyDictionary<string, string[]> Errores, string? Mensaje = null) : ResultadoGestion<T>;
    public sealed record NoEncontrado : ResultadoGestion<T>;
    // DesdeLaBase: la regla la hizo cumplir la base (nivel «base_de_datos» en la respuesta).
    public sealed record Conflicto(string Codigo, string Mensaje, bool DesdeLaBase = false) : ResultadoGestion<T>;
    public sealed record SinVersion : ResultadoGestion<T>;
    public sealed record VersionObsoleta : ResultadoGestion<T>;
    public sealed record DemasiadosIntentos(string Mensaje) : ResultadoGestion<T>;
    public sealed record NoDisponible(string Mensaje) : ResultadoGestion<T>;
    // La accion delicada pidio la contraseña de quien la hace y no era correcta (o no vino).
    public sealed record ReautenticacionFallida : ResultadoGestion<T>;
    // Fase 20: quien lo pide no tiene permiso para esa persona o ese rol (403 con codigo).
    public sealed record Prohibido(string Codigo, string Mensaje) : ResultadoGestion<T>;
}

// Lo que tiene version: la API la envia como ETag.
public interface IConVersion
{
    byte[] RowVersion { get; }
}

// Fase 20: con la imagen del servicio, que la portada muestra en «Nuestros servicios».
public sealed record FichaCategoria(int IdCategoria, string Nombre, string? Descripcion, bool Activo, byte[] RowVersion, int? IdImagen = null,
    ImagenVitrina? Imagen = null) : IConVersion;

public sealed record CategoriaDelProducto(int IdCategoria, string Nombre, bool Activo);

// Fase 12B: los limites de medidas (milimetros) y las opciones elegibles, para que el formulario las ofrezca.
public sealed record MedidaFijaProducto(int AnchoMm, int AltoMm);

public sealed record OpcionProducto(string Grupo, string Valor);

public sealed record FichaProducto(int IdProducto, int IdCategoria, CategoriaDelProducto Categoria, string Nombre, string? Descripcion,
    decimal? PrecioBaseRef, bool Activo, byte[] RowVersion, int? AnchoMinMm, int? AnchoMaxMm, int? AltoMinMm, int? AltoMaxMm,
    IReadOnlyList<MedidaFijaProducto> MedidasFijas, IReadOnlyList<OpcionProducto> Opciones) : IConVersion;

public sealed record FichaMaterial(int IdMaterial, string Nombre, string UnidadMedida, decimal CostoUnitarioAprox, bool Activo, byte[] RowVersion) : IConVersion;

// Sin el hash de la contraseña ni nada del acceso con rostro.
public sealed record FichaEmpleado(int IdEmpleado, string Rut, string Nombre, string Apellido, string Telefono, string Email, string Rol,
    bool Activo, byte[] RowVersion) : IConVersion;

// La lista corta para elegir al responsable de un pedido (todo el personal la ve).
public sealed record EmpleadoActivo(int IdEmpleado, string Nombre, string Rol);

internal static class Versiones
{
    public static bool Iguales(byte[]? vista, byte[] actual) => vista is { Length: > 0 } && vista.AsSpan().SequenceEqual(actual);
}

// Fase 18: borrar un registro de un mantenedor que no tiene nada asociado. El borrado queda en la auditoría (el interceptor ve
// el Remove). Si otra persona lo usó entre la revisión y el guardado, la clave foránea lo impide y se responde lo mismo.
internal static class BorradoMantenedor
{
    public static ResultadoGestion<bool> EnUso(string mensaje, bool desdeLaBase = false) =>
        new ResultadoGestion<bool>.Conflicto(CodigosMantenedores.EnUso, mensaje, desdeLaBase);

    public static async Task<ResultadoGestion<bool>> GuardarAsync(DbContext db, string mensajeEnUso, CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return new ResultadoGestion<bool>.Correcto(true);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoGestion<bool>.VersionObsoleta();
        }
        catch (DbUpdateException e) when (ErroresSql.EsClaveForanea(e))
        {
            return EnUso(mensajeEnUso, desdeLaBase: true);
        }
    }

    public static async Task<bool> NombreRepetidoAsync(IQueryable<string> nombres, string nombre, CancellationToken ct) =>
        (await nombres.ToListAsync(ct)).Any(n => ValidacionMantenedores.MismoNombre(n, nombre));
}

// ── Categorias ──

public sealed class ServicioCategorias(LetrerosHerreradbContext db, AlmacenImagenes almacenImagenes, ILogger<ServicioCategorias> logger)
{
    public const string MensajeVersionObsoleta = "Otra persona modificó esta categoría mientras la veías. Vuelve a cargarla para ver los cambios.";
    private const string IndiceNombre = "uq_categorias_nombre";

    private static readonly Dictionary<string, Expression<Func<Categoria, object?>>> Orden = new()
    {
        ["nombre"] = c => c.Nombre,
        ["id"] = c => c.IdCategoria
    };

    private static readonly Expression<Func<Categoria, FichaCategoria>> Ficha = c =>
        new FichaCategoria(c.IdCategoria, c.Nombre, c.Descripcion, c.Activo, c.RowVersion, c.IdImagen,
            c.Imagen == null
                ? null
                : new ImagenVitrina(
                    ServicioImagenes.RutaBase + "/" + c.Imagen.Clave + "-grande.webp",
                    ServicioImagenes.RutaBase + "/" + c.Imagen.Clave + "-miniatura.webp",
                    c.Imagen.Ancho, c.Imagen.Alto, c.Imagen.EsEjemplo));

    private async Task<ResultadoGestion<FichaCategoria>?> RevisarImagenAsync(int? idImagen, CancellationToken ct) =>
        await UsoImagenes.ErrorImagenAsync(db, idImagen, ct) is { } mensaje
            ? new ResultadoGestion<FichaCategoria>.Invalido(new Dictionary<string, string[]> { ["idImagen"] = [mensaje] }, mensaje)
            : null;

    public Task<ResultadoPaginado<FichaCategoria>> ListarAsync(ParametrosListado parametros, bool? activo, CancellationToken ct)
    {
        var consulta = db.Categorias.AsNoTracking();
        if (activo is bool a)
            consulta = consulta.Where(c => c.Activo == a);
        if (parametros.Buscar is { } q)
            consulta = consulta.Where(c => c.Nombre.Contains(q) || (c.Descripcion != null && c.Descripcion.Contains(q)));
        return consulta.Ordenar(parametros.Orden, Orden, "nombre", c => c.IdCategoria).Select(Ficha).PaginarAsync(parametros, ct);
    }

    public Task<FichaCategoria?> ObtenerAsync(int id, bool incluirInactivas, CancellationToken ct) =>
        db.Categorias.AsNoTracking().Where(c => c.IdCategoria == id && (incluirInactivas || c.Activo)).Select(Ficha).FirstOrDefaultAsync(ct);

    public async Task<ResultadoGestion<FichaCategoria>> CrearAsync(EntradaCategoria entrada, bool activo, CancellationToken ct)
    {
        var errores = ValidacionMantenedores.Categoria(entrada);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaCategoria>.Invalido(errores);
        var nombre = entrada.Nombre!.Trim();
        if (await BorradoMantenedor.NombreRepetidoAsync(db.Categorias.Select(c => c.Nombre), nombre, ct))
            return YaExiste();
        if (await RevisarImagenAsync(entrada.IdImagen, ct) is { } sinImagen)
            return sinImagen;

        var categoria = new Categoria
        {
            Nombre = nombre, Descripcion = ValidacionMantenedores.Limpiar(entrada.Descripcion), Activo = activo, IdImagen = entrada.IdImagen
        };
        db.Categorias.Add(categoria);
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaCategoria>.Correcto((await ObtenerAsync(categoria.IdCategoria, true, CancellationToken.None))!);
    }

    public async Task<ResultadoGestion<FichaCategoria>> EditarAsync(int id, EntradaCategoria entrada, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaCategoria>.SinVersion();
        var errores = ValidacionMantenedores.Categoria(entrada);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaCategoria>.Invalido(errores);
        var categoria = await db.Categorias.FirstOrDefaultAsync(c => c.IdCategoria == id, ct);
        if (categoria is null)
            return new ResultadoGestion<FichaCategoria>.NoEncontrado();
        if (!Versiones.Iguales(version, categoria.RowVersion))
            return new ResultadoGestion<FichaCategoria>.VersionObsoleta();
        var nombre = entrada.Nombre!.Trim();
        if (await BorradoMantenedor.NombreRepetidoAsync(db.Categorias.Where(c => c.IdCategoria != id).Select(c => c.Nombre), nombre, ct))
            return YaExiste();
        if (await RevisarImagenAsync(entrada.IdImagen, ct) is { } sinImagen)
            return sinImagen;

        var imagenAnterior = categoria.IdImagen;
        categoria.Nombre = nombre;
        categoria.Descripcion = ValidacionMantenedores.Limpiar(entrada.Descripcion);
        categoria.IdImagen = entrada.IdImagen;
        db.Entry(categoria).Property(c => c.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        if (imagenAnterior != categoria.IdImagen)
            await UsoImagenes.RetirarSiSinUsoAsync(db, almacenImagenes, imagenAnterior, logger);
        return new ResultadoGestion<FichaCategoria>.Correcto((await ObtenerAsync(id, true, CancellationToken.None))!);
    }

    // Una categoria desactivada oculta sus tipos de letrero en la portada y en las solicitudes.
    public async Task<ResultadoGestion<FichaCategoria>> CambiarActivoAsync(int id, bool activo, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaCategoria>.SinVersion();
        var categoria = await db.Categorias.FirstOrDefaultAsync(c => c.IdCategoria == id, ct);
        if (categoria is null)
            return new ResultadoGestion<FichaCategoria>.NoEncontrado();
        if (!Versiones.Iguales(version, categoria.RowVersion))
            return new ResultadoGestion<FichaCategoria>.VersionObsoleta();
        categoria.Activo = activo;
        db.Entry(categoria).Property(c => c.Activo).IsModified = true;
        db.Entry(categoria).Property(c => c.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaCategoria>.Correcto((await ObtenerAsync(id, true, CancellationToken.None))!);
    }

    public const string MensajeEnUso = "Esta categoría tiene tipos de letrero: desactívala en lugar de borrarla.";

    // Fase 18: una categoría sin tipos de letrero (por ejemplo, una de prueba) se puede borrar.
    public async Task<ResultadoGestion<bool>> EliminarAsync(int id, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<bool>.SinVersion();
        var categoria = await db.Categorias.FirstOrDefaultAsync(c => c.IdCategoria == id, ct);
        if (categoria is null)
            return new ResultadoGestion<bool>.NoEncontrado();
        if (!Versiones.Iguales(version, categoria.RowVersion))
            return new ResultadoGestion<bool>.VersionObsoleta();
        if (await db.Productos.AnyAsync(p => p.IdCategoria == id, ct))
            return BorradoMantenedor.EnUso(MensajeEnUso);
        db.Entry(categoria).Property(c => c.RowVersion).OriginalValue = version;
        db.Categorias.Remove(categoria);
        var resultado = await BorradoMantenedor.GuardarAsync(db, MensajeEnUso, ct);
        if (resultado is ResultadoGestion<bool>.Correcto)
            await UsoImagenes.RetirarSiSinUsoAsync(db, almacenImagenes, categoria.IdImagen, logger);
        return resultado;
    }

    private static ResultadoGestion<FichaCategoria> YaExiste(bool desdeLaBase = false) =>
        new ResultadoGestion<FichaCategoria>.Conflicto(CodigosMantenedores.YaExiste, "Ya existe una categoría con ese nombre (sin importar mayúsculas ni tildes).", desdeLaBase);

    private async Task<ResultadoGestion<FichaCategoria>?> GuardarAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoGestion<FichaCategoria>.VersionObsoleta();
        }
        catch (DbUpdateException e) when (ErroresSql.EsDuplicado(e, IndiceNombre))
        {
            return YaExiste(desdeLaBase: true);
        }
    }
}

// ── Tipos de letrero (productos) ──

public sealed class ServicioProductos(LetrerosHerreradbContext db)
{
    public const string MensajeVersionObsoleta = "Otra persona modificó este tipo de letrero mientras lo veías. Vuelve a cargarlo para ver los cambios.";
    private const string IndiceNombre = "uq_productos_nombre";

    private static readonly Dictionary<string, Expression<Func<Producto, object?>>> Orden = new()
    {
        ["nombre"] = p => p.Nombre,
        ["categoria"] = p => p.Categoria!.Nombre,
        ["precio"] = p => p.PrecioBaseRef,
        ["id"] = p => p.IdProducto
    };

    private static readonly Expression<Func<Producto, FichaProducto>> Ficha = p => new FichaProducto(
        p.IdProducto, p.IdCategoria, new CategoriaDelProducto(p.Categoria!.IdCategoria, p.Categoria.Nombre, p.Categoria.Activo),
        p.Nombre, p.Descripcion, p.PrecioBaseRef, p.Activo, p.RowVersion, p.AnchoMinMm, p.AnchoMaxMm, p.AltoMinMm, p.AltoMaxMm,
        p.MedidasFijas.OrderBy(m => m.AnchoMm).ThenBy(m => m.AltoMm).Select(m => new MedidaFijaProducto(m.AnchoMm, m.AltoMm)).ToList(),
        p.Opciones.OrderBy(o => o.Orden).ThenBy(o => o.IdOpcion).Select(o => new OpcionProducto(o.Grupo, o.Valor)).ToList());

    // Quien no es de gestion solo ve lo que se ofrece: activo y de una categoria activa.
    public Task<ResultadoPaginado<FichaProducto>> ListarAsync(ParametrosListado parametros, bool? activo, bool soloOfrecidos, int? idCategoria,
        CancellationToken ct)
    {
        var consulta = db.Productos.AsNoTracking();
        if (soloOfrecidos)
            consulta = consulta.Where(p => p.Activo && p.Categoria!.Activo);
        else if (activo is bool a)
            consulta = consulta.Where(p => p.Activo == a);
        if (idCategoria is int categoria)
            consulta = consulta.Where(p => p.IdCategoria == categoria);
        if (parametros.Buscar is { } q)
            consulta = consulta.Where(p => p.Nombre.Contains(q) || p.Categoria!.Nombre.Contains(q));
        return consulta.Ordenar(parametros.Orden, Orden, "nombre", p => p.IdProducto).Select(Ficha).PaginarAsync(parametros, ct);
    }

    public Task<FichaProducto?> ObtenerAsync(int id, bool soloOfrecidos, CancellationToken ct) =>
        db.Productos.AsNoTracking()
            .Where(p => p.IdProducto == id && (!soloOfrecidos || (p.Activo && p.Categoria!.Activo)))
            .Select(Ficha).FirstOrDefaultAsync(ct);

    public async Task<ResultadoGestion<FichaProducto>> CrearAsync(EntradaProducto entrada, bool activo, CancellationToken ct)
    {
        var errores = ValidacionMantenedores.Producto(entrada);
        if (errores.Count == 0 && !await db.Categorias.AnyAsync(c => c.IdCategoria == entrada.IdCategoria && c.Activo, ct))
            errores["idCategoria"] = ["La categoría no existe o está desactivada."];
        if (errores.Count > 0)
            return new ResultadoGestion<FichaProducto>.Invalido(errores);
        var nombre = entrada.Nombre!.Trim();
        if (await BorradoMantenedor.NombreRepetidoAsync(db.Productos.Select(p => p.Nombre), nombre, ct))
            return YaExiste();

        var producto = new Producto
        {
            IdCategoria = entrada.IdCategoria!.Value,
            Nombre = nombre,
            Descripcion = ValidacionMantenedores.Limpiar(entrada.Descripcion),
            PrecioBaseRef = entrada.PrecioBaseRef,
            Activo = activo
        };
        db.Productos.Add(producto);
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaProducto>.Correcto((await ObtenerAsync(producto.IdProducto, false, CancellationToken.None))!);
    }

    public async Task<ResultadoGestion<FichaProducto>> EditarAsync(int id, EntradaProducto entrada, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaProducto>.SinVersion();
        var errores = ValidacionMantenedores.Producto(entrada);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaProducto>.Invalido(errores);
        var producto = await db.Productos.FirstOrDefaultAsync(p => p.IdProducto == id, ct);
        if (producto is null)
            return new ResultadoGestion<FichaProducto>.NoEncontrado();
        if (!Versiones.Iguales(version, producto.RowVersion))
            return new ResultadoGestion<FichaProducto>.VersionObsoleta();
        // Se puede conservar una categoria que se desactivo despues, pero no pasar a una desactivada.
        if (entrada.IdCategoria != producto.IdCategoria && !await db.Categorias.AnyAsync(c => c.IdCategoria == entrada.IdCategoria && c.Activo, ct))
            return new ResultadoGestion<FichaProducto>.Invalido(new Dictionary<string, string[]> { ["idCategoria"] = ["La categoría no existe o está desactivada."] });
        var nombre = entrada.Nombre!.Trim();
        if (await BorradoMantenedor.NombreRepetidoAsync(db.Productos.Where(p => p.IdProducto != id).Select(p => p.Nombre), nombre, ct))
            return YaExiste();

        producto.IdCategoria = entrada.IdCategoria!.Value;
        producto.Nombre = nombre;
        producto.Descripcion = ValidacionMantenedores.Limpiar(entrada.Descripcion);
        producto.PrecioBaseRef = entrada.PrecioBaseRef;
        db.Entry(producto).Property(p => p.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaProducto>.Correcto((await ObtenerAsync(id, false, CancellationToken.None))!);
    }

    public async Task<ResultadoGestion<FichaProducto>> CambiarActivoAsync(int id, bool activo, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaProducto>.SinVersion();
        var producto = await db.Productos.FirstOrDefaultAsync(p => p.IdProducto == id, ct);
        if (producto is null)
            return new ResultadoGestion<FichaProducto>.NoEncontrado();
        if (!Versiones.Iguales(version, producto.RowVersion))
            return new ResultadoGestion<FichaProducto>.VersionObsoleta();
        producto.Activo = activo;
        db.Entry(producto).Property(p => p.Activo).IsModified = true;
        db.Entry(producto).Property(p => p.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaProducto>.Correcto((await ObtenerAsync(id, false, CancellationToken.None))!);
    }

    // Fase 12D (decision 6): los limites de medida, las medidas fijas y las opciones de un producto. Se reemplaza el
    // conjunto completo, pero solo se tocan las filas que cambian (asi la bitacora registra lo que cambio de verdad).
    // Las solicitudes ya hechas guardan lo que el cliente eligio (JSON en el item), no apuntan a estas filas.
    public async Task<ResultadoGestion<FichaProducto>> EditarMedidasYOpcionesAsync(int id, EntradaMedidasYOpciones entrada, byte[]? version,
        CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaProducto>.SinVersion();
        var errores = ValidacionMedidasYOpciones.Validar(entrada);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaProducto>.Invalido(errores);
        var producto = await db.Productos.Include(p => p.MedidasFijas).Include(p => p.Opciones).AsSplitQuery()
            .FirstOrDefaultAsync(p => p.IdProducto == id, ct);
        if (producto is null)
            return new ResultadoGestion<FichaProducto>.NoEncontrado();
        if (!Versiones.Iguales(version, producto.RowVersion))
            return new ResultadoGestion<FichaProducto>.VersionObsoleta();

        producto.AnchoMinMm = entrada.AnchoMinMm;
        producto.AnchoMaxMm = entrada.AnchoMaxMm;
        producto.AltoMinMm = entrada.AltoMinMm;
        producto.AltoMaxMm = entrada.AltoMaxMm;

        var fijas = (entrada.MedidasFijas ?? []).Select(m => (Ancho: m.AnchoMm!.Value, Alto: m.AltoMm!.Value)).ToHashSet();
        foreach (var existente in producto.MedidasFijas.Where(m => !fijas.Contains((m.AnchoMm, m.AltoMm))).ToList())
            producto.MedidasFijas.Remove(existente);
        foreach (var (ancho, alto) in fijas.Where(f => !producto.MedidasFijas.Any(m => m.AnchoMm == f.Ancho && m.AltoMm == f.Alto)))
            producto.MedidasFijas.Add(new ProductoMedidaFija { AnchoMm = ancho, AltoMm = alto });

        // Orden global, en el orden en que llegan los grupos y sus valores: la lectura (Orden, IdOpcion) conserva asi
        // el orden de los grupos y no los intercala.
        var deseadas = new List<(string Grupo, string Valor, int Orden)>();
        var orden = 0;
        foreach (var grupo in entrada.Opciones ?? [])
        {
            var valores = (grupo.Valores ?? []).Select(v => v?.Trim() ?? "").Where(v => v.Length > 0).ToList();
            foreach (var valor in valores)
                deseadas.Add((grupo.Grupo!.Trim(), valor, ++orden));
        }
        bool Misma(ProductoOpcion o, (string Grupo, string Valor, int Orden) d) =>
            string.Equals(o.Grupo, d.Grupo, StringComparison.OrdinalIgnoreCase) && string.Equals(o.Valor, d.Valor, StringComparison.OrdinalIgnoreCase);
        foreach (var existente in producto.Opciones.Where(o => !deseadas.Any(d => Misma(o, d))).ToList())
            producto.Opciones.Remove(existente);
        foreach (var deseada in deseadas)
        {
            if (producto.Opciones.FirstOrDefault(o => Misma(o, deseada)) is { } actual)
            {
                actual.Grupo = deseada.Grupo;
                actual.Valor = deseada.Valor;
                actual.Orden = deseada.Orden;
            }
            else
                producto.Opciones.Add(new ProductoOpcion { Grupo = deseada.Grupo, Valor = deseada.Valor, Orden = deseada.Orden });
        }

        // Aunque solo cambien las filas hijas, la version del producto debe renovarse: fuerza la actualizacion de la fila.
        db.Entry(producto).Property(p => p.AnchoMinMm).IsModified = true;
        db.Entry(producto).Property(p => p.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaProducto>.Correcto((await ObtenerAsync(id, false, CancellationToken.None))!);
    }

    // La base no admite dos tipos de letrero con el mismo nombre, aunque sean de categorias distintas.
    public const string MensajeEnUso = "Este tipo de letrero está en solicitudes o en la vitrina: desactívalo en lugar de borrarlo.";

    // Fase 18: un tipo de letrero sin solicitudes (y por eso sin cotizaciones) ni publicaciones en la vitrina se puede borrar.
    // Sus medidas fijas y opciones son parte de él y se borran con él.
    public async Task<ResultadoGestion<bool>> EliminarAsync(int id, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<bool>.SinVersion();
        var producto = await db.Productos.Include(p => p.MedidasFijas).Include(p => p.Opciones).FirstOrDefaultAsync(p => p.IdProducto == id, ct);
        if (producto is null)
            return new ResultadoGestion<bool>.NoEncontrado();
        if (!Versiones.Iguales(version, producto.RowVersion))
            return new ResultadoGestion<bool>.VersionObsoleta();
        if (await db.SolicitudDetalles.AnyAsync(d => d.IdProducto == id, ct) || await db.Catalogos.AnyAsync(c => c.IdProducto == id, ct))
            return BorradoMantenedor.EnUso(MensajeEnUso);
        db.Entry(producto).Property(p => p.RowVersion).OriginalValue = version;
        db.Productos.Remove(producto);
        return await BorradoMantenedor.GuardarAsync(db, MensajeEnUso, ct);
    }

    private static ResultadoGestion<FichaProducto> YaExiste(bool desdeLaBase = false) =>
        new ResultadoGestion<FichaProducto>.Conflicto(CodigosMantenedores.YaExiste, "Ya existe un tipo de letrero con ese nombre (sin importar mayúsculas ni tildes).", desdeLaBase);

    private async Task<ResultadoGestion<FichaProducto>?> GuardarAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoGestion<FichaProducto>.VersionObsoleta();
        }
        catch (DbUpdateException e) when (ErroresSql.EsDuplicado(e, IndiceNombre))
        {
            return YaExiste(desdeLaBase: true);
        }
        // La base compara con su colacion («Straße» = «Strasse»): lo que .NET ve distinto puede chocar aqui.
        catch (DbUpdateException e) when (ErroresSql.EsDuplicado(e, "uq_producto_opciones"))
        {
            return new ResultadoGestion<FichaProducto>.Invalido(new Dictionary<string, string[]> { ["opciones"] = ["Hay un valor repetido dentro de un grupo."] });
        }
        catch (DbUpdateException e) when (ErroresSql.EsDuplicado(e, "uq_producto_medidas_fijas"))
        {
            return new ResultadoGestion<FichaProducto>.Invalido(new Dictionary<string, string[]> { ["medidasFijas"] = ["Hay una medida fija repetida."] });
        }
    }
}

// ── Materiales ──

public sealed class ServicioMateriales(LetrerosHerreradbContext db)
{
    public const string MensajeVersionObsoleta = "Otra persona modificó este material mientras lo veías. Vuelve a cargarlo para ver los cambios.";
    private const string IndiceNombre = "uq_materiales_nombre";

    private static readonly Dictionary<string, Expression<Func<Material, object?>>> Orden = new()
    {
        ["nombre"] = m => m.Nombre,
        ["costo"] = m => m.CostoUnitarioAprox,
        ["id"] = m => m.IdMaterial
    };

    private static readonly Expression<Func<Material, FichaMaterial>> Ficha = m =>
        new FichaMaterial(m.IdMaterial, m.Nombre, m.UnidadMedida, m.CostoUnitarioAprox, m.Activo, m.RowVersion);

    public Task<ResultadoPaginado<FichaMaterial>> ListarAsync(ParametrosListado parametros, bool? activo, CancellationToken ct)
    {
        var consulta = db.Materiales.AsNoTracking();
        if (activo is bool a)
            consulta = consulta.Where(m => m.Activo == a);
        if (parametros.Buscar is { } q)
            consulta = consulta.Where(m => m.Nombre.Contains(q));
        return consulta.Ordenar(parametros.Orden, Orden, "nombre", m => m.IdMaterial).Select(Ficha).PaginarAsync(parametros, ct);
    }

    public Task<FichaMaterial?> ObtenerAsync(int id, bool incluirInactivos, CancellationToken ct) =>
        db.Materiales.AsNoTracking().Where(m => m.IdMaterial == id && (incluirInactivos || m.Activo)).Select(Ficha).FirstOrDefaultAsync(ct);

    public async Task<ResultadoGestion<FichaMaterial>> CrearAsync(EntradaMaterialMantenedor entrada, CancellationToken ct)
    {
        var errores = ValidacionMantenedores.Material(entrada);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaMaterial>.Invalido(errores);
        var nombre = entrada.Nombre!.Trim();
        if (await BorradoMantenedor.NombreRepetidoAsync(db.Materiales.Select(m => m.Nombre), nombre, ct))
            return YaExiste();

        var material = new Material { Nombre = nombre, UnidadMedida = entrada.UnidadMedida!.Trim(), CostoUnitarioAprox = entrada.CostoUnitarioAprox!.Value };
        db.Materiales.Add(material);
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaMaterial>.Correcto((await ObtenerAsync(material.IdMaterial, true, CancellationToken.None))!);
    }

    // El costo nuevo solo lo sugiere el editor de cotizaciones: las ya emitidas guardan el suyo.
    public async Task<ResultadoGestion<FichaMaterial>> EditarAsync(int id, EntradaMaterialMantenedor entrada, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaMaterial>.SinVersion();
        var errores = ValidacionMantenedores.Material(entrada);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaMaterial>.Invalido(errores);
        var material = await db.Materiales.FirstOrDefaultAsync(m => m.IdMaterial == id, ct);
        if (material is null)
            return new ResultadoGestion<FichaMaterial>.NoEncontrado();
        if (!Versiones.Iguales(version, material.RowVersion))
            return new ResultadoGestion<FichaMaterial>.VersionObsoleta();
        var nombre = entrada.Nombre!.Trim();
        if (await BorradoMantenedor.NombreRepetidoAsync(db.Materiales.Where(m => m.IdMaterial != id).Select(m => m.Nombre), nombre, ct))
            return YaExiste();

        material.Nombre = nombre;
        material.UnidadMedida = entrada.UnidadMedida!.Trim();
        material.CostoUnitarioAprox = entrada.CostoUnitarioAprox!.Value;
        db.Entry(material).Property(m => m.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaMaterial>.Correcto((await ObtenerAsync(id, true, CancellationToken.None))!);
    }

    public async Task<ResultadoGestion<FichaMaterial>> CambiarActivoAsync(int id, bool activo, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaMaterial>.SinVersion();
        var material = await db.Materiales.FirstOrDefaultAsync(m => m.IdMaterial == id, ct);
        if (material is null)
            return new ResultadoGestion<FichaMaterial>.NoEncontrado();
        if (!Versiones.Iguales(version, material.RowVersion))
            return new ResultadoGestion<FichaMaterial>.VersionObsoleta();
        material.Activo = activo;
        db.Entry(material).Property(m => m.Activo).IsModified = true;
        db.Entry(material).Property(m => m.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaMaterial>.Correcto((await ObtenerAsync(id, true, CancellationToken.None))!);
    }

    public const string MensajeEnUso = "Este material está en cotizaciones: desactívalo en lugar de borrarlo.";

    // Fase 18: un material que no está en ninguna cotización se puede borrar.
    public async Task<ResultadoGestion<bool>> EliminarAsync(int id, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<bool>.SinVersion();
        var material = await db.Materiales.FirstOrDefaultAsync(m => m.IdMaterial == id, ct);
        if (material is null)
            return new ResultadoGestion<bool>.NoEncontrado();
        if (!Versiones.Iguales(version, material.RowVersion))
            return new ResultadoGestion<bool>.VersionObsoleta();
        if (await db.CotizacionMateriales.AnyAsync(c => c.IdMaterial == id, ct))
            return BorradoMantenedor.EnUso(MensajeEnUso);
        db.Entry(material).Property(m => m.RowVersion).OriginalValue = version;
        db.Materiales.Remove(material);
        return await BorradoMantenedor.GuardarAsync(db, MensajeEnUso, ct);
    }

    private static ResultadoGestion<FichaMaterial> YaExiste(bool desdeLaBase = false) =>
        new ResultadoGestion<FichaMaterial>.Conflicto(CodigosMantenedores.YaExiste, "Ya existe un material con ese nombre (sin importar mayúsculas ni tildes).", desdeLaBase);

    private async Task<ResultadoGestion<FichaMaterial>?> GuardarAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoGestion<FichaMaterial>.VersionObsoleta();
        }
        catch (DbUpdateException e) when (ErroresSql.EsDuplicado(e, IndiceNombre))
        {
            return YaExiste(desdeLaBase: true);
        }
    }
}

// ── Personal (E15, RFU18, RNFO08) ──

public sealed record EntradaAltaEmpleado(EntradaEmpleado Datos, string? Password);

public sealed class ServicioEmpleados(
    LetrerosHerreradbContext db,
    AuthService auth,
    ServicioSesiones sesiones,
    ServicioCodigosCuenta codigos,
    ServicioReautenticacion reautenticacion,
    ColaEnTransaccion cola,
    Datos.Auditoria.IAuditoria auditoria,
    IOptions<OpcionesCorreo> opcionesCorreo,
    IConfiguration configuracion,
    TimeProvider reloj)
{
    public const string MensajeVersionObsoleta = "Otra persona modificó los datos de esta persona mientras los veías. Vuelve a cargarlos para ver los cambios.";
    private const string IndiceRut = "uq_empleados_rut";
    private const string IndiceEmail = "uq_empleados_email";
    // Pone en fila los cambios de rol y las desactivaciones: dos personas no pueden quitar a la vez a los
    // dos ultimos dueños.
    private const string BloqueoDuenos = "empleados_duenos";

    private static readonly Dictionary<string, Expression<Func<Empleado, object?>>> Orden = new()
    {
        ["nombre"] = e => e.Nombre,
        ["apellido"] = e => e.Apellido,
        ["rol"] = e => e.Rol,
        ["id"] = e => e.IdEmpleado
    };

    private static readonly Expression<Func<Empleado, FichaEmpleado>> Ficha = e =>
        new FichaEmpleado(e.IdEmpleado, e.Rut, e.Nombre, e.Apellido, e.Telefono, e.Email, e.Rol, e.Activo, e.RowVersion);

    public Task<ResultadoPaginado<FichaEmpleado>> ListarAsync(ParametrosListado parametros, bool? activo, CancellationToken ct)
    {
        var consulta = db.Empleados.AsNoTracking();
        if (activo is bool a)
            consulta = consulta.Where(e => e.Activo == a);
        if (parametros.Buscar is { } q)
        {
            var rut = q.Replace(".", "").Trim().ToUpperInvariant();
            consulta = consulta.Where(e => (e.Nombre + " " + e.Apellido).Contains(q) || e.Email.Contains(q) || e.Rut.Contains(rut));
        }
        return consulta.Ordenar(parametros.Orden, Orden, "nombre", e => e.IdEmpleado).Select(Ficha).PaginarAsync(parametros, ct);
    }

    public Task<FichaEmpleado?> ObtenerAsync(int id, CancellationToken ct) =>
        db.Empleados.AsNoTracking().Where(e => e.IdEmpleado == id).Select(Ficha).FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<EmpleadoActivo>> ActivosAsync(CancellationToken ct) =>
        await db.Empleados.AsNoTracking().Where(e => e.Activo)
            .OrderBy(e => e.Nombre).ThenBy(e => e.Apellido).ThenBy(e => e.IdEmpleado)
            .Select(e => new EmpleadoActivo(e.IdEmpleado, e.Nombre + " " + e.Apellido, e.Rol))
            .ToListAsync(ct);

    // La contraseña inicial la escribe quien da el alta (no el sistema). Quien da el alta ya confirmo la suya.
    public async Task<ResultadoGestion<FichaEmpleado>> CrearAsync(int idQuienCrea, EntradaAltaEmpleado entrada, CancellationToken ct)
    {
        var errores = ValidacionMantenedores.Empleado(entrada.Datos, RolesValidos);
        if (AuthService.ProblemaPassword(entrada.Password) is { } problema)
            errores["password"] = [problema];
        if (errores.Count > 0)
            return new ResultadoGestion<FichaEmpleado>.Invalido(errores);

        var datos = Normalizar(entrada.Datos);
        if (Permiso(await RolDeAsync(idQuienCrea, ct), null, datos.Rol!) is { } sinPermiso)
            return sinPermiso;
        if (await DuplicadoAsync(datos, idPropio: null, ct) is { } duplicado)
            return duplicado;
        var empleado = new Empleado
        {
            Rut = datos.Rut!, Nombre = datos.Nombre!, Apellido = datos.Apellido!, Telefono = datos.Telefono!, Email = datos.Email!,
            Rol = datos.Rol!, PasswordHash = auth.HashPassword(entrada.Password!)
        };
        db.Empleados.Add(empleado);
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        return new ResultadoGestion<FichaEmpleado>.Correcto((await ObtenerAsync(empleado.IdEmpleado, CancellationToken.None))!);
    }

    // Cambiar el rol cierra sus sesiones: el nuevo rol rige desde su proximo ingreso. Revision de seguridad:
    // cambiar el correo de ingreso o el rol exige la contraseña de quien lo hace (con el correo se recupera la
    // cuenta, asi que cambiarlo equivale a tomarla). Si cambia el correo, ademas se cierran sus sesiones, se
    // anulan sus codigos de recuperacion pendientes y el correo anterior recibe el aviso, en la misma transaccion.
    public async Task<ResultadoGestion<FichaEmpleado>> EditarAsync(int idQuienCambia, int id, EntradaEmpleado entrada, byte[]? version,
        string? passwordActual, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaEmpleado>.SinVersion();
        var errores = ValidacionMantenedores.Empleado(entrada, RolesValidos);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaEmpleado>.Invalido(errores);
        var datos = Normalizar(entrada);

        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        await BloqueoDeAplicacion.TomarAsync(db, BloqueoDuenos, BloqueoDeAplicacion.Espera(configuracion), ct);
        var empleado = await db.Empleados.FirstOrDefaultAsync(e => e.IdEmpleado == id, ct);
        if (empleado is null)
            return new ResultadoGestion<FichaEmpleado>.NoEncontrado();
        if (!Versiones.Iguales(version, empleado.RowVersion))
            return new ResultadoGestion<FichaEmpleado>.VersionObsoleta();
        if (await ReglaAsync(idQuienCambia, empleado, datos.Rol!, empleado.Activo, ct) is { } regla)
            return regla;
        if (await DuplicadoAsync(datos, id, ct) is { } duplicado)
            return duplicado;

        var cambiaRol = empleado.Rol != datos.Rol;
        var correoAnterior = empleado.Email;
        var cambiaCorreo = !string.Equals(correoAnterior, datos.Email, StringComparison.OrdinalIgnoreCase);
        if ((cambiaRol || cambiaCorreo) && !await reautenticacion.ConfirmarAsync(idQuienCambia, passwordActual, ct))
            return new ResultadoGestion<FichaEmpleado>.ReautenticacionFallida();
        empleado.Rut = datos.Rut!;
        empleado.Nombre = datos.Nombre!;
        empleado.Apellido = datos.Apellido!;
        empleado.Telefono = datos.Telefono!;
        empleado.Email = datos.Email!;
        empleado.Rol = datos.Rol!;
        db.Entry(empleado).Property(e => e.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        if (cambiaRol || cambiaCorreo)
            await sesiones.RevocarTodasAsync(TitularSesion.DeEmpleado(id), ct);
        if (cambiaCorreo)
        {
            await codigos.AnularPendientesAsync(TitularSesion.DeEmpleado(id), ct);
            // Fase 14C: su Google se vinculo con el correo anterior, que ya no es el suyo: se desvincula (la bitacora lo registra).
            db.IdentidadesExternas.RemoveRange(await db.IdentidadesExternas.Where(i => i.IdEmpleado == id).ToListAsync(ct));
            if (Reglas.EsCorreo(correoAnterior))
                await cola.EncolarAsync(CorreosDeCuenta.AvisoCambioCorreoPersonal(correoAnterior, empleado.Nombre,
                    CorreosDestinosAvisos.Enmascarar(empleado.Email), opcionesCorreo.Value.ContactoTaller), ct);
            await db.SaveChangesAsync(ct);
        }
        await transaccion.CommitAsync(CancellationToken.None);
        if (cambiaCorreo)
            cola.AvisarAlTrabajador();
        return new ResultadoGestion<FichaEmpleado>.Correcto((await ObtenerAsync(id, CancellationToken.None))!);
    }

    // Desactivar es un solo paso (una transaccion): activo = false, se borran su rostro y su descriptor, y se
    // cierran todas sus sesiones. Si algo falla, no cambia nada. Reactivar no le devuelve el rostro.
    public async Task<ResultadoGestion<FichaEmpleado>> CambiarActivoAsync(int idQuienCambia, int id, bool activo, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaEmpleado>.SinVersion();

        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        await BloqueoDeAplicacion.TomarAsync(db, BloqueoDuenos, BloqueoDeAplicacion.Espera(configuracion), ct);
        var empleado = await db.Empleados.FirstOrDefaultAsync(e => e.IdEmpleado == id, ct);
        if (empleado is null)
            return new ResultadoGestion<FichaEmpleado>.NoEncontrado();
        if (!Versiones.Iguales(version, empleado.RowVersion))
            return new ResultadoGestion<FichaEmpleado>.VersionObsoleta();
        if (await ReglaAsync(idQuienCambia, empleado, empleado.Rol, activo, ct) is { } regla)
            return regla;

        var seDesactiva = empleado.Activo && !activo;
        empleado.Activo = activo;
        db.Entry(empleado).Property(e => e.Activo).IsModified = true;
        db.Entry(empleado).Property(e => e.RowVersion).OriginalValue = version;
        if (await GuardarAsync(ct) is { } conflicto)
            return conflicto;
        if (seDesactiva)
        {
            // Fase 14C: su Google tambien se desvincula (un desactivado no entra, y al reactivarlo debe volver a vincularlo con su contraseña:
            // un Google que quiza ya no controla el taller no debe volver a abrir el panel solo). Queda en la bitacora.
            db.IdentidadesExternas.RemoveRange(await db.IdentidadesExternas.Where(i => i.IdEmpleado == id).ToListAsync(ct));
            await db.SaveChangesAsync(ct);
            var ahora = reloj.GetUtcNow();
            // Fase 10: tambien las tres muestras (DatosRostro.Borrado borra las cuatro columnas cifradas). Fase 11: queda
            // en la bitacora, en la misma transaccion (el interceptor no ve el ExecuteUpdate).
            var idRostro = await db.RostrosEmpleado.AsNoTracking().Where(r => r.IdEmpleado == id && r.FechaRevocacion == null)
                .Select(r => (int?)r.IdRostro).FirstOrDefaultAsync(ct);
            if (idRostro is int rostro && await db.RostrosEmpleado
                    .Where(r => r.IdRostro == rostro && r.FechaRevocacion == null)
                    .ExecuteUpdateAsync(DatosRostro.Borrado(ahora), ct) > 0)
                await auditoria.RegistrarAsync("rostro_empleado", rostro.ToString(System.Globalization.CultureInfo.InvariantCulture), Models.AccionesAuditoria.Modificar,
                    Datos.Auditoria.DetalleAuditoria.Libre(new Dictionary<string, object?>
                    {
                        ["campos"] = new[] { "descriptorCifrado", "descriptorFrente", "descriptorIzquierda", "descriptorDerecha", "tokenEquipoHash", "fechaRevocacion" },
                        ["motivo"] = "empleado desactivado"
                    }), ct);
            await sesiones.RevocarTodasAsync(TitularSesion.DeEmpleado(id), ct);
        }
        await transaccion.CommitAsync(CancellationToken.None);
        return new ResultadoGestion<FichaEmpleado>.Correcto((await ObtenerAsync(id, CancellationToken.None))!);
    }

    private static readonly string[] RolesValidos = Security.Roles.Empleados;

    private async Task<string> RolDeAsync(int idEmpleado, CancellationToken ct) =>
        await db.Empleados.AsNoTracking().Where(e => e.IdEmpleado == idEmpleado).Select(e => e.Rol).FirstOrDefaultAsync(ct) ?? "";

    private static ResultadoGestion<FichaEmpleado>? Permiso(string rolQuien, string? rolActual, string rolNuevo) =>
        ReglasPersonal.RevisarPermiso(rolQuien, rolActual, rolNuevo) switch
        {
            CodigosMantenedores.UnSoloDueno => new ResultadoGestion<FichaEmpleado>.Conflicto(CodigosMantenedores.UnSoloDueno, ReglasPersonal.MensajeUnSoloDueno),
            CodigosMantenedores.SoloDueno => new ResultadoGestion<FichaEmpleado>.Prohibido(CodigosMantenedores.SoloDueno, ReglasPersonal.MensajeSoloDueno),
            _ => null
        };

    private async Task<ResultadoGestion<FichaEmpleado>?> ReglaAsync(int idQuienCambia, Empleado empleado, string rolNuevo, bool activoNuevo, CancellationToken ct)
    {
        // Fase 20: cada uno edita sus propios datos (sin cambiarse el rol ni desactivarse: eso lo frena RevisarCambio).
        var propio = idQuienCambia == empleado.IdEmpleado && rolNuevo == empleado.Rol && activoNuevo == empleado.Activo;
        if (!propio && idQuienCambia != empleado.IdEmpleado && Permiso(await RolDeAsync(idQuienCambia, ct), empleado.Rol, rolNuevo) is { } sinPermiso)
            return sinPermiso;
        var duenos = await db.Empleados.CountAsync(e => e.Activo && e.Rol == Security.Roles.Dueno, ct);
        return ReglasPersonal.RevisarCambio(idQuienCambia, empleado.IdEmpleado, empleado.Rol, empleado.Activo, rolNuevo, activoNuevo, duenos, Security.Roles.Dueno) switch
        {
            CodigosMantenedores.Propio => new ResultadoGestion<FichaEmpleado>.Conflicto(CodigosMantenedores.Propio, ReglasPersonal.MensajePropio),
            CodigosMantenedores.UltimoDueno => new ResultadoGestion<FichaEmpleado>.Conflicto(CodigosMantenedores.UltimoDueno, ReglasPersonal.MensajeUltimoDueno),
            _ => null
        };
    }

    private static EntradaEmpleado Normalizar(EntradaEmpleado e)
    {
        Rut.TryNormalizar(e.Rut, out var rut);
        return new EntradaEmpleado(rut, e.Nombre!.Trim(), e.Apellido!.Trim(), ValidacionCuenta.NormalizarTelefono(e.Telefono),
            ValidacionMantenedores.NormalizarCorreo(e.Email), e.Rol);
    }

    private async Task<ResultadoGestion<FichaEmpleado>?> DuplicadoAsync(EntradaEmpleado datos, int? idPropio, CancellationToken ct)
    {
        if (await db.Empleados.AnyAsync(e => e.Email == datos.Email && e.IdEmpleado != idPropio, ct))
            return new ResultadoGestion<FichaEmpleado>.Conflicto(CodigosMantenedores.YaExiste, "Ya existe una persona del personal con ese correo.");
        // Fase 20: un trabajador nunca comparte el correo con un cliente (el ingreso y la recuperacion son uno solo). Solo se
        // revisa si el correo es nuevo o cambia: un dato antiguo ya compartido no bloquea editar el nombre o el telefono.
        var mismoCorreo = idPropio is not null && await db.Empleados.AnyAsync(e => e.IdEmpleado == idPropio && e.Email == datos.Email, ct);
        if (!mismoCorreo && await db.Clientes.AnyAsync(c => c.Email == datos.Email, ct))
            return new ResultadoGestion<FichaEmpleado>.Conflicto(CodigosMantenedores.YaExiste, "Ese correo es de un cliente. El personal usa otro correo.");
        if (await db.Empleados.AnyAsync(e => e.Rut == datos.Rut && e.IdEmpleado != idPropio, ct))
            return new ResultadoGestion<FichaEmpleado>.Conflicto(CodigosMantenedores.YaExiste, "Ya existe una persona del personal con ese RUT.");
        return null;
    }

    private async Task<ResultadoGestion<FichaEmpleado>?> GuardarAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoGestion<FichaEmpleado>.VersionObsoleta();
        }
        catch (DbUpdateException e) when (ErroresSql.EsDuplicado(e, IndiceRut, IndiceEmail))
        {
            return new ResultadoGestion<FichaEmpleado>.Conflicto(CodigosMantenedores.YaExiste, "Ya existe una persona del personal con ese RUT o correo.", DesdeLaBase: true);
        }
    }
}

// ── Reautenticacion para las acciones delicadas (dar de alta personal, dar acceso web a un cliente) ──

public sealed class ServicioReautenticacion(LetrerosHerreradbContext db, AuthService auth)
{
    // true si el empleado con sesion esta activo y su contraseña es correcta.
    public async Task<bool> ConfirmarAsync(int idEmpleado, string? password, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(password))
            return false;
        var hash = await db.Empleados.AsNoTracking().Where(e => e.IdEmpleado == idEmpleado && e.Activo).Select(e => e.PasswordHash).FirstOrDefaultAsync(ct);
        return hash is not null && auth.VerifyPassword(password, hash);
    }
}
