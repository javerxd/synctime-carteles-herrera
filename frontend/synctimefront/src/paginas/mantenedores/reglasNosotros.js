// Fase 20 (Fase 3 del prompt): reglas del contenido de la portada que administra el taller: las tres tarjetas de «Sobre
// nosotros», la trayectoria (formación, año de inicio e hitos) y las reseñas de Google (Fase 10). Mismos límites que la API
// (Negocio/Portada/ReglasNosotros.cs). Sin React.

export const LIMITES_NOSOTROS = {
  etiqueta: 40,
  tituloTarjeta: 28, // se ve en una línea, grande, aun con la tarjeta cerrada (la API valida lo mismo)
  textoTarjeta: 400,
  formacion: 400,
  tituloHito: 80,
  fraseHito: 200,
  maximoHitos: 5,
  anioMinimo: 1950,
  autor: 80,
  testimonio: 600,
};

export const ENCUADRES = [
  { valor: 'arriba', texto: 'Arriba' },
  { valor: 'centro', texto: 'Centro' },
  { valor: 'abajo', texto: 'Abajo' },
];

/** El encuadre de la foto en la tarjeta (object-position). Lo desconocido se centra. */
export const posicionDeEncuadre = (encuadre) => ({ arriba: '50% 20%', abajo: '50% 80%' }[encuadre] ?? '50% 50%');

const texto = (v) => String(v ?? '').trim();

function obligatorio(valor, maximo, nombre) {
  const largo = texto(valor).length;
  if (largo === 0) return `Falta ${nombre.charAt(0).toLowerCase()}${nombre.slice(1)}.`; // «Falta la etiqueta.», «Falta el título.»
  if (largo > maximo) return `Puede tener hasta ${maximo} caracteres.`;
  return null;
}

function limpiar(errores) {
  return Object.fromEntries(Object.entries(errores).filter(([, v]) => v));
}

/** Año entero entre 1950 y el actual; '' es «sin año». */
export function errorAnio(valor, anioActual, { requerido = false } = {}) {
  const v = texto(valor);
  if (!v) return requerido ? 'Indica el año.' : null;
  const anio = Number(v);
  if (!/^\d{4}$/.test(v) || anio < LIMITES_NOSOTROS.anioMinimo || anio > anioActual) {
    return `Indica un año entre ${LIMITES_NOSOTROS.anioMinimo} y ${anioActual}.`;
  }
  return null;
}

export function validarTarjeta(f) {
  return limpiar({
    etiqueta: obligatorio(f.etiqueta, LIMITES_NOSOTROS.etiqueta, 'La etiqueta'),
    titulo: obligatorio(f.titulo, LIMITES_NOSOTROS.tituloTarjeta, 'El título'),
    texto: obligatorio(f.texto, LIMITES_NOSOTROS.textoTarjeta, 'El texto'),
  });
}

export function validarTrayectoria(f, anioActual) {
  return limpiar({
    formacion: texto(f.formacion).length > LIMITES_NOSOTROS.formacion ? `Puede tener hasta ${LIMITES_NOSOTROS.formacion} caracteres.` : null,
    anioInicioOficio: errorAnio(f.anioInicioOficio, anioActual),
  });
}

export function validarHito(f, anioActual) {
  return limpiar({
    anio: errorAnio(f.anio, anioActual, { requerido: true }),
    titulo: obligatorio(f.titulo, LIMITES_NOSOTROS.tituloHito, 'El título'),
    frase: obligatorio(f.frase, LIMITES_NOSOTROS.fraseHito, 'La frase'),
  });
}

// Fase 20 (Fase 10): una reseña de Google copiada a mano. Autor, fecha (no futura) y estrellas; el texto es opcional (Google
// permite reseñas solo con estrellas). `hoy` es la fecha de Chile (aaaa-mm-dd).
export function validarResenaGoogle(f, hoy) {
  const estrellas = Number(f.estrellas);
  const fecha = texto(f.fecha);
  return limpiar({
    autor: obligatorio(f.autor, LIMITES_NOSOTROS.autor, 'El nombre'),
    fecha: !fecha ? 'Indica la fecha de la reseña.' : fecha > hoy ? 'La fecha no puede ser futura.' : null,
    estrellas: Number.isInteger(estrellas) && estrellas >= 1 && estrellas <= 5 ? null : 'Elige de 1 a 5 estrellas.',
    texto: texto(f.texto).length > LIMITES_NOSOTROS.testimonio ? `La reseña puede tener hasta ${LIMITES_NOSOTROS.testimonio} caracteres.` : null,
  });
}

// La nota se escribe como en Google («4,8»); se acepta coma o punto.
const numeroDecimal = (v) => {
  const t = texto(v).replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};

