using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// La base de estas pruebas la crean solo las migraciones, igual que un entorno nuevo.
[Collection(ApiCollection.Name)]
public sealed class MigracionTests(ApiFixture api)
{
    private Task<List<string>> Valores(string sql) =>
        api.ConsultarAsync(db => db.Database.SqlQueryRaw<string>(sql).ToListAsync());

    [Fact]
    public async Task Model_HasNoPendingChanges()
    {
        var hayCambios = await api.ConsultarAsync(db => Task.FromResult(db.Database.HasPendingModelChanges()));

        Assert.False(hayCambios, "El modelo cambio y falta generar una migracion.");
    }

    [Fact]
    public async Task FaceMigration_OnlyCreatesItsOwnTable()
    {
        var script = await api.ConsultarAsync(db => Task.FromResult(
            db.GetService<IMigrator>().GenerateScript("20261106031126_ObjetosProgramablesV6", "20261106094459_AgregarRostrosEmpleado")));

        Assert.Contains("CREATE TABLE [rostros_empleado]", script);
        Assert.Contains("CREATE UNIQUE INDEX [uq_rostros_empleado_vigente]", script);
        foreach (var prohibido in new[] { "ALTER TABLE", "DROP ", "UPDATE [", "DELETE FROM" })
            Assert.DoesNotContain(prohibido, script);
    }

    // Fase 4: la migracion solo agrega tablas nuevas. No toca datos ni tablas existentes, asi que no
    // puede fallar por lo que ya haya guardado en la base real cuando se aplique alli.
    [Fact]
    public async Task ServiciosComunes_SoloCreaSusTablas()
    {
        var script = await api.ConsultarAsync(db => Task.FromResult(
            db.GetService<IMigrator>().GenerateScript("20261113010201_HistorialDePagos", "20261113111453_ServiciosComunes")));

        Assert.Contains("CREATE TABLE [correos_salientes]", script);
        Assert.Contains("CREATE TABLE [consentimientos]", script);
        Assert.Contains("CREATE TABLE [imagenes]", script);
        foreach (var prohibido in new[] { "ALTER TABLE", "DROP ", "UPDATE [", "DELETE FROM" })
            Assert.DoesNotContain(prohibido, script);
    }

