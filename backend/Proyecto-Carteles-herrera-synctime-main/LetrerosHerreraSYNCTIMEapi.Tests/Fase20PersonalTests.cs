using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LetrerosHerreraSYNCTIMEapi.Security;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 20, parte 9 (Personal): un solo dueño (el primero), sin diseñador, el administrador solo gestiona operarios,
// la misma recuperación para todos y el QR del local que se regenera.
[Collection(ApiCollection.Name)]
public sealed class Fase20PersonalTests(ApiFixture api)
{
    private static string Version(JsonElement ficha) => ficha.GetProperty("rowVersion").GetString()!;

    private object Alta(string rol) => new
    {
        rut = api.Rut(), nombre = "Emp", apellido = "Prueba", telefono = api.Telefono(), email = $"p{api.Siguiente()}@test.local",
        password = ApiFixture.AdminPassword, rol, passwordActual = ApiFixture.AdminPassword
    };

    [Fact]
    public async Task ElPrimerEmpleado_EsElDueno_YNoSePuedeCrearOtro()
    {
        var idDueno = await api.IdAdminAsync();
        Assert.Equal(Roles.Dueno, await api.ConsultarAsync(db => db.Empleados.Where(e => e.IdEmpleado == idDueno).Select(e => e.Rol).FirstAsync()));
        Assert.Equal(1, await api.ConsultarAsync(db => db.Empleados.CountAsync(e => e.Rol == Roles.Dueno)));

        var dueno = api.Cliente(await api.TokenAdminAsync());
        var otro = await dueno.PostAsJsonAsync("/api/v1/empleados", Alta(Roles.Dueno)).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("un_solo_dueno", otro.GetProperty("codigo").GetString());
    }

    [Fact]
    public async Task ElDiseñador_YaNoEsUnRol()
    {
        var dueno = api.Cliente(await api.TokenAdminAsync());
        var error = await dueno.PostAsJsonAsync("/api/v1/empleados", Alta("diseñador")).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.True(error.GetProperty("errores").TryGetProperty("rol", out _));
    }

