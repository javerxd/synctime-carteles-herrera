using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using LetrerosHerreraSYNCTIMEapi.Negocio.Consentimientos;
using LetrerosHerreraSYNCTIMEapi.Negocio.Correo;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 20 (revisión de la profesora Morelia, «¿por qué tengo que iniciar sesión para cotizar?»): cualquiera solicita una
// cotización sin cuenta; las cuentas deshabilitadas reciben un correo y no pueden ingresar.
[Collection(ApiCollection.Name)]
public sealed partial class Fase20CotizarSinCuentaTests(ApiFixture api)
{
    private const string Ruta = "/api/v1/publico/solicitudes";
    private const string TextoDeshabilitada =
        "Su cuenta ha sido deshabilitada en Letreros Herrera (letrerosherrera.cl). Por favor, ingrese con una nueva cuenta.";

    [GeneratedRegex(@"\b(\d{6})\b")]
    private static partial Regex CodigoDeSeisDigitos();

    private string NuevoCorreo() => $"publico{api.Siguiente()}@correo.test";

    private static object Cuerpo(string correo, string telefono, string? sitioWeb = null, bool acepta = true, string nombre = "Ana", string apellido = "Pérez") => new
    {
        nombre,
        apellido,
        telefono,
        correo,
        descripcionGeneral = "Letrero luminoso para la fachada del almacén",
        detalles = new[] { new { idProducto = 1, descripcion = "Letras rojas", anchoMm = 1000, altoMm = 500, cantidad = 1, opciones = ApiFixture.OpcionesDiseno(1) } },
        aceptaTerminosYPrivacidad = acepta,
        versionTerminos = DocumentosLegales.VersionVigente(DocumentosLegales.Terminos),
        versionPrivacidad = DocumentosLegales.VersionVigente(DocumentosLegales.Privacidad),
        sitioWeb
    };

    private Task<HttpResponseMessage> EnviarAsync(object cuerpo) => api.Cliente().PostAsJsonAsync(Ruta, cuerpo);

    private Task<int> ContarSolicitudesAsync() => api.ConsultarAsync(db => db.Solicitudes.CountAsync());

    private Task<List<Models.CorreoSaliente>> CorreosAsync(string para) => api.ConsultarAsync(db => db.CorreosSalientes.AsNoTracking()
        .Where(c => c.Destinatarios == para).OrderBy(c => c.IdCorreo).ToListAsync());

    // ── Cotizar sin cuenta ──

    [Fact]
    public async Task SinSesion_LaSolicitudSeGuarda_ConUnClienteSinCuenta_YLaRespuestaNoDevuelveDatosDelCliente()
    {
        var (correo, telefono) = (NuevoCorreo(), api.Telefono());

        var respuesta = await EnviarAsync(Cuerpo(correo, telefono)).EsperarAsync(HttpStatusCode.Accepted);

        Assert.True(respuesta.GetProperty("recibida").GetBoolean());
        Assert.False(respuesta.TryGetProperty("cliente", out _));
        var guardada = await api.ConsultarAsync(db => db.Solicitudes.AsNoTracking().Include(s => s.Cliente).SingleAsync(s => s.SolicitanteCorreo == correo));
        Assert.Null(guardada.IdEmpleadoRegistra);
        Assert.Equal("online", guardada.Origen);
        Assert.Equal("Ana Pérez", guardada.SolicitanteNombre);
        Assert.Equal(telefono, guardada.SolicitanteTelefono);
        Assert.False(guardada.CorreoDistinto);
        Assert.False(guardada.TelefonoDistinto);
        Assert.Equal(correo, guardada.Cliente!.Email);
        Assert.Equal(telefono, guardada.Cliente.Telefono);
        Assert.False(guardada.Cliente.Registrado);
        Assert.Null(guardada.Cliente.PasswordHash);
        Assert.Null(guardada.Cliente.FechaVerificacionCorreo);
    }

