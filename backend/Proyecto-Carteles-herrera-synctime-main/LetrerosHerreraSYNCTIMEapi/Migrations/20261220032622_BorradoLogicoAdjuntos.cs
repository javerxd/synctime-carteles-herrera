using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <inheritdoc />
    public partial class BorradoLogicoAdjuntos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "eliminado_logico",
                table: "adjuntos_solicitud",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "fecha_eliminacion_logica",
                table: "adjuntos_solicitud",
                type: "datetimeoffset(0)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "id_empleado_elimina",
                table: "adjuntos_solicitud",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "motivo_eliminacion",
                table: "adjuntos_solicitud",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_adjuntos_solicitud_eliminados",
                table: "adjuntos_solicitud",
                columns: new[] { "eliminado_logico", "fecha_eliminacion_logica" },
                filter: "[eliminado_logico] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_adjuntos_solicitud_id_empleado_elimina",
                table: "adjuntos_solicitud",
                column: "id_empleado_elimina");

            migrationBuilder.AddCheckConstraint(
                name: "ck_adjuntos_solicitud_eliminacion",
                table: "adjuntos_solicitud",
                sql: "(eliminado_logico = 0 AND fecha_eliminacion_logica IS NULL AND id_empleado_elimina IS NULL AND motivo_eliminacion IS NULL) OR (eliminado_logico = 1 AND fecha_eliminacion_logica IS NOT NULL)");

            migrationBuilder.AddForeignKey(
                name: "fk_adjuntos_solicitud_empleado_elimina",
                table: "adjuntos_solicitud",
                column: "id_empleado_elimina",
                principalTable: "empleados",
                principalColumn: "id_empleado");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_adjuntos_solicitud_empleado_elimina",
                table: "adjuntos_solicitud");

            migrationBuilder.DropIndex(
                name: "ix_adjuntos_solicitud_eliminados",
                table: "adjuntos_solicitud");

            migrationBuilder.DropIndex(
                name: "IX_adjuntos_solicitud_id_empleado_elimina",
                table: "adjuntos_solicitud");

            migrationBuilder.DropCheckConstraint(
                name: "ck_adjuntos_solicitud_eliminacion",
                table: "adjuntos_solicitud");

            migrationBuilder.DropColumn(
                name: "eliminado_logico",
                table: "adjuntos_solicitud");

            migrationBuilder.DropColumn(
                name: "fecha_eliminacion_logica",
                table: "adjuntos_solicitud");

            migrationBuilder.DropColumn(
                name: "id_empleado_elimina",
                table: "adjuntos_solicitud");

            migrationBuilder.DropColumn(
                name: "motivo_eliminacion",
                table: "adjuntos_solicitud");
        }
    }
}
