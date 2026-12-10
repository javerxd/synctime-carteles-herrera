// Fase 18 (J): la regla común de los textos, que la pantalla aplica al salir de cada campo (useFormulario).
// Quita los espacios de los extremos y, en nombres y apellidos de personas, junta los espacios repetidos en
// uno. Un texto de solo espacios queda vacío, así que lo rechaza la validación de «obligatorio». Las
// contraseñas no se tocan nunca: un espacio puede ser parte de ella. La API aplica la misma regla al guardar
// (recorta) y rechaza lo que no cumple; no corrige en silencio un nombre con espacios dobles.

/** Campos que son nombres de personas: se juntan los espacios repetidos. */
export const CAMPOS_NOMBRE = new Set(['nombre', 'apellido']);

const esContrasena = (campo) => /password|contrasena|repetida/i.test(campo);

/** «  Ana  » → «Ana». */
export const limpiarTexto = (valor) => (typeof valor === 'string' ? valor.trim() : valor);

/** «  Ana   María » → «Ana María». */
export const limpiarNombre = (valor) => (typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : valor);

/** El valor que queda al salir del campo. */
export function limpiarAlSalir(campo, valor) {
  if (typeof valor !== 'string' || esContrasena(campo)) return valor;
  return CAMPOS_NOMBRE.has(campo) ? limpiarNombre(valor) : limpiarTexto(valor);
}