    [Fact]
    public async Task ElAcuseDeRecibo_LlegaAlCorreoEscrito_SinNingunPrecio_YExplicaComoCrearElAcceso()
    {
        var correo = NuevoCorreo();

        await EnviarAsync(Cuerpo(correo, api.Telefono())).EsperarAsync(HttpStatusCode.Accepted);

        var acuse = Assert.Single(await CorreosAsync(correo), c => c.Tipo == "confirmacion_solicitud");
        Assert.DoesNotContain("$", acuse.CuerpoTexto);
        Assert.DoesNotContain("precio", acuse.CuerpoTexto, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("/cuenta/recuperar", acuse.CuerpoTexto);
    }

    [Fact]
    public async Task ConElCorreoDeUnClienteDelLocal_SeUneAEse_SinCambiarSusDatos()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var (correo, telefono) = (NuevoCorreo(), api.Telefono());
        var local = await admin.PostAsJsonAsync("/api/v1/clientes", new { nombre = "Rosa", apellido = "Local", telefono, email = correo })
            .EsperarAsync(HttpStatusCode.Created);

        await EnviarAsync(Cuerpo(correo, telefono, nombre: "Otro", apellido: "Nombre")).EsperarAsync(HttpStatusCode.Accepted);

        var idLocal = local.GetProperty("idCliente").GetInt32();
        var guardada = await api.ConsultarAsync(db => db.Solicitudes.AsNoTracking().Include(s => s.Cliente).SingleAsync(s => s.SolicitanteCorreo == correo));
        Assert.Equal(idLocal, guardada.IdCliente);
        Assert.Equal("Rosa", guardada.Cliente!.Nombre);
        Assert.Equal("Otro Nombre", guardada.SolicitanteNombre);
    }

    [Fact]
    public async Task ConElTelefonoDeOtroCliente_SeUneAEse_ConDatosDistintos_YNoApareceEnSusSolicitudes()
    {
        var (idDueno, correoDueno, tokenDueno) = await api.CrearClienteConfirmadoAsync();
        var telefonoDueno = await api.ConsultarAsync(db => db.Clientes.Where(c => c.IdCliente == idDueno).Select(c => c.Telefono).SingleAsync());
        var correoAjeno = NuevoCorreo();

        await EnviarAsync(Cuerpo(correoAjeno, telefonoDueno)).EsperarAsync(HttpStatusCode.Accepted);

        var guardada = await api.ConsultarAsync(db => db.Solicitudes.AsNoTracking().Include(s => s.Cliente).SingleAsync(s => s.SolicitanteCorreo == correoAjeno));
        Assert.Equal(idDueno, guardada.IdCliente);
        Assert.True(guardada.CorreoDistinto);
        Assert.Equal(correoDueno, guardada.Cliente!.Email);

        // «Mis solicitudes» del dueño del teléfono no la muestra: no la envió con su correo.
        var mias = await api.Cliente(tokenDueno).GetFromJsonAsync<JsonElement>("/api/v1/mis/solicitudes");
        Assert.DoesNotContain(mias.GetProperty("elementos").EnumerateArray(), s => s.GetProperty("idSolicitud").GetInt32() == guardada.IdSolicitud);
        await api.Cliente(tokenDueno).GetAsync($"/api/v1/mis/solicitudes/{guardada.IdSolicitud}").EsperarAsync(HttpStatusCode.NotFound);

        // El personal ve los datos que escribió quien la envió y el aviso de datos distintos.
        var ficha = await api.Cliente(await api.TokenAdminAsync()).GetFromJsonAsync<JsonElement>($"/api/v1/solicitudes/{guardada.IdSolicitud}");
        var declarados = ficha.GetProperty("solicitante");
        Assert.Equal(correoAjeno, declarados.GetProperty("correo").GetString());
        Assert.True(declarados.GetProperty("correoDistinto").GetBoolean());
    }

