namespace LetrerosHerreraSYNCTIMEapi.Negocio.Mantenedores;

// ── Fase 9: reglas de los mantenedores (RFS07, RFU17, RFU18, E12-E15, RNFO08) ──
// Sin HTTP ni base de datos: se prueban solas en LetrerosHerreraSYNCTIMEapi.UnitTests. Los errores van por
// campo, con el nombre que usa el formulario, para mostrarlos junto a cada casilla.

// Codigos estables de los 409 de la fase 9 (el frontend decide con ellos que mostrar).
public static class CodigosMantenedores
{
    public const string YaExiste = "ya_existe";
    // Fase 18: el registro tiene otros asociados y no se puede borrar; se desactiva.
    public const string EnUso = "en_uso";
    public const string Propio = "propio";
    public const string UltimoDueno = "ultimo_dueno";
    public const string SoloDueno = "solo_dueno";
    public const string UnSoloDueno = "un_solo_dueno";
    public const string LogoSinAutorizacion = "logo_sin_autorizacion";
    public const string UltimoDestino = "ultimo_destino";
    public const string ReemplazoPendiente = "reemplazo_pendiente";
    public const string TransicionInvalida = "transicion_invalida";
}

// Filtro «activo» (o «visible») de los listados: true, false o todos. Sin filtro, gestion ve todos; quien no
// es de gestion ve siempre solo los activos, lo pida o no (eso lo decide el servicio).
public static class FiltroActivo
{
    public const string Todos = "todos";

    // null: mostrar todos; true o false: solo esos. Devuelve false si el texto no es valido.
    public static bool TryLeer(string? texto, out bool? activo)
    {
        activo = null;
        if (string.IsNullOrWhiteSpace(texto))
            return true;
        switch (texto.Trim().ToLowerInvariant())
        {
            case "true":
                activo = true;
                return true;
            case "false":
                activo = false;
                return true;
            case Todos:
                activo = null;
                return true;
            default:
                return false;
        }
    }
}

// Fase 20: la imagen del servicio en la portada (opcional; la sube antes /api/v1/imagenes).
public sealed record EntradaCategoria(string? Nombre, string? Descripcion, int? IdImagen = null);
public sealed record EntradaProducto(int? IdCategoria, string? Nombre, string? Descripcion, decimal? PrecioBaseRef);
public sealed record EntradaMaterialMantenedor(string? Nombre, string? UnidadMedida, decimal? CostoUnitarioAprox);

// Fase 20 (Fase 5 del prompt maestro): las unidades de un material son una lista cerrada, la misma del CHECK
// ck_materiales_unidad y del <select> del mantenedor. Deciden el calculo de la cotizacion: m (metro lineal),
// m² (area), L (volumen) y g (masa) con decimales, y unidad (piezas) entera.
public static class UnidadesMaterial
{
    public const string Metro = "m";
    public const string MetroCuadrado = "m²";
    public const string Litro = "L";
    public const string Gramo = "g";
    public const string Unidad = "unidad";

    public static readonly string[] Todas = [Metro, MetroCuadrado, Litro, Gramo, Unidad];

    // Exacta (ordinal): «l» o «M²» no son unidades validas.
    public static bool Existe(string? unidad) => unidad is not null && Todas.Contains(unidad, StringComparer.Ordinal);

    private static readonly Dictionary<string, string> Anteriores = new(StringComparer.Ordinal)
    {
        ["m2"] = MetroCuadrado, ["m²"] = MetroCuadrado, ["mt2"] = MetroCuadrado, ["mts2"] = MetroCuadrado,
        ["metro cuadrado"] = MetroCuadrado, ["metros cuadrados"] = MetroCuadrado,
        ["m"] = Metro, ["ml"] = Metro, ["mt"] = Metro, ["mts"] = Metro, ["metro"] = Metro, ["metros"] = Metro,
        ["metro lineal"] = Metro, ["metros lineales"] = Metro,
        ["l"] = Litro, ["lt"] = Litro, ["lts"] = Litro, ["litro"] = Litro, ["litros"] = Litro,
        ["g"] = Gramo, ["gr"] = Gramo, ["grs"] = Gramo, ["gramo"] = Gramo, ["gramos"] = Gramo,
        ["u"] = Unidad, ["un"] = Unidad, ["und"] = Unidad, ["unidad"] = Unidad, ["unidades"] = Unidad,
        ["pieza"] = Unidad, ["piezas"] = Unidad,
    };

    // La unidad nueva de una unidad escrita antes de la lista cerrada, o null si no hay un mapeo seguro (la
    // migracion UnidadesMaterialesYRedondeoClp se detiene en ese caso: nada desconocido pasa a «unidad»).
    public static string? Mapear(string? anterior) =>
        Anteriores.TryGetValue((anterior ?? "").Trim().ToLowerInvariant(), out var nueva) ? nueva : null;
}
public sealed record EntradaEmpleado(string? Rut, string? Nombre, string? Apellido, string? Telefono, string? Email, string? Rol);
public sealed record EntradaCartel(bool AbiertoEnLocal, string? MensajeEstado, string? TiempoEstimadoRegreso);

