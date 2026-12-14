// Fase 20 (revisión de la profesora Morelia, Fases 4 y 11): reglas del dashboard de gestión. Un solo período (semana, mes o
// año) vive en la dirección; todo lo demás se calcula en el servidor (GET /api/v1/indicadores/tablero) sobre los
// pedidos del período: los no anulados con fecha de pedido dentro de él. El mismo período viaja a la exportación del
// dashboard (Excel y PDF), que lleva lo mismo que se ve.
import { diaSemana, esFecha, fechaIso, partesFecha, sumarDias } from '../../utilidades/fechas';

export const PERIODOS_TABLERO = { semana: 'Semana', mes: 'Mes', anio: 'Año' };
export const PRIMER_ANIO = 2020;
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Los estados de un pedido del período, en el orden del trabajo, con lo que significa cada uno (la leyenda). */
export const ESTADOS_TRABAJO = [
  { estado: 'aceptado', nombre: 'Aceptado', descripcion: 'El cliente aprobó la cotización; aún no se empieza.' },
  { estado: 'en_proceso', nombre: 'En proceso', descripcion: 'En el taller: se está fabricando o instalando.' },
  { estado: 'terminado', nombre: 'Terminado', descripcion: 'Está listo; falta entregarlo.' },
  { estado: 'entregado', nombre: 'Entregado', descripcion: 'Ya está en manos del cliente.' },
];

// Validadas con el validador de la skill dataviz sobre la superficie blanca (#ffffff): todas las comprobaciones pasan; el
// contraste es un AVISO, por eso cada gráfico lleva su leyenda con nombres y su tabla de datos.
// Estados: rampa ordinal de un solo tono (claro → oscuro), porque los estados siguen un orden.
export const COLORES_ESTADO = ['#84b9f3', '#338ced', '#1b64be', '#0e3d7e'];
// Categorías: paleta categórica en orden fijo. El color sigue a la categoría (por su id), nunca a su puesto.
export const PALETA_CATEGORIAS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
export const COLOR_OTRAS = '#8a94a6';
export const MAX_CATEGORIAS = PALETA_CATEGORIAS.length;

const entero = (texto, min, max) => /^\d+$/.test(texto ?? '') && Number(texto) >= min && Number(texto) <= max;
const anioDe = (fecha) => partesFecha(fecha).anio;

/** El lunes de la semana de una fecha «aaaa-mm-dd». */
export const lunesDe = (fecha) => sumarDias(fecha, -diaSemana(fecha));

/** El año de una semana (como en la norma ISO: el de su jueves). */
export const anioDeSemana = (lunes) => anioDe(sumarDias(lunes, 3));

/**
 * Los filtros desde la dirección. Por omisión, el mes en curso. Lo que no sirve se ignora: un período desconocido, un año
 * fuera de 2020…hoy, un mes que todavía no llega, una semana que no empieza en lunes o que todavía no empieza.
 */
export function filtrosDashboard(parametros, hoy) {
  const actual = anioDe(hoy);
  const mesActual = partesFecha(hoy).mes;
  const lunesHoy = lunesDe(hoy);
  const periodo = parametros.get('periodo') in PERIODOS_TABLERO ? parametros.get('periodo') : 'mes';

  const semanaPedida = parametros.get('semana') ?? '';
  const semana = /^\d{4}-\d{2}-\d{2}$/.test(semanaPedida) && esFecha(semanaPedida) && diaSemana(semanaPedida) === 0
    && semanaPedida <= lunesHoy && anioDeSemana(semanaPedida) >= PRIMER_ANIO ? semanaPedida : lunesHoy;

  let anio = entero(parametros.get('anio'), PRIMER_ANIO, actual) ? String(Number(parametros.get('anio'))) : String(actual);
  if (periodo === 'semana') anio = String(anioDeSemana(semana));
  const ultimoMes = Number(anio) === actual ? mesActual : 12;
  const mes = entero(parametros.get('mes'), 1, ultimoMes) ? String(Number(parametros.get('mes'))) : String(Math.min(mesActual, ultimoMes));
  return { periodo, anio, mes, semana };
}