    // Revisión de la fase: la cotización, el pedido, los avisos y la exportación de lo que otra persona envió con el
    // teléfono de un cliente no llegan a la cuenta de ese cliente (si no, quien reclamara esa ficha vería precios ajenos).
    [Fact]
    public async Task LoQueOtraPersonaEnvioConElTelefonoDeUnCliente_NoLlegaASuCuenta_NiLoBloquea()
    {
        var (idDueno, correoDueno, tokenDueno) = await api.CrearClienteConfirmadoAsync();
        var telefonoDueno = await api.ConsultarAsync(db => db.Clientes.Where(c => c.IdCliente == idDueno).Select(c => c.Telefono).SingleAsync());
        var correoAjeno = NuevoCorreo();
        await EnviarAsync(Cuerpo(correoAjeno, telefonoDueno)).EsperarAsync(HttpStatusCode.Accepted);
        var idAjena = await api.ConsultarAsync(db => db.Solicitudes.Where(s => s.SolicitanteCorreo == correoAjeno).Select(s => s.IdSolicitud).SingleAsync());

        var cotizacion = await api.CrearCotizacionAsync(idAjena);
        var idCotizacion = cotizacion.GetProperty("idCotizacion").GetInt32();

        await api.Cliente(tokenDueno).GetAsync($"/api/v1/mis/cotizaciones/{idCotizacion}").EsperarAsync(HttpStatusCode.NotFound);
        Assert.DoesNotContain(await CorreosAsync(correoDueno), c => c.Tipo == TiposCorreo.CotizacionLista);
        var pedidos = await api.Cliente(tokenDueno).GetFromJsonAsync<JsonElement>("/api/v1/mis/pedidos");
        Assert.DoesNotContain(pedidos.EnumerateArray(), p => p.GetProperty("idSolicitud").GetInt32() == idAjena);

        // Lo pendiente de otra persona no impide que el dueño del teléfono envíe la suya.
        var propia = new HttpRequestMessage(HttpMethod.Post, "/api/v1/mis/solicitudes") { Content = JsonContent.Create(ApiFixture.CuerpoSolicitud()) };
        propia.Headers.Add(ApiFixture.CabeceraIp, $"10.20.{api.Siguiente() % 250}.{Random.Shared.Next(1, 250)}");
        await api.Cliente(tokenDueno).SendAsync(propia).EsperarAsync(HttpStatusCode.Created);
    }

    // Fase 2: el diseño es obligatorio en el formulario público y en el de la cuenta, en los productos que lo ofrecen.
    [Fact]
    public async Task SinElDiseno_ElFormularioPublicoYElDeLaCuenta_Responden400()
    {
        var sinDiseno = new { idProducto = 1, descripcion = (string?)null, anchoMm = 1000, altoMm = 500, cantidad = 1 };
        var publico = await EnviarAsync(new
        {
            nombre = "Ana", apellido = "Pérez", telefono = api.Telefono(), correo = NuevoCorreo(),
            descripcionGeneral = "Letrero luminoso para la fachada del almacén", detalles = new[] { sinDiseno },
            aceptaTerminosYPrivacidad = true,
            versionTerminos = DocumentosLegales.VersionVigente(DocumentosLegales.Terminos),
            versionPrivacidad = DocumentosLegales.VersionVigente(DocumentosLegales.Privacidad),
        }).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(publico.GetProperty("errores").TryGetProperty("detalles[0].diseno", out _));

        var (_, _, token) = await api.CrearClienteConfirmadoAsync();
        var cuenta = await api.Cliente(token).PostAsJsonAsync("/api/v1/mis/solicitudes", new { descripcionGeneral = "Letrero luminoso para el local", detalles = new[] { sinDiseno } })
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(cuenta.GetProperty("errores").TryGetProperty("detalles[0].diseno", out _));

        // Rotulación no ofrece «Diseño»: no se pide.
        await api.Cliente(token).PostAsJsonAsync("/api/v1/mis/solicitudes", new
        {
            descripcionGeneral = "Rotulación para la camioneta del local",
            detalles = new[] { new { idProducto = 13, descripcion = (string?)null, anchoMm = 1000, altoMm = 500, cantidad = 1 } }
        }).EsperarAsync(HttpStatusCode.Created);
    }

    [Fact]
    public async Task ElCampoTrampa_RespondeIgual_PeroNoGuardaNada()
    {
        var antes = await ContarSolicitudesAsync();

        var respuesta = await EnviarAsync(Cuerpo(NuevoCorreo(), api.Telefono(), sitioWeb: "https://robot.test")).EsperarAsync(HttpStatusCode.Accepted);

        Assert.True(respuesta.GetProperty("recibida").GetBoolean());
        Assert.Equal(antes, await ContarSolicitudesAsync());
    }

    [Fact]
    public async Task ElServidorValida_LosDatosDeContacto_YLosConsentimientos()
    {
        var antes = await ContarSolicitudesAsync();

        var error = await EnviarAsync(Cuerpo("no-es-correo", "123", acepta: false)).EsperarAsync(HttpStatusCode.BadRequest);

        var campos = error.GetProperty("errores");
        Assert.True(campos.TryGetProperty("correo", out _));
        Assert.True(campos.TryGetProperty("telefono", out _));
        Assert.True(campos.TryGetProperty("aceptaTerminosYPrivacidad", out _));
        Assert.Equal(antes, await ContarSolicitudesAsync());
    }

