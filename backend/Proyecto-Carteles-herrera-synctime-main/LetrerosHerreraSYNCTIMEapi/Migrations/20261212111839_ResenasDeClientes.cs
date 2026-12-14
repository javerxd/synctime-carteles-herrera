using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <inheritdoc />
    public partial class ResenasDeClientes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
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

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_testimonios_pedido",
                table: "testimonios");

            migrationBuilder.DropIndex(
                name: "ux_testimonios_pedido",
                table: "testimonios");

            migrationBuilder.DropColumn(
                name: "id_pedido",
                table: "testimonios");

            migrationBuilder.DropColumn(
                name: "letrero",
                table: "testimonios");
        }
    }
}
