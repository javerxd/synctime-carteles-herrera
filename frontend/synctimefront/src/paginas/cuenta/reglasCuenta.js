import { MAXIMO_CARACTERES, errorNombre } from '../../utilidades/reglaNombre';
import { validarRut } from '../../utilidades/rut';

// Reglas de la cuenta del cliente: las mismas que valida la API (Negocio/Cuentas/ValidacionCuenta.cs y
// AuthService.EsPasswordValida), para que la persona vea el mismo mensaje antes y después de enviar.
// Nombre y apellido: la regla única de la fase 12D (utilidades/reglaNombre.js), hasta 20 caracteres.
export const LIMITES = { nombre: MAXIMO_CARACTERES, correo: 100, direccion: 255, passwordMinima: 8, passwordMaxima: 72 };

const CORREO = /^[^\s@;,"]+@[^\s@;,"]+\.[^\s@;,"]+$/;

const MENSAJES = {
  correo: 'Escribe un correo válido, por ejemplo nombre@correo.cl. Con él ingresas y recuperas tu contraseña.',
  telefono: 'Escribe un teléfono de 9 dígitos, por ejemplo 912345678.',
  rut: 'El RUT no es válido. Revisa el número y el dígito verificador, por ejemplo 12345678-5.',
};

export function esTelefono(valor) {
  let limpio = String(valor ?? '').replace(/\s/g, '');
  if (limpio.startsWith('+56')) limpio = limpio.slice(3);
  return /^\d{9}$/.test(limpio);
}

export function errorCorreo(correo = '') {
  const c = correo.trim();
  if (!c) return 'Escribe tu correo.';
  if (!CORREO.test(c) || c.length > LIMITES.correo) return MENSAJES.correo;
  return null;
}

// Fase 18: los mismos mensajes que AuthService.ProblemaPassword, para que la persona vea lo mismo antes y después de enviar.
export const MENSAJES_PASSWORD = {
  soloEspacios: 'La contraseña no puede ser solo espacios.',
  espacioEnBorde: 'La contraseña no puede empezar ni terminar con un espacio.',
  corta: `La contraseña debe tener al menos ${LIMITES.passwordMinima} caracteres.`,
  larga: `La contraseña puede tener hasta ${LIMITES.passwordMaxima} caracteres (cada letra con tilde o ñ cuenta como dos).`,
  faltaLetra: 'A la contraseña le falta al menos una letra.',
  faltaNumero: 'A la contraseña le falta al menos un número.',
  faltanAmbas: 'A la contraseña le faltan al menos una letra y un número.',
  comun: 'Esa contraseña es muy común y fácil de adivinar. Elige otra.',
  distintas: 'Las contraseñas no coinciden.',
};

// La misma lista corta que la API: basta para frenar lo obvio.
const PASSWORDS_COMUNES = new Set([
  'admin123', 'admin1234', 'administrador1', 'password1', 'password123', 'contraseña1', 'contrasena1', 'contraseña123',
  'contrasena123', '12345678a', 'a12345678', '123456789a', 'qwerty123', 'qwerty12', 'abc12345', 'abcd1234', 'usuario123',
  'letreros1', 'letreros123', 'synctime1', 'synctime123', 'herrera123', 'cliente123', 'dueno123', 'dueño123', '1q2w3e4r',
]);

const LETRA = /\p{L}/u;
const NUMERO = /\p{Nd}/u;
const ESPACIO = /\s/u;
const bytes = (texto) => new TextEncoder().encode(texto).length;

/** Lo que se ve en vivo debajo del campo: cada requisito y si ya se cumple. */
export function requisitosPassword(password = '') {
  return [
    { clave: 'largo', texto: `Entre ${LIMITES.passwordMinima} y ${LIMITES.passwordMaxima} caracteres`, cumple: password.length >= LIMITES.passwordMinima && bytes(password) <= LIMITES.passwordMaxima },
    { clave: 'letra', texto: 'Al menos una letra', cumple: LETRA.test(password) },
    { clave: 'numero', texto: 'Al menos un número', cumple: NUMERO.test(password) },
    { clave: 'bordes', texto: 'Sin espacios al inicio ni al final', cumple: password.length > 0 && !ESPACIO.test(password[0]) && !ESPACIO.test(password.at(-1)) },
  ];
}

export function errorPassword(password = '', { vacia = 'Escribe una contraseña.' } = {}) {
  if (!password) return vacia;
  if (!password.trim()) return MENSAJES_PASSWORD.soloEspacios;
  if (ESPACIO.test(password[0]) || ESPACIO.test(password.at(-1))) return MENSAJES_PASSWORD.espacioEnBorde;
  if (password.length < LIMITES.passwordMinima) return MENSAJES_PASSWORD.corta;
  // Fase 17 (L5): el máximo se cuenta en bytes UTF-8, como la API (BCrypt solo lee 72 bytes).
  if (bytes(password) > LIMITES.passwordMaxima) return MENSAJES_PASSWORD.larga;
  const letra = LETRA.test(password);
  const numero = NUMERO.test(password);
  if (!letra && !numero) return MENSAJES_PASSWORD.faltanAmbas;
  if (!letra) return MENSAJES_PASSWORD.faltaLetra;
  if (!numero) return MENSAJES_PASSWORD.faltaNumero;
  if (PASSWORDS_COMUNES.has(password.toLowerCase())) return MENSAJES_PASSWORD.comun;
  return null;
}

/** La segunda vez que se escribe la contraseña: tiene que ser idéntica, sin recortar nada. */
export function errorRepeticion(password = '', repetida = '', { vacia = 'Repite la contraseña.' } = {}) {
  if (!repetida) return vacia;
  return repetida === password ? null : MENSAJES_PASSWORD.distintas;
}

/** Datos personales (registro y Mi cuenta). Un objeto vacío significa que se puede enviar. */
export function validarDatos({ nombre = '', apellido = '', telefono = '', rut = '', direccion = '' }) {
  const errores = {
    nombre: errorNombre(nombre, 'Escribe tu nombre.'),
    apellido: errorNombre(apellido, 'Escribe tu apellido.'),
    telefono: esTelefono(telefono) ? null : MENSAJES.telefono,
    rut: rut.trim() && !validarRut(rut) ? MENSAJES.rut : null,
    direccion: direccion.trim().length > LIMITES.direccion ? `La dirección puede tener hasta ${LIMITES.direccion} caracteres.` : null,
  };
  return Object.fromEntries(Object.entries(errores).filter(([, mensaje]) => mensaje));
}

export const ORDEN_REGISTRO = ['nombre', 'apellido', 'telefono', 'correo', 'rut', 'direccion', 'password', 'aceptaTerminosYPrivacidad'];

export function validarRegistro(datos) {
  const errores = { ...validarDatos(datos) };
  const correo = errorCorreo(datos.correo);
  if (correo) errores.correo = correo;
  const password = errorPassword(datos.password);
  if (password) errores.password = password;
  if (!datos.aceptaTerminosYPrivacidad) {
    errores.aceptaTerminosYPrivacidad = 'Para crear la cuenta debes aceptar los términos y condiciones y la política de privacidad.';
  }
  return errores;
}

// Fase 14B: «Completa tu registro» del ingreso con Google. El correo y la identidad ya vienen verificados por Google (no se
// piden) y no hay contraseña: la cuenta nace con Google. Las mismas reglas de los datos personales y el mismo consentimiento.
export const ORDEN_COMPLETAR_GOOGLE = ['nombre', 'apellido', 'telefono', 'rut', 'direccion', 'aceptaTerminosYPrivacidad'];

export function validarCompletarGoogle(datos) {
  const errores = { ...validarDatos(datos) };
  if (!datos.aceptaTerminosYPrivacidad) {
    errores.aceptaTerminosYPrivacidad = 'Para crear la cuenta debes aceptar los términos y condiciones y la política de privacidad.';
  }
  return errores;
}

/** Nueva contraseña con su repetición (recuperación y cambio de contraseña). */
export function validarNuevaPassword(password, repetida, campo = 'password') {
  const errores = {};
  const error = errorPassword(password, { vacia: 'Escribe la nueva contraseña.' });
  if (error) errores[campo] = error;
  else if (password !== repetida) errores.repetida = 'Las contraseñas no coinciden. Escríbela igual en los dos campos.';
  return errores;
}

export function validarCodigo(codigo = '') {
  return /^\d{6}$/.test(codigo.trim()) ? null : 'El código tiene 6 dígitos. Lo encuentras en el correo que te enviamos.';
}

/** Teléfono como lo guarda la API (9 dígitos), para mostrarlo legible: 9 1234 5678. */
export function telefonoLegible(telefono = '') {
  const t = String(telefono).replace(/\s/g, '');
  return /^\d{9}$/.test(t) ? `${t[0]} ${t.slice(1, 5)} ${t.slice(5)}` : telefono;
}

// ── Fase 11: Mis datos y baja de la cuenta ──

/** La frase que se escribe para confirmar la baja (la API la exige igual). */
export const FRASE_BAJA = 'DAR DE BAJA';

const dos = (n) => String(n).padStart(2, '0');

/** Nombre del archivo de «Descargar mis datos», como el que propone la API: mis-datos-letreros-herrera-AAAAMMDD.json. */
export function nombreArchivoDatos(fecha = new Date()) {
  return `mis-datos-letreros-herrera-${fecha.getFullYear()}${dos(fecha.getMonth() + 1)}${dos(fecha.getDate())}.json`;
}

/** Errores del diálogo de baja: la contraseña y la frase exacta (en mayúsculas). */
export function validarBaja({ password = '', confirmacion = '' }) {
  const errores = {};
  if (!password) errores.password = 'Escribe tu contraseña para confirmar.';
  if (confirmacion.trim() !== FRASE_BAJA) errores.confirmacion = `Escribe ${FRASE_BAJA}, en mayúsculas, para confirmar.`;
  return errores;
}

// Fase 20: los datos de contacto de quien solicita una cotización sin cuenta. Sin RUT, dirección ni contraseña.
export const ORDEN_COTIZAR = ['nombre', 'apellido', 'telefono', 'correo', 'aceptaTerminosYPrivacidad'];

export function validarContactoCotizar(datos) {
  const errores = { ...validarDatos({ nombre: datos.nombre, apellido: datos.apellido, telefono: datos.telefono }) };
  const correo = errorCorreo(datos.correo);
  if (correo) errores.correo = correo;
  if (!datos.aceptaTerminosYPrivacidad) {
    errores.aceptaTerminosYPrivacidad = 'Para enviar la solicitud debes aceptar los términos y condiciones y la política de privacidad.';
  }
  return errores;
}