    // Fase 20, fase 7: una segunda solicitud del mismo correo ya se guarda aunque la primera siga en revisión.
    [Fact]
    public async Task UnaSegundaSolicitudDelMismoCorreo_SeGuarda()
    {
        var (correo, telefono) = (NuevoCorreo(), api.Telefono());
        await EnviarAsync(Cuerpo(correo, telefono)).EsperarAsync(HttpStatusCode.Accepted);
        await EnviarAsync(Cuerpo(correo, telefono)).EsperarAsync(HttpStatusCode.Accepted);
        Assert.Equal(2, await api.ConsultarAsync(db => db.Solicitudes.CountAsync(s => s.SolicitanteCorreo == correo)));
    }

    // Fase 2: los alias del mismo buzón no estrenan cupo; el cuarto envío en la ventana pide contacto directo.
    [Fact]
    public async Task LosAliasDelMismoCorreo_SonElMismoBuzon_ParaElTope()
    {
        // Revisión de la fase 2: la clave sin alias se guarda y los alias del mismo buzón comparten el tope.
        var base_ = $"alias{api.Siguiente()}";
        await EnviarAsync(Cuerpo($"{base_}+1@gmail.com", api.Telefono())).EsperarAsync(HttpStatusCode.Accepted);
        await EnviarAsync(Cuerpo($"{base_}+3@gmail.com", api.Telefono())).EsperarAsync(HttpStatusCode.Accepted);
        await EnviarAsync(Cuerpo($"{base_.ToUpperInvariant()}@gmail.com", api.Telefono())).EsperarAsync(HttpStatusCode.Accepted);

        var rechazo = await EnviarAsync(Cuerpo($"{base_[..1]}.{base_[1..]}+2@GoogleMail.com", api.Telefono())).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("contacto_directo", rechazo.GetProperty("codigo").GetString());
        var clave = await api.ConsultarAsync(db => db.Solicitudes.Where(s => s.SolicitanteCorreo == $"{base_}+1@gmail.com")
            .Select(s => s.SolicitanteCorreoClave).SingleAsync());
        Assert.Equal($"{base_}@gmail.com", clave);
    }

    [Fact]
    public async Task ElEndpointPublico_TieneSuLimitePorIp()
    {
        await using var conLimite = api.ConVariable("RateLimiting__SolicitudPublicaPorHora", "1");
        var cliente = conLimite.Cliente();

        await cliente.PostAsJsonAsync(Ruta, Cuerpo(NuevoCorreo(), api.Telefono())).EsperarAsync(HttpStatusCode.Accepted);
        await cliente.PostAsJsonAsync(Ruta, Cuerpo(NuevoCorreo(), api.Telefono())).EsperarAsync(HttpStatusCode.TooManyRequests);
    }

    // ── Adjuntos opcionales sin cuenta (hasta 3, en el mismo envío) ──

    private const string RutaConAdjuntos = "/api/v1/publico/solicitudes/con-adjuntos";

    private static byte[] Png()
    {
        using var mapa = new SkiaSharp.SKBitmap(40, 30);
        using (var lienzo = new SkiaSharp.SKCanvas(mapa))
            lienzo.Clear(new SkiaSharp.SKColor(0x1D, 0x4E, 0xD8));
        using var imagen = SkiaSharp.SKImage.FromBitmap(mapa);
        return imagen.Encode(SkiaSharp.SKEncodedImageFormat.Png, 100).ToArray();
    }

    private static readonly byte[] Svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>"u8.ToArray();

    private static MultipartFormDataContent ConArchivos(object cuerpo, params (byte[] Datos, string Nombre)[] archivos)
    {
        var formulario = new MultipartFormDataContent { { new StringContent(JsonSerializer.Serialize(cuerpo)), "solicitud" } };
        foreach (var (datos, nombre) in archivos)
        {
            var archivo = new ByteArrayContent(datos);
            archivo.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            formulario.Add(archivo, "archivos", nombre);
        }
        return formulario;
    }

    private Task<int> ContarAdjuntosAsync() => api.ConsultarAsync(db => db.AdjuntosSolicitud.CountAsync());

