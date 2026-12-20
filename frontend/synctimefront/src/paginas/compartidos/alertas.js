/**
 * Fase 18 (bloque C): las confirmaciones y avisos con SweetAlert2. Es el único archivo que importa `sweetalert2`
 * (lo comprueba alertas.test.js): las pantallas solo llaman a las funciones de aquí.
 *
 * Los textos se pasan siempre como `text` o `inputLabel`, nunca como `html`: un nombre escrito por alguien no puede
 * inyectar HTML. `returnFocus` devuelve el foco al botón que abrió el diálogo y Esc cancela.
 *
 * SweetAlert2 se carga bajo demanda (la primera vez que se usa): así no suma unos 17 KB a cada ruta del panel
 * (presupuesto RNFP24, fase15bPresupuesto.test.js).
 */

const AZUL = '#416ade';
const ROJO = '#b91c1c';
const GRIS = '#6b7280';
export const LARGO_MAXIMO_MOTIVO = 200;
export const LARGO_MINIMO_MOTIVO = 3;

const OPCIONES_BASE = {
  confirmButtonColor: AZUL,
  cancelButtonColor: GRIS,
  cancelButtonText: 'Cancelar',
  reverseButtons: true,
  returnFocus: true,
  allowEscapeKey: true,
  customClass: { popup: 'alerta-synctime' },
  didOpen: (popup) => {
    popup.style.borderRadius = '10px';
    popup.style.fontFamily = 'inherit';
  },
};

let cargado = null;
function cargarSwal() {
  cargado ??= import('sweetalert2').then((m) => {
    const Swal = m.default;
    return { Swal, base: Swal.mixin(OPCIONES_BASE) };
  }).catch((error) => {
    cargado = null;
    throw error;
  });
  return cargado;
}

async function conBase(opciones) {
  const { base } = await cargarSwal();
  return base.fire(opciones);
}

/** «¿Eliminar «nombre»?»: botón rojo, foco en «Cancelar». Devuelve true si se confirmó. */
export async function confirmarEliminar(nombre) {
  const resultado = await conBase({
    icon: 'warning',
    titleText: nombre ? `¿Eliminar «${nombre}»?` : '¿Eliminar este registro?',
    text: 'Esta acción no se puede deshacer.',
    showCancelButton: true,
    confirmButtonText: 'Sí, eliminar',
    confirmButtonColor: ROJO,
    focusCancel: true,
  });
  return Boolean(resultado?.isConfirmed);
}

/**
 * Confirmación obligatoria para enviar un archivo adjunto a la papelera de 30 días.
 * Siempre deja el foco en «Cancelar». Si el archivo lo envió el cliente, exige motivo obligatorio.
 * Devuelve { confirmado: boolean, motivo: string | null }.
 */
export async function confirmarEliminarAdjunto({ nombre, esDelCliente = false } = {}) {
  const resultado = await conBase({
    icon: 'warning',
    titleText: nombre ? `¿Eliminar «${nombre}»?` : '¿Eliminar este archivo?',
    text: esDelCliente
      ? 'Este archivo fue enviado por el cliente. Se enviará a la papelera por 30 días y podrás restaurarlo dentro de ese plazo.'
      : 'El archivo se enviará a la papelera por 30 días antes de borrarse definitivamente.',
    ...(esDelCliente ? {
      input: 'textarea',
      inputLabel: 'Motivo *',
      inputPlaceholder: 'Escribe el motivo (obligatorio para archivos del cliente).',
      inputAttributes: { maxlength: String(LARGO_MAXIMO_MOTIVO), 'aria-required': 'true' },
      inputValidator: (valor) => problemaMotivo(valor),
    } : {}),
    showCancelButton: true,
    confirmButtonText: 'Eliminar archivo',
    confirmButtonColor: ROJO,
    focusCancel: true,
  });
  if (!resultado?.isConfirmed) return { confirmado: false, motivo: null };
  return {
    confirmado: true,
    motivo: esDelCliente ? String(resultado.value ?? '').trim() : null,
  };
}

/** Problema del motivo, o null si sirve (lo usa el validador del diálogo; la API aplica la misma regla). */
export function problemaMotivo(motivo) {
  const limpio = String(motivo ?? '').trim();
  if (!limpio) return 'Escribe el motivo.';
  if (limpio.length < LARGO_MINIMO_MOTIVO) return `El motivo debe tener al menos ${LARGO_MINIMO_MOTIVO} caracteres.`;
  if (limpio.length > LARGO_MAXIMO_MOTIVO) return `El motivo puede tener hasta ${LARGO_MAXIMO_MOTIVO} caracteres.`;
  return null;
}

