using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    // Fase 18 (G). Dos partidas en la cotizacion, en pesos enteros y en 0 para las cotizaciones que ya existen: costo_instalacion y
    // costo_traslado. El total calculado (total_cotizacion, guardado) pasa a sumarlas; SQL Server lo rehace con los datos que hay, asi que
    // ninguna cotizacion antigua cambia de total. NO SE APLICA A AZURE sin el «si» del usuario, con respaldo previo (flujo migrar.yml).
    // Down deja todo como antes: primero el total sin las dos partidas y despues borra las columnas (con sus montos).
    /// <inheritdoc />
    public partial class CotizacionInstalacionYTraslado : Migration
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
                name: "costo_instalacion",
                table: "cotizaciones",
                type: "decimal(12,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "costo_traslado",
                table: "cotizaciones",
                type: "decimal(12,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AlterColumn<decimal>(
                name: "total_cotizacion",
                table: "cotizaciones",
                type: "decimal(14,2)",
                nullable: false,
                computedColumnSql: "CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos + costo_instalacion + costo_traslado)",
                stored: true,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldComputedColumnSql: "CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos)",
                oldStored: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_costos",
                table: "cotizaciones",
                sql: "costo_materiales_total >= 0 AND costo_mano_obra >= 0 AND otros_costos >= 0 AND costo_instalacion >= 0 AND costo_traslado >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_montos_enteros",
                table: "cotizaciones",
                sql: "costo_mano_obra = FLOOR(costo_mano_obra) AND otros_costos = FLOOR(otros_costos) AND costo_instalacion = FLOOR(costo_instalacion) AND costo_traslado = FLOOR(costo_traslado)");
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

            migrationBuilder.AlterColumn<decimal>(
                name: "total_cotizacion",
                table: "cotizaciones",
                type: "decimal(14,2)",
                nullable: false,
                computedColumnSql: "CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos)",
                stored: true,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldComputedColumnSql: "CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos + costo_instalacion + costo_traslado)",
                oldStored: true);

            // El total calculado se rehace antes de borrar las columnas de las que depende.
            migrationBuilder.DropColumn(
                name: "costo_instalacion",
                table: "cotizaciones");

            migrationBuilder.DropColumn(
                name: "costo_traslado",
                table: "cotizaciones");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_costos",
                table: "cotizaciones",
                sql: "costo_materiales_total >= 0 AND costo_mano_obra >= 0 AND otros_costos >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_montos_enteros",
                table: "cotizaciones",
                sql: "costo_mano_obra = FLOOR(costo_mano_obra) AND otros_costos = FLOOR(otros_costos)");
        }
    }
}