    [Fact]
    public async Task SinCuenta_LosArchivosSeGuardanConLaSolicitud_YElPersonalLosVe()
    {
        var correo = NuevoCorreo();

        await api.Cliente().PostAsync(RutaConAdjuntos, ConArchivos(Cuerpo(correo, api.Telefono()), (Png(), "fachada.png"), (Svg, "logo.svg")))
            .EsperarAsync(HttpStatusCode.Accepted);

        var guardada = await api.ConsultarAsync(db => db.Solicitudes.AsNoTracking().Include(s => s.Adjuntos).SingleAsync(s => s.SolicitanteCorreo == correo));
        Assert.Equal(["imagen", "svg"], guardada.Adjuntos.OrderBy(a => a.IdAdjunto).Select(a => a.Tipo));
        Assert.All(guardada.Adjuntos, a =>
        {
            Assert.Equal(guardada.IdCliente, a.IdCliente);
            Assert.NotNull(a.FechaVinculo);
        });

        var admin = api.Cliente(await api.TokenAdminAsync());
        var ficha = await admin.GetFromJsonAsync<JsonElement>($"/api/v1/solicitudes/{guardada.IdSolicitud}");
        Assert.Equal(2, ficha.GetProperty("adjuntos").GetArrayLength());
        var idSvg = guardada.Adjuntos.Single(a => a.Tipo == "svg").IdAdjunto;
        using var descarga = await admin.GetAsync($"/api/v1/adjuntos/{idSvg}/archivo");
        Assert.Equal("application/octet-stream", descarga.Content.Headers.ContentType!.MediaType);
        Assert.Equal("attachment", descarga.Content.Headers.ContentDisposition!.DispositionType);
    }

    // Fase 20, fase 7: el campo «letreros» dice, en orden, a qué letrero acompaña cada archivo; uno que no existe queda general.
    [Fact]
    public async Task SinCuenta_CadaArchivoQuedaConSuLetrero()
    {
        var correo = NuevoCorreo();
        var formulario = ConArchivos(Cuerpo(correo, api.Telefono()), (Png(), "uno.png"), (Png(), "dos.png"));
        formulario.Add(new StringContent("1"), "letreros");
        formulario.Add(new StringContent("7"), "letreros");
        await api.Cliente().PostAsync(RutaConAdjuntos, formulario).EsperarAsync(HttpStatusCode.Accepted);

        var letreros = await api.ConsultarAsync(db => db.AdjuntosSolicitud.Where(a => a.Solicitud!.SolicitanteCorreo == correo)
            .OrderBy(a => a.IdAdjunto).Select(a => a.NumeroLetrero).ToListAsync());
        Assert.Equal([1, null], letreros);
    }

    [Fact]
    public async Task SinCuenta_SinArchivos_ElFormularioTambienSirve()
    {
        var correo = NuevoCorreo();
        await api.Cliente().PostAsync(RutaConAdjuntos, ConArchivos(Cuerpo(correo, api.Telefono()))).EsperarAsync(HttpStatusCode.Accepted);
        Assert.Equal(1, await api.ConsultarAsync(db => db.Solicitudes.CountAsync(s => s.SolicitanteCorreo == correo)));
    }

    [Fact]
    public async Task SinCuenta_MasDeTresArchivos_OUnoQueNoSirve_NoGuardanNada()
    {
        var (antes, adjuntosAntes) = (await ContarSolicitudesAsync(), await ContarAdjuntosAsync());

        var cuatro = await api.Cliente().PostAsync(RutaConAdjuntos,
                ConArchivos(Cuerpo(NuevoCorreo(), api.Telefono()), (Png(), "1.png"), (Png(), "2.png"), (Png(), "3.png"), (Png(), "4.png")))
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Contains("hasta 3 archivos", cuatro.GetProperty("errores").GetProperty("adjuntos")[0].GetString());

        var malo = await api.Cliente().PostAsync(RutaConAdjuntos,
                ConArchivos(Cuerpo(NuevoCorreo(), api.Telefono()), (Png(), "bien.png"), ("MZ ejecutable"u8.ToArray(), "foto.raw")))
            .EsperarAsync(HttpStatusCode.BadRequest);
        var mensaje = malo.GetProperty("errores").GetProperty("adjuntos")[0].GetString();
        Assert.StartsWith("«foto.raw»", mensaje);
        Assert.Contains("Formato no aceptado", mensaje);

        // Un formulario con datos inválidos no llega a procesar los archivos ni guarda nada.
        await api.Cliente().PostAsync(RutaConAdjuntos, ConArchivos(Cuerpo(NuevoCorreo(), api.Telefono(), acepta: false), (Png(), "a.png")))
            .EsperarAsync(HttpStatusCode.BadRequest);
        await api.Cliente().PostAsync(RutaConAdjuntos, new MultipartFormDataContent { { new StringContent("{no es json"), "solicitud" } })
            .EsperarAsync(HttpStatusCode.BadRequest);

        Assert.Equal(antes, await ContarSolicitudesAsync());
        Assert.Equal(adjuntosAntes, await ContarAdjuntosAsync());
    }

