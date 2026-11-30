-- Fase 16C-2b: SOLO LEE. Responde con un numero: cuantas cosas puede hacer synctime_app que no deberia (mas 1 si dejo de poder borrar la
-- IP, que es lo que hace la purga de los 90 dias). Lo correcto es 0. Lo ejecuta .github/workflows/migrar.yml despues de cada migracion
-- con la cuenta de migracion (db_owner), y se puede ejecutar a mano. Si no da 0, ejecute permisos-synctime-app.sql (y revise si
-- alguien dio un permiso o creo una vista sobre estas tablas).
-- Revisa: los permisos EFECTIVOS sobre las dos tablas y sus columnas (tambien ALTER) y las vistas que las leen. No revisa
-- procedimientos (synctime_app no puede ejecutarlos) ni lo que pueda hacer un administrador.
SET NOCOUNT ON;
EXECUTE AS USER = N'synctime_app';
DECLARE @problemas int =
      HAS_PERMS_BY_NAME(N'dbo.__EFMigrationsHistory', N'OBJECT', N'INSERT')
    + HAS_PERMS_BY_NAME(N'dbo.__EFMigrationsHistory', N'OBJECT', N'DELETE')
    + (SELECT COUNT(*) FROM sys.columns c
       WHERE c.object_id = OBJECT_ID(N'dbo.__EFMigrationsHistory')
         AND HAS_PERMS_BY_NAME(N'dbo.__EFMigrationsHistory', N'OBJECT', N'UPDATE', c.name, N'COLUMN') = 1)
    + HAS_PERMS_BY_NAME(N'dbo.auditoria', N'OBJECT', N'DELETE')
    -- Con ALTER se podria vaciar una tabla o apagar el trigger de la bitacora.
    + HAS_PERMS_BY_NAME(N'dbo.__EFMigrationsHistory', N'OBJECT', N'ALTER')
    + HAS_PERMS_BY_NAME(N'dbo.auditoria', N'OBJECT', N'ALTER')
    + (SELECT COUNT(*) FROM sys.columns c
       WHERE c.object_id = OBJECT_ID(N'dbo.auditoria') AND c.name <> N'ip'
         AND HAS_PERMS_BY_NAME(N'dbo.auditoria', N'OBJECT', N'UPDATE', c.name, N'COLUMN') = 1)
    + (1 - HAS_PERMS_BY_NAME(N'dbo.auditoria', N'OBJECT', N'UPDATE', N'ip', N'COLUMN'));
REVERT;
-- Una vista sobre estas tablas dejaria escribir en ellas por encadenamiento de propiedad, saltandose los DENY.
SET @problemas = @problemas + (SELECT COUNT(DISTINCT d.referencing_id)
    FROM sys.sql_expression_dependencies d
    JOIN sys.views v ON v.object_id = d.referencing_id
    WHERE d.referenced_id IN (OBJECT_ID(N'dbo.__EFMigrationsHistory'), OBJECT_ID(N'dbo.auditoria')));
-- -1: falta alguna de las dos tablas (no se pudo comprobar).
SELECT ISNULL(@problemas, -1) AS problemas;
