using LetrerosHerreraSYNCTIMEapi.Infraestructura.Imagenes;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Negocio.Local;
using LetrerosHerreraSYNCTIMEapi.Negocio.Portada;
using Microsoft.EntityFrameworkCore;

namespace LetrerosHerreraSYNCTIMEapi.Services;

// ── Fase 20 (Fase 3 del prompt): «Sobre nosotros», la trayectoria de Miguel Herrera y los testimonios ──
// Lo público entrega solo textos e imágenes, nunca precios. Lo de gestión lleva la versión (If-Match), como los demás mantenedores.

public sealed record TarjetaPublica(int Orden, string Etiqueta, string Titulo, string Texto, string Encuadre, ImagenVitrina? Imagen);
public sealed record HitoPublico(int Anio, string Titulo, string Frase, ImagenVitrina? Imagen);
public sealed record TrayectoriaPublica(string Formacion, int AnioInicioOficio, IReadOnlyList<HitoPublico> Hitos);
public sealed record NosotrosPublico(IReadOnlyList<TarjetaPublica> Tarjetas, TrayectoriaPublica? Trayectoria);
// Fase 20 (Fase 10): las reseñas de Google para la portada, con la nota promedio y el total (null si el taller no los escribió).
public sealed record ResenaPublica(int IdTestimonio, string Autor, DateOnly Fecha, string? Texto, int Estrellas);
public sealed record ResenasPublicas(decimal? NotaPromedio, int? TotalResenas, IReadOnlyList<ResenaPublica> Resenas);

public sealed record FichaTarjeta(int IdTarjeta, int Orden, string Etiqueta, string Titulo, string Texto, string Encuadre, int? IdImagen,
    ImagenVitrina? Imagen, byte[] RowVersion) : IConVersion;
public sealed record FichaTrayectoria(string? Formacion, int? AnioInicioOficio, bool Completa, byte[] RowVersion) : IConVersion;
public sealed record FichaHito(int IdHito, int Anio, string Titulo, string Frase, int? IdImagen, ImagenVitrina? Imagen, byte[] RowVersion) : IConVersion;
public sealed record FichaTestimonio(int IdTestimonio, string Autor, DateOnly Fecha, string? Texto, int Estrellas, bool Publicado,
    DateTimeOffset FechaRegistro, byte[] RowVersion) : IConVersion;
public sealed record FichaResumenGoogle(decimal? NotaPromedio, int? TotalResenas, byte[] RowVersion) : IConVersion;

// Una imagen deja de servir cuando nada la usa: ni la vitrina, ni una categoría, ni una tarjeta, ni un hito. Las de ejemplo de la
// semilla nunca se borran.
internal static class UsoImagenes
{
    public static ImagenVitrina? Vista(Imagen? i) =>
        i is null
            ? null
            : new ImagenVitrina(
                ServicioImagenes.RutaBase + "/" + AlmacenImagenes.NombreGrande(i.Clave),
                ServicioImagenes.RutaBase + "/" + AlmacenImagenes.NombreMiniatura(i.Clave),
                i.Ancho, i.Alto, i.EsEjemplo);

    public const string MensajeImagenInexistente = "La imagen indicada no existe. Vuelve a subirla.";
    public const string MensajeImagenConLogo = "Esa imagen muestra el logo de un cliente sin autorización registrada: no se puede publicar en la portada.";

    // Una imagen para la portada (tarjeta, hito o categoría) tiene que existir y no ser la de una publicación de la vitrina con un logo
    // de cliente sin autorizar (RNFO17): la vitrina no la muestra, la portada tampoco. Devuelve el error, o null si sirve.
    public static async Task<string?> ErrorImagenAsync(LetrerosHerreradbContext db, int? idImagen, CancellationToken ct)
    {
        if (idImagen is not int id)
            return null;
        if (!await db.Imagenes.AnyAsync(i => i.IdImagen == id, ct))
            return MensajeImagenInexistente;
        return await db.Catalogos.AnyAsync(c => c.IdImagen == id && c.IncluyeLogoCliente && c.FechaAutorizacionLogo == null, ct)
            ? MensajeImagenConLogo
            : null;
    }