/** El tope del total de reseñas de Google: el mismo que la API (ReglasNosotros.TotalResenasMaximo). */
export const TOTAL_RESENAS_MAXIMO = 99999;

/** La nota de Google va de 1,0 a 5,0 con un decimal y el total es de al menos una reseña. Los dos vacíos quitan el resumen. */
export function validarResumenGoogle(f) {
  if (!texto(f.notaPromedio) && !texto(f.totalResenas)) return {};
  const nota = numeroDecimal(f.notaPromedio);
  const total = Number(texto(f.totalResenas));
  return limpiar({
    notaPromedio: nota >= 1 && nota <= 5 && Math.abs(Math.round(nota * 10) - nota * 10) < 1e-9 ? null : 'Escribe la nota de Google, de 1,0 a 5,0 (con un decimal).',
    // Pendiente de la Fase 10: con tope (el mismo de la API), para que un número enorme se diga en el campo.
    totalResenas: !(texto(f.totalResenas) && Number.isInteger(total) && total > 0) ? 'Escribe cuántas reseñas tiene el taller en Google.'
      : total > TOTAL_RESENAS_MAXIMO ? 'Escribe un total de 1 a 99.999 reseñas.' : null,
  });
}

// ── Paso entre el formulario y la API ──

const imagenDe = (r) => (r?.imagen ? { idImagen: r.idImagen ?? null, urlMiniatura: r.imagen.urlMiniatura, urlGrande: r.imagen.urlGrande } : null);
const anioTexto = (v) => (v === null || v === undefined ? '' : String(v));
const anioApi = (v) => (texto(v) === '' ? null : Number(texto(v)));

export const tarjetaDesdeApi = (t) => ({
  etiqueta: t?.etiqueta ?? '', titulo: t?.titulo ?? '', texto: t?.texto ?? '', encuadre: t?.encuadre ?? 'centro', imagen: imagenDe(t),
});
export const tarjetaParaApi = (f) => ({
  etiqueta: texto(f.etiqueta), titulo: texto(f.titulo), texto: texto(f.texto), encuadre: f.encuadre, idImagen: f.imagen?.idImagen ?? null,
});

export const trayectoriaDesdeApi = (t) => ({ formacion: t?.formacion ?? '', anioInicioOficio: anioTexto(t?.anioInicioOficio) });
export const trayectoriaParaApi = (f) => ({ formacion: texto(f.formacion) || null, anioInicioOficio: anioApi(f.anioInicioOficio) });

export const HITO_VACIO = { anio: '', titulo: '', frase: '', imagen: null };
export const hitoDesdeApi = (h) => ({ anio: anioTexto(h?.anio), titulo: h?.titulo ?? '', frase: h?.frase ?? '', imagen: imagenDe(h) });
export const hitoParaApi = (f) => ({ anio: anioApi(f.anio), titulo: texto(f.titulo), frase: texto(f.frase), idImagen: f.imagen?.idImagen ?? null });

export const RESENA_GOOGLE_VACIA = { autor: '', fecha: '', estrellas: '5', texto: '', publicado: false };
export const resenaGoogleDesdeApi = (t) => ({
  autor: t?.autor ?? '', fecha: t?.fecha ?? '', estrellas: t?.estrellas ? String(t.estrellas) : '', texto: t?.texto ?? '', publicado: Boolean(t?.publicado),
});
export const resenaGoogleParaApi = (f) => ({
  autor: texto(f.autor), fecha: texto(f.fecha), estrellas: Number(f.estrellas), texto: texto(f.texto) || null, publicado: Boolean(f.publicado),
});

const notaTexto = (n) => (n === null || n === undefined ? '' : Number(n).toFixed(1).replace('.', ','));
export const resumenGoogleDesdeApi = (r) => ({
  notaPromedio: notaTexto(r?.notaPromedio), totalResenas: r?.totalResenas ? String(r.totalResenas) : '',
});
export const resumenGoogleParaApi = (f) => (texto(f.notaPromedio) || texto(f.totalResenas)
  ? { notaPromedio: numeroDecimal(f.notaPromedio), totalResenas: Number(texto(f.totalResenas)) }
  : { notaPromedio: null, totalResenas: null });

/** «4,8»: la nota con coma y un decimal, como la muestra Google en Chile. */
export const formatearNota = (n) => notaTexto(n);

// ── Portada ──

/** Años en el oficio con el año de quien mira la página (nunca negativo). */
export const aniosEnElOficio = (anioInicio, anioActual) => Math.max(0, anioActual - anioInicio);

/** El bloque «Trayectoria» se muestra entero o no se muestra: formación, año de inicio y al menos un hito. */
export function trayectoriaCompleta(t) {
  return Boolean(t && texto(t.formacion) && Number.isInteger(t.anioInicioOficio) && t.hitos?.length);
}
