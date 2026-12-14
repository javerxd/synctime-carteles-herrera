using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <inheritdoc />
    public partial class SolicitanteSinCuenta : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "correo_distinto",
                table: "solicitudes",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "solicitante_correo",
                table: "solicitudes",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "solicitante_nombre",
                table: "solicitudes",
                type: "nvarchar(201)",
                maxLength: 201,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "solicitante_telefono",
                table: "solicitudes",
                type: "varchar(20)",
                unicode: false,
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "telefono_distinto",
                table: "solicitudes",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "ix_solicitudes_solicitante_correo",
                table: "solicitudes",
                columns: new[] { "solicitante_correo", "fecha_solicitud" },
                filter: "[solicitante_correo] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_solicitudes_solicitante_correo",
                table: "solicitudes");

            migrationBuilder.DropColumn(
                name: "correo_distinto",
                table: "solicitudes");

            migrationBuilder.DropColumn(
                name: "solicitante_correo",
                table: "solicitudes");

            migrationBuilder.DropColumn(
                name: "solicitante_nombre",
                table: "solicitudes");

            migrationBuilder.DropColumn(
                name: "solicitante_telefono",
                table: "solicitudes");

            migrationBuilder.DropColumn(
                name: "telefono_distinto",
                table: "solicitudes");
        }
    }
}
