using LetrerosHerreraSYNCTIMEapi.Models;
using LetrerosHerreraSYNCTIMEapi.Services;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace LetrerosHerreraSYNCTIMEapi.Tests;

// Fase 16C-2b (#4, D22): el usuario con el que corre la API (synctime_app) lee y escribe datos, pero no puede reescribir el historial de
// migraciones ni la bitacora. Se ejecuta el MISMO guion que se aplicara en Azure (docs/base-de-datos/permisos-synctime-app.sql) sobre la
// base temporal de las pruebas, con un usuario sin inicio de sesion que se suplanta con EXECUTE AS. Escritas antes del guion.
[Collection(ApiCollection.Name)]
public sealed class PermisosDeLaAplicacionTests(ApiFixture api)
{
    private const string Usuario = "synctime_app";
    // 229: permiso denegado sobre el objeto. 230: permiso denegado sobre la columna.
    private static readonly int[] PermisoDenegado = [229, 230];

    private static string Guion(string nombre)
    {
        var carpeta = new DirectoryInfo(AppContext.BaseDirectory);
        while (carpeta is not null && !File.Exists(Path.Combine(carpeta.FullName, "docs", "base-de-datos", nombre)))
            carpeta = carpeta.Parent;
        Assert.True(carpeta is not null, $"No se encontro docs/base-de-datos/{nombre} subiendo desde la carpeta de pruebas.");
        return File.ReadAllText(Path.Combine(carpeta!.FullName, "docs", "base-de-datos", nombre));
    }

    // Un solo lote, sin «GO»: el editor de consultas del portal de Azure no lo admite.
    private static Task EjecutarGuionAsync(LetrerosHerreradbContext db, string nombre) =>
        db.Database.ExecuteSqlRawAsync(Guion(nombre).Replace("{", "{{").Replace("}", "}}"));

    private static async Task<int> NegadosAsync(LetrerosHerreradbContext db) => (await db.Database.SqlQueryRaw<int>(
        $"SELECT COUNT(*) AS Value FROM sys.database_permissions WHERE grantee_principal_id = USER_ID(N'{Usuario}') AND state = 'D'").ToListAsync()).Single();

    // Deja el usuario como esta en Azure: lectura y escritura de datos, mas lo que quita el guion.
    private static async Task PrepararUsuarioAsync(LetrerosHerreradbContext db)
    {
        await db.Database.ExecuteSqlRawAsync($"""
            IF USER_ID(N'{Usuario}') IS NULL CREATE USER [{Usuario}] WITHOUT LOGIN;
            ALTER ROLE db_datareader ADD MEMBER [{Usuario}];
            ALTER ROLE db_datawriter ADD MEMBER [{Usuario}];
            """);
        await EjecutarGuionAsync(db, "permisos-synctime-app.sql");
    }

    private async Task ComoLaAplicacionAsync(Func<LetrerosHerreradbContext, IServiceProvider, Task> prueba)
    {
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string>());
        await using var ambito = otra.Services.CreateAsyncScope();
        var db = ambito.ServiceProvider.GetRequiredService<LetrerosHerreradbContext>();
        await PrepararUsuarioAsync(db);
        // La conexion queda abierta: todo lo que haga este contexto lo hace como synctime_app hasta el REVERT.
        await db.Database.OpenConnectionAsync();
        try
        {
            await db.Database.ExecuteSqlRawAsync($"EXECUTE AS USER = N'{Usuario}';");
            try
            {
                Assert.Equal(Usuario, (await db.Database.SqlQueryRaw<string>("SELECT USER_NAME() AS Value").ToListAsync()).Single());
                await prueba(db, ambito.ServiceProvider);
            }
            finally
            {
                await db.Database.ExecuteSqlRawAsync("REVERT;");
            }
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }

    private static async Task DebeNegarseAsync(LetrerosHerreradbContext db, string sql, params int[] errores)
    {
        // Dentro de una transaccion que siempre se deshace: si un permiso se perdiera, la prueba falla sin danar la base compartida.
        await using var transaccion = await db.Database.BeginTransactionAsync();
        var error = await Assert.ThrowsAsync<SqlException>(() => db.Database.ExecuteSqlRawAsync(sql));
        Assert.True(errores.Contains(error.Number), $"Se esperaba «permiso denegado» y llego el error {error.Number}: {error.Message}\n{sql}");
    }

