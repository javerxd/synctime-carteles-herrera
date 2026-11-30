-- Deshace permisos-synctime-app.sql: REVOKE retira los DENY y synctime_app vuelve a tener solo lo que le dan sus roles
-- (db_datareader y db_datawriter). Se ejecuta en synctime-db con una cuenta administradora, todo junto.

REVOKE INSERT, UPDATE, DELETE ON OBJECT::dbo.__EFMigrationsHistory FROM synctime_app;

REVOKE DELETE ON OBJECT::dbo.auditoria FROM synctime_app;
REVOKE UPDATE ON OBJECT::dbo.auditoria (id_auditoria, fecha, id_empleado, id_cliente, rol, entidad, id_entidad, accion, detalle) FROM synctime_app;

-- Comprobacion: no debe salir ninguna fila.
SELECT OBJECT_NAME(p.major_id) AS tabla, p.state_desc, p.permission_name, COL_NAME(p.major_id, p.minor_id) AS columna
FROM sys.database_permissions p
WHERE p.grantee_principal_id = USER_ID(N'synctime_app') AND p.state = 'D';