    // Fase 5: agrega columnas y una tabla. No borra tablas, columnas ni filas, asi que tampoco puede
    // perder datos de la base real al aplicarse alli.
    [Fact]
    public async Task PortadaPublica_SoloAgrega()
    {
        var script = await api.ConsultarAsync(db => Task.FromResult(
            db.GetService<IMigrator>().GenerateScript("20261113111453_ServiciosComunes", "20261113154234_PortadaPublica")));

        Assert.Contains("CREATE TABLE [consultas_contacto]", script);
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM", "UPDATE [" })
            Assert.DoesNotContain(prohibido, script);
    }

    // Fase 6: solo crea las tablas de sesiones y codigos, agrega una columna y una regla. En la base real
    // no hay cuentas de cliente sin correo (consultado el 13-11-2026), asi que la regla no choca con datos.
    [Fact]
    public async Task CuentasYSesion_SoloAgrega()
    {
        var script = await api.ConsultarAsync(db => Task.FromResult(
            db.GetService<IMigrator>().GenerateScript("20261113154234_PortadaPublica", "20261114002321_CuentasYSesion")));

        Assert.Contains("CREATE TABLE [tokens_renovacion]", script);
        Assert.Contains("CREATE TABLE [codigos_cuenta]", script);
        Assert.Contains("ck_clientes_cuenta_con_correo", script);
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM", "UPDATE [" })
            Assert.DoesNotContain(prohibido, script);
    }

    // Fase 7: crea adjuntos_solicitud y solicitudes_historial, agrega solicitudes.huella_ip y amplia tres
    // textos (descripcion general 500 -> 2000, motivo 250 -> 500, descripcion del item 300 -> 500). Ampliar
    // no pierde datos; en la base demo se consulto antes (14-11-2026) que nada choca con la migracion.
    [Fact]
    public async Task SolicitudesYAdjuntos_SoloAgrega()
    {
        var script = await api.ConsultarAsync(db => Task.FromResult(
            db.GetService<IMigrator>().GenerateScript("20261114002321_CuentasYSesion", "20261114035839_SolicitudesYAdjuntos")));

        Assert.Contains("CREATE TABLE [adjuntos_solicitud]", script);
        Assert.Contains("CREATE TABLE [solicitudes_historial]", script);
        Assert.Contains("ADD [huella_ip] char(64) NULL", script);
        Assert.Contains("ALTER COLUMN [descripcion_general] nvarchar(2000) NULL", script);
        Assert.Contains("ALTER COLUMN [motivo_rechazo] nvarchar(500) NULL", script);
        Assert.Contains("ALTER COLUMN [descripcion] nvarchar(500) NOT NULL", script);
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM", "UPDATE [" })
            Assert.DoesNotContain(prohibido, script);
    }

    // Fase 8: agrega columnas, la tabla pedidos_historial, indices unicos y reglas, y reescribe el trigger de
    // pagos (los abonos anulados no suman). Amplia tres textos. Antes de cada regla completa los datos que ya
    // existen (respuesta de las cotizaciones respondidas, motivo de los pedidos anulados, historial de cada
    // pedido); en la base demo se consulto antes (14-11-2026) que nada choca. No borra tablas, columnas ni filas.
    [Fact]
    public async Task CotizacionesYPedidos_SoloAgrega()
    {
        const string ultima = Fase8;
        Assert.Contains(ultima, await api.ConsultarAsync(db => Task.FromResult(db.Database.GetMigrations().ToList())));
        var script = await api.ConsultarAsync(db => Task.FromResult(
            db.GetService<IMigrator>().GenerateScript("20261114035839_SolicitudesYAdjuntos", ultima)));

        Assert.Contains("CREATE TABLE [pedidos_historial]", script);
        Assert.Contains("ADD [row_version] rowversion NOT NULL", script);
        Assert.Contains("CREATE UNIQUE INDEX [uq_cotizaciones_una_pendiente]", script);
        Assert.Contains("CREATE UNIQUE INDEX [uq_pedidos_cotizacion]", script);
        Assert.Contains("ALTER COLUMN [observaciones] nvarchar(2000) NULL", script);
        Assert.Contains("WHERE anulado = 0", script);
        // Cada regla nueva va despues del relleno que la hace cumplir.
        Assert.True(script.IndexOf("via_respuesta = N'presencial'", StringComparison.Ordinal) < script.IndexOf("ck_cotizaciones_respuesta", StringComparison.Ordinal));
        Assert.True(script.IndexOf("N'Anulado antes de la fase 8'", StringComparison.Ordinal) < script.IndexOf("ck_pedidos_anulacion", StringComparison.Ordinal));
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM" })
            Assert.DoesNotContain(prohibido, script, StringComparison.Ordinal);
    }

    // Revertir la fase 8 nunca destruye datos en silencio: si hay abonos anulados o textos que no caben en las
    // columnas anteriores, se detiene (THROW) antes de tocar nada. No borra filas.
    [Fact]
    public async Task RevertirCotizacionesYPedidos_SeDetieneAntesDePerderDatos()
    {
        const string ultima = Fase8;
        var abajo = await api.ConsultarAsync(db => Task.FromResult(
            db.GetService<IMigrator>().GenerateScript(ultima, "20261114035839_SolicitudesYAdjuntos")));

        Assert.Contains("THROW 50081", abajo, StringComparison.Ordinal);
        Assert.Contains("THROW 50082", abajo, StringComparison.Ordinal);
        // El unico DELETE es el del propio historial de migraciones de EF.
        Assert.Equal(["DELETE FROM [__EFMigrationsHistory]"],
            System.Text.RegularExpressions.Regex.Matches(abajo, @"DELETE FROM \S+").Select(m => m.Value));
        Assert.True(abajo.IndexOf("THROW 50082", StringComparison.Ordinal) < abajo.IndexOf("DROP COLUMN", StringComparison.Ordinal));
    }

    private const string Fase8 = "20261114220104_CotizacionesYPedidos";

    // Fase 9: la migracion MantenedoresYAvisos solo agrega (columnas de version, tablas nuevas, indices y
    // reglas) y amplia textos. No borra tablas, columnas ni filas.
    [Fact]
    public async Task MantenedoresYAvisos_SoloAgrega()
    {
        const string ultima = Fase9;
        Assert.Contains(ultima, await api.ConsultarAsync(db => Task.FromResult(db.Database.GetMigrations().ToList())));
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(Fase8, ultima)));

        Assert.Contains("CREATE TABLE [destinatarios_avisos]", script);
        Assert.Contains("CREATE TABLE [destinatarios_avisos_historial]", script);
        Assert.Contains("CREATE TABLE [disponibilidad_empleados]", script);
        Assert.Contains("CREATE UNIQUE INDEX [uq_destinatarios_avisos_vigente]", script);
        Assert.Contains("ck_horarios_cerrado", script);
        foreach (var tabla in new[] { "categorias", "productos", "catalogo", "materiales", "empleados", "clientes" })
            Assert.Contains($"ALTER TABLE [{tabla}] ADD [row_version] rowversion NOT NULL", script);
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM" })
            Assert.DoesNotContain(prohibido, script, StringComparison.Ordinal);
    }

    // Revertir la fase 9 se detiene (THROW) si ya hay destinos de avisos, historial o franjas guardados, o
    // textos que no caben en las columnas anteriores. No borra filas.
    [Fact]
    public async Task RevertirMantenedoresYAvisos_SeDetieneAntesDePerderDatos()
    {
        const string ultima = Fase9;
        var abajo = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(ultima, Fase8)));

