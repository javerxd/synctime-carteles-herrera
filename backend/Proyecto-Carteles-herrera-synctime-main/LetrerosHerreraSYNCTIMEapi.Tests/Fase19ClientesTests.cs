using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 19 (bloque D): el listado de clientes filtra por activos y «Crear cliente» muestra antes los parecidos.
[Collection(ApiCollection.Name)]
public sealed class Fase19ClientesTests(ApiFixture api)
{
    private async Task<(HttpClient Admin, JsonElement Cliente)> ClienteAsync(string nombre, string apellido, string? telefono = null)
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var cliente = await admin.PostAsJsonAsync("/api/v1/clientes", new { nombre, apellido, telefono = telefono ?? api.Telefono() })
            .EsperarAsync(HttpStatusCode.Created);
        return (admin, cliente);
    }

    // Los nombres solo admiten letras: el numero unico se escribe con letras (0→a … 9→j).
    private string Marca(string prefijo) => prefijo + string.Concat(api.Siguiente().ToString().Select(d => (char)('a' + d - '0')));

    private static IEnumerable<int> Ids(JsonElement lista) =>
        (lista.ValueKind == JsonValueKind.Array ? lista : lista.GetProperty("elementos")).EnumerateArray().Select(c => c.GetProperty("idCliente").GetInt32());

    [Fact]
    public async Task Listado_ConActivoTrue_NoMuestraAlDesactivado_YConFalseSolo_Inactivos()
    {
        var marca = Marca("Zeta");
        var (admin, activo) = await ClienteAsync("Ana", marca);
        var (_, inactivo) = await ClienteAsync("Luis", marca);
        var idInactivo = inactivo.GetProperty("idCliente").GetInt32();
        await admin.SendAsync(ApiFixture.ConVersion(HttpMethod.Put, $"/api/v1/clientes/{idInactivo}", inactivo.GetProperty("rowVersion").GetString()!,
            new { nombre = "Luis", apellido = marca, telefono = inactivo.GetProperty("telefono").GetString(), activo = false })).EsperarAsync(HttpStatusCode.OK);

        var activos = Ids(await admin.GetFromJsonAsync<JsonElement>($"/api/v1/clientes?q={marca}&activo=true")).ToList();
        Assert.Contains(activo.GetProperty("idCliente").GetInt32(), activos);
        Assert.DoesNotContain(idInactivo, activos);
        var inactivos = Ids(await admin.GetFromJsonAsync<JsonElement>($"/api/v1/clientes?q={marca}&activo=false")).ToList();
        Assert.Equal([idInactivo], inactivos);
        Assert.Equal(2, Ids(await admin.GetFromJsonAsync<JsonElement>($"/api/v1/clientes?q={marca}")).Count());
    }

    [Fact]
    public async Task Coincidencias_PorNombreApellidoOTelefono_DevuelveLosActivosParecidos()
    {
        var apellido = Marca("Ye");
        var telefono = api.Telefono();
        var (admin, mismoApellido) = await ClienteAsync("Rosa", apellido);
        var (_, mismoTelefono) = await ClienteAsync("Otro", Marca("Nadie"), telefono);
        var nombreRaro = Marca("Nombreraro");
        var (_, mismoNombre) = await ClienteAsync(nombreRaro, Marca("Xx"));

        var lista = await admin.GetFromJsonAsync<JsonElement>(
            $"/api/v1/clientes/coincidencias?nombre={nombreRaro}&apellido={apellido}&telefono={telefono}");
        var ids = Ids(lista).ToList();
        Assert.Contains(mismoApellido.GetProperty("idCliente").GetInt32(), ids);
        Assert.Contains(mismoTelefono.GetProperty("idCliente").GetInt32(), ids);
        Assert.Contains(mismoNombre.GetProperty("idCliente").GetInt32(), ids);
    }

    [Fact]
    public async Task Coincidencias_SinDatos_EsInvalido()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        await admin.GetAsync("/api/v1/clientes/coincidencias").EsperarAsync(HttpStatusCode.BadRequest);
    }
}