    [Theory]
    [InlineData("INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion) VALUES (N'99999999999999_Falsa', N'10.0');")]
    [InlineData("UPDATE dbo.__EFMigrationsHistory SET ProductVersion = N'0';")]
    [InlineData("DELETE FROM dbo.__EFMigrationsHistory;")]
    [InlineData("DELETE FROM dbo.auditoria;")]
    [InlineData("UPDATE dbo.auditoria SET detalle = N'otra cosa';")]
    [InlineData("UPDATE dbo.auditoria SET ip = NULL, accion = 'eliminar';")]
    public Task LaAplicacion_NoPuedeReescribirElHistorialNiLaBitacora(string sql) =>
        ComoLaAplicacionAsync((db, _) => DebeNegarseAsync(db, sql, PermisoDenegado));

    // TRUNCATE y quitar el trigger exigen ALTER sobre la tabla, que db_datawriter no da: SQL Server responde con otros numeros.
    [Theory]
    [InlineData("TRUNCATE TABLE dbo.auditoria;")]
    [InlineData("DROP TRIGGER dbo.trg_auditoria_inmutable;")]
    [InlineData("DISABLE TRIGGER dbo.trg_auditoria_inmutable ON dbo.auditoria;")]
    public async Task LaAplicacion_NoPuedeVaciarLaBitacoraNiQuitarSuTrigger(string sql)
    {
        // El trigger tiene que existir: sin el, «no se puede quitar» saldria por la razon equivocada (3701 tambien es «no existe»).
        Assert.Equal(1, await api.ConsultarAsync(async db => (await db.Database.SqlQueryRaw<int>(
            "SELECT COUNT(*) AS Value FROM sys.triggers WHERE object_id = OBJECT_ID(N'dbo.trg_auditoria_inmutable') AND is_disabled = 0").ToListAsync()).Single()));

        await ComoLaAplicacionAsync((db, _) => DebeNegarseAsync(db, sql, 1088, 3701, 4701, 15151));
    }

    [Fact]
    public Task LaAplicacion_SigueLeyendoElHistorial_YAnotandoEnLaBitacora() => ComoLaAplicacionAsync(async (db, _) =>
    {
        // Al arrancar, la API pregunta por las migraciones pendientes: eso solo lee.
        Assert.Empty(await db.Database.GetPendingMigrationsAsync());
        var antes = await db.Auditoria.CountAsync();

        await db.Database.ExecuteSqlRawAsync("INSERT INTO dbo.auditoria (entidad, id_entidad, accion, ip) VALUES ('prueba', '1', 'modificar', '192.0.2.1');");

        Assert.Equal(antes + 1, await db.Auditoria.CountAsync());
    });

    [Fact]
    public async Task LaPurgaDiaria_SigueBorrandoLaIpDeMasDe90Dias_ConLosPermisosRecortados()
    {
        var marca = $"permisos-{api.Siguiente()}";
        // Con la cuenta de las pruebas: la bitacora no admite cambiar la fecha despues, asi que la fila nace antigua.
        await api.ConsultarAsync(db => db.Database.ExecuteSqlRawAsync(
            "INSERT INTO dbo.auditoria (fecha, entidad, id_entidad, accion, ip) VALUES (DATEADD(DAY, -120, SYSDATETIMEOFFSET()), 'prueba', {0}, 'modificar', '192.0.2.9');", marca));

        await ComoLaAplicacionAsync(async (db, servicios) =>
        {
            var resultado = await servicios.GetRequiredService<PurgaDatosPersonales>().PurgarAsync(CancellationToken.None);

            Assert.True(resultado.IpsDeAuditoria >= 1);
            Assert.Null(await db.Auditoria.Where(a => a.IdEntidad == marca).Select(a => a.Ip).SingleAsync());
        });
    }

    // Una columna nueva de la bitacora quedaria editable sin que nadie lo note: este guion se revisa con la migracion que la agregue.
    [Fact]
    public Task TodasLasColumnasDeLaBitacora_SalvoLaIp_QuedanNegadas() => ComoLaAplicacionAsync(async (db, _) =>
    {
        var editables = await db.Database.SqlQueryRaw<string>("""
            SELECT c.name AS Value FROM sys.columns c
            WHERE c.object_id = OBJECT_ID(N'dbo.auditoria')
              AND HAS_PERMS_BY_NAME(N'dbo.auditoria', N'OBJECT', N'UPDATE', c.name, N'COLUMN') = 1
            """).ToListAsync();

        Assert.Equal(["ip"], editables);
    });

    // El guion de solo lectura que ejecuta migrar.yml despues de cada migracion: cuantas cosas puede hacer synctime_app que no deberia.
    private static async Task<int> ProblemasAsync(LetrerosHerreradbContext db)
    {
        await db.Database.OpenConnectionAsync();
        await using var comando = db.Database.GetDbConnection().CreateCommand();
        comando.CommandText = Guion("permisos-synctime-app-comprobar.sql");
        return (int)(await comando.ExecuteScalarAsync())!;
    }