    [Fact]
    public async Task SinCuenta_ElCampoTrampa_ConArchivos_RespondeIgual_PeroNoGuardaNada()
    {
        var (antes, adjuntosAntes) = (await ContarSolicitudesAsync(), await ContarAdjuntosAsync());

        await api.Cliente().PostAsync(RutaConAdjuntos, ConArchivos(Cuerpo(NuevoCorreo(), api.Telefono(), sitioWeb: "https://robot.test"), (Png(), "a.png")))
            .EsperarAsync(HttpStatusCode.Accepted);

        Assert.Equal(antes, await ContarSolicitudesAsync());
        Assert.Equal(adjuntosAntes, await ContarAdjuntosAsync());
    }

    // Lo que otra persona adjuntó con el teléfono de un cliente queda a nombre de ese cliente, pero él no lo puede abrir.
    [Fact]
    public async Task LosArchivosQueOtraPersonaEnvioConElTelefonoDeUnCliente_NoLosAbreEseCliente()
    {
        var (idDueno, _, tokenDueno) = await api.CrearClienteConfirmadoAsync();
        var telefonoDueno = await api.ConsultarAsync(db => db.Clientes.Where(c => c.IdCliente == idDueno).Select(c => c.Telefono).SingleAsync());
        var correoAjeno = NuevoCorreo();

        await api.Cliente().PostAsync(RutaConAdjuntos, ConArchivos(Cuerpo(correoAjeno, telefonoDueno), (Png(), "ajena.png")))
            .EsperarAsync(HttpStatusCode.Accepted);
        var adjunto = await api.ConsultarAsync(db => db.AdjuntosSolicitud.AsNoTracking()
            .SingleAsync(a => a.Solicitud!.SolicitanteCorreo == correoAjeno));
        Assert.Equal(idDueno, adjunto.IdCliente);

        foreach (var version in new[] { "miniatura", "archivo" })
            await api.Cliente(tokenDueno).GetAsync($"/api/v1/adjuntos/{adjunto.IdAdjunto}/{version}").EsperarAsync(HttpStatusCode.NotFound);
        using var delPersonal = await api.Cliente(await api.TokenAdminAsync()).GetAsync($"/api/v1/adjuntos/{adjunto.IdAdjunto}/archivo");
        Assert.Equal(HttpStatusCode.OK, delPersonal.StatusCode);
    }

    // Revisión de seguridad: cualquiera puede escribir el correo de otro. Los archivos del formulario sin cuenta los ve solo el
    // personal; el dueño del correo ve la solicitud, pero no esos archivos (ni en la ficha, ni por su dirección, ni en sus datos).
    [Fact]
    public async Task LosArchivosDelFormularioSinCuenta_LosVeSoloElPersonal_AunqueSeaElCorreoDelCliente()
    {
        var (idCliente, correo, token) = await api.CrearClienteConfirmadoAsync();
        var telefono = await api.ConsultarAsync(db => db.Clientes.Where(c => c.IdCliente == idCliente).Select(c => c.Telefono).SingleAsync());

        await api.Cliente().PostAsync(RutaConAdjuntos, ConArchivos(Cuerpo(correo, telefono), (Svg, "logo.svg")))
            .EsperarAsync(HttpStatusCode.Accepted);
        var (idSolicitud, idAdjunto) = await api.ConsultarAsync(db => db.AdjuntosSolicitud.AsNoTracking()
            .Where(a => a.Solicitud!.IdCliente == idCliente && a.Solicitud.SolicitanteCorreo == correo)
            .Select(a => new ValueTuple<int, int>(a.IdSolicitud!.Value, a.IdAdjunto)).SingleAsync());

        var mia = await api.Cliente(token).GetFromJsonAsync<JsonElement>($"/api/v1/mis/solicitudes/{idSolicitud}");
        Assert.Equal(0, mia.GetProperty("adjuntos").GetArrayLength());
        await api.Cliente(token).GetAsync($"/api/v1/adjuntos/{idAdjunto}/archivo").EsperarAsync(HttpStatusCode.NotFound);

        var ficha = await api.Cliente(await api.TokenAdminAsync()).GetFromJsonAsync<JsonElement>($"/api/v1/solicitudes/{idSolicitud}");
        Assert.Equal(1, ficha.GetProperty("adjuntos").GetArrayLength());
    }