public static class ValidacionMantenedores
{
    // ── Fase 18 ──
    public const int LargoMinimoMotivo = 3;
    public const int LargoMaximoMotivo = 200;
    public const string MensajeMotivoVacio = "Escribe el motivo de la desactivación.";

    // El motivo de una desactivación: obligatorio, de 3 a 200 caracteres sin contar los espacios de los extremos.
    public static string? ProblemaMotivo(string? motivo)
    {
        var limpio = motivo?.Trim() ?? "";
        if (limpio.Length == 0)
            return MensajeMotivoVacio;
        if (limpio.Length < LargoMinimoMotivo)
            return $"El motivo debe tener al menos {LargoMinimoMotivo} caracteres.";
        return limpio.Length > LargoMaximoMotivo ? $"El motivo puede tener hasta {LargoMaximoMotivo} caracteres." : null;
    }

    // Para comparar nombres sin importar mayúsculas, tildes ni espacios repetidos: «ACRILICO  azul» = «Acrílico azul».
    // La ñ se conserva: «Señal» y «Senal» son nombres distintos.
    public static string NombreComparable(string? nombre)
    {
        var descompuesto = (nombre ?? "").Trim().Replace('ñ', '\u0001').Replace('Ñ', '\u0001').Normalize(System.Text.NormalizationForm.FormD);
        var sinTildes = new System.Text.StringBuilder(descompuesto.Length);
        var espacio = false;
        foreach (var c in descompuesto)
        {
            if (System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) == System.Globalization.UnicodeCategory.NonSpacingMark)
                continue;
            if (char.IsWhiteSpace(c))
            {
                espacio = true;
                continue;
            }
            if (espacio && sinTildes.Length > 0)
                sinTildes.Append(' ');
            espacio = false;
            sinTildes.Append(char.ToLowerInvariant(c));
        }
        return sinTildes.ToString();
    }

    public static bool MismoNombre(string? a, string? b) => NombreComparable(a) == NombreComparable(b);

    public const int LargoNombreCategoria = 80;
    public const int LargoDescripcionCategoria = 300;
    public const int LargoNombreProducto = 100;
    public const int LargoDescripcionProducto = 500;
    public const int LargoNombreMaterial = 100;
    public const int LargoUnidad = 20;
    public const int LargoCorreoEmpleado = 100;
    public const int LargoMensajeCartel = 200;
    public const int LargoRegresoCartel = 100;

    public static Dictionary<string, string[]> Categoria(EntradaCategoria e)
    {
        var errores = new Dictionary<string, string[]>();
        Texto(errores, "nombre", e.Nombre, 2, LargoNombreCategoria, "El nombre");
        Opcional(errores, "descripcion", e.Descripcion, LargoDescripcionCategoria, "La descripción");
        return errores;
    }

    public static Dictionary<string, string[]> Producto(EntradaProducto e)
    {
        var errores = new Dictionary<string, string[]>();
        if (e.IdCategoria is not > 0)
            errores["idCategoria"] = ["Elige la categoría."];
        Texto(errores, "nombre", e.Nombre, 2, LargoNombreProducto, "El nombre");
        Opcional(errores, "descripcion", e.Descripcion, LargoDescripcionProducto, "La descripción");
        if (e.PrecioBaseRef is decimal precio && !Reglas.EsMontoEnPesos(precio))
            errores["precioBaseRef"] = ["El precio base es un monto en pesos, entero y no negativo."];
        return errores;
    }

    public static Dictionary<string, string[]> Material(EntradaMaterialMantenedor e)
    {
        var errores = new Dictionary<string, string[]>();
        Texto(errores, "nombre", e.Nombre, 2, LargoNombreMaterial, "El nombre");
        if (!UnidadesMaterial.Existe(e.UnidadMedida?.Trim()))
            errores["unidadMedida"] = ["Elige la unidad de medida: m (metro lineal), m² (área), L (volumen), g (masa) o unidad (piezas)."];
        if (e.CostoUnitarioAprox is not decimal costo)
            errores["costoUnitarioAprox"] = ["Escribe el costo unitario aproximado."];
        else if (!Reglas.EsMontoEnPesos(costo))
            errores["costoUnitarioAprox"] = ["El costo es un monto en pesos, entero y no negativo."];
        return errores;
    }

    // El rol debe ser uno de los cuatro del personal (RNFO08); quien llama entrega la lista.
    public static Dictionary<string, string[]> Empleado(EntradaEmpleado e, IReadOnlyCollection<string> rolesValidos)
    {
        var errores = new Dictionary<string, string[]>();
        if (!Negocio.Rut.TryNormalizar(e.Rut, out _))
            errores["rut"] = ["El RUT no es válido. Revisa el número y el dígito verificador, por ejemplo 12.345.678-5."];
        if (ReglaNombre.Error(e.Nombre, "El nombre es obligatorio.") is { } errorNombre)
            errores["nombre"] = [errorNombre];
        if (ReglaNombre.Error(e.Apellido, "El apellido es obligatorio.") is { } errorApellido)
            errores["apellido"] = [errorApellido];
        if (ValidacionCuenta.NormalizarTelefono(e.Telefono) is null)
            errores["telefono"] = ["Escribe un teléfono de 9 dígitos, por ejemplo 9 1234 5678."];
        var correo = NormalizarCorreo(e.Email);
        if (!Reglas.EsCorreo(correo) || correo.Length > LargoCorreoEmpleado)
            errores["email"] = ["Escribe un correo válido, por ejemplo nombre@letrerosherrera.cl. Con él se ingresa al panel."];
        if (e.Rol is null || !rolesValidos.Contains(e.Rol))
            errores["rol"] = [$"Rol inválido. Valores válidos: {string.Join(", ", rolesValidos)}."];
        return errores;
    }

    public static Dictionary<string, string[]> Cartel(EntradaCartel e)
    {
        var errores = new Dictionary<string, string[]>();
        Texto(errores, "mensajeEstado", e.MensajeEstado, 1, LargoMensajeCartel, "El mensaje");
        Opcional(errores, "tiempoEstimadoRegreso", e.TiempoEstimadoRegreso, LargoRegresoCartel, "El regreso estimado");
        return errores;
    }

    public static string NormalizarCorreo(string? correo) => (correo ?? "").Trim().ToLowerInvariant();

    public static string? Limpiar(string? texto) => string.IsNullOrWhiteSpace(texto) ? null : texto.Trim();

    public static string Resumen(IReadOnlyDictionary<string, string[]> errores, string general = "Revisa los datos del formulario.") =>
        errores.Count == 1 ? errores.First().Value[0] : general;

    private static void Texto(Dictionary<string, string[]> errores, string campo, string? valor, int minimo, int maximo, string nombre)
    {
        var largo = valor?.Trim().Length ?? 0;
        if (largo == 0)
            errores[campo] = [$"{nombre} es obligatorio."];
        else if (largo < minimo || largo > maximo)
            errores[campo] = [minimo > 1 ? $"{nombre} debe tener entre {minimo} y {maximo} caracteres." : $"{nombre} puede tener hasta {maximo} caracteres."];
    }

    private static void Opcional(Dictionary<string, string[]> errores, string campo, string? valor, int maximo, string nombre)
    {
        if ((valor?.Trim().Length ?? 0) > maximo)
            errores[campo] = [$"{nombre} puede tener hasta {maximo} caracteres."];
    }
}

