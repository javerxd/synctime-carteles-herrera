using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Security;
using LetrerosHerreraSYNCTIMEapi.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 18: correcciones de la revisión con la profesora y de las observaciones del usuario (9-12-2026).
[Collection(ApiCollection.Name)]
public sealed class Fase18CorreccionesTests(ApiFixture api)
{
    // Observación 2: ocho espacios se guardaban al recuperar y después no servían para entrar.
    [Fact]
    public async Task Restablecer_ConSoloEspacios_SeRechazaConElMotivo()
    {
        var respuesta = await api.Cliente().PostAsJsonAsync("/api/v1/auth/restablecer",
            new { tipo = "cliente", correo = $"r{api.Siguiente()}@test.local", codigo = "123456", password = "        " }).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Equal(AuthService.MensajeSoloEspacios, respuesta.GetProperty("error").GetString());
    }

    // Observación 1: «admin123» en el alta mostraba «la contraseña actual no es correcta»; ahora dice qué tiene de malo.
    [Fact]
    public async Task AltaDePersonal_ConContraseñaComun_DiceQueEsComun()
    {
        var token = await api.TokenAdminAsync();
        var respuesta = await api.Cliente(token).PostAsJsonAsync("/api/v1/empleados", new
        {
            rut = api.Rut(), nombre = "Ana", apellido = "Rojas", telefono = api.Telefono(), email = $"e{api.Siguiente()}@test.local",
            password = "admin123", rol = Roles.Operario, passwordActual = ApiFixture.AdminPassword,
        }).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Equal(AuthService.MensajeComun, respuesta.GetProperty("error").GetString());
    }

    // ── Bloque B: mantenedores ──

    private static string Version(JsonElement registro) => registro.GetProperty("rowVersion").GetString()!;

    private async Task<(HttpClient Admin, JsonElement Categoria)> CategoriaNuevaAsync(string? nombre = null)
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var categoria = await admin.PostAsJsonAsync("/api/v1/categorias", new { nombre = nombre ?? $"CATEGORIA {api.Siguiente()}" })
            .EsperarAsync(HttpStatusCode.Created);
        return (admin, categoria);
    }

    // Lo que pidió el usuario: una CATEGORIA1 de prueba, sin tipos de letrero, se puede borrar.
    [Fact]
    public async Task Categoria_SinTiposDeLetrero_SeBorra_YQuedaEnLaAuditoria()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/categorias/{id}", Version(categoria))).EsperarAsync(HttpStatusCode.NoContent);

        await admin.GetAsync($"/api/v1/categorias/{id}").EsperarAsync(HttpStatusCode.NotFound);
        var auditada = await api.ConsultarAsync(db => db.Auditoria.AnyAsync(a => a.Entidad == "categoria" && a.IdEntidad == id.ToString() && a.Accion == AccionesAuditoria.Eliminar));
        Assert.True(auditada);
    }

    [Fact]
    public async Task Categoria_ConTiposDeLetrero_NoSeBorra_YPideDesactivarla()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();
        await admin.PostAsJsonAsync("/api/v1/productos", new { idCategoria = id, nombre = $"Tipo {api.Siguiente()}" }).EsperarAsync(HttpStatusCode.Created);

        var respuesta = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/categorias/{id}", Version(categoria))).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("en_uso", respuesta.GetProperty("codigo").GetString());
    }

    [Fact]
    public async Task TipoDeLetrero_YMaterial_SinUso_SeBorran()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var tipo = await admin.PostAsJsonAsync("/api/v1/productos", new { idCategoria = categoria.GetProperty("idCategoria").GetInt32(), nombre = $"Tipo {api.Siguiente()}" })
            .EsperarAsync(HttpStatusCode.Created);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/productos/{tipo.GetProperty("idProducto").GetInt32()}", Version(tipo)))
            .EsperarAsync(HttpStatusCode.NoContent);

        var material = await admin.PostAsJsonAsync("/api/v1/materiales", new { nombre = $"Material {api.Siguiente()}", unidadMedida = "m2", costoUnitarioAprox = 1000 })
            .EsperarAsync(HttpStatusCode.Created);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/materiales/{material.GetProperty("idMaterial").GetInt32()}", Version(material)))
            .EsperarAsync(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Borrar_SinVersion_YSinPermiso_SeRechaza()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();
        await admin.DeleteAsync($"/api/v1/categorias/{id}").EsperarAsync(HttpStatusCode.BadRequest);
        var operario = await api.CrearEmpleadoAsync(Roles.Operario);
        await api.Cliente(operario.Token).SendAsync(ApiFixture.ConVersion(HttpMethod.Delete, $"/api/v1/categorias/{id}", Version(categoria)))
            .EsperarAsync(HttpStatusCode.Forbidden);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    [InlineData("no")]
    public async Task Desactivar_SinMotivoValido_SeRechaza(string? motivo)
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();
        var respuesta = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/categorias/{id}/activo", Version(categoria), new { activo = false, motivo }))
            .EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(respuesta.GetProperty("errores").TryGetProperty("motivo", out _));
    }

    [Fact]
    public async Task Desactivar_ConMotivo_LoGuardaEnLaAuditoria_YReactivarNoLoPide()
    {
        var (admin, categoria) = await CategoriaNuevaAsync();
        var id = categoria.GetProperty("idCategoria").GetInt32();
        var desactivada = await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/categorias/{id}/activo", Version(categoria),
            new { activo = false, motivo = "  Ya no se ofrece  " })).EsperarAsync(HttpStatusCode.OK);

        // El motivo se ve en la pantalla de Auditoría (el detalle es JSON, como el resto de la bitácora).
        var pagina = await admin.GetAsync($"/api/v1/auditoria?entidad=categoria&accion=modificar&q={id}&tamano=10").EsperarAsync(HttpStatusCode.OK);
        var motivos = pagina.GetProperty("elementos").EnumerateArray()
            .Where(f => f.GetProperty("detalle").ValueKind == JsonValueKind.Object && f.GetProperty("detalle").TryGetProperty("motivo", out _))
            .Select(f => f.GetProperty("detalle").GetProperty("motivo").GetString()).ToList();
        Assert.Equal(["Ya no se ofrece"], motivos);

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/categorias/{id}/activo", Version(desactivada), new { activo = true }))
            .EsperarAsync(HttpStatusCode.OK);
    }

    // La profesora: «acrilico» se aceptaba aunque ya existía «Acrílico».
    [Fact]
    public async Task NombreRepetido_SinImportarMayusculasTildesNiEspacios_SeRechaza()
    {
        var n = api.Siguiente();
        var (admin, _) = await CategoriaNuevaAsync($"Acrílico {n}");
        var repetida = await admin.PostAsJsonAsync("/api/v1/categorias", new { nombre = $"ACRILICO   {n}" }).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("ya_existe", repetida.GetProperty("codigo").GetString());
        Assert.Contains("sin importar mayúsculas ni tildes", repetida.GetProperty("error").GetString());

        var material = await admin.PostAsJsonAsync("/api/v1/materiales", new { nombre = $"Vinílico {n}", unidadMedida = "m2", costoUnitarioAprox = 1000 })
            .EsperarAsync(HttpStatusCode.Created);
        await admin.PostAsJsonAsync("/api/v1/materiales", new { nombre = $"vinilico {n}", unidadMedida = "m2", costoUnitarioAprox = 1000 })
            .EsperarAsync(HttpStatusCode.Conflict);
        Assert.True(material.GetProperty("idMaterial").GetInt32() > 0);
    }
}