    // ── Con sesión, el correo sin confirmar ya no impide solicitar ──

    [Fact]
    public async Task UnClienteConElCorreoSinConfirmar_PuedeSolicitar()
    {
        var (_, _, token) = await api.RegistrarClienteAsync();

        await api.Cliente(token).PostAsJsonAsync("/api/v1/mis/solicitudes", ApiFixture.CuerpoSolicitud()).EsperarAsync(HttpStatusCode.Created);
    }

    // ── Quien cotizó sin cuenta crea su acceso con el código que llega a su correo y ve sus solicitudes ──

    [Fact]
    public async Task QuienCotizoSinCuenta_ActivaSuAccesoConElCodigo_YVeSusSolicitudesAnteriores()
    {
        var correo = NuevoCorreo();
        await EnviarAsync(Cuerpo(correo, api.Telefono())).EsperarAsync(HttpStatusCode.Accepted);
        var idSolicitud = await api.ConsultarAsync(db => db.Solicitudes.Where(s => s.SolicitanteCorreo == correo).Select(s => s.IdSolicitud).SingleAsync());

        await api.Cliente().PostAsJsonAsync("/api/v1/auth/recuperar", new { tipo = "cliente", correo }).EsperarAsync(HttpStatusCode.Accepted);
        var texto = (await CorreosAsync(correo)).Last(c => c.Tipo == "recuperacion_cuenta").CuerpoTexto;
        var codigo = CodigoDeSeisDigitos().Match(texto).Groups[1].Value;
        await api.Cliente().PostAsJsonAsync("/api/v1/auth/restablecer", new { tipo = "cliente", correo, codigo, password = ApiFixture.AdminPassword })
            .EsperarAsync(HttpStatusCode.NoContent);

        var token = await api.LoginClienteAsync(correo, ApiFixture.AdminPassword);
        var mias = await api.Cliente(token).GetFromJsonAsync<JsonElement>("/api/v1/mis/solicitudes");
        Assert.Contains(mias.GetProperty("elementos").EnumerateArray(), s => s.GetProperty("idSolicitud").GetInt32() == idSolicitud);
        var cliente = await api.ConsultarAsync(db => db.Clientes.AsNoTracking().SingleAsync(c => c.Email == correo));
        Assert.True(cliente.Registrado);
        Assert.NotNull(cliente.FechaVerificacionCorreo);
    }

    [Fact]
    public async Task RegistrarseConElCorreoDeQuienCotizoSinCuenta_IndicaUsarElCodigo()
    {
        var (correo, telefono) = (NuevoCorreo(), api.Telefono());
        await EnviarAsync(Cuerpo(correo, telefono)).EsperarAsync(HttpStatusCode.Accepted);

        var conflicto = await api.Cliente().PostAsJsonAsync("/api/v1/auth/registro-cliente", api.Registro(api.Telefono(), correo))
            .EsperarAsync(HttpStatusCode.Conflict);

        Assert.Equal("activar_con_codigo", conflicto.GetProperty("codigo").GetString());
    }

    // ── Cuentas deshabilitadas ──

