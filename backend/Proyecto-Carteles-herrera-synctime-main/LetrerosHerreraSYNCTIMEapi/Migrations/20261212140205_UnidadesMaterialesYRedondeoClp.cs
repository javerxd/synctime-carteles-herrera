using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    // Fase 20 (Fase 5 del prompt maestro): unidades cerradas de los materiales, cantidad con 4 decimales y cada linea
    // de la cotizacion redondeada al peso entero (mitad hacia arriba).
    //
    // Seguridad de los datos:
    // - Las unidades se mapean con una lista explicita (m2 → m², litro → L, ...). Si queda una unidad sin mapeo seguro, o
    //   un costo de referencia con decimales, la migracion se DETIENE con un error (THROW) y no cambia nada: nada
    //   desconocido se convierte en «unidad». Los costos no cambian con el mapeo.
    // - subtotal y el CHECK de la cantidad dependen de la columna: se quitan, se amplia cantidad y se vuelven a crear.
    // - El costo de materiales de cada cotizacion se recalcula con los subtotales redondeados (solo cambian las que
    //   tenian centavos; el monto de un pedido ya creado no se toca).
    /// <inheritdoc />
    public partial class UnidadesMaterialesYRedondeoClp : Migration
    {
        // anterior (en minusculas y sin espacios a los lados) → unidad nueva. Igual que UnidadesMaterial.Mapear.
        private const string Mapeo = """
            (VALUES (N'm2', N'm²'), (N'm²', N'm²'), (N'mt2', N'm²'), (N'mts2', N'm²'), (N'metro cuadrado', N'm²'), (N'metros cuadrados', N'm²'),
                    (N'm', N'm'), (N'ml', N'm'), (N'mt', N'm'), (N'mts', N'm'), (N'metro', N'm'), (N'metros', N'm'),
                    (N'metro lineal', N'm'), (N'metros lineales', N'm'),
                    (N'l', N'L'), (N'lt', N'L'), (N'lts', N'L'), (N'litro', N'L'), (N'litros', N'L'),
                    (N'g', N'g'), (N'gr', N'g'), (N'grs', N'g'), (N'gramo', N'g'), (N'gramos', N'g'),
                    (N'u', N'unidad'), (N'un', N'unidad'), (N'und', N'unidad'), (N'unidad', N'unidad'), (N'unidades', N'unidad'),
                    (N'pieza', N'unidad'), (N'piezas', N'unidad')) AS mapeo(anterior, nueva)
            """;

        private const string Clave = "LOWER(LTRIM(RTRIM(m.unidad_medida))) COLLATE Latin1_General_BIN2";

        private const string Trigger = """
            CREATE OR ALTER TRIGGER dbo.trg_cotizacion_materiales_recalcular_total
            ON dbo.cotizacion_materiales
            AFTER INSERT, UPDATE, DELETE
            AS
            BEGIN
                SET NOCOUNT ON;
                -- Fase 20 (Fase 5): subtotal ya viene redondeado al peso (ROUND(cantidad * costo_unitario, 0)),
                -- asi que la suma es entera y coincide con la que muestran la ficha, la vista previa y el correo.
                ;WITH cotizaciones_afectadas AS (
                    SELECT id_cotizacion FROM inserted
                    UNION
                    SELECT id_cotizacion FROM deleted
                )
                UPDATE c
                   SET costo_materiales_total = ISNULL((
                           SELECT SUM(cm.subtotal)
                           FROM dbo.cotizacion_materiales cm
                           WHERE cm.id_cotizacion = c.id_cotizacion
                       ), 0)
                  FROM dbo.cotizaciones c
                  JOIN cotizaciones_afectadas ca ON ca.id_cotizacion = c.id_cotizacion;
            END
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 1. Detenerse si hay algo que no se sabe mapear (o un costo con decimales). THROW revierte la migracion.
            migrationBuilder.Sql($"""
                DECLARE @desconocidas nvarchar(max) = (
                    SELECT STRING_AGG(CONVERT(nvarchar(max), CONCAT(N'«', x.unidad_medida, N'» (', x.n, N')')), N', ')
                    FROM (SELECT m.unidad_medida, COUNT(*) AS n
                          FROM dbo.materiales m
                          WHERE NOT EXISTS (SELECT 1 FROM {Mapeo} WHERE mapeo.anterior COLLATE Latin1_General_BIN2 = {Clave})
                          GROUP BY m.unidad_medida) x);
                IF @desconocidas IS NOT NULL
                BEGIN
                    DECLARE @mensaje nvarchar(2048) = LEFT(N'UnidadesMaterialesYRedondeoClp: unidades sin mapeo seguro en materiales: ' + @desconocidas
                        + N'. Corrigelas a m, m², L, g o unidad y vuelve a migrar.', 2048);
                    THROW 50001, @mensaje, 1;
                END;
                IF EXISTS (SELECT 1 FROM dbo.materiales WHERE costo_unitario_aprox <> FLOOR(costo_unitario_aprox))
                    THROW 50002, N'UnidadesMaterialesYRedondeoClp: hay materiales con costo de referencia con decimales; corrígelos a pesos enteros y vuelve a migrar.', 1;
                -- fin de la verificacion
                """);

            // 2. El mapeo explicito (no por id: respeta lo que el taller haya cambiado).
            migrationBuilder.Sql($"""
                UPDATE m SET unidad_medida = mapeo.nueva
                FROM dbo.materiales m
                JOIN {Mapeo} ON mapeo.anterior COLLATE Latin1_General_BIN2 = {Clave}
                -- DATALENGTH: SQL Server ignora los espacios finales al comparar, y «unidad » tambien debe quedar limpia.
                WHERE m.unidad_medida COLLATE Latin1_General_BIN2 <> mapeo.nueva COLLATE Latin1_General_BIN2
                   OR DATALENGTH(m.unidad_medida) <> DATALENGTH(mapeo.nueva);
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_materiales_costo_entero",
                table: "materiales",
                sql: "costo_unitario_aprox = FLOOR(costo_unitario_aprox)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_materiales_unidad",
                table: "materiales",
                sql: "unidad_medida COLLATE Latin1_General_BIN2 IN (N'm', N'm²', N'L', N'g', N'unidad') AND DATALENGTH(unidad_medida) = DATALENGTH(LTRIM(RTRIM(unidad_medida)))");

            // 3. cantidad decimal(10,2) → decimal(12,4), y subtotal redondeado al peso.
            migrationBuilder.Sql("""
                ALTER TABLE dbo.cotizacion_materiales DROP COLUMN subtotal;
                ALTER TABLE dbo.cotizacion_materiales DROP CONSTRAINT ck_cot_mat_cantidad;
                ALTER TABLE dbo.cotizacion_materiales ALTER COLUMN cantidad decimal(12,4) NOT NULL;
                ALTER TABLE dbo.cotizacion_materiales ADD CONSTRAINT ck_cot_mat_cantidad CHECK (cantidad > 0);
                ALTER TABLE dbo.cotizacion_materiales ADD subtotal AS CONVERT(DECIMAL(14,2), ROUND(cantidad * costo_unitario, 0)) PERSISTED;
                """);
            migrationBuilder.Sql(Trigger);

            // 4. El costo de materiales con los subtotales redondeados (el trigger solo corre con cambios en las lineas).
            //    Cambia a lo mas $1 por linea, tambien en cotizaciones ya respondidas; el monto del pedido no se toca.
            //    Una cotizacion sin lineas no se toca: si tuviera centavos, el CHECK siguiente detiene la migracion.
            migrationBuilder.Sql("""
                DECLARE @recalculadas int = (
                    SELECT COUNT(*) FROM dbo.cotizaciones c
                    CROSS APPLY (SELECT ISNULL(SUM(cm.subtotal), 0) AS total FROM dbo.cotizacion_materiales cm WHERE cm.id_cotizacion = c.id_cotizacion) s
                    WHERE c.costo_materiales_total <> s.total
                      AND EXISTS (SELECT 1 FROM dbo.cotizacion_materiales cm WHERE cm.id_cotizacion = c.id_cotizacion));
                RAISERROR (N'UnidadesMaterialesYRedondeoClp: %d cotizaciones recalculadas al peso.', 0, 1, @recalculadas) WITH NOWAIT;
                UPDATE c
                   SET costo_materiales_total = s.total
                  FROM dbo.cotizaciones c
                  CROSS APPLY (SELECT ISNULL(SUM(cm.subtotal), 0) AS total FROM dbo.cotizacion_materiales cm WHERE cm.id_cotizacion = c.id_cotizacion) s
                 WHERE c.costo_materiales_total <> s.total
                   AND EXISTS (SELECT 1 FROM dbo.cotizacion_materiales cm WHERE cm.id_cotizacion = c.id_cotizacion);
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_materiales_entero",
                table: "cotizaciones",
                sql: "costo_materiales_total = FLOOR(costo_materiales_total)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Volver a decimal(10,2) perderia decimales (0,0040 m² quedaria en 0): en ese caso se restaura el respaldo.
            migrationBuilder.Sql("""
                IF EXISTS (SELECT 1 FROM dbo.cotizacion_materiales WHERE cantidad <> ROUND(cantidad, 2) OR ROUND(cantidad, 2) <= 0)
                    THROW 50003, N'UnidadesMaterialesYRedondeoClp (Down): hay cantidades con mas de 2 decimales; restaura el respaldo en vez de revertir.', 1;
                """);
            migrationBuilder.DropCheckConstraint(name: "ck_cotizaciones_materiales_entero", table: "cotizaciones");
            migrationBuilder.DropCheckConstraint(name: "ck_materiales_costo_entero", table: "materiales");
            migrationBuilder.DropCheckConstraint(name: "ck_materiales_unidad", table: "materiales");

            // Las unidades vuelven a los nombres de la semilla anterior (m2, litro, ml); g y unidad quedan igual.
            migrationBuilder.Sql("""
                UPDATE dbo.materiales SET unidad_medida = CASE unidad_medida COLLATE Latin1_General_BIN2
                    WHEN N'm²' THEN N'm2' WHEN N'L' THEN N'litro' WHEN N'm' THEN N'ml' ELSE unidad_medida END;
                ALTER TABLE dbo.cotizacion_materiales DROP COLUMN subtotal;
                ALTER TABLE dbo.cotizacion_materiales DROP CONSTRAINT ck_cot_mat_cantidad;
                ALTER TABLE dbo.cotizacion_materiales ALTER COLUMN cantidad decimal(10,2) NOT NULL;
                ALTER TABLE dbo.cotizacion_materiales ADD CONSTRAINT ck_cot_mat_cantidad CHECK (cantidad > 0);
                ALTER TABLE dbo.cotizacion_materiales ADD subtotal AS CONVERT(DECIMAL(14,2), cantidad * costo_unitario) PERSISTED;
                UPDATE c
                   SET costo_materiales_total = s.total
                  FROM dbo.cotizaciones c
                  CROSS APPLY (SELECT ISNULL(SUM(cm.subtotal), 0) AS total FROM dbo.cotizacion_materiales cm WHERE cm.id_cotizacion = c.id_cotizacion) s
                 WHERE c.costo_materiales_total <> s.total;
                """);
        }
    }
}
