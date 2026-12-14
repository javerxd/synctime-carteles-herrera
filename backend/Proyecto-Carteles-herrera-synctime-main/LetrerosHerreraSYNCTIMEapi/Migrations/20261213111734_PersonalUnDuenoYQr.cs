using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LetrerosHerreraSYNCTIMEapi.Migrations
{
    /// <inheritdoc />
    public partial class PersonalUnDuenoYQr : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_empleados_rol",
                table: "empleados");

            // Fase 20: el rol diseñador se elimina (sus personas pasan a operario) y queda un solo dueño: el primero que se
            // creo (prefiriendo uno activo, para no dejar el taller sin dueño activo); si habia otros, pasan a administrador.
            migrationBuilder.Sql("UPDATE empleados SET rol = N'operario' WHERE rol = N'diseñador';");
            migrationBuilder.Sql(@"UPDATE empleados SET rol = N'administrador'
WHERE rol = N'dueño' AND id_empleado <> (SELECT TOP 1 id_empleado FROM empleados WHERE rol = N'dueño' ORDER BY activo DESC, id_empleado);");

            migrationBuilder.CreateTable(
                name: "codigo_qr_local",
                columns: table => new
                {
                    id_qr = table.Column<int>(type: "int", nullable: false),
                    codigo = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    fecha_generacion = table.Column<DateTime>(type: "datetime2(0)", nullable: false),
                    id_empleado_genera = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_codigo_qr_local", x => x.id_qr);
                    table.ForeignKey(
                        name: "fk_codigo_qr_local_empleado",
                        column: x => x.id_empleado_genera,
                        principalTable: "empleados",
                        principalColumn: "id_empleado",
                        onDelete: ReferentialAction.NoAction);
                });

            migrationBuilder.CreateIndex(
                name: "ux_empleados_un_dueno",
                table: "empleados",
                column: "rol",
                unique: true,
                filter: "[rol] = N'dueño'");

            migrationBuilder.AddCheckConstraint(
                name: "ck_empleados_rol",
                table: "empleados",
                sql: "rol IN (N'administrador', N'dueño', N'operario')");

            migrationBuilder.CreateIndex(
                name: "IX_codigo_qr_local_id_empleado_genera",
                table: "codigo_qr_local",
                column: "id_empleado_genera");

            migrationBuilder.CreateIndex(
                name: "ux_codigo_qr_local_codigo",
                table: "codigo_qr_local",
                column: "codigo",
                unique: true);

            // El primer codigo del QR (16 letras y numeros al azar).
            migrationBuilder.Sql($@"INSERT INTO codigo_qr_local (id_qr, codigo, fecha_generacion)
VALUES (1, LEFT(REPLACE(CONVERT(nvarchar(36), NEWID()), N'-', N''), 16), {LetrerosHerreraSYNCTIMEapi.Datos.HoraChileSql.Ahora});");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "codigo_qr_local");

            migrationBuilder.DropIndex(
                name: "ux_empleados_un_dueno",
                table: "empleados");

            migrationBuilder.DropCheckConstraint(
                name: "ck_empleados_rol",
                table: "empleados");

            // Los diseñadores convertidos a operario no vuelven a ser diseñadores.
            migrationBuilder.AddCheckConstraint(
                name: "ck_empleados_rol",
                table: "empleados",
                sql: "rol IN (N'administrador', N'dueño', N'diseñador', N'operario')");
        }
    }
}