    public static async Task<bool> EnUsoAsync(LetrerosHerreradbContext db, int idImagen, CancellationToken ct) =>
        await db.Catalogos.AnyAsync(c => c.IdImagen == idImagen, ct)
        || await db.Categorias.AnyAsync(c => c.IdImagen == idImagen, ct)
        || await db.TarjetasNosotros.AnyAsync(t => t.IdImagen == idImagen, ct)
        || await db.HitosTrayectoria.AnyAsync(h => h.IdImagen == idImagen, ct);

    // Después de guardar un cambio que soltó una imagen: si ya nada la usa, se borra el registro y sus archivos. Un fallo aquí no
    // deshace el cambio ya guardado (la imagen queda huérfana, sin verse en ninguna parte).
    public static async Task RetirarSiSinUsoAsync(LetrerosHerreradbContext db, AlmacenImagenes almacen, int? idImagen, ILogger logger)
    {
        if (idImagen is not int id)
            return;
        try
        {
            if (await EnUsoAsync(db, id, CancellationToken.None))
                return;
            var imagen = await db.Imagenes.FirstOrDefaultAsync(i => i.IdImagen == id && !i.EsEjemplo);
            if (imagen is null)
                return;
            db.Imagenes.Remove(imagen);
            await db.SaveChangesAsync();
            await almacen.BorrarAsync(imagen.Clave);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogWarning(e, "No se pudo retirar la imagen {IdImagen}, que quedó sin uso.", id);
        }
    }
}

public sealed class ServicioNosotros(LetrerosHerreradbContext db, TimeProvider reloj, AlmacenImagenes almacen, ILogger<ServicioNosotros> logger)
{
    public const string MensajeVersionObsoleta = "Otra persona modificó este contenido mientras lo veías. Vuelve a cargarlo para ver los cambios.";
    private const int EsperaBloqueoMs = 5_000;

    private int AnioActual => HoraChile.Convertir(reloj.GetUtcNow()).Year;

    // ── Público ──

    public async Task<NosotrosPublico> PublicoAsync(CancellationToken ct)
    {
        var tarjetas = await db.TarjetasNosotros.AsNoTracking().Include(t => t.Imagen).OrderBy(t => t.Orden).ToListAsync(ct);
        var trayectoria = await db.Trayectoria.AsNoTracking().FirstOrDefaultAsync(ct);
        var hitos = await db.HitosTrayectoria.AsNoTracking().Include(h => h.Imagen)
            .OrderBy(h => h.Anio).ThenBy(h => h.IdHito).Take(ReglasNosotros.MaximoHitos).ToListAsync(ct);

        TrayectoriaPublica? publica = null;
        if (trayectoria is not null && ReglasNosotros.TrayectoriaCompleta(trayectoria.Formacion, trayectoria.AnioInicioOficio, hitos.Count))
            publica = new TrayectoriaPublica(trayectoria.Formacion!.Trim(), trayectoria.AnioInicioOficio!.Value,
                hitos.Select(h => new HitoPublico(h.Anio, h.Titulo, h.Frase, UsoImagenes.Vista(h.Imagen))).ToList());

        return new NosotrosPublico(
            tarjetas.Select(t => new TarjetaPublica(t.Orden, t.Etiqueta, t.Titulo, t.Texto, t.Encuadre, UsoImagenes.Vista(t.Imagen))).ToList(),
            publica);
    }

    // ── Tarjetas ──

    public async Task<IReadOnlyList<FichaTarjeta>> TarjetasAsync(CancellationToken ct) =>
        (await db.TarjetasNosotros.AsNoTracking().Include(t => t.Imagen).OrderBy(t => t.Orden).ToListAsync(ct)).Select(Ficha).ToList();

    public async Task<FichaTarjeta?> TarjetaAsync(int orden, CancellationToken ct) =>
        await db.TarjetasNosotros.AsNoTracking().Include(t => t.Imagen).FirstOrDefaultAsync(t => t.Orden == orden, ct) is { } t ? Ficha(t) : null;