/** Pide un motivo obligatorio (de 3 a 200 caracteres, no solo espacios). Devuelve el motivo sin los espacios de los extremos, o null. */
export async function pedirMotivo(titulo, { boton = 'Confirmar', texto } = {}) {
  const resultado = await conBase({
    icon: 'question',
    titleText: titulo,
    text: texto,
    input: 'textarea',
    inputLabel: 'Motivo *',
    inputPlaceholder: 'Escribe el motivo (obligatorio).',
    inputAttributes: { maxlength: String(LARGO_MAXIMO_MOTIVO), 'aria-required': 'true' },
    inputValidator: (valor) => problemaMotivo(valor),
    showCancelButton: true,
    confirmButtonText: boton,
  });
  return resultado?.isConfirmed ? String(resultado.value ?? '').trim() : null;
}

/** «¿Guardar los cambios?» (o el título, texto y botón que se pasen). Devuelve true si se confirmó. */
export async function confirmarGuardar({ titulo = '¿Guardar los cambios?', texto, boton = 'Sí, guardar' } = {}) {
  const resultado = await conBase({
    icon: 'question',
    titleText: titulo,
    text: texto,
    showCancelButton: true,
    confirmButtonText: boton,
  });
  return Boolean(resultado?.isConfirmed);
}

/** Aviso breve arriba a la derecha que se cierra solo en 2 segundos; no roba el foco y se anuncia como estado. */
export async function avisoExito(texto) {
  const { Swal } = await cargarSwal();
  return Swal.fire({
    toast: true,
    position: 'top-end',
    icon: 'success',
    titleText: texto,
    showConfirmButton: false,
    timer: 2000,
    timerProgressBar: true,
    returnFocus: false,
    didOpen: (popup) => {
      popup.setAttribute('role', 'status');
      popup.setAttribute('aria-live', 'polite');
    },
  });
}

/** Error del servidor (un nombre repetido, un registro en uso…) con «Entendido». */
export function mostrarError(titulo, texto) {
  return conBase({
    icon: 'error',
    titleText: titulo,
    text: texto,
    confirmButtonText: 'Entendido',
  });
}

/** Fase 19 y 20: lo que se explica antes de deshabilitar a un cliente. */
export const textoDesactivarCliente =
  'No podrá ingresar y le enviaremos un correo avisándole. Deja de aparecer en el sistema, pero lo ya registrado no cambia.';

/** «¿Deshabilitar a nombre?»: botón rojo, foco en «Cancelar». Devuelve true si se confirmó. */
export async function confirmarDesactivar(nombre) {
  const resultado = await conBase({
    icon: 'warning',
    titleText: `¿Deshabilitar a ${nombre}?`,
    text: textoDesactivarCliente,
    showCancelButton: true,
    confirmButtonText: 'Sí, deshabilitar',
    confirmButtonColor: ROJO,
    focusCancel: true,
  });
  return Boolean(resultado?.isConfirmed);
}

/**
 * Fase 19: antes de crear un cliente, la lista de los que ya existen con el mismo nombre, apellido o teléfono. La lista se
 * arma con nodos y textContent (nunca HTML escrito por alguien). Devuelve true si se pulsa «Crear cliente».
 */
export async function confirmarNoExiste(parecidos) {
  const lista = document.createElement('ul');
  lista.style.cssText = 'text-align:left;margin:0;padding-left:1.25rem;max-height:14rem;overflow:auto';
  for (const c of parecidos) {
    const item = document.createElement('li');
    item.textContent = [`${c.nombre} ${c.apellido}`, c.telefono, c.rut].filter(Boolean).join(' · ');
    lista.append(item);
  }
  const contenido = document.createElement('div');
  const intro = document.createElement('p');
  intro.textContent = 'Ya hay clientes con el mismo nombre, apellido o teléfono. Si ninguno es la persona que vas a registrar, créalo.';
  intro.style.marginBottom = '0.75rem';
  contenido.append(intro, lista);
  const resultado = await conBase({
    icon: 'info',
    title: 'Confirma que el nuevo cliente no exista',
    html: contenido,
    showCancelButton: true,
    confirmButtonText: 'Crear cliente',
    focusCancel: true,
  });
  return Boolean(resultado?.isConfirmed);
}

/** Fase 19: el visto verde con «OK» (por ejemplo, «Cliente creado»); se resuelve al cerrarlo. */
export function avisoCreado(titulo) {
  return conBase({ icon: 'success', titleText: titulo, confirmButtonText: 'OK' });
}
