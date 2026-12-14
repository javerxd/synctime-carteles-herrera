using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <inheritdoc />
    public partial class ResenasDeGoogle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_testimonios_pedido",
                table: "testimonios");

            migrationBuilder.DropTable(
                name: "resenas_retiradas");

            migrationBuilder.DropIndex(
                name: "ix_testimonios_publicado",
                table: "testimonios");

            migrationBuilder.DropIndex(
                name: "ux_testimonios_pedido",
                table: "testimonios");

            // Fase 20 (Fase 10): se eliminan las reseñas internas («Valóranos!» de los clientes). Las que cargó el taller se
            // conservan como reseñas de Google con 5 estrellas y la fecha en que se registraron (el taller las revisa en el panel).
            migrationBuilder.Sql("DELETE FROM testimonios WHERE id_pedido IS NOT NULL;");

            migrationBuilder.DropColumn(
                name: "detalle",
                table: "testimonios");

            migrationBuilder.DropColumn(
                name: "id_pedido",
                table: "testimonios");

            migrationBuilder.DropColumn(
                name: "letrero",
                table: "testimonios");

            migrationBuilder.AlterColumn<string>(
                name: "texto",
                table: "testimonios",
                type: "nvarchar(600)",
                maxLength: 600,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(600)",
                oldMaxLength: 600);

            migrationBuilder.AddColumn<byte>(
                name: "estrellas",
                table: "testimonios",
                type: "tinyint",
                nullable: false,
                defaultValue: (byte)5);

            migrationBuilder.AddColumn<DateOnly>(
                name: "fecha",
                table: "testimonios",
                type: "date",
                nullable: false,
                defaultValue: new DateOnly(1, 1, 1));

            // Las que sobreviven quedan ocultas: sus estrellas (5) y su fecha son supuestas; el taller las revisa y publica a mano.
            migrationBuilder.Sql("UPDATE testimonios SET fecha = CAST(fecha_registro AS date), publicado = 0;");

            // Los valores por defecto solo sirvieron para rellenar las filas que ya estaban: la API siempre manda fecha y estrellas.
            migrationBuilder.AlterColumn<DateOnly>(
                name: "fecha",
                table: "testimonios",
                type: "date",
                nullable: false,
                oldClrType: typeof(DateOnly),
                oldType: "date",
                oldDefaultValue: new DateOnly(1, 1, 1));

            migrationBuilder.AlterColumn<byte>(
                name: "estrellas",
                table: "testimonios",
                type: "tinyint",
                nullable: false,
                oldClrType: typeof(byte),
                oldType: "tinyint",
                oldDefaultValue: (byte)5);

            migrationBuilder.CreateTable(
                name: "resumen_resenas_google",
                columns: table => new
                {
                    id_resumen = table.Column<int>(type: "int", nullable: false),
                    nota_promedio = table.Column<decimal>(type: "decimal(2,1)", precision: 2, scale: 1, nullable: true),
                    total_resenas = table.Column<int>(type: "int", nullable: true),
                    row_version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_resumen_resenas_google", x => x.id_resumen);
                    table.CheckConstraint("ck_resumen_resenas_google_nota", "[nota_promedio] IS NULL OR [nota_promedio] BETWEEN 1.0 AND 5.0");
                    table.CheckConstraint("ck_resumen_resenas_google_total", "[total_resenas] IS NULL OR [total_resenas] > 0");
                    table.CheckConstraint("ck_resumen_resenas_google_unico", "[id_resumen] = 1");
                });

            migrationBuilder.CreateIndex(
                name: "ix_testimonios_publicado",
                table: "testimonios",
                columns: new[] { "publicado", "fecha" });

            migrationBuilder.AddCheckConstraint(
                name: "ck_testimonios_estrellas",
                table: "testimonios",
                sql: "[estrellas] BETWEEN 1 AND 5");

            // El resumen vacío: la portada no muestra la nota hasta que el taller la escriba.
            migrationBuilder.Sql("INSERT INTO resumen_resenas_google (id_resumen) VALUES (1);");
        }

        /// <inheritdoc />
        // Down vuelve al esquema anterior, pero no recupera las reseñas de clientes borradas en Up.
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "resumen_resenas_google");

            migrationBuilder.DropIndex(
                name: "ix_testimonios_publicado",
                table: "testimonios");

            migrationBuilder.DropCheckConstraint(
                name: "ck_testimonios_estrellas",
                table: "testimonios");

            migrationBuilder.DropColumn(
                name: "estrellas",
                table: "testimonios");

            migrationBuilder.DropColumn(
                name: "fecha",
                table: "testimonios");

            migrationBuilder.AlterColumn<string>(
                name: "texto",
                table: "testimonios",
                type: "nvarchar(600)",
                maxLength: 600,
                nullable: false,
                defaultValue: "",
                oldClrType: typeof(string),
                oldType: "nvarchar(600)",
                oldMaxLength: 600,
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "detalle",
                table: "testimonios",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "id_pedido",
                table: "testimonios",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "letrero",
                table: "testimonios",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "resenas_retiradas",
                columns: table => new
                {
                    id_pedido = table.Column<int>(type: "int", nullable: false),
                    fecha_retiro = table.Column<DateTimeOffset>(type: "datetimeoffset(0)", nullable: false, defaultValueSql: "SYSDATETIMEOFFSET()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_resenas_retiradas", x => x.id_pedido);
                    table.ForeignKey(
                        name: "fk_resenas_retiradas_pedido",
                        column: x => x.id_pedido,
                        principalTable: "pedidos",
                        principalColumn: "id_pedido",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_testimonios_publicado",
                table: "testimonios",
                columns: new[] { "publicado", "fecha_registro" });

            migrationBuilder.CreateIndex(
                name: "ux_testimonios_pedido",
                table: "testimonios",
                column: "id_pedido",
                unique: true,
                filter: "[id_pedido] IS NOT NULL");

            migrationBuilder.AddForeignKey(
                name: "fk_testimonios_pedido",
                table: "testimonios",
                column: "id_pedido",
                principalTable: "pedidos",
                principalColumn: "id_pedido",
                onDelete: ReferentialAction.Cascade);
        }
    }
}
