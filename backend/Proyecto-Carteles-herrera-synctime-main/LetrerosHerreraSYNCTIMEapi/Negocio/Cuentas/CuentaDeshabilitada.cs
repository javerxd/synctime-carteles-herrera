namespace LetrerosHerreraSYNCTIMEapi.Negocio.Cuentas;

// Fase 20: el personal deshabilita la cuenta de un cliente (activo = false). Se le avisa por correo con este texto exacto,
// y el mismo texto se muestra si intenta ingresar (contraseña o Google). El correo es único: la cuenta nueva necesita otro.
public static class CuentaDeshabilitada
{
    public const string Codigo = "cuenta_deshabilitada";

    public const string Mensaje =
        "Su cuenta ha sido deshabilitada en Letreros Herrera (letrerosherrera.cl). Por favor, ingrese con una nueva cuenta.";
}
