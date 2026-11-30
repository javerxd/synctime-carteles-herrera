-- Fase 16C-2b (#4, D22): quita a synctime_app (el usuario con el que corre la API) lo que la API nunca hace.
--   * __EFMigrationsHistory: solo leer. Las migraciones las aplica migrar.yml con synctime_migracion.
--   * auditoria: anotar y leer. No se borra, y de lo ya escrito solo se puede cambiar la IP (la purga a los 90 dias).
-- Se ejecuta en synctime-db con una cuenta administradora, todo junto (sin «GO»: el editor del portal no lo admite). Se deshace con
-- permisos-synctime-app-deshacer.sql. Probado con LetrerosHerreraSYNCTIMEapi.Tests/Fase16c2bPermisosTests.cs.
--
-- HAY QUE VOLVER A EJECUTARLO despues de restaurar la base y despues de una migracion que vuelva a crear alguna de las dos tablas (se
-- perderian estos permisos). Una columna nueva en la bitacora quedaria editable: hay que agregarla aqui y volver a ejecutarlo.
-- migrar.yml comprueba ambas cosas despues de cada migracion con permisos-synctime-app-comprobar.sql.

DENY INSERT, UPDATE, DELETE ON OBJECT::dbo.__EFMigrationsHistory TO synctime_app;

DENY DELETE ON OBJECT::dbo.auditoria TO synctime_app;
DENY UPDATE ON OBJECT::dbo.auditoria (id_auditoria, fecha, id_empleado, id_cliente, rol, entidad, id_entidad, accion, detalle) TO synctime_app;

-- Comprobacion: deben salir 13 filas DENY (3 del historial, 1 DELETE y 9 columnas UPDATE de la bitacora; la columna ip no aparece).
SELECT OBJECT_NAME(p.major_id) AS tabla, p.state_desc, p.permission_name, COL_NAME(p.major_id, p.minor_id) AS columna
FROM sys.database_permissions p
WHERE p.grantee_principal_id = USER_ID(N'synctime_app') AND p.state = 'D'
ORDER BY tabla, p.permission_name, columna;