// Reglas del personal que dependen del estado del taller (las cuentas las entrega el servicio).
public static class ReglasPersonal
{
    public const string MensajePropio = "No puedes desactivarte ni cambiarte el rol a ti mismo. Pídeselo a otra persona de gestión.";
    public const string MensajeUltimoDueno = "Debe quedar al menos un dueño activo en el taller.";
    public const string MensajeSoloDueno = "Solo el dueño gestiona a los administradores. Tú puedes crear, editar y desactivar operarios.";
    public const string MensajeUnSoloDueno = "El taller tiene un solo dueño: el primero que se creó. Elige administrador u operario.";

    // Fase 20 (Personal): hay un solo dueño; solo él gestiona administradores (y su propia ficha); el administrador
    // gestiona operarios. rolActual null es un alta. null si se puede; si no, SoloDueno (403) o UnSoloDueno (409).
    public static string? RevisarPermiso(string rolQuienCambia, string? rolActual, string rolNuevo)
    {
        if (rolNuevo == Security.Roles.Dueno && rolActual != Security.Roles.Dueno)
            return CodigosMantenedores.UnSoloDueno;
        if (rolQuienCambia == Security.Roles.Dueno)
            return null;
        var soloOperarios = rolQuienCambia == Security.Roles.Administrador
            && rolNuevo == Security.Roles.Operario && rolActual is null or Security.Roles.Operario;
        return soloOperarios ? null : CodigosMantenedores.SoloDueno;
    }

    // null si el cambio se puede hacer; si no, el codigo del 409. duenosActivos cuenta al empleado si hoy es
    // dueño activo.
    public static string? RevisarCambio(int idQuienCambia, int idEmpleado, string rolActual, bool activoActual, string rolNuevo, bool activoNuevo,
        int duenosActivos, string rolDueno)
    {
        var cambiaRol = rolActual != rolNuevo;
        var seDesactiva = activoActual && !activoNuevo;
        if (idQuienCambia == idEmpleado && (cambiaRol || seDesactiva))
            return CodigosMantenedores.Propio;
        var dejaDeSerDuenoActivo = activoActual && rolActual == rolDueno && (rolNuevo != rolDueno || !activoNuevo);
        if (dejaDeSerDuenoActivo && duenosActivos <= 1)
            return CodigosMantenedores.UltimoDueno;
        return null;
    }
}
