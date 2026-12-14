using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <summary>
    /// Fase 20 (revisión): los adjuntos aceptan, además de imagen y PDF, los originales que se guardan tal cual y solo se
    /// descargan: TIFF, SVG, EPS, RAW y AVIF (el tipo es el formato). Solo cambian dos restricciones; ningún dato se modifica.
    /// Volver atrás falla si ya hay adjuntos de esos tipos: hay que borrarlos antes.
    /// </summary>
    public partial class AdjuntosFormatosAmpliados : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_adjuntos_solicitud_medidas",
                table: "adjuntos_solicitud");

            migrationBuilder.DropCheckConstraint(
                name: "ck_adjuntos_solicitud_tipo",
                table: "adjuntos_solicitud");

            migrationBuilder.AddCheckConstraint(
                name: "ck_adjuntos_solicitud_medidas",
                table: "adjuntos_solicitud",
                sql: "(tipo = 'imagen' AND ancho > 0 AND alto > 0) OR (tipo <> 'imagen' AND ancho IS NULL AND alto IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_adjuntos_solicitud_tipo",
                table: "adjuntos_solicitud",
                sql: "tipo IN ('imagen', 'pdf', 'tiff', 'svg', 'eps', 'raw', 'avif')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_adjuntos_solicitud_medidas",
                table: "adjuntos_solicitud");

            migrationBuilder.DropCheckConstraint(
                name: "ck_adjuntos_solicitud_tipo",
                table: "adjuntos_solicitud");

            migrationBuilder.AddCheckConstraint(
                name: "ck_adjuntos_solicitud_medidas",
                table: "adjuntos_solicitud",
                sql: "(tipo = 'imagen' AND ancho > 0 AND alto > 0) OR (tipo = 'pdf' AND ancho IS NULL AND alto IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_adjuntos_solicitud_tipo",
                table: "adjuntos_solicitud",
                sql: "tipo IN ('imagen', 'pdf')");
        }
    }
}
