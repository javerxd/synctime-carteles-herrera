using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using LetrerosHerreraSYNCTIMEapi.Negocio.Cotizaciones;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 20 (Fase 5 del prompt maestro): las unidades de los materiales son una lista cerrada (la base la exige), la cantidad
// guarda 4 decimales y cada línea vale pesos enteros: la línea, el costo de materiales y el total coinciden.
[Collection(ApiCollection.Name)]
public sealed class UnidadesYRedondeoFase20Tests(ApiFixture api)
{
    private static object Cuerpo(params object[] lineas) => new
    {
        costoManoObra = 1000m, otrosCostos = 0m, costoInstalacion = 0m, costoTraslado = 0m, descuento = 0m, materiales = lineas,
    };

    [Fact]
    public async Task LaSemilla_QuedaConLasUnidadesNuevas()
    {
        var unidades = await api.ConsultarAsync(db => db.Materiales.Where(m => m.IdMaterial <= 5).OrderBy(m => m.IdMaterial)
            .Select(m => m.UnidadMedida).ToListAsync());
        Assert.Equal(["m²", "L", "m²", "m²", "m²"], unidades);
    }

    [Fact]
    public async Task LaBase_RechazaUnaUnidadFueraDeLaLista()
    {
        var error = await Assert.ThrowsAnyAsync<Exception>(() => api.ConsultarAsync(db => db.Database.ExecuteSqlRawAsync(
            "INSERT INTO materiales (nombre, unidad_medida, costo_unitario_aprox) VALUES (N'Rollo de prueba', N'm2', 100)")));
        Assert.Contains("ck_materiales_unidad", error.Message, StringComparison.Ordinal);
        // La comparación es exacta: «l» en minúscula tampoco pasa.
        error = await Assert.ThrowsAnyAsync<Exception>(() => api.ConsultarAsync(db => db.Database.ExecuteSqlRawAsync(
            "INSERT INTO materiales (nombre, unidad_medida, costo_unitario_aprox) VALUES (N'Rollo de prueba', N'l', 100)")));
        Assert.Contains("ck_materiales_unidad", error.Message, StringComparison.Ordinal);
    }

