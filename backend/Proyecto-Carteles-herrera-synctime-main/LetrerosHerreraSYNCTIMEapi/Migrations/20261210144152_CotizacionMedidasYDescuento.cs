using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    // Fase 19 (E). Calculo automatico por medidas: cuatro columnas opcionales en cotizacion_materiales (ancho, alto, unidad_medidas
    // cm o m, piezas), null en las lineas que ya existen; y un descuento en pesos enteros en la cotizacion, 0 en las que ya existen,
    // que el total calculado resta. Ninguna cotizacion antigua cambia de total. NO SE APLICA A AZURE sin el «si» del usuario,
    // con respaldo previo (flujo migrar.yml). Down rehace primero el total sin el descuento y despues borra las columnas: OJO, con datos reales se pierden los descuentos y las medidas, y esos totales suben.
    /// <inheritdoc />
    public partial class CotizacionMedidasYDescuento : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_cotizaciones_costos",
                table: "cotizaciones");

            migrationBuilder.DropCheckConstraint(
                name: "ck_cotizaciones_montos_enteros",
                table: "cotizaciones");

            migrationBuilder.AddColumn<decimal>(
                name: "descuento",
                table: "cotizaciones",
                type: "decimal(12,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "alto",
                table: "cotizacion_materiales",
                type: "decimal(10,2)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ancho",
                table: "cotizacion_materiales",
                type: "decimal(10,2)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "piezas",
                table: "cotizacion_materiales",
                type: "decimal(10,2)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "unidad_medidas",
                table: "cotizacion_materiales",
                type: "nvarchar(2)",
                maxLength: 2,
                nullable: true);

            migrationBuilder.AlterColumn<decimal>(
                name: "total_cotizacion",
                table: "cotizaciones",
                type: "decimal(14,2)",
                nullable: false,
                computedColumnSql: "CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos + costo_instalacion + costo_traslado - descuento)",
                stored: true,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldComputedColumnSql: "CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos + costo_instalacion + costo_traslado)",
                oldStored: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_costos",
                table: "cotizaciones",
                sql: "costo_materiales_total >= 0 AND costo_mano_obra >= 0 AND otros_costos >= 0 AND costo_instalacion >= 0 AND costo_traslado >= 0 AND descuento >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_montos_enteros",
                table: "cotizaciones",
                sql: "costo_mano_obra = FLOOR(costo_mano_obra) AND otros_costos = FLOOR(otros_costos) AND costo_instalacion = FLOOR(costo_instalacion) AND costo_traslado = FLOOR(costo_traslado) AND descuento = FLOOR(descuento)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cot_mat_medidas",
                table: "cotizacion_materiales",
                sql: "(ancho IS NULL OR ancho > 0) AND (alto IS NULL OR alto > 0) AND (piezas IS NULL OR piezas > 0) AND (unidad_medidas IS NULL OR unidad_medidas IN (N'cm', N'm'))");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_cotizaciones_costos",
                table: "cotizaciones");

            migrationBuilder.DropCheckConstraint(
                name: "ck_cotizaciones_montos_enteros",
                table: "cotizaciones");

            migrationBuilder.DropCheckConstraint(
                name: "ck_cot_mat_medidas",
                table: "cotizacion_materiales");

            migrationBuilder.AlterColumn<decimal>(
                name: "total_cotizacion",
                table: "cotizaciones",
                type: "decimal(14,2)",
                nullable: false,
                computedColumnSql: "CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos + costo_instalacion + costo_traslado)",
                stored: true,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldComputedColumnSql: "CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos + costo_instalacion + costo_traslado - descuento)",
                oldStored: true);

            migrationBuilder.DropColumn(
                name: "descuento",
                table: "cotizaciones");

            migrationBuilder.DropColumn(
                name: "alto",
                table: "cotizacion_materiales");

            migrationBuilder.DropColumn(
                name: "ancho",
                table: "cotizacion_materiales");

            migrationBuilder.DropColumn(
                name: "piezas",
                table: "cotizacion_materiales");

            migrationBuilder.DropColumn(
                name: "unidad_medidas",
                table: "cotizacion_materiales");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_costos",
                table: "cotizaciones",
                sql: "costo_materiales_total >= 0 AND costo_mano_obra >= 0 AND otros_costos >= 0 AND costo_instalacion >= 0 AND costo_traslado >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_montos_enteros",
                table: "cotizaciones",
                sql: "costo_mano_obra = FLOOR(costo_mano_obra) AND otros_costos = FLOOR(otros_costos) AND costo_instalacion = FLOOR(costo_instalacion) AND costo_traslado = FLOOR(costo_traslado)");
        }
    }
}
