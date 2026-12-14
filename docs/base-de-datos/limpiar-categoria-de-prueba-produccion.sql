/*
  Fase 20 (Fase 6): quita la «categoría uno» (dato de prueba) de la base de PRODUCCIÓN. Lo ejecuta el dueño del proyecto,
  con un respaldo previo (respaldo.yml) y su autorización; nadie lo corre de forma automática.

  1. Muestra la categoría (el nombre se compara sin mayúsculas ni tildes: «Categoría uno», «categoria UNO»…) y cuántos
     productos la usan.
  2. Si algún producto la usa, se detiene sin cambiar nada: primero hay que mover esos productos a una categoría real en el
     panel (Mantenedores → Productos), porque las solicitudes antiguas apuntan a los productos y no se pueden perder.
  3. Si no la usa nadie, la borra en una transacción. Si no existe, no hace nada.

  Uso: sqlcmd -S "tcp:<servidor>.database.windows.net,1433" -d <base> -U <usuario> -b -i docs/base-de-datos/limpiar-categoria-de-prueba-produccion.sql
*/
-- Las tablas con índices filtrados exigen QUOTED_IDENTIFIER ON (sqlcmd lo trae apagado sin -I); va en su propio lote.
SET QUOTED_IDENTIFIER ON;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @categoria TABLE (id_categoria int PRIMARY KEY);
INSERT INTO @categoria
SELECT id_categoria FROM dbo.categorias
WHERE LTRIM(RTRIM(nombre)) COLLATE Latin1_General_CI_AI IN (N'categoria uno', N'categoria 1');

SELECT c.id_categoria, c.nombre, c.activo,
       (SELECT COUNT(*) FROM dbo.productos p WHERE p.id_categoria = c.id_categoria) AS productos
FROM dbo.categorias c WHERE c.id_categoria IN (SELECT id_categoria FROM @categoria);

IF NOT EXISTS (SELECT 1 FROM @categoria)
BEGIN
    PRINT N'No hay ninguna «categoría uno»: no se cambia nada.';
    RETURN;
END;

IF EXISTS (SELECT 1 FROM dbo.productos WHERE id_categoria IN (SELECT id_categoria FROM @categoria))
    THROW 50101, N'La «categoría uno» todavía tiene productos: muévelos a una categoría real en el panel y vuelve a ejecutar este guion.', 1;

BEGIN TRANSACTION;
    DELETE FROM dbo.categorias WHERE id_categoria IN (SELECT id_categoria FROM @categoria);
COMMIT TRANSACTION;

PRINT N'Listo: «categoría uno» eliminada.';