/** Lo que viaja a la API: cada período, solo lo suyo. */
export function parametrosTablero({ periodo, anio, mes, semana }) {
  if (periodo === 'semana') return { periodo, semana };
  if (periodo === 'anio') return { periodo, anio };
  return { periodo, anio, mes };
}

/** Lo que va a la dirección: lo mismo que a la API, sin el período por omisión (el mes). */
export function paraDireccionTablero(filtros) {
  const { periodo, ...resto } = parametrosTablero(filtros);
  return periodo === 'mes' ? resto : { periodo, ...resto };
}

/** Los años que se pueden elegir: de hoy hacia atrás, hasta 2020. */
export const aniosTablero = (hoy) => Array.from({ length: anioDe(hoy) - PRIMER_ANIO + 1 }, (_, i) => anioDe(hoy) - i);

export const conMayuscula = (texto) => (texto ? `${texto[0].toUpperCase()}${texto.slice(1)}` : '');

/** Los meses que se pueden elegir de un año: todos, o hasta el mes en curso si es el año de hoy. */
export function mesesTablero(anio, hoy) {
  const hasta = Number(anio) === anioDe(hoy) ? partesFecha(hoy).mes : 12;
  return MESES.slice(0, hasta).map((nombre, i) => ({ valor: String(i + 1), texto: conMayuscula(nombre) }));
}

const textoSemana = (lunes) => {
  const inicio = partesFecha(lunes);
  const fin = partesFecha(sumarDias(lunes, 6));
  return inicio.mes === fin.mes
    ? `${inicio.dia} al ${fin.dia} de ${MESES[fin.mes - 1]}`
    : `${inicio.dia} de ${MESES[inicio.mes - 1]} al ${fin.dia} de ${MESES[fin.mes - 1]}`;
};

/** Las semanas (de lunes a domingo) de un año, de la más reciente a la más antigua, sin pasar de hoy. */
export function semanasDelAnio(anio, hoy) {
  const primera = lunesDe(fechaIso(Number(anio), 1, 4));   // la semana del 4 de enero es siempre la primera del año
  const ultimaDelAnio = lunesDe(fechaIso(Number(anio), 12, 28));   // y la del 28 de diciembre, la última
  const lunesHoy = lunesDe(hoy);
  const ultima = ultimaDelAnio < lunesHoy ? ultimaDelAnio : lunesHoy;
  const semanas = [];
  for (let lunes = ultima; lunes >= primera; lunes = sumarDias(lunes, -7)) semanas.push({ valor: lunes, texto: textoSemana(lunes) });
  return semanas;
}

/**
 * Los años de la lista «Año». Viendo por semana, solo los que ya tienen alguna semana: del 1 al 3 de enero la semana en curso
 * es todavía del año anterior, y elegir el año nuevo no tendría semana que mostrar.
 */
export const aniosDelPeriodo = (periodo, hoy) =>
  periodo === 'semana' ? aniosTablero(hoy).filter((a) => semanasDelAnio(a, hoy).length > 0) : aniosTablero(hoy);

/** Los filtros tras cambiar un campo de la barra: al pasar a la semana, o al cambiar su año, se elige la semana más reciente de ese año. */
export function cambiarFiltro(filtros, campo, valor, hoy) {
  const nuevo = { ...filtros, [campo]: valor };
  if (nuevo.periodo === 'semana' && (campo === 'anio' || (campo === 'periodo' && anioDeSemana(nuevo.semana) !== Number(nuevo.anio)))) {
    nuevo.semana = semanasDelAnio(nuevo.anio, hoy)[0]?.valor ?? lunesDe(hoy);
  }
  if (campo === 'anio' && nuevo.periodo === 'mes') {
    const meses = mesesTablero(nuevo.anio, hoy);
    if (Number(nuevo.mes) > meses.length) nuevo.mes = String(meses.length);
  }
  return nuevo;
}

const numero = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });
export const formatearPorcentaje = (valor) => (valor === null || valor === undefined ? '—' : `${numero.format(valor)} %`);
export const formatearCantidad = (valor) => numero.format(valor ?? 0);

/**
 * «+200 % frente a febrero de 2021». Solo si hay base: sin pedidos en el período anterior la API manda null, y entonces no
 * se dice nada (nunca «sin base para comparar»).
 */