    /// <summary>Un bloque del script de la migración, desde <paramref name="desde"/> hasta <paramref name="hasta"/> incluido.</summary>
    private async Task<string> BloqueAsync(string desde, string hasta)
    {
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>()
            .GenerateScript("20261212111839_ResenasDeClientes", "20261212140205_UnidadesMaterialesYRedondeoClp")));
        var inicio = script.IndexOf(desde, StringComparison.Ordinal);
        var fin = script.IndexOf(hasta, inicio, StringComparison.Ordinal) + hasta.Length;
        return script[inicio..fin];
    }

    /// <summary>Corre <paramref name="accion"/> en una transacción que siempre se revierte (sin los CHECK de materiales, como una base sin migrar).</summary>
    private Task<T> EnTransaccionAsync<T>(Func<LetrerosHerreraSYNCTIMEapi.Models.LetrerosHerreradbContext, Task<T>> accion) => api.ConsultarAsync(async db =>
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        try
        {
            await db.Database.ExecuteSqlRawAsync(
                "ALTER TABLE materiales NOCHECK CONSTRAINT ck_materiales_unidad; ALTER TABLE materiales NOCHECK CONSTRAINT ck_materiales_costo_entero;");
            return await accion(db);
        }
        finally
        {
            await tx.RollbackAsync();
        }
    });

    private Task<string> VerificacionAsync() => BloqueAsync("DECLARE @desconocidas", "-- fin de la verificacion");

    [Fact]
    public async Task LaMigracion_SeDetieneConUnaUnidadSinMapeoSeguro_YNoLaConvierteEnUnidad()
    {
        var bloque = await VerificacionAsync();
        var error = await Assert.ThrowsAnyAsync<Exception>(() => EnTransaccionAsync(async db =>
        {
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO materiales (nombre, unidad_medida, costo_unitario_aprox) VALUES (N'Rollo de prueba fase 20', N'rollo', 100);");
            return await db.Database.ExecuteSqlRawAsync(bloque);
        }));
        Assert.Contains("«rollo» (1)", error.Message, StringComparison.Ordinal);
        Assert.False(await api.ConsultarAsync(db => db.Materiales.AnyAsync(m => m.Nombre == "Rollo de prueba fase 20")));
    }

    [Fact]
    public async Task LaMigracion_SeDetieneConUnCostoConDecimales()
    {
        var bloque = await VerificacionAsync();
        var error = await Assert.ThrowsAnyAsync<Exception>(() => EnTransaccionAsync(async db =>
        {
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO materiales (nombre, unidad_medida, costo_unitario_aprox) VALUES (N'Costo con centavos f20', N'm2', 100.5);");
            return await db.Database.ExecuteSqlRawAsync(bloque);
        }));
        Assert.Contains("costo de referencia con decimales", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task LaMigracion_MapeaPorNombre_SinEspaciosNiMayusculas_YConservaElCosto()
    {
        var mapeo = await BloqueAsync("UPDATE m SET unidad_medida = mapeo.nueva", "DATALENGTH(mapeo.nueva);");
        var filas = await EnTransaccionAsync(async db =>
        {
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO materiales (nombre, unidad_medida, costo_unitario_aprox) VALUES " +
                "(N'Mapeo f20 a', N' Litros ', 8901), (N'Mapeo f20 b', N'M2', 6500), (N'Mapeo f20 c', N'unidad ', 3500), (N'Mapeo f20 d', N'ML', 4200);");
            await db.Database.ExecuteSqlRawAsync(mapeo);
            return await db.Materiales.Where(m => m.Nombre.StartsWith("Mapeo f20")).OrderBy(m => m.Nombre)
                .Select(m => new { m.UnidadMedida, m.CostoUnitarioAprox }).ToListAsync();
        });
        Assert.Equal(["L", "m²", "unidad", "m"], filas.Select(f => f.UnidadMedida));
        Assert.Equal([8901m, 6500m, 3500m, 4200m], filas.Select(f => f.CostoUnitarioAprox));
    }

    [Theory]
    [InlineData("0.0001", "6500")] // 0,65 → 1
    [InlineData("0.5", "1")]       // 0,50 → 1 (la mitad, hacia arriba)
    [InlineData("1.5", "999")]     // 1.498,50 → 1.499
    [InlineData("14.495", "6500")] // 94.217,50 → 94.218
    [InlineData("4464.0900", "10")] // 44.640,90 → 44.641
    [InlineData("2.55", "8901")]   // 22.697,55 → 22.698
    [InlineData("99999.9999", "10000")] // 999.999.999 (la línea más grande que cabe bajo el tope del total)
    public async Task LaColumnaSubtotal_RedondeaIgualQueLaApi(string cantidadTexto, string costoTexto)
    {
        var cantidad = decimal.Parse(cantidadTexto, System.Globalization.CultureInfo.InvariantCulture);
        var costo = decimal.Parse(costoTexto, System.Globalization.CultureInfo.InvariantCulture);
        // Una cotización real donde poner la línea (la transacción la deshace; la cotización queda como la de cualquier prueba).
        var admin = api.Cliente(await api.TokenAdminAsync());
        var ficha = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{await api.CrearSolicitudAsync()}/cotizaciones",
            Cuerpo(new { idMaterial = 2, cantidad = 1m, costoUnitario = 100m })).EsperarAsync(HttpStatusCode.Created);
        var idCotizacion = ficha.GetProperty("idCotizacion").GetInt32();
        var enSql = await EnTransaccionAsync(async db =>
        {
            // Como literales (los valores son de la prueba): un parámetro decimal sin precisión viajaría con 2 decimales.
            await db.Database.ExecuteSqlRawAsync(
                $"INSERT INTO cotizacion_materiales (id_cotizacion, id_material, cantidad, costo_unitario) VALUES ({idCotizacion}, 1, {cantidadTexto}, {costoTexto})");
            return (await db.Database.SqlQuery<decimal>(
                $"SELECT TOP 1 subtotal AS Value FROM cotizacion_materiales ORDER BY id_cotizacion_material DESC").ToListAsync())[0];
        });
        Assert.Equal(ValidacionCotizacion.Subtotal(new EntradaMaterial(1, null, cantidad, costo)), enSql);
    }

    [Fact]
    public async Task ElMantenedor_SoloAceptaLasCincoUnidades()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var nombre = $"Pegamento {Guid.NewGuid():N}"[..24];
        var malo = await admin.PostAsJsonAsync("/api/v1/materiales", new { nombre, unidadMedida = "gramos", costoUnitarioAprox = 15m });
        Assert.Equal(HttpStatusCode.BadRequest, malo.StatusCode);
        var bueno = await admin.PostAsJsonAsync("/api/v1/materiales", new { nombre, unidadMedida = "g", costoUnitarioAprox = 15m })
            .EsperarAsync(HttpStatusCode.Created);
        Assert.Equal("g", bueno.GetProperty("unidadMedida").GetString());
    }

    [Fact]
    public async Task LaCotizacion_RedondeaCadaLineaAlPeso_YLosTotalesCoinciden()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var solicitud = await api.CrearSolicitudAsync();
        // 223 × 650 cm = 14,495 m² × $6.500 = $94.217,50 → $94.218. 2,55 L × $8.901 = $22.697,55 → $22.698.
        var area = new { idMaterial = 3, costoUnitario = 6500m, ancho = 223m, alto = 650m, unidadMedidas = "cm", piezas = 1m };
        var pintura = new { idMaterial = 2, cantidad = 2.55m, costoUnitario = 8901m, medidaAplicada = "lo que escribió el navegador" };
        var ficha = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{solicitud}/cotizaciones", Cuerpo(area, pintura))
            .EsperarAsync(HttpStatusCode.Created);

        var lineas = ficha.GetProperty("materiales");
        Assert.Equal(14.495m, lineas[0].GetProperty("cantidad").GetDecimal());
        Assert.Equal(94218m, lineas[0].GetProperty("subtotal").GetDecimal());
        Assert.Equal("223 × 650 cm × 1 = 14,495 m²", lineas[0].GetProperty("medidaAplicada").GetString());
        Assert.Equal(22698m, lineas[1].GetProperty("subtotal").GetDecimal());
        Assert.Equal("2,55 L", lineas[1].GetProperty("medidaAplicada").GetString());
        Assert.Equal(116916m, ficha.GetProperty("costoMaterialesTotal").GetDecimal());
        Assert.Equal(117916m, ficha.GetProperty("total").GetDecimal());

        var id = ficha.GetProperty("idCotizacion").GetInt32();
        var guardado = await api.ConsultarAsync(db => db.Cotizaciones.Where(c => c.IdCotizacion == id)
            .Select(c => new { c.CostoMaterialesTotal, c.TotalCotizacion, Cantidades = c.Materiales.OrderBy(m => m.IdCotizacionMaterial).Select(m => m.Cantidad).ToList() })
            .SingleAsync());
        Assert.Equal(116916m, guardado.CostoMaterialesTotal);
        Assert.Equal(117916m, guardado.TotalCotizacion);
        Assert.Equal([14.495m, 2.55m], guardado.Cantidades);
    }

    [Fact]
    public async Task UnaUnidad_NoAdmiteDecimales_YUnLitroHastaDos()
    {
        var admin = api.Cliente(await api.TokenAdminAsync());
        var solicitud = await api.CrearSolicitudAsync();
        var idUnidad = await api.ConsultarAsync(async db =>
        {
            var existente = await db.Materiales.Where(m => m.UnidadMedida == "unidad").Select(m => (int?)m.IdMaterial).FirstOrDefaultAsync();
            if (existente is int i)
                return i;
            var nuevo = new LetrerosHerreraSYNCTIMEapi.Models.Material { Nombre = "Foco LED de prueba", UnidadMedida = "unidad", CostoUnitarioAprox = 3500m };
            db.Materiales.Add(nuevo);
            await db.SaveChangesAsync();
            return nuevo.IdMaterial;
        });
        var respuesta = await admin.PostAsJsonAsync($"/api/v1/solicitudes/{solicitud}/cotizaciones",
            Cuerpo(new { idMaterial = idUnidad, cantidad = 1.5m, costoUnitario = 3500m }, new { idMaterial = 2, cantidad = 2.555m, costoUnitario = 100m }));
        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
        var errores = (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errores");
        Assert.True(errores.TryGetProperty("materiales[0].cantidad", out _));
        Assert.True(errores.TryGetProperty("materiales[1].cantidad", out _));
    }
}
