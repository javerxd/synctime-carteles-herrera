using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <summary>
    /// Fase 20 (Fase 11): los reportes operativo, gerencial y parametrizable, y el CSV, se eliminaron; lo unico que se exporta es el
    /// dashboard, en Excel o PDF. Los trabajos de esos reportes se borran (duran 24 horas y ya no se pueden descargar): sus archivos
    /// los retira la purga, que borra los que no tienen registro.
    /// </summary>
    public partial class ExportacionesSoloDelDashboard : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM trabajos_exportacion WHERE reporte <> 'dashboard' OR formato NOT IN ('xlsx', 'pdf');");

            migrationBuilder.DropCheckConstraint(
                name: "ck_trabajos_exportacion_reporte",
                table: "trabajos_exportacion");

            migrationBuilder.DropCheckConstraint(
                name: "ck_trabajos_exportacion_formato",
                table: "trabajos_exportacion");

            migrationBuilder.AddCheckConstraint(
                name: "ck_trabajos_exportacion_reporte",
                table: "trabajos_exportacion",
                sql: "reporte IN ('dashboard')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_trabajos_exportacion_formato",
                table: "trabajos_exportacion",
                sql: "formato IN ('xlsx', 'pdf')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Los reportes de antes no conocen el dashboard: sus trabajos se borran para volver a las restricciones anteriores.
            migrationBuilder.Sql("DELETE FROM trabajos_exportacion WHERE reporte = 'dashboard';");

            migrationBuilder.DropCheckConstraint(
                name: "ck_trabajos_exportacion_reporte",
                table: "trabajos_exportacion");

            migrationBuilder.DropCheckConstraint(
                name: "ck_trabajos_exportacion_formato",
                table: "trabajos_exportacion");

            migrationBuilder.AddCheckConstraint(
                name: "ck_trabajos_exportacion_reporte",
                table: "trabajos_exportacion",
                sql: "reporte IN ('operativo', 'gerencial', 'parametrizable')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_trabajos_exportacion_formato",
                table: "trabajos_exportacion",
                sql: "formato IN ('xlsx', 'csv', 'pdf')");
        }
    }
}
