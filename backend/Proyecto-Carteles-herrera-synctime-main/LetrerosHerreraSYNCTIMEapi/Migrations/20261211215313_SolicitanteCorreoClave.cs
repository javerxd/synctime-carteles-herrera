using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <summary>
    /// Fase 20, fase 2: la clave del correo escrito sin cuenta (sin «+etiqueta» ni puntos de Gmail), con índice por clave y
    /// fecha, para el tope por correo y la regla de una pendiente por correo.
    /// </summary>
    public partial class SolicitanteCorreoClave : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_solicitudes_solicitante_correo",
                table: "solicitudes");

            migrationBuilder.AddColumn<string>(
                name: "solicitante_correo_clave",
                table: "solicitudes",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            // Las solicitudes sin cuenta que ya existen cuentan con su correo en minúsculas y sin espacios (los alias que
            // traigan no se juntan: solo las nuevas guardan la clave completa, calculada en la API).
            migrationBuilder.Sql(
                "UPDATE solicitudes SET solicitante_correo_clave = LOWER(LTRIM(RTRIM(solicitante_correo))) WHERE solicitante_correo IS NOT NULL;");

            migrationBuilder.CreateIndex(
                name: "ix_solicitudes_solicitante_correo_clave",
                table: "solicitudes",
                columns: new[] { "solicitante_correo_clave", "fecha_solicitud" },
                filter: "[solicitante_correo_clave] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_solicitudes_solicitante_correo_clave",
                table: "solicitudes");

            migrationBuilder.DropColumn(
                name: "solicitante_correo_clave",
                table: "solicitudes");

            migrationBuilder.CreateIndex(
                name: "ix_solicitudes_solicitante_correo",
                table: "solicitudes",
                columns: new[] { "solicitante_correo", "fecha_solicitud" },
                filter: "[solicitante_correo] IS NOT NULL");
        }
    }
}