    public async Task<ResultadoGestion<FichaTarjeta>> EditarTarjetaAsync(int orden, EntradaTarjetaNosotros entrada, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaTarjeta>.SinVersion();
        var errores = ReglasNosotros.Tarjeta(entrada);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaTarjeta>.Invalido(errores);
        var tarjeta = await db.TarjetasNosotros.FirstOrDefaultAsync(t => t.Orden == orden, ct);
        if (tarjeta is null)
            return new ResultadoGestion<FichaTarjeta>.NoEncontrado();
        if (!Versiones.Iguales(version, tarjeta.RowVersion))
            return new ResultadoGestion<FichaTarjeta>.VersionObsoleta();
        if (await UsoImagenes.ErrorImagenAsync(db, entrada.IdImagen, ct) is { } errorImagen)
            return ImagenInvalida<FichaTarjeta>(errorImagen);

        var anterior = tarjeta.IdImagen;
        tarjeta.Etiqueta = entrada.Etiqueta!.Trim();
        tarjeta.Titulo = entrada.Titulo!.Trim();
        tarjeta.Texto = entrada.Texto!.Trim();
        tarjeta.IdImagen = entrada.IdImagen;
        tarjeta.Encuadre = entrada.Encuadre ?? EncuadresImagen.Centro;
        db.Entry(tarjeta).Property(t => t.RowVersion).OriginalValue = version;
        if (await GuardarAsync<FichaTarjeta>(ct) is { } fallo)
            return fallo;
        if (anterior != tarjeta.IdImagen)
            await UsoImagenes.RetirarSiSinUsoAsync(db, almacen, anterior, logger);
        return new ResultadoGestion<FichaTarjeta>.Correcto((await TarjetaAsync(orden, CancellationToken.None))!);
    }

    // ── Trayectoria ──

    public async Task<FichaTrayectoria> TrayectoriaAsync(CancellationToken ct)
    {
        var t = await db.Trayectoria.AsNoTracking().FirstAsync(ct);
        var hitos = await db.HitosTrayectoria.CountAsync(ct);
        return new FichaTrayectoria(t.Formacion, t.AnioInicioOficio, ReglasNosotros.TrayectoriaCompleta(t.Formacion, t.AnioInicioOficio, hitos), t.RowVersion);
    }

    public async Task<ResultadoGestion<FichaTrayectoria>> EditarTrayectoriaAsync(EntradaTrayectoria entrada, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaTrayectoria>.SinVersion();
        var errores = ReglasNosotros.Trayectoria(entrada, AnioActual);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaTrayectoria>.Invalido(errores);
        var trayectoria = await db.Trayectoria.FirstAsync(ct);
        if (!Versiones.Iguales(version, trayectoria.RowVersion))
            return new ResultadoGestion<FichaTrayectoria>.VersionObsoleta();
        trayectoria.Formacion = string.IsNullOrWhiteSpace(entrada.Formacion) ? null : entrada.Formacion.Trim();
        trayectoria.AnioInicioOficio = (short?)entrada.AnioInicioOficio;
        db.Entry(trayectoria).Property(t => t.RowVersion).OriginalValue = version;
        if (await GuardarAsync<FichaTrayectoria>(ct) is { } fallo)
            return fallo;
        return new ResultadoGestion<FichaTrayectoria>.Correcto(await TrayectoriaAsync(CancellationToken.None));
    }

    // ── Hitos (ordenados por año; hasta cinco) ──

    public async Task<IReadOnlyList<FichaHito>> HitosAsync(CancellationToken ct) =>
        (await db.HitosTrayectoria.AsNoTracking().Include(h => h.Imagen).OrderBy(h => h.Anio).ThenBy(h => h.IdHito).ToListAsync(ct)).Select(Ficha).ToList();

    public async Task<FichaHito?> HitoAsync(int id, CancellationToken ct) =>
        await db.HitosTrayectoria.AsNoTracking().Include(h => h.Imagen).FirstOrDefaultAsync(h => h.IdHito == id, ct) is { } h ? Ficha(h) : null;