    [Fact]
    public async Task SoloElDueno_CreaYDesactivaAdministradores()
    {
        var dueno = api.Cliente(await api.TokenAdminAsync());
        var creado = await dueno.PostAsJsonAsync("/api/v1/empleados", Alta(Roles.Administrador)).EsperarAsync(HttpStatusCode.Created);
        var idOtroAdmin = creado.GetProperty("idEmpleado").GetInt32();

        var admin = api.Cliente(await api.TokenEmpleadoAsync(Roles.Administrador));
        var sinPermiso = await admin.PostAsJsonAsync("/api/v1/empleados", Alta(Roles.Administrador)).EsperarAsync(HttpStatusCode.Forbidden);
        Assert.Equal("solo_dueno", sinPermiso.GetProperty("codigo").GetString());

        var ficha = await admin.GetAsync($"/api/v1/empleados/{idOtroAdmin}").EsperarAsync(HttpStatusCode.OK);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/empleados/{idOtroAdmin}/activo", Version(ficha),
            new { activo = false, motivo = "Prueba de la desactivación" })).EsperarAsync(HttpStatusCode.Forbidden);

        var idDueno = await api.IdAdminAsync();
        var fichaDueno = await admin.GetAsync($"/api/v1/empleados/{idDueno}").EsperarAsync(HttpStatusCode.OK);
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/empleados/{idDueno}/activo", Version(fichaDueno),
            new { activo = false, motivo = "Prueba de la desactivación" })).EsperarAsync(HttpStatusCode.Forbidden);

        await dueno.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/empleados/{idOtroAdmin}/activo", Version(ficha),
            new { activo = false, motivo = "Prueba de la desactivación" })).EsperarAsync(HttpStatusCode.OK);
    }

    [Fact]
    public async Task ElAdministrador_CreaYDesactivaOperarios_PeroNoLosAscienda()
    {
        var admin = api.Cliente(await api.TokenEmpleadoAsync(Roles.Administrador));
        var creado = await admin.PostAsJsonAsync("/api/v1/empleados", Alta(Roles.Operario)).EsperarAsync(HttpStatusCode.Created);
        var id = creado.GetProperty("idEmpleado").GetInt32();

        var ascenso = new
        {
            rut = creado.GetProperty("rut").GetString(), nombre = "Emp", apellido = "Prueba", telefono = creado.GetProperty("telefono").GetString(),
            email = creado.GetProperty("email").GetString(), rol = Roles.Administrador, passwordActual = ApiFixture.AdminPassword
        };
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, $"/api/v1/empleados/{id}", Version(creado), ascenso)).EsperarAsync(HttpStatusCode.Forbidden);

        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Patch, $"/api/v1/empleados/{id}/activo", Version(creado),
            new { activo = false, motivo = "Prueba de la desactivación" })).EsperarAsync(HttpStatusCode.OK);
    }

    [Fact]
    public async Task LaRecuperacionSinTipo_SirveAlPersonal()
    {
        var (_, email, _) = await api.CrearEmpleadoAsync(Roles.Operario);
        var respuesta = await api.Cliente().PostAsJsonAsync("/api/v1/auth/recuperar", new { correo = email }).EsperarAsync(HttpStatusCode.Accepted);
        Assert.DoesNotContain("personal", respuesta.GetProperty("mensaje").GetString());
        var codigo = System.Text.RegularExpressions.Regex.Match(await UltimoCodigoAsync(email), @"\b(\d{6})\b").Groups[1].Value;

        await api.Cliente().PostAsJsonAsync("/api/v1/auth/restablecer", new { correo = email, codigo, password = "clave-del-personal-2" })
            .EsperarAsync(HttpStatusCode.NoContent);
        await api.Cliente().PostAsJsonAsync("/api/v1/auth/login", new { email, password = "clave-del-personal-2" }).EsperarAsync(HttpStatusCode.OK);
    }

    [Fact]
    public async Task LaRecuperacionSinTipo_SirveAlCliente()
    {
        var (_, correo, _) = await api.CrearClienteConfirmadoAsync();
        await api.Cliente().PostAsJsonAsync("/api/v1/auth/recuperar", new { correo }).EsperarAsync(HttpStatusCode.Accepted);
        var codigo = System.Text.RegularExpressions.Regex.Match(await UltimoCodigoAsync(correo), @"\b(\d{6})\b").Groups[1].Value;

        await api.Cliente().PostAsJsonAsync("/api/v1/auth/restablecer", new { correo, codigo, password = "clave-del-cliente-2" })
            .EsperarAsync(HttpStatusCode.NoContent);
        await api.Cliente().PostAsJsonAsync("/api/v1/auth/login-cliente", new { correo, password = "clave-del-cliente-2" }).EsperarAsync(HttpStatusCode.OK);
    }

    private Task<string> UltimoCodigoAsync(string para) => api.ConsultarAsync(db => db.CorreosSalientes.AsNoTracking()
        .Where(c => c.Destinatarios == para && c.Tipo == "recuperacion_cuenta").OrderByDescending(c => c.IdCorreo).Select(c => c.CuerpoTexto).FirstAsync());

    [Fact]
    public async Task RegenerarElQr_DejaSinServirAlAnterior()
    {
        var gestion = api.Cliente(await api.TokenAdminAsync());
        var antes = (await gestion.GetAsync("/api/v1/cartel-digital/qr").EsperarAsync(HttpStatusCode.OK)).GetProperty("codigo").GetString();
        await api.Cliente().GetAsync($"/api/v1/portada/qr/{antes}").EsperarAsync(HttpStatusCode.OK);

        var nuevo = (await gestion.PostAsync("/api/v1/cartel-digital/qr", null).EsperarAsync(HttpStatusCode.OK)).GetProperty("codigo").GetString();
        Assert.NotEqual(antes, nuevo);
        await api.Cliente().GetAsync($"/api/v1/portada/qr/{nuevo}").EsperarAsync(HttpStatusCode.OK);
        var vencido = await api.Cliente().GetAsync($"/api/v1/portada/qr/{antes}").EsperarAsync(HttpStatusCode.NotFound);
        Assert.Equal("qr_vencido", vencido.GetProperty("codigo").GetString());

        // El operario lo ve (para imprimirlo), pero no lo regenera.
        var operario = api.Cliente(await api.TokenEmpleadoAsync(Roles.Operario));
        await operario.GetAsync("/api/v1/cartel-digital/qr").EsperarAsync(HttpStatusCode.OK);
        await operario.PostAsync("/api/v1/cartel-digital/qr", null).EsperarAsync(HttpStatusCode.Forbidden);
    }

    // Pendiente de la Fase 9: un trabajador nunca tiene el mismo correo que un cliente (asi la recuperacion y el ingreso
    // unificados no tienen que elegir entre dos cuentas).
    [Fact]
    public async Task UnCorreo_NoPuedeSerDeUnTrabajadorYDeUnCliente()
    {
        var (_, correoCliente, _) = await api.CrearClienteConfirmadoAsync();
        var admin = api.Cliente(await api.TokenAdminAsync());
        var choque = await admin.PostAsJsonAsync("/api/v1/empleados", new
        {
            rut = api.Rut(), nombre = "Emp", apellido = "Prueba", telefono = api.Telefono(), email = correoCliente,
            password = ApiFixture.AdminPassword, rol = Roles.Operario, passwordActual = ApiFixture.AdminPassword
        }).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Contains("cliente", choque.GetProperty("error").GetString());

        var (_, correoEmpleado, _) = await api.CrearEmpleadoAsync(Roles.Operario);
        var telefono = api.Telefono();
        await api.Cliente().PostAsJsonAsync("/api/v1/auth/registro-cliente", api.Registro(telefono, correoEmpleado)).EsperarAsync(HttpStatusCode.Conflict);
        Assert.False(await api.ConsultarAsync(db => db.Clientes.AnyAsync(c => c.Email == correoEmpleado)));
    }

    // Pendiente de la Fase 9: si dos personas regeneran a la vez, la segunda se entera (409) en vez de dejar sin servir
    // el QR que la primera acaba de imprimir.
    [Fact]
    public async Task RegenerarElQr_ConUnCodigoQueYaCambio_Responde409()
    {
        var gestion = api.Cliente(await api.TokenAdminAsync());
        var actual = (await gestion.GetAsync("/api/v1/cartel-digital/qr").EsperarAsync(HttpStatusCode.OK)).GetProperty("codigo").GetString();
        var nuevo = (await gestion.PostAsJsonAsync("/api/v1/cartel-digital/qr", new { codigoActual = actual }).EsperarAsync(HttpStatusCode.OK))
            .GetProperty("codigo").GetString();
        var tarde = await gestion.PostAsJsonAsync("/api/v1/cartel-digital/qr", new { codigoActual = actual }).EsperarAsync(HttpStatusCode.Conflict);
        Assert.Equal("qr_cambiado", tarde.GetProperty("codigo").GetString());
        Assert.Equal(nuevo, (await gestion.GetAsync("/api/v1/cartel-digital/qr").EsperarAsync(HttpStatusCode.OK)).GetProperty("codigo").GetString());
    }

    // Pendiente de la Fase 10: un cuerpo JSON mal formado al regenerar el QR responde 400, no 500, y no cambia el codigo.
    [Fact]
    public async Task RegenerarElQr_ConUnCuerpoMalFormado_Responde400()
    {
        var gestion = api.Cliente(await api.TokenAdminAsync());
        var actual = (await gestion.GetAsync("/api/v1/cartel-digital/qr").EsperarAsync(HttpStatusCode.OK)).GetProperty("codigo").GetString();
        using var cuerpo = new StringContent("{\"codigoActual\": ", System.Text.Encoding.UTF8, "application/json");
        await gestion.PostAsync("/api/v1/cartel-digital/qr", cuerpo).EsperarAsync(HttpStatusCode.BadRequest);
        Assert.Equal(actual, (await gestion.GetAsync("/api/v1/cartel-digital/qr").EsperarAsync(HttpStatusCode.OK)).GetProperty("codigo").GetString());
    }

    // El codigo distingue mayusculas: otra combinacion no abre el QR vigente.
    [Fact]
    public async Task ElCodigoDelQr_DistingueMayusculas()
    {
        var gestion = api.Cliente(await api.TokenAdminAsync());
        var codigo = (await gestion.PostAsync("/api/v1/cartel-digital/qr", null).EsperarAsync(HttpStatusCode.OK)).GetProperty("codigo").GetString()!;
        var otro = new string(codigo.Select(c => char.IsUpper(c) ? char.ToLowerInvariant(c) : char.ToUpperInvariant(c)).ToArray());
        if (otro == codigo) return;   // solo digitos: no hay nada que invertir
        await api.Cliente().GetAsync($"/api/v1/portada/qr/{otro}").EsperarAsync(HttpStatusCode.NotFound);
        await api.Cliente().GetAsync($"/api/v1/portada/qr/{codigo}").EsperarAsync(HttpStatusCode.OK);
    }
}
