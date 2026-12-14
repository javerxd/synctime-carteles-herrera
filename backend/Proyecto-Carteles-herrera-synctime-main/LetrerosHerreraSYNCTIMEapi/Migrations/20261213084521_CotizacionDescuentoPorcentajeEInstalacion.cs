using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    // Fase 20 (Fase 8): el porcentaje del descuento (null si fue en pesos; el monto sigue en «descuento») y «requiere instalación»
    // en la cotizacion. Las que ya cobran instalacion quedan marcadas antes de la regla ck_cotizaciones_instalacion.
    /// <inheritdoc />
    public partial class CotizacionDescuentoPorcentajeEInstalacion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "descuento_porcentaje",
                table: "cotizaciones",
                type: "decimal(5,2)",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "requiere_instalacion",
                table: "cotizaciones",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.Sql("UPDATE cotizaciones SET requiere_instalacion = 1 WHERE costo_instalacion > 0;");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_descuento_porcentaje",
                table: "cotizaciones",
                sql: "descuento_porcentaje IS NULL OR (descuento_porcentaje > 0 AND descuento_porcentaje < 100)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_cotizaciones_instalacion",
                table: "cotizaciones",
                sql: "requiere_instalacion = 1 OR costo_instalacion = 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_cotizaciones_descuento_porcentaje",
                table: "cotizaciones");

            migrationBuilder.DropCheckConstraint(
                name: "ck_cotizaciones_instalacion",
                table: "cotizaciones");

            migrationBuilder.DropColumn(
                name: "descuento_porcentaje",
                table: "cotizaciones");

            migrationBuilder.DropColumn(
                name: "requiere_instalacion",
                table: "cotizaciones");
        }
    }
}