    public async Task<ResultadoGestion<FichaHito>> CrearHitoAsync(EntradaHito entrada, CancellationToken ct)
    {
        var errores = ReglasNosotros.Hito(entrada, AnioActual);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaHito>.Invalido(errores);
        if (await UsoImagenes.ErrorImagenAsync(db, entrada.IdImagen, ct) is { } errorImagen)
            return ImagenInvalida<FichaHito>(errorImagen);

        // Contar y agregar en fila: dos altas a la vez no dejan más de cinco hitos.
        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        await BloqueoDeAplicacion.TomarAsync(db, "hitos_trayectoria", EsperaBloqueoMs, ct);
        if (await db.HitosTrayectoria.CountAsync(ct) >= ReglasNosotros.MaximoHitos)
            return new ResultadoGestion<FichaHito>.Conflicto("maximo_hitos",
                $"La trayectoria admite hasta {ReglasNosotros.MaximoHitos} hitos. Elimina uno antes de agregar otro.");

        var hito = new HitoTrayectoria { Anio = (short)entrada.Anio!.Value, Titulo = entrada.Titulo!.Trim(), Frase = entrada.Frase!.Trim(), IdImagen = entrada.IdImagen };
        db.HitosTrayectoria.Add(hito);
        if (await GuardarAsync<FichaHito>(ct) is { } fallo)
            return fallo;
        await transaccion.CommitAsync(ct);
        return new ResultadoGestion<FichaHito>.Correcto((await HitoAsync(hito.IdHito, CancellationToken.None))!);
    }

    public async Task<ResultadoGestion<FichaHito>> EditarHitoAsync(int id, EntradaHito entrada, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaHito>.SinVersion();
        var errores = ReglasNosotros.Hito(entrada, AnioActual);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaHito>.Invalido(errores);
        var hito = await db.HitosTrayectoria.FirstOrDefaultAsync(h => h.IdHito == id, ct);
        if (hito is null)
            return new ResultadoGestion<FichaHito>.NoEncontrado();
        if (!Versiones.Iguales(version, hito.RowVersion))
            return new ResultadoGestion<FichaHito>.VersionObsoleta();
        if (await UsoImagenes.ErrorImagenAsync(db, entrada.IdImagen, ct) is { } errorImagen)
            return ImagenInvalida<FichaHito>(errorImagen);

        var anterior = hito.IdImagen;
        hito.Anio = (short)entrada.Anio!.Value;
        hito.Titulo = entrada.Titulo!.Trim();
        hito.Frase = entrada.Frase!.Trim();
        hito.IdImagen = entrada.IdImagen;
        db.Entry(hito).Property(h => h.RowVersion).OriginalValue = version;
        if (await GuardarAsync<FichaHito>(ct) is { } fallo)
            return fallo;
        if (anterior != hito.IdImagen)
            await UsoImagenes.RetirarSiSinUsoAsync(db, almacen, anterior, logger);
        return new ResultadoGestion<FichaHito>.Correcto((await HitoAsync(id, CancellationToken.None))!);
    }

    public async Task<ResultadoGestion<bool>> EliminarHitoAsync(int id, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<bool>.SinVersion();
        var hito = await db.HitosTrayectoria.FirstOrDefaultAsync(h => h.IdHito == id, ct);
        if (hito is null)
            return new ResultadoGestion<bool>.NoEncontrado();
        if (!Versiones.Iguales(version, hito.RowVersion))
            return new ResultadoGestion<bool>.VersionObsoleta();
        db.Entry(hito).Property(h => h.RowVersion).OriginalValue = version;
        db.HitosTrayectoria.Remove(hito);
        if (await GuardarAsync<bool>(ct) is { } fallo)
            return fallo;
        await UsoImagenes.RetirarSiSinUsoAsync(db, almacen, hito.IdImagen, logger);
        return new ResultadoGestion<bool>.Correcto(true);
    }

    private static FichaTarjeta Ficha(TarjetaNosotros t) =>
        new(t.IdTarjeta, t.Orden, t.Etiqueta, t.Titulo, t.Texto, t.Encuadre, t.IdImagen, UsoImagenes.Vista(t.Imagen), t.RowVersion);