        Assert.Contains("THROW 50090", abajo, StringComparison.Ordinal);
        Assert.Contains("THROW 50091", abajo, StringComparison.Ordinal);
        Assert.Equal(["DELETE FROM [__EFMigrationsHistory]"],
            System.Text.RegularExpressions.Regex.Matches(abajo, @"DELETE FROM \S+").Select(m => m.Value));
        Assert.True(abajo.IndexOf("THROW 50090", StringComparison.Ordinal) < abajo.IndexOf("DROP TABLE", StringComparison.Ordinal));
    }

    private const string Fase9 = "20261115021638_MantenedoresYAvisos";
    private const string Fase10 = "20261115131307_RostroConPruebaDeVida";

    // Seguimiento de la fase 10: RostroMuestrasPorLado solo reemplaza la regla de las muestras para admitir el
    // formato 3 (muestras atadas a su lado). No toca filas, tablas ni columnas.
    private const string Fase10b = "20261115151730_RostroMuestrasPorLado";
    private const string Fase11 = "20261116002312_NotificacionesYAuditoria";
    private const string Fase12b = "20261117043056_CatalogoRealDelTaller";
    private const string Fase12c = "20261117044730_IndicadoresDashboard";

    [Fact]
    public async Task RostroMuestrasPorLado_SoloCambiaLaRegla()
    {
        const string ultima = Fase10b;
        Assert.Contains(ultima, await api.ConsultarAsync(db => Task.FromResult(db.Database.GetMigrations().ToList())));
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(Fase10, ultima)));

        Assert.Contains("ADD CONSTRAINT [ck_rostros_empleado_muestras] CHECK", script);
        Assert.Contains("formato_muestras IN (2, 3)", script);
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM", "UPDATE [", "ADD [" })
            Assert.DoesNotContain(prohibido, script, StringComparison.Ordinal);
    }

    [Fact]
    public async Task RevertirRostroMuestrasPorLado_SeDetieneSiHayRostrosDeFormato3()
    {
        const string ultima = Fase10b;
        var abajo = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(ultima, Fase10)));

        Assert.Contains("THROW 50110", abajo, StringComparison.Ordinal);
        Assert.True(abajo.IndexOf("THROW 50110", StringComparison.Ordinal) < abajo.IndexOf("DROP CONSTRAINT [ck_rostros_empleado_muestras]", StringComparison.Ordinal));
        Assert.Contains("formato_muestras = 2 AND", abajo);
        Assert.Equal(["DELETE FROM [__EFMigrationsHistory]"],
            System.Text.RegularExpressions.Regex.Matches(abajo, @"DELETE FROM \S+").Select(m => m.Value));
    }

    // Fase 11: NotificacionesYAuditoria solo agrega columnas (con valor por defecto o nulas), dos tablas, indices,
    // reglas y el trigger de la bitacora. Las dos reglas que reemplaza solo se amplian. No borra tablas, columnas ni filas.
    [Fact]
    public async Task NotificacionesYAuditoria_SoloAgrega()
    {
        const string ultima = Fase11;
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(Fase10b, ultima)));

        Assert.Contains("CREATE TABLE [auditoria]", script);
        Assert.Contains("CREATE TABLE [claves_idempotencia]", script);
        Assert.Contains("CREATE TRIGGER dbo.trg_auditoria_inmutable", script);
        Assert.Contains("CREATE UNIQUE INDEX [uq_claves_idempotencia]", script);
        Assert.Contains("ck_destinatarios_avisos_preferencia", script);
        foreach (var tabla in new[] { "horarios_atencion", "cartel_digital", "destinatarios_avisos" })
            Assert.Contains($"ALTER TABLE [{tabla}] ADD [row_version] rowversion NOT NULL", script);
        Assert.Contains("'avisos_estado'", script);
        Assert.Contains("'preferencia'", script);
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM", "UPDATE [" })
            Assert.DoesNotContain(prohibido, script, StringComparison.Ordinal);
    }

    // Fase 12B: CatalogoRealDelTaller agrega columnas, dos tablas y una regla, y reemplaza el catalogo de prueba. Borra
    // SOLO productos y categorias (despues de reasignar lo que los usa) y nunca filas de otras tablas.
    [Fact]
    public async Task CatalogoRealDelTaller_SoloBorraElCatalogoViejo()
    {
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(Fase11, Fase12b)));

        Assert.Contains("CREATE TABLE [producto_medidas_fijas]", script);
        Assert.Contains("CREATE TABLE [producto_opciones]", script);
        Assert.Contains("ck_productos_medidas", script);
        Assert.Contains("ADD [opciones] nvarchar(500) NULL", script);
        // Lo que usa un producto viejo se reasigna ANTES de borrarlo.
        Assert.True(script.IndexOf("UPDATE dbo.catalogo SET id_producto = CASE", StringComparison.Ordinal)
            < script.IndexOf("DELETE FROM dbo.productos WHERE id_producto < 1000", StringComparison.Ordinal));
        Assert.True(script.IndexOf("UPDATE dbo.solicitud_detalles SET id_producto = CASE", StringComparison.Ordinal)
            < script.IndexOf("DELETE FROM dbo.productos WHERE id_producto < 1000", StringComparison.Ordinal));
        foreach (var borrado in System.Text.RegularExpressions.Regex.Matches(script, @"DELETE FROM \S+").Select(m => m.Value).Distinct())
            Assert.Contains(borrado, new[] { "DELETE FROM dbo.productos", "DELETE FROM dbo.categorias", "DELETE FROM [__EFMigrationsHistory]" });
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN" })
            Assert.DoesNotContain(prohibido, script, StringComparison.Ordinal);
    }

    // Fase 14A: IngresoConGoogle solo agrega la tabla de identidades (con sus dos indices unicos y su CHECK); no toca nada existente.
    [Fact]
    public async Task IngresoConGoogle_SoloCreaLaTablaDeIdentidades()
    {
        var migraciones = await api.ConsultarAsync(db => Task.FromResult(db.Database.GetMigrations().ToList()));
        var anterior = "20261120231956_ExportacionesDeReportes";
        Assert.Equal("IngresoConGoogle", migraciones[migraciones.IndexOf(anterior) + 1][15..]);
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(anterior, migraciones[migraciones.IndexOf(anterior) + 1])));

        Assert.Contains("CREATE TABLE [identidades_externas]", script);
        Assert.Contains("uq_identidades_externas_sub", script);
        Assert.Contains("uq_identidades_externas_cliente", script);
        Assert.Contains("ck_identidades_externas_proveedor", script);
        Assert.DoesNotContain("DROP ", script);
        Assert.DoesNotContain("ALTER TABLE [clientes]", script);
        Assert.DoesNotContain("ALTER TABLE [auditoria]", script);
        Assert.DoesNotContain("DELETE FROM", script);
        // La columna del sub es binaria: «a» y «A» son identidades distintas.
        Assert.Contains("COLLATE Latin1_General_BIN2", script);
    }

    // Fase 14C: GoogleParaPersonal agrega la columna del empleado, su CHECK, su FK y los indices filtrados; no borra tablas ni columnas ni filas.
    [Fact]
    public async Task GoogleParaPersonal_SoloAmplíaLaTablaDeIdentidades()
    {
        var migraciones = await api.ConsultarAsync(db => Task.FromResult(db.Database.GetMigrations().ToList()));
        var anterior = migraciones.Single(m => m.EndsWith("_IngresoConGoogle", StringComparison.Ordinal));
        var propia = migraciones[migraciones.IndexOf(anterior) + 1];
        Assert.Equal("GoogleParaPersonal", propia[15..]);
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(anterior, propia)));

        Assert.Contains("id_empleado", script);
        Assert.Contains("ck_identidades_externas_destino", script);
        Assert.Contains("fk_identidades_externas_empleado", script);
        Assert.Contains("uq_identidades_externas_empleado", script);
        // Los indices por cuenta son filtrados: con nulos, uno normal solo admitiria una fila.
        Assert.Contains("[id_cliente] IS NOT NULL", script);
        Assert.Contains("[id_empleado] IS NOT NULL", script);
        Assert.DoesNotContain("DROP TABLE", script);
        Assert.DoesNotContain("DROP COLUMN", script);
        Assert.DoesNotContain("DELETE FROM", script);
        Assert.DoesNotContain("ALTER TABLE [clientes]", script);
        Assert.DoesNotContain("ALTER TABLE [empleados]", script);
    }

    // Fase 12B: IndicadoresDashboard crea tres vistas e indices y reemplaza el trigger de la bitacora. No borra tablas, columnas
    // ni filas (solo reemplaza un indice por otro que lo cubre) y el trigger sigue rechazando todo salvo borrar la IP vieja.
    [Fact]
    public async Task IndicadoresDashboard_SoloAgregaVistasEIndices_YElTriggerSoloAdmiteBorrarLaIp()
    {
        // Fase 13A: ya no es la ultima (la sigue ExportacionesDeReportes); lo que importa es que exista y siga en su lugar.
        var migraciones = await api.ConsultarAsync(db => Task.FromResult(db.Database.GetMigrations().ToList()));
        Assert.Contains(Fase12c, migraciones);
        Assert.Equal("20261120231956_ExportacionesDeReportes", migraciones[migraciones.IndexOf(Fase12c) + 1]);
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(Fase12b, Fase12c)));

        foreach (var vista in new[] { "vw_indicadores_pedidos", "vw_indicadores_solicitudes", "vw_indicadores_items" })
            Assert.Contains($"CREATE OR ALTER VIEW dbo.{vista}", script);
        foreach (var indice in new[] { "ix_pedidos_indicadores_fecha", "ix_pedidos_entrega_real", "ix_auditoria_ip_vigente" })
            Assert.Contains($"CREATE INDEX [{indice}]", script);
        Assert.DoesNotContain("SELECT *", script, StringComparison.Ordinal);
        Assert.Contains("CREATE OR ALTER TRIGGER dbo.trg_auditoria_inmutable", script);
        Assert.Contains("DATEADD(DAY, -90, SYSDATETIMEOFFSET())", script);
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM", "UPDATE [" })
            Assert.DoesNotContain(prohibido, script, StringComparison.Ordinal);
    }

    // Revertir la fase 11 se detiene (THROW) si la bitacora, las claves o las columnas nuevas tienen datos. No borra filas.
    [Fact]
    public async Task RevertirNotificacionesYAuditoria_SeDetieneAntesDePerderDatos()
    {
        const string ultima = Fase11;
        var abajo = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(ultima, Fase10b)));

        foreach (var codigo in new[] { "THROW 50120", "THROW 50121", "THROW 50122", "THROW 50123" })
        {
            Assert.Contains(codigo, abajo, StringComparison.Ordinal);
            Assert.True(abajo.IndexOf(codigo, StringComparison.Ordinal) < abajo.IndexOf("DROP TABLE", StringComparison.Ordinal));
            Assert.True(abajo.IndexOf(codigo, StringComparison.Ordinal) < abajo.IndexOf("DROP COLUMN", StringComparison.Ordinal));
        }
        Assert.Equal(["DELETE FROM [__EFMigrationsHistory]"],
            System.Text.RegularExpressions.Regex.Matches(abajo, @"DELETE FROM \S+").Select(m => m.Value));
    }

    // La base admite los formatos 2 y 3, con las mismas reglas, y ningun otro.
    [Fact]
    public async Task LaRegla_AdmiteLosFormatos2Y3_YNingunOtro()
    {
        var definicion = Assert.Single(await Valores("SELECT definition AS Value FROM sys.check_constraints WHERE name = 'ck_rostros_empleado_muestras'"));

        Assert.Contains("[formato_muestras]=(2)", definicion);
        Assert.Contains("[formato_muestras]=(3)", definicion);
        Assert.DoesNotContain("(4)", definicion);
    }

    // Fase 10: RostroConPruebaDeVida solo agrega columnas nulas a rostros_empleado, dos tablas, indices y reglas.
    // No borra tablas, columnas ni filas, y no cambia las filas existentes.
    [Fact]
    public async Task RostroConPruebaDeVida_SoloAgrega()
    {
        const string ultima = Fase10;
        Assert.Contains(ultima, await api.ConsultarAsync(db => Task.FromResult(db.Database.GetMigrations().ToList())));
        var script = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(Fase9, ultima)));

        Assert.Contains("CREATE TABLE [desafios_rostro]", script);
        Assert.Contains("CREATE TABLE [calibracion_rostro]", script);
        Assert.Contains("CREATE UNIQUE INDEX [uq_desafios_rostro_token]", script);
        foreach (var columna in new[] { "descriptor_frente] varbinary(1024) NULL", "descriptor_izquierda] varbinary(1024) NULL", "descriptor_derecha] varbinary(1024) NULL",
                     "id_empleado_registra] int NULL", "formato_muestras] tinyint NULL" })
            Assert.Contains($"ALTER TABLE [rostros_empleado] ADD [{columna}", script);
        foreach (var prohibido in new[] { "DROP TABLE", "DROP COLUMN", "DELETE FROM", "UPDATE [" })
            Assert.DoesNotContain(prohibido, script, StringComparison.Ordinal);
    }

    // Revertir la fase 10 se detiene (THROW) si hay desafios, mediciones o rostros con las columnas nuevas. No borra filas.
    [Fact]
    public async Task RevertirRostroConPruebaDeVida_SeDetieneAntesDePerderDatos()
    {
        const string ultima = Fase10;
        var abajo = await api.ConsultarAsync(db => Task.FromResult(db.GetService<IMigrator>().GenerateScript(ultima, Fase9)));

        Assert.Contains("THROW 50100", abajo, StringComparison.Ordinal);
        Assert.Contains("THROW 50101", abajo, StringComparison.Ordinal);
        Assert.Equal(["DELETE FROM [__EFMigrationsHistory]"],
            System.Text.RegularExpressions.Regex.Matches(abajo, @"DELETE FROM \S+").Select(m => m.Value));
        Assert.True(abajo.IndexOf("THROW 50101", StringComparison.Ordinal) < abajo.IndexOf("DROP TABLE", StringComparison.Ordinal));
        Assert.True(abajo.IndexOf("THROW 50101", StringComparison.Ordinal) < abajo.IndexOf("DROP COLUMN", StringComparison.Ordinal));
    }

    // Fase 8: un abono anulado deja de sumar, y la base no deja reactivarlo.
    [Fact]
    public async Task ElTrigger_NoSumaLosAbonosAnulados_YNoDejaReactivarlos()
    {
        var pedido = await api.CrearPedidoAsync(50_000);
        var id = pedido.GetProperty("idPedido").GetInt32();
        var idAdmin = await api.IdAdminAsync();
        await api.ConsultarAsync(db => db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO dbo.pagos (id_pedido, monto, medio_pago, id_empleado_registra) VALUES ({id}, 20000, N'efectivo', {idAdmin}), ({id}, 5000, N'efectivo', {idAdmin})"));
        Task<int> AbonadoAsync() => api.ConsultarAsync(db => db.Pedidos.AsNoTracking().Where(p => p.IdPedido == id).Select(p => p.MontoAbonado).SingleAsync());
        Assert.Equal(25_000, await AbonadoAsync());

        await api.ConsultarAsync(db => db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE dbo.pagos SET anulado = 1, motivo_anulacion = N'Mal ingresado', id_empleado_anula = {idAdmin}, fecha_anulacion = SYSDATETIMEOFFSET()
            WHERE id_pedido = {id} AND monto = 5000
            """));
        Assert.Equal(20_000, await AbonadoAsync());

        await Assert.ThrowsAnyAsync<System.Data.Common.DbException>(() => api.ConsultarAsync(db => db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE dbo.pagos SET anulado = 0, motivo_anulacion = NULL, id_empleado_anula = NULL, fecha_anulacion = NULL
            WHERE id_pedido = {id} AND monto = 5000
            """)));
        Assert.Equal(20_000, await AbonadoAsync());
    }

    [Fact]
    public async Task Migrations_CreateTriggerViewAndProcedure()
    {
        var objetos = await Valores("SELECT name AS Value FROM sys.objects WHERE type IN ('TR', 'V', 'P')");

        Assert.Contains("trg_cotizacion_materiales_recalcular_total", objetos);
        Assert.Contains("trg_pagos_recalcular_monto_abonado", objetos);
        Assert.Contains("vw_metricas_conversion_online", objetos);
        Assert.Contains("sp_depurar_solicitudes_no_concretadas", objetos);
        Assert.Contains("trg_auditoria_inmutable", objetos);
    }

    [Fact]
    public async Task LasExportaciones_SoloSonDelDashboard_EnExcelOPdf()
    {
        // Fase 20 (Fase 11): los reportes operativo, gerencial y parametrizable, y el CSV, se eliminaron.
        var reporte = (await Valores("SELECT definition AS Value FROM sys.check_constraints WHERE name = 'ck_trabajos_exportacion_reporte'")).Single();
        var formato = (await Valores("SELECT definition AS Value FROM sys.check_constraints WHERE name = 'ck_trabajos_exportacion_formato'")).Single();

        Assert.Contains("'dashboard'", reporte);
        Assert.DoesNotContain("operativo", reporte);
        Assert.Contains("'xlsx'", formato);
        Assert.Contains("'pdf'", formato);
        Assert.DoesNotContain("csv", formato);
    }

    [Fact]
    public async Task Migrations_CreateEveryCheckConstraint()
    {
        var restricciones = await Valores("SELECT name AS Value FROM sys.check_constraints");

        Assert.Equal(91, restricciones.Count);   // 69 + las 6 de trabajos_exportacion (fase 13A) + la del proveedor de identidades_externas (fase 14A) + la del destino (fase 14C) + ck_cot_mat_medidas (fase 19) + 3 de la portada (fase 20) + 3 de unidades y redondeo (fase 20, Fase 5) + ck_adjuntos_solicitud_letrero (fase 20, Fase 7) + 2 de descuento e instalación (fase 20, Fase 8) + 4 de las reseñas de Google (fase 20, Fase 10)
        // Fase 20 (Fase 10): estrellas de 1 a 5, y un solo resumen de Google con nota de 1,0 a 5,0 y total positivo.
        foreach (var nombre in new[] { "ck_testimonios_estrellas", "ck_resumen_resenas_google_unico", "ck_resumen_resenas_google_nota", "ck_resumen_resenas_google_total" })
            Assert.Contains(nombre, restricciones);
        // Fase 20: el orden y el encuadre de las tarjetas de «Sobre nosotros», y una sola fila de trayectoria.
        foreach (var nombre in new[] { "ck_nosotros_tarjetas_orden", "ck_nosotros_tarjetas_encuadre", "ck_trayectoria_unica" })
            Assert.Contains(nombre, restricciones);
        foreach (var nombre in new[] { "ck_trabajos_exportacion_reporte", "ck_trabajos_exportacion_formato", "ck_trabajos_exportacion_estado",
            "ck_trabajos_exportacion_intentos", "ck_trabajos_exportacion_listo", "ck_trabajos_exportacion_fallido", "ck_identidades_externas_proveedor", "ck_identidades_externas_destino", "ck_cot_mat_medidas" })
            Assert.Contains(nombre, restricciones);
        // Fase 12B: limites de medidas del producto y medidas fijas.
        foreach (var nombre in new[] { "ck_productos_medidas", "ck_producto_medidas_fijas" })
            Assert.Contains(nombre, restricciones);
        // Fase 11: preferencia de los destinos de avisos, quien en la bitacora y las claves de idempotencia.
        foreach (var nombre in new[] { "ck_destinatarios_avisos_preferencia", "ck_auditoria_quien", "ck_claves_idempotencia_tipo_usuario", "ck_claves_idempotencia_vence" })
            Assert.Contains(nombre, restricciones);
        // Fase 10: muestras completas mientras el rostro este vigente, orden y vigencia del desafio, etiqueta de la calibracion.
        foreach (var nombre in new[] { "ck_rostros_empleado_muestras", "ck_desafios_rostro_orden", "ck_desafios_rostro_vigencia", "ck_calibracion_rostro_etiqueta" })
            Assert.Contains(nombre, restricciones);
        // Fase 9: un dia cerrado no guarda horas; franjas validas; destinos de avisos con estado, enlace y correo.
        foreach (var nombre in new[] { "ck_horarios_cerrado", "ck_disponibilidad_dia", "ck_disponibilidad_rango", "ck_destinatarios_avisos_estado",
                     "ck_destinatarios_avisos_enlace", "ck_destinatarios_avisos_correo", "ck_destinatarios_avisos_historial_accion" })
            Assert.Contains(nombre, restricciones);
        // Fase 8: montos enteros en la cotizacion, respuesta con fecha y via, anulacion de pedidos y abonos con
        // sus datos, y estados validos en el historial del pedido.
        foreach (var nombre in new[] { "ck_cotizaciones_montos_enteros", "ck_cotizaciones_respuesta", "ck_cotizaciones_via", "ck_cot_mat_costo_entero",
                     "ck_pedidos_anulacion", "ck_pagos_anulacion", "ck_pedidos_historial_estados" })
            Assert.Contains(nombre, restricciones);
        // Fase 7: un adjunto tiene un solo autor, solo esta vinculado con fecha, y es imagen (con medidas) o PDF.
        foreach (var nombre in new[] { "ck_adjuntos_solicitud_autor", "ck_adjuntos_solicitud_vinculo", "ck_adjuntos_solicitud_tipo",
                     "ck_adjuntos_solicitud_bytes", "ck_adjuntos_solicitud_medidas", "ck_solicitudes_historial_estados", "ck_solicitudes_historial_actor" })
            Assert.Contains(nombre, restricciones);
        // Fase 6: no hay cuenta web de cliente sin correo.
        Assert.Contains("ck_clientes_cuenta_con_correo", restricciones);
        // Fase 5: un logo de cliente no se muestra sin autorizacion, y la autorizacion dice quien y cuando.
        Assert.Contains("ck_catalogo_logo", restricciones);
        Assert.Contains("ck_catalogo_autorizacion_logo", restricciones);
        // Fase 4: cola de correo, consentimientos e imagenes.
        Assert.Contains("ck_correos_salientes_estado", restricciones);
        Assert.Contains("ck_correos_salientes_intentos", restricciones);
        Assert.Contains("ck_consentimientos_tipo", restricciones);
        Assert.Contains("ck_consentimientos_titular", restricciones);
        Assert.Contains("ck_consentimientos_revocacion", restricciones);
        Assert.Contains("ck_imagenes_medidas", restricciones);
        Assert.Contains("ck_pedidos_montos_enteros", restricciones);
        // Historial de abonos: cada pago es positivo y usa un medio conocido.
        Assert.Contains("ck_pagos_monto", restricciones);
        Assert.Contains("ck_pagos_medio_pago", restricciones);
        // Revision de la profesora guia: el pedido separa su estado operativo de su estado de pago.
        Assert.Contains("ck_pedidos_estado_pedido", restricciones);
        Assert.Contains("ck_pedidos_monto_abonado", restricciones);
        Assert.Contains("ck_pedidos_origen", restricciones);
        Assert.DoesNotContain("ck_pedidos_estado", restricciones);
    }

    [Fact]
    public async Task RoleCheck_KeepsEnyeIntact()
    {
        var definicion = Assert.Single(await Valores("SELECT definition AS Value FROM sys.check_constraints WHERE name = 'ck_empleados_rol'"));

        Assert.Contains("dueño", definicion);
        Assert.DoesNotContain("diseñador", definicion);
    }

    [Fact]
    public async Task Migrations_CascadeOnlyWhereTheScriptDoes()
    {
        var enCascada = await Valores("SELECT name AS Value FROM sys.foreign_keys WHERE delete_referential_action_desc <> 'NO_ACTION'");

        // Fase 6: las sesiones y los codigos de una cuenta desaparecen con ella.
        // Fase 7: los adjuntos y el historial de una solicitud se van con ella (sp_depurar_solicitudes_no_concretadas).
        Assert.Equal(
            ["fk_adjuntos_solicitud_solicitud", "fk_codigos_cuenta_cliente", "fk_codigos_cuenta_empleado", "fk_cot_mat_cotizacion", "fk_cotizaciones_solicitud",
             // Fase 14A: la identidad de Google se va con su cuenta.
             // Fase 14C: la del empleado tambien.
             "fk_identidades_externas_cliente", "fk_identidades_externas_empleado", "fk_producto_medidas_fijas_producto", "fk_producto_opciones_producto",
             // Fase 20 (Fase 10): sin «Valóranos!», las reseñas ya no dependen de un pedido.
             "fk_sol_detalles_solicitud", "fk_solicitudes_historial_solicitud",
             "fk_tokens_renovacion_cliente", "fk_tokens_renovacion_empleado"],
            enCascada.Order());
    }

    [Fact]
    public async Task Database_UsesSpanishCollation()
    {
        var collation = Assert.Single(await Valores("SELECT CONVERT(nvarchar(128), collation_name) AS Value FROM sys.databases WHERE name = DB_NAME()"));

        Assert.Equal("Modern_Spanish_CI_AS", collation);
    }

    [Fact]
    public async Task EmployeeEmail_IsRequired()
    {
        var nulable = Assert.Single(await Valores("SELECT CONVERT(nvarchar(5), is_nullable) AS Value FROM sys.columns WHERE object_id = OBJECT_ID('dbo.empleados') AND name = 'email'"));

        Assert.Equal("0", nulable);
    }

    [Fact]
    public async Task SeedData_KeepsAccentsAndClosedSunday()
    {
        var categorias = await api.Cliente().GetAsync("/api/v1/categorias/?tamano=100").EsperarAsync(HttpStatusCode.OK);
        var horarios = await api.Cliente().GetAsync("/api/v1/horarios").EsperarAsync(HttpStatusCode.OK);
        var idCartel = await api.ConsultarAsync(db => db.CartelDigital.AsNoTracking().Select(c => c.IdCartel).SingleAsync());

        Assert.Contains(categorias.GetProperty("elementos").EnumerateArray(), c => c.GetProperty("nombre").GetString() == "Papelería e impresión pequeña");
        Assert.Equal(7, horarios.GetArrayLength());
        Assert.Equal("Miércoles", DiaSemana(horarios, 3).GetProperty("nombreDia").GetString());
        Assert.Equal("Sábado", DiaSemana(horarios, 6).GetProperty("nombreDia").GetString());
        Assert.False(DiaSemana(horarios, 7).GetProperty("abierto").GetBoolean());
        Assert.Equal(1, idCartel);
    }

    private static JsonElement DiaSemana(JsonElement horarios, int dia) =>
        horarios.EnumerateArray().Single(h => h.GetProperty("diaSemana").GetInt32() == dia);
}
