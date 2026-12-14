using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <inheritdoc />
    // Fase 20 (Fase 3 del prompt): imagen de cada categoria (los servicios de la portada), las tres tarjetas de «Sobre nosotros»
    // con sus textos aprobados, la trayectoria (una fila, vacia hasta que el taller la llene), sus hitos y los testimonios.
    public partial class ContenidoPortada : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "id_imagen",
                table: "categorias",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "nosotros_tarjetas",
                columns: table => new
                {
                    id_tarjeta = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    orden = table.Column<byte>(type: "tinyint", nullable: false),
                    etiqueta = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    titulo = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    texto = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: false),
                    id_imagen = table.Column<int>(type: "int", nullable: true),
                    encuadre = table.Column<string>(type: "varchar(10)", unicode: false, maxLength: 10, nullable: false, defaultValue: "centro"),
                    row_version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_nosotros_tarjetas", x => x.id_tarjeta);
                    table.CheckConstraint("ck_nosotros_tarjetas_encuadre", "encuadre IN ('arriba', 'centro', 'abajo')");
                    table.CheckConstraint("ck_nosotros_tarjetas_orden", "orden BETWEEN 1 AND 3");
                    table.ForeignKey(
                        name: "fk_nosotros_tarjetas_imagen",
                        column: x => x.id_imagen,
                        principalTable: "imagenes",
                        principalColumn: "id_imagen");
                });

            migrationBuilder.CreateTable(
                name: "testimonios",
                columns: table => new
                {
                    id_testimonio = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    autor = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    detalle = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    texto = table.Column<string>(type: "nvarchar(600)", maxLength: 600, nullable: false),
                    publicado = table.Column<bool>(type: "bit", nullable: false),
                    fecha_registro = table.Column<DateTimeOffset>(type: "datetimeoffset(0)", nullable: false, defaultValueSql: "SYSDATETIMEOFFSET()"),
                    row_version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_testimonios", x => x.id_testimonio);
                });

            migrationBuilder.CreateTable(
                name: "trayectoria_hitos",
                columns: table => new
                {
                    id_hito = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    anio = table.Column<short>(type: "smallint", nullable: false),
                    titulo = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    frase = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    id_imagen = table.Column<int>(type: "int", nullable: true),
                    row_version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_trayectoria_hitos", x => x.id_hito);
                    table.ForeignKey(
                        name: "fk_trayectoria_hitos_imagen",
                        column: x => x.id_imagen,
                        principalTable: "imagenes",
                        principalColumn: "id_imagen");
                });

            migrationBuilder.CreateTable(
                name: "trayectoria_taller",
                columns: table => new
                {
                    id_trayectoria = table.Column<int>(type: "int", nullable: false),
                    formacion = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    anio_inicio_oficio = table.Column<short>(type: "smallint", nullable: true),
                    row_version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_trayectoria_taller", x => x.id_trayectoria);
                    table.CheckConstraint("ck_trayectoria_unica", "id_trayectoria = 1");
                });

            migrationBuilder.InsertData(
                table: "nosotros_tarjetas",
                columns: new[] { "id_tarjeta", "encuadre", "etiqueta", "id_imagen", "orden", "texto", "titulo" },
                values: new object[,]
                {
                    { 1, "centro", "01 / PROPÓSITO", null, (byte)1, "Diseñamos y fabricamos publicidad gráfica, letreros, carteles metálicos y lienzos personalizados de alta calidad para empresas y particulares. Ofrecemos soluciones visuales duraderas con una atención directa, cercana y confiable en Los Ángeles.", "Misión" },
                    { 2, "centro", "02 / EL TALLER", null, (byte)2, "Detrás de Letreros Herrera está Miguel Herrera, su fundador y maestro a cargo. Desde nuestros inicios en Los Ángeles, supervisa personalmente cada etapa: desde la cotización y el diseño hasta la fabricación en taller, asegurando un trato directo y resultados a la medida de cada cliente.", "Nuestra Historia" },
                    { 3, "centro", "03 / FUTURO", null, (byte)3, "Consolidarnos como el taller de publicidad gráfica referente en la zona, impulsando nuestro crecimiento mediante herramientas digitales que agilicen la gestión y garanticen una atención continua, rápida y sin límites para cada proyecto.", "Visión" }
                });

            migrationBuilder.InsertData(
                table: "trayectoria_taller",
                columns: new[] { "id_trayectoria", "anio_inicio_oficio", "formacion" },
                values: new object[] { 1, null, null });

            migrationBuilder.CreateIndex(
                name: "ix_categorias_imagen",
                table: "categorias",
                column: "id_imagen");

            migrationBuilder.CreateIndex(
                name: "ix_nosotros_tarjetas_imagen",
                table: "nosotros_tarjetas",
                column: "id_imagen");

            migrationBuilder.CreateIndex(
                name: "uq_nosotros_tarjetas_orden",
                table: "nosotros_tarjetas",
                column: "orden",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_testimonios_publicado",
                table: "testimonios",
                columns: new[] { "publicado", "fecha_registro" });

            migrationBuilder.CreateIndex(
                name: "ix_trayectoria_hitos_imagen",
                table: "trayectoria_hitos",
                column: "id_imagen");

            migrationBuilder.AddForeignKey(
                name: "fk_categorias_imagen",
                table: "categorias",
                column: "id_imagen",
                principalTable: "imagenes",
                principalColumn: "id_imagen");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_categorias_imagen",
                table: "categorias");

            migrationBuilder.DropTable(
                name: "nosotros_tarjetas");

            migrationBuilder.DropTable(
                name: "testimonios");

            migrationBuilder.DropTable(
                name: "trayectoria_hitos");

            migrationBuilder.DropTable(
                name: "trayectoria_taller");

            migrationBuilder.DropIndex(
                name: "ix_categorias_imagen",
                table: "categorias");

            migrationBuilder.DropColumn(
                name: "id_imagen",
                table: "categorias");
        }
    }
}