    private static FichaHito Ficha(HitoTrayectoria h) =>
        new(h.IdHito, h.Anio, h.Titulo, h.Frase, h.IdImagen, UsoImagenes.Vista(h.Imagen), h.RowVersion);

    private static ResultadoGestion<T> ImagenInvalida<T>(string mensaje) =>
        new ResultadoGestion<T>.Invalido(new Dictionary<string, string[]> { ["idImagen"] = [mensaje] }, mensaje);

    private async Task<ResultadoGestion<T>?> GuardarAsync<T>(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoGestion<T>.VersionObsoleta();
        }
    }
}

// Fase 20 (Fase 10, Portada): las reseñas de Google que el dueño o un administrador copian a mano. Sin Google Cloud ($0).
public sealed class ServicioTestimonios(LetrerosHerreradbContext db, TimeProvider reloj)
{
    public const string MensajeVersionObsoleta = "Otra persona modificó esta reseña mientras la veías. Vuelve a cargarla para ver los cambios.";
    public const string MensajeResumenObsoleto = "Otra persona cambió la nota de Google mientras la veías. Vuelve a cargarla.";

    // Las publicadas, de la más reciente a la más antigua, hasta seis, con el resumen de Google.
    public async Task<ResenasPublicas> PublicasAsync(CancellationToken ct)
    {
        var resumen = await db.ResumenResenasGoogle.AsNoTracking().FirstOrDefaultAsync(r => r.IdResumen == ResumenResenasGoogle.IdUnico, ct);
        var resenas = await db.Testimonios.AsNoTracking().Where(t => t.Publicado)
            .OrderByDescending(t => t.Fecha).ThenByDescending(t => t.IdTestimonio)
            .Take(ReglasNosotros.MaximoTestimoniosPublicos)
            .Select(t => new ResenaPublica(t.IdTestimonio, t.Autor, t.Fecha, t.Texto, t.Estrellas))
            .ToListAsync(ct);
        return new ResenasPublicas(resumen?.NotaPromedio, resumen?.TotalResenas, resenas);
    }

    public async Task<List<FichaTestimonio>> ListarAsync(CancellationToken ct) =>
        (await db.Testimonios.AsNoTracking().OrderByDescending(t => t.Fecha).ThenByDescending(t => t.IdTestimonio).ToListAsync(ct)).Select(Ficha).ToList();

    public async Task<FichaTestimonio?> ObtenerAsync(int id, CancellationToken ct) =>
        await db.Testimonios.AsNoTracking().FirstOrDefaultAsync(t => t.IdTestimonio == id, ct) is { } t ? Ficha(t) : null;

    private static FichaTestimonio Ficha(Testimonio t) =>
        new(t.IdTestimonio, t.Autor, t.Fecha, t.Texto, t.Estrellas, t.Publicado, t.FechaRegistro, t.RowVersion);

    private DateOnly Hoy() => DateOnly.FromDateTime(Negocio.Local.HoraChile.Convertir(reloj.GetUtcNow()));

    public async Task<ResultadoGestion<FichaTestimonio>> CrearAsync(EntradaResenaGoogle entrada, CancellationToken ct)
    {
        var errores = ReglasNosotros.ResenaGoogle(entrada, Hoy());
        if (errores.Count > 0)
            return new ResultadoGestion<FichaTestimonio>.Invalido(errores);
        var testimonio = new Testimonio();
        Aplicar(testimonio, entrada);
        db.Testimonios.Add(testimonio);
        await db.SaveChangesAsync(ct);
        return new ResultadoGestion<FichaTestimonio>.Correcto((await ObtenerAsync(testimonio.IdTestimonio, CancellationToken.None))!);
    }