    private async Task DeshabilitarAsync(int idCliente, bool activo = false)
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var ficha = await admin.GetFromJsonAsync<JsonElement>($"/api/v1/clientes/{idCliente}");
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, $"/api/v1/clientes/{idCliente}", ficha.GetProperty("rowVersion").GetString()!, new
        {
            nombre = ficha.GetProperty("nombre").GetString(),
            apellido = ficha.GetProperty("apellido").GetString(),
            telefono = ficha.GetProperty("telefono").GetString(),
            email = ficha.GetProperty("email").GetString(),
            activo
        })).EsperarAsync(HttpStatusCode.OK);
    }

    [Fact]
    public async Task AlDeshabilitar_SeEncolaElCorreoConElTextoExacto()
    {
        var (id, correo, _) = await api.CrearClienteConfirmadoAsync();

        await DeshabilitarAsync(id);

        var aviso = Assert.Single(await CorreosAsync(correo), c => c.Tipo == "cuenta_deshabilitada");
        Assert.Contains(TextoDeshabilitada, aviso.CuerpoTexto);
    }

    [Fact]
    public async Task UnaCuentaDeshabilitada_NoIngresaConContrasena_YRecibeElMensaje()
    {
        var (id, correo, _) = await api.CrearClienteConfirmadoAsync();
        await DeshabilitarAsync(id);

        var rechazo = await api.Cliente().PostAsJsonAsync("/api/v1/auth/ingresar", new { correo, password = ApiFixture.AdminPassword })
            .EsperarAsync(HttpStatusCode.Forbidden);

        Assert.Equal("cuenta_deshabilitada", rechazo.GetProperty("codigo").GetString());
        Assert.Equal(TextoDeshabilitada, rechazo.GetProperty("error").GetString());
    }

    [Fact]
    public async Task UnaCuentaDeshabilitada_ConLaContrasenaEquivocada_RecibeElMismo401DeSiempre()
    {
        var (id, correo, _) = await api.CrearClienteConfirmadoAsync();
        await DeshabilitarAsync(id);

        await api.Cliente().PostAsJsonAsync("/api/v1/auth/ingresar", new { correo, password = "otra-clave-equivocada-1" })
            .EsperarAsync(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task UnaCuentaDeshabilitada_NoIngresaConGoogle_YRecibeElMensaje()
    {
        var (id, correo, _) = await api.CrearClienteConfirmadoAsync();
        await DeshabilitarAsync(id);

        var nonce = (await api.Cliente().GetAsync("/api/v1/auth/google/nonce").EsperarAsync(HttpStatusCode.OK)).GetProperty("nonce").GetString()!;
        var idToken = api.Google.Registrar(VerificadorGoogleSimulado.Claims(nonce, $"1{api.Siguiente():D20}", correo));
        var rechazo = await api.Cliente().PostAsJsonAsync("/api/v1/auth/google", new { idToken, nonce }).EsperarAsync(HttpStatusCode.Forbidden);

        Assert.Equal("cuenta_deshabilitada", rechazo.GetProperty("codigo").GetString());
        Assert.Equal(TextoDeshabilitada, rechazo.GetProperty("error").GetString());
    }

    [Fact]
    public async Task ElCorreoDeUnaCuentaDeshabilitada_NoPuedeCotizarSinCuenta()
    {
        var (id, correo, _) = await api.CrearClienteConfirmadoAsync();
        await DeshabilitarAsync(id);
        var antes = await ContarSolicitudesAsync();

        var rechazo = await EnviarAsync(Cuerpo(correo, api.Telefono())).EsperarAsync(HttpStatusCode.Forbidden);

        Assert.Equal("cuenta_deshabilitada", rechazo.GetProperty("codigo").GetString());
        Assert.Equal(antes, await ContarSolicitudesAsync());
    }

    [Fact]
    public async Task LaCuentaNueva_NecesitaOtroCorreo()
    {
        var (id, correo, _) = await api.CrearClienteConfirmadoAsync();
        await DeshabilitarAsync(id);

        await api.Cliente().PostAsJsonAsync("/api/v1/auth/registro-cliente", api.Registro(api.Telefono(), correo)).EsperarAsync(HttpStatusCode.Conflict);
        await api.Cliente().PostAsJsonAsync("/api/v1/auth/registro-cliente", api.Registro(api.Telefono(), NuevoCorreo())).EsperarAsync(HttpStatusCode.Created);
    }

    [Fact]
    public async Task AlHabilitarla_VuelveAIngresar()
    {
        var (id, correo, _) = await api.CrearClienteConfirmadoAsync();
        await DeshabilitarAsync(id);

        await DeshabilitarAsync(id, activo: true);

        await api.Cliente().PostAsJsonAsync("/api/v1/auth/ingresar", new { correo, password = ApiFixture.AdminPassword }).EsperarAsync(HttpStatusCode.OK);
    }
}
