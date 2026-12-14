using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using LetrerosHerreraSYNCTIMEapi.Negocio.Portada;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 20 (Fase 3 del prompt): el contenido administrable de la portada. Lo público no lleva precios, la trayectoria se muestra
// completa o no se muestra, y los testimonios solo cuando están publicados.
[Collection(ApiCollection.Name)]
public sealed class Fase20PortadaTests(ApiFixture api)
{
    private static readonly string Hoy = DateTime.UtcNow.AddHours(-4).ToString("yyyy-MM-dd");

    private static string Version(JsonElement registro) => registro.GetProperty("rowVersion").GetString()!;

    private async Task<HttpClient> AdminAsync() => api.Cliente(await api.TokenAdminAsync());

    private static byte[] Png()
    {
        using var mapa = new SKBitmap(64, 48);
        using (var lienzo = new SKCanvas(mapa))
            lienzo.Clear(new SKColor(0xC2, 0x3F, 0x0C));
        using var imagen = SKImage.FromBitmap(mapa);
        return imagen.Encode(SKEncodedImageFormat.Png, 100).ToArray();
    }

    private static async Task<int> SubirImagenAsync(HttpClient admin)
    {
        var archivo = new ByteArrayContent(Png());
        archivo.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        var subida = await admin.PostAsync("/api/v1/imagenes", new MultipartFormDataContent { { archivo, "archivo", "foto.png" } })
            .EsperarAsync(HttpStatusCode.Created);
        return subida.GetProperty("idImagen").GetInt32();
    }

    // Deja la trayectoria y los hitos vacíos: las pruebas que los usan no dependen del orden en que corren.
    private async Task VaciarTrayectoriaAsync() =>
        await api.ConsultarAsync(async db =>
        {
            await db.HitosTrayectoria.ExecuteDeleteAsync();
            await db.Trayectoria.ExecuteUpdateAsync(s => s.SetProperty(t => t.Formacion, (string?)null).SetProperty(t => t.AnioInicioOficio, (short?)null));
            return true;
        });

    [Fact]
    public async Task SobreNosotros_EntregaLasTresTarjetasConLosTextosAprobados_YSinPrecios()
    {
        using var respuesta = await api.Cliente().GetAsync("/api/v1/portada/nosotros");
        var texto = await respuesta.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);