    public async Task<ResultadoGestion<FichaTestimonio>> EditarAsync(int id, EntradaResenaGoogle entrada, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaTestimonio>.SinVersion();
        var errores = ReglasNosotros.ResenaGoogle(entrada, Hoy());
        if (errores.Count > 0)
            return new ResultadoGestion<FichaTestimonio>.Invalido(errores);
        var testimonio = await db.Testimonios.FirstOrDefaultAsync(t => t.IdTestimonio == id, ct);
        if (testimonio is null)
            return new ResultadoGestion<FichaTestimonio>.NoEncontrado();
        if (!Versiones.Iguales(version, testimonio.RowVersion))
            return new ResultadoGestion<FichaTestimonio>.VersionObsoleta();
        Aplicar(testimonio, entrada);
        db.Entry(testimonio).Property(t => t.RowVersion).OriginalValue = version;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoGestion<FichaTestimonio>.VersionObsoleta();
        }
        return new ResultadoGestion<FichaTestimonio>.Correcto((await ObtenerAsync(id, CancellationToken.None))!);
    }

    public async Task<ResultadoGestion<bool>> EliminarAsync(int id, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<bool>.SinVersion();
        var testimonio = await db.Testimonios.FirstOrDefaultAsync(t => t.IdTestimonio == id, ct);
        if (testimonio is null)
            return new ResultadoGestion<bool>.NoEncontrado();
        if (!Versiones.Iguales(version, testimonio.RowVersion))
            return new ResultadoGestion<bool>.VersionObsoleta();
        db.Entry(testimonio).Property(t => t.RowVersion).OriginalValue = version;
        db.Testimonios.Remove(testimonio);
        return await BorradoMantenedor.GuardarAsync(db, "Esta reseña tiene registros asociados.", ct);
    }

    // El resumen es una sola fila; si falta (una base sin la migración de datos), se crea al leerlo.
    public async Task<FichaResumenGoogle> ResumenAsync(CancellationToken ct)
    {
        var resumen = await db.ResumenResenasGoogle.AsNoTracking().FirstOrDefaultAsync(r => r.IdResumen == ResumenResenasGoogle.IdUnico, ct);
        if (resumen is null)
        {
            try
            {
                db.ResumenResenasGoogle.Add(resumen = new ResumenResenasGoogle());
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                db.ChangeTracker.Clear();
                resumen = await db.ResumenResenasGoogle.AsNoTracking().FirstAsync(r => r.IdResumen == ResumenResenasGoogle.IdUnico, ct);
            }
        }
        return new FichaResumenGoogle(resumen.NotaPromedio, resumen.TotalResenas, resumen.RowVersion);
    }

    public async Task<ResultadoGestion<FichaResumenGoogle>> GuardarResumenAsync(EntradaResumenGoogle entrada, byte[]? version, CancellationToken ct)
    {
        if (version is not { Length: > 0 })
            return new ResultadoGestion<FichaResumenGoogle>.SinVersion();
        var errores = ReglasNosotros.ResumenGoogle(entrada);
        if (errores.Count > 0)
            return new ResultadoGestion<FichaResumenGoogle>.Invalido(errores);
        await ResumenAsync(ct);
        var resumen = await db.ResumenResenasGoogle.FirstAsync(r => r.IdResumen == ResumenResenasGoogle.IdUnico, ct);
        if (!Versiones.Iguales(version, resumen.RowVersion))
            return new ResultadoGestion<FichaResumenGoogle>.VersionObsoleta();
        resumen.NotaPromedio = entrada.NotaPromedio;
        resumen.TotalResenas = entrada.TotalResenas;
        db.Entry(resumen).Property(r => r.RowVersion).OriginalValue = version;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new ResultadoGestion<FichaResumenGoogle>.VersionObsoleta();
        }
        return new ResultadoGestion<FichaResumenGoogle>.Correcto(new FichaResumenGoogle(resumen.NotaPromedio, resumen.TotalResenas, resumen.RowVersion));
    }

    private static void Aplicar(Testimonio t, EntradaResenaGoogle e)
    {
        t.Autor = e.Autor!.Trim();
        t.Fecha = e.Fecha!.Value;
        t.Texto = string.IsNullOrWhiteSpace(e.Texto) ? null : e.Texto.Trim();
        t.Estrellas = (byte)e.Estrellas!.Value;
        t.Publicado = e.Publicado == true;
    }
}
