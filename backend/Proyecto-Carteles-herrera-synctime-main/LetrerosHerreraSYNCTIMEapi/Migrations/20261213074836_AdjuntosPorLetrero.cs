using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <inheritdoc />
    public partial class AdjuntosPorLetrero : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "numero_letrero",
                table: "adjuntos_solicitud",
                type: "int",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_adjuntos_solicitud_letrero",
                table: "adjuntos_solicitud",
                sql: "numero_letrero IS NULL OR numero_letrero BETWEEN 1 AND 10");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_adjuntos_solicitud_letrero",
                table: "adjuntos_solicitud");

            migrationBuilder.DropColumn(
                name: "numero_letrero",
                table: "adjuntos_solicitud");
        }
    }
}