    [Fact]
    public async Task LaComprobacionDeLaMigracion_DaCeroConLosPermisosRecortados_YAvisaSiSePierden()
    {
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string>());
        await using var ambito = otra.Services.CreateAsyncScope();
        var db = ambito.ServiceProvider.GetRequiredService<LetrerosHerreradbContext>();
        await PrepararUsuarioAsync(db);
        Assert.Equal(0, await ProblemasAsync(db));

        // Como si una migracion hubiera vuelto a crear la bitacora: se pierden sus DENY (1 DELETE y 9 columnas).
        await db.Database.ExecuteSqlRawAsync($"""
            REVOKE DELETE ON OBJECT::dbo.auditoria FROM [{Usuario}];
            REVOKE UPDATE ON OBJECT::dbo.auditoria (id_auditoria, fecha, id_empleado, id_cliente, rol, entidad, id_entidad, accion, detalle) FROM [{Usuario}];
            """);
        Assert.Equal(10, await ProblemasAsync(db));

        // Y si alguien le quita tambien la ip, la purga de los 90 dias dejaria de funcionar: tambien se avisa.
        await EjecutarGuionAsync(db, "permisos-synctime-app.sql");
        await db.Database.ExecuteSqlRawAsync($"DENY UPDATE ON OBJECT::dbo.auditoria (ip) TO [{Usuario}];");
        Assert.Equal(1, await ProblemasAsync(db));
        await db.Database.ExecuteSqlRawAsync($"REVOKE UPDATE ON OBJECT::dbo.auditoria (ip) FROM [{Usuario}];");
        Assert.Equal(0, await ProblemasAsync(db));
    }

    // Caminos por los que synctime_app podria reescribir las tablas con los DENY todavia en su sitio.
    [Fact]
    public async Task LaComprobacionDeLaMigracion_TambienVe_Alter_ColumnasDelHistorial_YVistas()
    {
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string>());
        await using var ambito = otra.Services.CreateAsyncScope();
        var db = ambito.ServiceProvider.GetRequiredService<LetrerosHerreradbContext>();
        await PrepararUsuarioAsync(db);
        Assert.Equal(0, await ProblemasAsync(db));

        // Con ALTER se puede vaciar la bitacora o apagar su trigger.
        await db.Database.ExecuteSqlRawAsync($"GRANT ALTER ON OBJECT::dbo.auditoria TO [{Usuario}];");
        try { Assert.Equal(1, await ProblemasAsync(db)); }
        finally { await db.Database.ExecuteSqlRawAsync($"REVOKE ALTER ON OBJECT::dbo.auditoria FROM [{Usuario}];"); }

        // En SQL Server un GRANT de columna gana al DENY de la tabla.
        await db.Database.ExecuteSqlRawAsync($"GRANT UPDATE ON OBJECT::dbo.__EFMigrationsHistory (ProductVersion) TO [{Usuario}];");
        try { Assert.Equal(1, await ProblemasAsync(db)); }
        finally
        {
            await db.Database.ExecuteSqlRawAsync($"REVOKE UPDATE ON OBJECT::dbo.__EFMigrationsHistory (ProductVersion) FROM [{Usuario}];");
            await EjecutarGuionAsync(db, "permisos-synctime-app.sql");
        }

        // Una vista sobre la bitacora deja escribir en ella por encadenamiento de propiedad.
        await db.Database.ExecuteSqlRawAsync("CREATE VIEW dbo.vw_prueba_bitacora AS SELECT id_auditoria, detalle FROM dbo.auditoria;");
        try { Assert.Equal(1, await ProblemasAsync(db)); }
        finally { await db.Database.ExecuteSqlRawAsync("DROP VIEW dbo.vw_prueba_bitacora;"); }

        Assert.Equal(0, await ProblemasAsync(db));
    }

    [Fact]
    public async Task ElGuionDeVuelta_DevuelveLosPermisos()
    {
        await using var otra = api.ConEntorno("Development", new Dictionary<string, string>());
        await using var ambito = otra.Services.CreateAsyncScope();
        var db = ambito.ServiceProvider.GetRequiredService<LetrerosHerreradbContext>();
        await PrepararUsuarioAsync(db);
        // Las 13 filas que se le dicen al usuario que compruebe: 3 del historial, 1 DELETE y 9 columnas de la bitacora.
        Assert.Equal(13, await NegadosAsync(db));

        await EjecutarGuionAsync(db, "permisos-synctime-app-deshacer.sql");

        Assert.Equal(0, await NegadosAsync(db));
    }
}