export function textoVariacion(variacion, comparacion) {
  if (variacion === null || variacion === undefined || !comparacion) return '';
  const signo = variacion > 0 ? '+' : variacion < 0 ? '−' : '';
  const contra = comparacion.etiqueta.startsWith('del ') ? `al período ${comparacion.etiqueta}` : `a ${comparacion.etiqueta}`;
  return `${signo}${numero.format(Math.abs(variacion))} % frente ${contra}`;
}

/** Los pedidos con saldo del mismo mes o año, en la lista de pedidos (que filtra por la fecha del pedido). La semana no tiene ese filtro. */
export function enlaceSaldo({ periodo, anio, mes }) {
  if (periodo === 'semana') return null;
  const parametros = new URLSearchParams({ cobranza: 'true', anio });
  if (periodo === 'mes') parametros.set('mes', mes);
  parametros.set('orden', 'saldo_desc');
  return `/panel/pedidos?${parametros}`;
}

/**
 * El color de cada categoría, por su id y sobre el catálogo completo (no solo las que trae el período): así una categoría
 * conserva su color al cambiar de período aunque otras falten. Las categorías van ordenadas por id y toman la paleta en ese
 * orden; las que no están en el catálogo (por ejemplo, una ya borrada) van al final. Pasadas las seis, las demás van en gris
 * como «Otras» (nunca un tono inventado).
 */
export function coloresCategorias(categorias, catalogo = []) {
  const colores = new Map();
  const ids = [...new Set([...catalogo, ...categorias].map((c) => c.idCategoria))];
  const delCatalogo = new Set(catalogo.map((c) => c.idCategoria));
  const ordenadas = [...ids.filter((id) => delCatalogo.has(id)).sort((a, b) => a - b), ...ids.filter((id) => !delCatalogo.has(id)).sort((a, b) => a - b)];
  const sobran = ordenadas.length > MAX_CATEGORIAS;
  ordenadas.forEach((id, i) => colores.set(id, sobran && i >= MAX_CATEGORIAS - 1 ? COLOR_OTRAS : PALETA_CATEGORIAS[i]));
  return colores;
}

/**
 * Las series de la tendencia: cada categoría con color propio es una serie; las que van en gris se suman en «Otras
 * categorías», que solo aparece si hay alguna.
 */
export function seriesTendencia(tendencia, colores = coloresCategorias(tendencia.categorias)) {
  const { categorias, meses } = tendencia;
  const propias = categorias.map((c, i) => ({ c, i })).filter(({ c }) => colores.get(c.idCategoria) && colores.get(c.idCategoria) !== COLOR_OTRAS);
  const resto = categorias.map((_, i) => i).filter((i) => !propias.some((p) => p.i === i));
  const series = propias.map(({ c }) => ({ clave: String(c.idCategoria), nombre: c.nombre, color: colores.get(c.idCategoria) }));
  if (resto.length > 0) series.push({ clave: 'otras', nombre: 'Otras categorías', color: COLOR_OTRAS });
  return {
    series,
    meses: meses.map((m) => ({
      ...m,
      valores: [...propias.map(({ i }) => m.montos[i] ?? 0), ...(resto.length > 0 ? [resto.reduce((suma, i) => suma + (m.montos[i] ?? 0), 0)] : [])],
    })),
  };
}

/**
 * El mes que la tendencia destaca: el del mes elegido o, para una semana, el de su jueves (la semana pertenece al año de su
 * jueves, como en la norma ISO y en el servidor). Un año no destaca ninguno.
 */
export function mesDestacado(periodo) {
  if (periodo.tipo === 'anio') return null;
  return partesFecha(periodo.tipo === 'semana' ? sumarDias(periodo.desde, 3) : periodo.desde).mes;
}

/** La frase que dice qué muestra la tendencia y qué mes va destacado. */
export function textoTendencia(tendencia, periodo) {
  const base = `Ventas por mes de ${tendencia.anio}, por categoría.`;
  if (periodo.tipo === 'anio') return base;
  const mes = conMayuscula(MESES[mesDestacado(periodo) - 1]);
  return periodo.tipo === 'semana'
    ? `${base} ${mes}, el mes de la semana elegida, va destacado.`
    : `${base} ${mes}, el mes elegido, va destacado.`;
}