        var tarjetas = JsonDocument.Parse(texto).RootElement.GetProperty("tarjetas");
        Assert.Equal(3, tarjetas.GetArrayLength());
        Assert.Equal(["Misión", "Nuestra Historia", "Visión"], tarjetas.EnumerateArray().Select(t => t.GetProperty("titulo").GetString()));
        Assert.StartsWith("Detrás de Letreros Herrera está Miguel Herrera", tarjetas[1].GetProperty("texto").GetString());
        Assert.DoesNotContain("precio", texto, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("rowVersion", texto, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Administrar_EsSoloDeGestion()
    {
        await api.Cliente().GetAsync("/api/v1/nosotros/tarjetas").EsperarAsync(HttpStatusCode.Unauthorized);
        await api.Cliente().GetAsync("/api/v1/testimonios").EsperarAsync(HttpStatusCode.Unauthorized);
        await api.Cliente().PostAsJsonAsync("/api/v1/nosotros/hitos", new { anio = 2000, titulo = "x", frase = "y" }).EsperarAsync(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task UnaTarjeta_SeEditaConSuFotoYEncuadre_YLaFotoAnteriorSeRetira()
    {
        var admin = await AdminAsync();
        var tarjeta = await admin.GetAsync("/api/v1/nosotros/tarjetas/2").EsperarAsync(HttpStatusCode.OK);
        var etiqueta = tarjeta.GetProperty("etiqueta").GetString();
        var titulo = tarjeta.GetProperty("titulo").GetString();
        var texto = tarjeta.GetProperty("texto").GetString();

        var primera = await SubirImagenAsync(admin);
        var conFoto = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/nosotros/tarjetas/2", Version(tarjeta),
            new { etiqueta, titulo, texto, idImagen = primera, encuadre = "arriba" })).EsperarAsync(HttpStatusCode.OK);
        Assert.Equal("arriba", conFoto.GetProperty("encuadre").GetString());

        var segunda = await SubirImagenAsync(admin);
        var cambiada = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/nosotros/tarjetas/2", Version(conFoto),
            new { etiqueta, titulo, texto, idImagen = segunda, encuadre = "centro" })).EsperarAsync(HttpStatusCode.OK);

        Assert.False(await api.ConsultarAsync(db => db.Imagenes.AnyAsync(i => i.IdImagen == primera)));
        var publica = await api.Cliente().GetAsync("/api/v1/portada/nosotros").EsperarAsync(HttpStatusCode.OK);
        Assert.EndsWith("-grande.webp", publica.GetProperty("tarjetas")[1].GetProperty("imagen").GetProperty("urlGrande").GetString());

        // Vuelve como estaba, sin foto, para no cambiar lo que ven las demás pruebas.
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/nosotros/tarjetas/2", Version(cambiada),
            new { etiqueta, titulo, texto, idImagen = (int?)null })).EsperarAsync(HttpStatusCode.OK);
    }

    [Fact]
    public async Task UnaTarjeta_SinTitulo_OConEncuadreDesconocido_SeRechaza()
    {
        var admin = await AdminAsync();
        var tarjeta = await admin.GetAsync("/api/v1/nosotros/tarjetas/1").EsperarAsync(HttpStatusCode.OK);
        var respuesta = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/nosotros/tarjetas/1", Version(tarjeta),
            new { etiqueta = "01", titulo = " ", texto = "x", encuadre = "izquierda" })).EsperarAsync(HttpStatusCode.BadRequest);
        var errores = respuesta.GetProperty("errores");
        Assert.True(errores.TryGetProperty("titulo", out _));
        Assert.True(errores.TryGetProperty("encuadre", out _));
    }

    [Fact]
    public async Task LaTrayectoria_SeMuestraSoloCompleta_OrdenadaPorAño_YValidaLosAños()
    {
        await VaciarTrayectoriaAsync();
        var admin = await AdminAsync();
        var anioActual = DateTime.UtcNow.Year;

        var vacia = await api.Cliente().GetAsync("/api/v1/portada/nosotros").EsperarAsync(HttpStatusCode.OK);
        Assert.Equal(JsonValueKind.Null, vacia.GetProperty("trayectoria").ValueKind);

        var trayectoria = await admin.GetAsync("/api/v1/nosotros/trayectoria").EsperarAsync(HttpStatusCode.OK);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/nosotros/trayectoria", Version(trayectoria),
            new { formacion = "Aprendió el oficio en un taller de la zona.", anioInicioOficio = 1949 })).EsperarAsync(HttpStatusCode.BadRequest);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/nosotros/trayectoria", Version(trayectoria),
            new { formacion = "x", anioInicioOficio = anioActual + 1 })).EsperarAsync(HttpStatusCode.BadRequest);
        var guardada = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/nosotros/trayectoria", Version(trayectoria),
            new { formacion = "Aprendió el oficio en un taller de la zona.", anioInicioOficio = 1995 })).EsperarAsync(HttpStatusCode.OK);
        Assert.False(guardada.GetProperty("completa").GetBoolean());

        // Sin hitos sigue oculta: el bloque se muestra completo o no se muestra.
        var sinHitos = await api.Cliente().GetAsync("/api/v1/portada/nosotros").EsperarAsync(HttpStatusCode.OK);
        Assert.Equal(JsonValueKind.Null, sinHitos.GetProperty("trayectoria").ValueKind);

        await admin.PostAsJsonAsync("/api/v1/nosotros/hitos", new { anio = 1949, titulo = "Primer letrero", frase = "x" }).EsperarAsync(HttpStatusCode.BadRequest);
        await admin.PostAsJsonAsync("/api/v1/nosotros/hitos", new { anio = 2010, titulo = "Segundo", frase = "Una frase." }).EsperarAsync(HttpStatusCode.Created);
        await admin.PostAsJsonAsync("/api/v1/nosotros/hitos", new { anio = 1998, titulo = "Primero", frase = "Otra frase." }).EsperarAsync(HttpStatusCode.Created);

        using var respuesta = await api.Cliente().GetAsync("/api/v1/portada/nosotros");
        var texto = await respuesta.Content.ReadAsStringAsync();
        var publica = JsonDocument.Parse(texto).RootElement.GetProperty("trayectoria");
        Assert.Equal(1995, publica.GetProperty("anioInicioOficio").GetInt32());
        Assert.Equal([1998, 2010], publica.GetProperty("hitos").EnumerateArray().Select(h => h.GetProperty("anio").GetInt32()));
        Assert.DoesNotContain("precio", texto, StringComparison.OrdinalIgnoreCase);

        await VaciarTrayectoriaAsync();
    }

    [Fact]
    public async Task LosHitos_SonHastaCinco_YSeEditanYEliminan()
    {
        await VaciarTrayectoriaAsync();
        var admin = await AdminAsync();
        JsonElement ultimo = default;
        for (var i = 0; i < ReglasNosotros.MaximoHitos; i++)
            ultimo = await admin.PostAsJsonAsync("/api/v1/nosotros/hitos", new { anio = 2000 + i, titulo = $"Hito {i}", frase = "Una frase." })
                .EsperarAsync(HttpStatusCode.Created);

        var sexto = await admin.PostAsJsonAsync("/api/v1/nosotros/hitos", new { anio = 2020, titulo = "Sexto", frase = "x" }).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("maximo_hitos", sexto.GetProperty("codigo").GetString());

        var id = ultimo.GetProperty("idHito").GetInt32();
        var editado = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, $"/api/v1/nosotros/hitos/{id}", Version(ultimo),
            new { anio = 2015, titulo = "Editado", frase = "Otra frase." })).EsperarAsync(HttpStatusCode.OK);
        Assert.Equal("Editado", editado.GetProperty("titulo").GetString());
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/nosotros/hitos/{id}", Version(editado))).EsperarAsync(HttpStatusCode.NoContent);
        Assert.Equal(ReglasNosotros.MaximoHitos - 1, await api.ConsultarAsync(db => db.HitosTrayectoria.CountAsync()));

        await VaciarTrayectoriaAsync();
    }

    [Fact]
    public async Task LosTestimonios_SeVenSoloPublicados()
    {
        var admin = await AdminAsync();
        var autor = $"Cliente {api.Siguiente()}";
        var borrador = await admin.PostAsJsonAsync("/api/v1/testimonios",
            new { autor, fecha = Hoy, texto = "Quedó tal como lo pedimos.", estrellas = 5, publicado = false }).EsperarAsync(HttpStatusCode.Created);

        // Fase 20 (Fase 10): la portada entrega las reseñas de Google en /portada/resenas.
        var antes = await api.Cliente().GetAsync("/api/v1/portada/resenas").EsperarAsync(HttpStatusCode.OK);
        Assert.DoesNotContain(antes.GetProperty("resenas").EnumerateArray(), t => t.GetProperty("autor").GetString() == autor);

        await admin.PostAsJsonAsync("/api/v1/testimonios", new { autor = " ", texto = "corto" }).EsperarAsync(HttpStatusCode.BadRequest);

        var id = borrador.GetProperty("idTestimonio").GetInt32();
        var publicado = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, $"/api/v1/testimonios/{id}", Version(borrador),
            new { autor, fecha = Hoy, texto = "Quedó tal como lo pedimos.", estrellas = 5, publicado = true })).EsperarAsync(HttpStatusCode.OK);

        var despues = await api.Cliente().GetAsync("/api/v1/portada/resenas").EsperarAsync(HttpStatusCode.OK);
        Assert.Contains(despues.GetProperty("resenas").EnumerateArray(), t => t.GetProperty("autor").GetString() == autor);

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/testimonios/{id}", Version(publicado))).EsperarAsync(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task UnaCategoria_LlevaSuImagen_YLaVitrinaYLosTiposPublicosNoEntreganPrecios()
    {
        var admin = await AdminAsync();
        var idImagen = await SubirImagenAsync(admin);
        var categoria = await admin.PostAsJsonAsync("/api/v1/categorias", new { nombre = $"SERVICIO {api.Siguiente()}", descripcion = "Para la portada.", idImagen })
            .EsperarAsync(HttpStatusCode.Created);
        var idCategoria = categoria.GetProperty("idCategoria").GetInt32();
        var producto = await admin.PostAsJsonAsync("/api/v1/productos", new { idCategoria, nombre = $"Tipo {api.Siguiente()}", precioBaseRef = 50000 })
            .EsperarAsync(HttpStatusCode.Created);
        var idProducto = producto.GetProperty("idProducto").GetInt32();
        await admin.PostAsJsonAsync("/api/v1/catalogo", new { idProducto, titulo = "Trabajo", descripcion = "x", precioReferencial = 85000 })
            .EsperarAsync(HttpStatusCode.Created);

        var publica = await api.Cliente().GetAsync($"/api/v1/categorias/{idCategoria}").EsperarAsync(HttpStatusCode.OK);
        Assert.EndsWith("-grande.webp", publica.GetProperty("imagen").GetProperty("urlGrande").GetString());

        foreach (var ruta in new[] { $"/api/v1/catalogo?categoria={idCategoria}", $"/api/v1/productos?categoria={idCategoria}", $"/api/v1/productos/{idProducto}" })
        {
            using var respuesta = await api.Cliente().GetAsync(ruta);
            var texto = await respuesta.Content.ReadAsStringAsync();
            Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
            Assert.DoesNotContain("precio", texto, StringComparison.OrdinalIgnoreCase);
        }

        // El personal de gestión sí ve el precio de referencia (es dato interno del panel).
        var gestion = await admin.GetAsync($"/api/v1/productos/{idProducto}").EsperarAsync(HttpStatusCode.OK);
        Assert.Equal(50000, gestion.GetProperty("precioBaseRef").GetDecimal());
    }

    [Fact]
    public async Task UnaReseña_SinDecirSiSePublica_SeRechaza_ParaNoDespublicarlaSinQuerer()
    {
        var admin = await AdminAsync();
        var sinCampo = await admin.PostAsJsonAsync("/api/v1/testimonios", new { autor = "Ana", fecha = Hoy, estrellas = 5, texto = "Quedó tal como lo pedimos." })
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(sinCampo.GetProperty("errores").TryGetProperty("publicado", out _));

        var creada = await admin.PostAsJsonAsync("/api/v1/testimonios", new { autor = "Ana", fecha = Hoy, estrellas = 5, texto = "Quedó tal como lo pedimos.", publicado = true })
            .EsperarAsync(HttpStatusCode.Created);
        var id = creada.GetProperty("idTestimonio").GetInt32();
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, $"/api/v1/testimonios/{id}", Version(creada),
            new { autor = "Ana", fecha = Hoy, estrellas = 5, texto = "Quedó tal como lo pedimos." })).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(await api.ConsultarAsync(db => db.Testimonios.Where(t => t.IdTestimonio == id).Select(t => t.Publicado).SingleAsync()));

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/testimonios/{id}", Version(creada))).EsperarAsync(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task ElPublico_NoPuedeOrdenarLosTiposPorPrecio()
    {
        var admin = await AdminAsync();
        var categoria = await admin.PostAsJsonAsync("/api/v1/categorias", new { nombre = $"ORDEN {api.Siguiente()}" }).EsperarAsync(HttpStatusCode.Created);
        var idCategoria = categoria.GetProperty("idCategoria").GetInt32();
        foreach (var (nombre, precio) in new[] { ("A barato", 10_000), ("B caro", 90_000), ("C medio", 50_000) })
            await admin.PostAsJsonAsync("/api/v1/productos", new { idCategoria, nombre = $"{nombre} {api.Siguiente()}", precioBaseRef = precio })
                .EsperarAsync(HttpStatusCode.Created);

        async Task<string[]> NombresAsync(HttpClient cliente, string orden) =>
            (await cliente.GetAsync($"/api/v1/productos?categoria={idCategoria}&orden={orden}").EsperarAsync(HttpStatusCode.OK))
                .GetProperty("elementos").EnumerateArray().Select(p => p.GetProperty("nombre").GetString()![..1]).ToArray();

        // El orden por precio se ignora fuera del personal: subir o bajar da lo mismo, así que no delata cuál cuesta más.
        Assert.Equal(await NombresAsync(api.Cliente(), "precio"), await NombresAsync(api.Cliente(), "-precio"));
        Assert.Equal(["B", "C", "A"], await NombresAsync(admin, "-precio"));
    }

    [Fact]
    public async Task UnaFotoConLogoDeClienteSinAutorizar_NoSePuedePonerEnLaPortada()
    {
        var admin = await AdminAsync();
        var idImagen = await SubirImagenAsync(admin);
        var idProducto = await api.ConsultarAsync(db => db.Productos.Select(p => p.IdProducto).FirstAsync());
        await admin.PostAsJsonAsync("/api/v1/catalogo",
            new { idProducto, titulo = "Con logo", descripcion = "x", idImagen, incluyeLogoCliente = true, visible = false })
            .EsperarAsync(HttpStatusCode.Created);

        var tarjeta = await admin.GetAsync("/api/v1/nosotros/tarjetas/3").EsperarAsync(HttpStatusCode.OK);
        var rechazo = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, "/api/v1/nosotros/tarjetas/3", Version(tarjeta), new
        {
            etiqueta = tarjeta.GetProperty("etiqueta").GetString(), titulo = tarjeta.GetProperty("titulo").GetString(),
            texto = tarjeta.GetProperty("texto").GetString(), idImagen,
        })).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Contains("logo", rechazo.GetProperty("errores").GetProperty("idImagen")[0].GetString());
    }
}
