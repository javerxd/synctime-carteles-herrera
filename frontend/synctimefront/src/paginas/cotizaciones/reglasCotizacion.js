// Reglas de la cotización (fase 8), las mismas que valida la API (docs/plan/fase-08-especificacion.md):
// montos en pesos enteros con IVA incluido; la cantidad de un material admite hasta 2 decimales, así que su
// subtotal puede tener centavos; el total se redondea al peso, mitad hacia arriba. Las cuentas se hacen en
// centavos enteros para que 0,1 + 0,2 no deje restos de coma flotante.
import { ESTADOS_COTIZACION } from '../../componentes/ui/estados';
import { esFecha } from '../../utilidades/fechas';
import { parametrosBase } from '../../utilidades/filtrosUrl';
import { formatearPesos } from '../../utilidades/formato';

export const LIMITES_COTIZACION = {
  lineas: 30,
  medida: 100,
  cantidadMaxima: 100_000,
  costoMaximo: 100_000_000,
  totalMaximo: 2_000_000_000,
  observaciones: 2000,
  motivo: 500,
};

let siguiente = 1;
/** Una línea de material vacía. `clave` solo sirve a React; `sugerido` recuerda el costo que propuso el catálogo. */
export function lineaVacia() {
  return {
    clave: `m${siguiente++}`, idMaterial: '', medidaAplicada: '', cantidad: '1', costoUnitario: '', sugerido: null,
    tipo: 'unidad', ancho: '', alto: '', unidadMedidas: 'cm', piezas: '1',
  };
}

// ── Fase 19 (E): cálculo por medidas, el mismo de la API (CalculoMedidas) ──
const DE_AREA = ['m2', 'm²', 'mt2', 'mts2', 'metro cuadrado', 'metros cuadrados'];
const DE_LINEAL = ['m', 'ml', 'mt', 'mts', 'metro', 'metros', 'metro lineal', 'metros lineales'];
export const TEXTOS_TIPO = { m2: 'por m²', ml: 'por metro lineal', unidad: 'por unidad' };

/** El tipo de cálculo sale de la unidad de medida del material: «m2» (área), «ml» (metro lineal) o «unidad». */
export function tipoDeMaterial(unidadMedida) {
  const u = String(unidadMedida ?? '').trim().toLowerCase();
  if (DE_AREA.includes(u)) return 'm2';
  if (DE_LINEAL.includes(u)) return 'ml';
  return 'unidad';
}

/** Si la línea se calcula con medidas (material por m² o por metro lineal). */
export const esPorMedidas = (linea) => linea?.tipo === 'm2' || linea?.tipo === 'ml';

const medidaValida = (texto) => {
  const v = cantidadDesdeTexto(texto);
  return v !== null && Number.isFinite(v) && v > 0 && v <= LIMITES_COTIZACION.cantidadMaxima && decimales(texto) <= 2;
};

/** La cantidad (m², m o piezas) de una línea por medidas, redondeada hacia arriba al centésimo; null si faltan datos. */
export function cantidadPorMedidas(linea) {
  const piezas = cantidadDesdeTexto(linea.piezas);
  if (!medidaValida(linea.piezas)) return null;
  const factor = linea.unidadMedidas === 'm' ? 100 : 1; // en centímetros enteros con 2 decimales → centésimas de cm
  const cm = (texto) => Math.round(cantidadDesdeTexto(texto) * 100) * factor; // centésimas de centímetro
  if (linea.tipo === 'm2') {
    if (!medidaValida(linea.ancho) || !medidaValida(linea.alto)) return null;
    // ancho × alto en (centésimas de cm)² = 1e8 por m²; × piezas en centésimas → 1e10 por m². Hacia arriba al centésimo de m².
    const producto = BigInt(cm(linea.ancho)) * BigInt(cm(linea.alto)) * BigInt(Math.round(piezas * 100));
    return Number((producto + 99_999_999n) / 100_000_000n) / 100;
  }
  if (linea.tipo === 'ml') {
    if (!medidaValida(linea.ancho)) return null;
    const producto = BigInt(cm(linea.ancho)) * BigInt(Math.round(piezas * 100)); // 1e6 por metro
    return Number((producto + 9_999n) / 10_000n) / 100;
  }
  return piezas;
}

/** La cantidad con la que se cobra la línea: la calculada si va por medidas, la escrita si no. */
function cantidadDeLinea(linea) {
  return esPorMedidas(linea) ? cantidadPorMedidas(linea) : cantidadDesdeTexto(linea.cantidad);
}

/**
 * Pesos escritos a mano: «12.990», «$ 12990» o «12 990» → 12990. Vacío → null. Con decimales o letras → NaN
 * (en Chile la coma es el decimal, y los montos van sin decimales).
 */
export function pesosDesdeTexto(texto) {
  const limpio = String(texto ?? '').trim().replace(/[\s$]/g, '');
  if (limpio === '') return null;
  if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) return Number(limpio.replaceAll('.', ''));
  return /^\d+$/.test(limpio) ? Number(limpio) : Number.NaN;
}

/** Cantidad con coma o punto decimal: «2,5» → 2.5. Vacío → null; no numérico → NaN. */
export function cantidadDesdeTexto(texto) {
  const limpio = String(texto ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (limpio === '') return null;
  return /^\d+(\.\d+)?$/.test(limpio) ? Number(limpio) : Number.NaN;
}

const decimales = (texto) => (String(texto ?? '').trim().replace(',', '.').split('.')[1] ?? '').length;
const centesimas = (cantidad) => Math.round(cantidad * 100);

/** Subtotal en centavos de una línea (cantidad × costo unitario), o null si falta un dato válido. */
function subtotalCentavos(linea) {
  const cantidad = cantidadDeLinea(linea);
  const costo = pesosDesdeTexto(linea.costoUnitario);
  if (!(cantidad > 0) || !Number.isFinite(cantidad) || !Number.isInteger(costo) || costo < 0) return null;
  return centesimas(cantidad) * costo;
}

/** Subtotal de una línea en pesos (puede tener centavos), o null. */
export function subtotalLinea(linea) {
  const centavos = subtotalCentavos(linea);
  return centavos === null ? null : centavos / 100;
}

/** Fase 19 (E): el total ya trae el IVA; se desglosa el neto (total / 1,19, al peso) y el IVA (la diferencia). */
export function desgloseIva(total) {
  const t = Number.isFinite(Number(total)) ? Math.round(Number(total)) : 0;
  const neto = Math.round(t / 1.19);
  return { neto, iva: t - neto, total: t };
}

/** Redondeo al peso, mitad hacia arriba, desde centavos enteros. */
export const redondearCentavos = (centavos) => Math.floor((centavos + 50) / 100);

const pesosOCero = (texto) => {
  const valor = pesosDesdeTexto(texto);
  return Number.isInteger(valor) ? valor : 0;
};

/**
 * Totales en vivo: { materiales, total, totalRedondeado, conCentavos }. Las líneas o montos que aún no son
 * válidos cuentan como 0, para que el total se vea mientras se escribe.
 */
export function calcularTotales({ lineas = [], costoManoObra = '', otrosCostos = '', costoInstalacion = '', costoTraslado = '', descuento = '' }) {
  const materialesCentavos = lineas.reduce((suma, linea) => suma + (subtotalCentavos(linea) ?? 0), 0);
  const montosCentavos = (pesosOCero(costoManoObra) + pesosOCero(otrosCostos) + pesosOCero(costoInstalacion) + pesosOCero(costoTraslado)
    - pesosOCero(descuento)) * 100;
  const totalCentavos = materialesCentavos + montosCentavos;
  return {
    materiales: materialesCentavos / 100,
    total: totalCentavos / 100,
    totalRedondeado: redondearCentavos(totalCentavos),
    conCentavos: totalCentavos % 100 !== 0 || lineas.some((l) => (subtotalCentavos(l) ?? 0) % 100 !== 0),
  };
}

export const campoLinea = (indice, campo) => `materiales.${indice}.${campo}`;

const mensajeMonto = (que) => `Escribe ${que} en pesos, sin decimales, de $0 a $100.000.000. Puedes usar puntos de miles.`;

function errorMonto(texto, que, { obligatorio = false } = {}) {
  const valor = pesosDesdeTexto(texto);
  if (valor === null) return obligatorio ? mensajeMonto(que) : null;
  if (!Number.isInteger(valor) || valor < 0 || valor > LIMITES_COTIZACION.costoMaximo) return mensajeMonto(que);
  return null;
}

/**
 * Errores del formulario: { 'materiales.0.idMaterial': '…', costoManoObra: '…' }. El total (> $0 y hasta
 * $2.000.000.000) se informa junto a la mano de obra, que es lo que suele faltar.
 */
export function validarCotizacion(
  { lineas = [], costoManoObra = '', otrosCostos = '', costoInstalacion = '', costoTraslado = '', descuento = '', observaciones = '' },
  { materialesActivos } = {},
) {
  const errores = {};
  lineas.forEach((linea, i) => {
    const nombre = (campo) => campoLinea(i, campo);
    if (!linea.idMaterial) errores[nombre('idMaterial')] = 'Elige el material del catálogo.';
    else if (materialesActivos && !materialesActivos.has(Number(linea.idMaterial))) {
      errores[nombre('idMaterial')] = 'Este material ya no está activo en el catálogo. Elige otro.';
    }
    if (esPorMedidas(linea)) {
      const ejemplo = 'mayor que 0 y con hasta 2 decimales, por ejemplo 120 o 1,5.';
      if (!medidaValida(linea.ancho)) errores[nombre('ancho')] = `Escribe el ${linea.tipo === 'm2' ? 'ancho' : 'largo'}, ${ejemplo}`;
      if (linea.tipo === 'm2' && !medidaValida(linea.alto)) errores[nombre('alto')] = `Escribe el alto, ${ejemplo}`;
      if (!medidaValida(linea.piezas)) errores[nombre('piezas')] = 'Escribe cuántas piezas, mayor que 0, por ejemplo 2.';
      const costoMedidas = errorMonto(linea.costoUnitario, 'el costo unitario', { obligatorio: true });
      if (costoMedidas) errores[nombre('costoUnitario')] = costoMedidas;
      return;
    }
    if (linea.medidaAplicada.length > LIMITES_COTIZACION.medida) errores[nombre('medidaAplicada')] = 'Usa hasta 100 caracteres.';
    const cantidad = cantidadDesdeTexto(linea.cantidad);
    if (cantidad === null || !Number.isFinite(cantidad) || cantidad <= 0 || cantidad > LIMITES_COTIZACION.cantidadMaxima) {
      errores[nombre('cantidad')] = 'Escribe una cantidad mayor que 0 y hasta 100.000, por ejemplo 2,5.';
    } else if (decimales(linea.cantidad) > 2) {
      errores[nombre('cantidad')] = 'Usa hasta 2 decimales, por ejemplo 2,75.';
    }
    const costo = errorMonto(linea.costoUnitario, 'el costo unitario', { obligatorio: true });
    if (costo) errores[nombre('costoUnitario')] = costo;
  });
  const manoObra = errorMonto(costoManoObra, 'la mano de obra');
  if (manoObra) errores.costoManoObra = manoObra;
  const otros = errorMonto(otrosCostos, 'los otros costos');
  if (otros) errores.otrosCostos = otros;
  // Fase 18 (G): vacías son $0 («Sin costo»), como la mano de obra y los otros costos.
  const instalacion = errorMonto(costoInstalacion, 'la instalación');
  if (instalacion) errores.costoInstalacion = instalacion;
  const traslado = errorMonto(costoTraslado, 'el traslado');
  if (traslado) errores.costoTraslado = traslado;
  const rebaja = errorMonto(descuento, 'el descuento');
  if (rebaja) errores.descuento = rebaja;
  if (observaciones.length > LIMITES_COTIZACION.observaciones) errores.observaciones = 'Usa hasta 2.000 caracteres.';

  const sinErroresDeMonto = !Object.keys(errores).some((c) => /costoUnitario|cantidad|ancho|alto|piezas|costoManoObra|otrosCostos|costoInstalacion|costoTraslado|descuento/.test(c));
  if (sinErroresDeMonto) {
    const { total } = calcularTotales({ lineas, costoManoObra, otrosCostos, costoInstalacion, costoTraslado, descuento });
    if (total <= 0) {
      if (pesosOCero(descuento) > 0) errores.descuento = 'El descuento no puede dejar la cotización en $0 o menos.';
      else errores.costoManoObra = 'La cotización debe sumar más de $0: agrega materiales o escribe la mano de obra.';
    }
    else if (total > LIMITES_COTIZACION.totalMaximo) errores.costoManoObra = 'El total no puede pasar de $2.000.000.000. Revisa los montos.';
  }
  return errores;
}

/** El orden visual de los campos, para llevar el foco al primer error. */
export function ordenCamposCotizacion(lineas) {
  return [
    ...lineas.flatMap((_, i) => ['idMaterial', 'ancho', 'alto', 'unidadMedidas', 'piezas', 'medidaAplicada', 'cantidad', 'costoUnitario'].map((c) => campoLinea(i, c))),
    'costoManoObra', 'otrosCostos', 'costoInstalacion', 'costoTraslado', 'descuento', 'observaciones',
  ];
}

/** El cuerpo que piden POST /solicitudes/{id}/cotizaciones y PUT /cotizaciones/{id}. */
export function cotizacionParaApi({ lineas, costoManoObra, otrosCostos, costoInstalacion = '', costoTraslado = '', descuento = '', observaciones }) {
  return {
    // Fase 19 (E): una línea por medidas manda las medidas y las piezas; la cantidad la calcula la API.
    materiales: lineas.map((linea) => (esPorMedidas(linea)
      ? {
        idMaterial: Number(linea.idMaterial),
        cantidad: cantidadPorMedidas(linea),
        costoUnitario: pesosDesdeTexto(linea.costoUnitario),
        ancho: cantidadDesdeTexto(linea.ancho),
        alto: linea.tipo === 'm2' ? cantidadDesdeTexto(linea.alto) : null,
        unidadMedidas: linea.unidadMedidas === 'm' ? 'm' : 'cm',
        piezas: cantidadDesdeTexto(linea.piezas),
      }
      : {
        idMaterial: Number(linea.idMaterial),
        medidaAplicada: linea.medidaAplicada.trim() || null,
        cantidad: cantidadDesdeTexto(linea.cantidad),
        costoUnitario: pesosDesdeTexto(linea.costoUnitario),
      })),
    descuento: pesosDesdeTexto(descuento) ?? 0,
    costoManoObra: pesosDesdeTexto(costoManoObra) ?? 0,
    otrosCostos: pesosDesdeTexto(otrosCostos) ?? 0,
    costoInstalacion: pesosDesdeTexto(costoInstalacion) ?? 0,
    costoTraslado: pesosDesdeTexto(costoTraslado) ?? 0,
    observaciones: observaciones.trim() || null,
  };
}

const formatoCantidad = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
/** 2.5 → «2,5»; 1200 → «1.200». */
export const formatearCantidad = (valor) => (valor === null || valor === undefined || !Number.isFinite(Number(valor)) ? '—' : formatoCantidad.format(Number(valor)));

const aTexto = (valor) => (valor === null || valor === undefined ? '' : String(valor).replace('.', ','));

/** Una cotización de la API como estado del editor (para editarla). */
export function formularioDesdeCotizacion(cotizacion) {
  return {
    lineas: (cotizacion?.materiales ?? []).map((m) => ({
      ...lineaVacia(),
      idMaterial: m.idMaterial ? String(m.idMaterial) : '',
      medidaAplicada: m.medidaAplicada ?? '',
      cantidad: aTexto(m.cantidad),
      costoUnitario: m.costoUnitario === null || m.costoUnitario === undefined ? '' : String(Math.round(Number(m.costoUnitario))),
      // Fase 19 (E): una línea guardada con piezas vuelve a calcularse por medidas; las antiguas siguen con su cantidad.
      ...(m.piezas !== null && m.piezas !== undefined && (m.tipo === 'm2' || m.tipo === 'ml')
        ? { tipo: m.tipo, ancho: aTexto(m.ancho), alto: aTexto(m.alto), unidadMedidas: m.unidadMedidas === 'm' ? 'm' : 'cm', piezas: aTexto(m.piezas) }
        : {}),
    })),
    descuento: cotizacion?.descuento ? String(Math.round(Number(cotizacion.descuento))) : '',
    costoManoObra: cotizacion?.costoManoObra ? String(Math.round(Number(cotizacion.costoManoObra))) : '',
    otrosCostos: cotizacion?.otrosCostos ? String(Math.round(Number(cotizacion.otrosCostos))) : '',
    costoInstalacion: cotizacion?.costoInstalacion ? String(Math.round(Number(cotizacion.costoInstalacion))) : '',
    costoTraslado: cotizacion?.costoTraslado ? String(Math.round(Number(cotizacion.costoTraslado))) : '',
    observaciones: cotizacion?.observaciones ?? '',
  };
}

/**
 * Errores por campo de la API ({ 'materiales[0].Cantidad': ['…'], CostoManoObra: ['…'] }) con los nombres
 * del formulario ({ 'materiales.0.cantidad': '…', costoManoObra: '…' }). Un error del total va a la mano de obra.
 */
export function erroresCotizacionDesdeApi(errores) {
  const resultado = {};
  for (const [clave, mensajes] of Object.entries(errores ?? {})) {
    const mensaje = Array.isArray(mensajes) ? mensajes[0] : String(mensajes);
    const linea = clave.match(/^materiales\[(\d+)\]\.(\w+)$/i);
    if (linea) {
      resultado[campoLinea(Number(linea[1]), linea[2].charAt(0).toLowerCase() + linea[2].slice(1))] = mensaje;
      continue;
    }
    const campo = clave.charAt(0).toLowerCase() + clave.slice(1);
    if (campo === 'materiales') resultado[campoLinea(0, 'idMaterial')] = mensaje;
    else if (campo === 'total') resultado.costoManoObra = mensaje;
    else resultado[campo] = mensaje;
  }
  return resultado;
}

/** Fase 18 (G): una partida en 0 (o que no viene, en una cotización antigua) se lee «Sin costo». */
export const montoOSinCosto = (monto) => (Number(monto) > 0 ? formatearPesos(Number(monto)) : 'Sin costo');

/** El número que se muestra: el de la API («#45») o el id. */
export const numeroCotizacion = (c) => c?.numero ?? (c?.idCotizacion ? `#${c.idCotizacion}` : '');

export const VIAS_RESPUESTA = { cliente_web: 'En la web', telefono: 'Por teléfono', whatsapp: 'Por WhatsApp', presencial: 'En el local' };

/** «Aprobada en la web el 14-11-2026 10:32» (sin fecha si no viene). */
export function textoRespuesta(cotizacion, formatearFechaHora) {
  const r = cotizacion?.respuesta;
  if (!r) return '';
  const decision = cotizacion.estado === 'rechazada' ? 'Rechazada' : 'Aprobada';
  const via = (VIAS_RESPUESTA[r.via] ?? r.via ?? '').toLowerCase();
  return [decision, via, r.fechaChile ? `el ${formatearFechaHora(r.fechaChile)}` : ''].filter(Boolean).join(' ');
}

/** Las cotizaciones de una solicitud, de la más reciente a la más antigua (`cotizaciones` o, si no, `cotizacion`). */
export function cotizacionesDeSolicitud(solicitud) {
  const lista = Array.isArray(solicitud?.cotizaciones) ? solicitud.cotizaciones : solicitud?.cotizacion ? [solicitud.cotizacion] : [];
  return [...lista].sort((a, b) => String(b.fechaChile ?? '').localeCompare(String(a.fechaChile ?? '')) || (b.idCotizacion ?? 0) - (a.idCotizacion ?? 0));
}

// ── Listado (RNFP32) ──

export const TEXTOS_ORDEN_COTIZACIONES = {
  fecha_desc: 'Más recientes',
  fecha_asc: 'Más antiguas',
  total_desc: 'Mayor total',
};

export const FILTROS_COTIZACIONES = {
  campos: {
    estado: (v) => v in ESTADOS_COTIZACION,
    desde: esFecha,
    hasta: esFecha,
    idCliente: (v) => /^[1-9]\d{0,9}$/.test(v),
    q: (v) => v.length <= 100,
    orden: (v) => v in TEXTOS_ORDEN_COTIZACIONES,
  },
  predeterminados: { orden: 'fecha_desc' },
  tamano: 20,
};

/** Los parámetros de GET /cotizaciones. Un rango de fechas al revés no se envía. */
export function parametrosCotizaciones(filtros) {
  const base = parametrosBase(filtros, FILTROS_COTIZACIONES);
  if (base.desde && base.hasta && base.hasta < base.desde) return { ...base, desde: undefined, hasta: undefined };
  return base;
}

const numeroO0 = (valor) => (Number.isFinite(valor) ? valor : 0);

/** El texto de la medida como lo arma la API: «40 × 20 cm × 3 = 0,24 m²». Vacío si faltan datos. */
export function textoMedidas(linea) {
  const cantidad = cantidadPorMedidas(linea);
  if (cantidad === null) return '';
  const n = (t) => formatearCantidad(cantidadDesdeTexto(t));
  const u = linea.unidadMedidas === 'm' ? 'm' : 'cm';
  return linea.tipo === 'm2'
    ? `${n(linea.ancho)} × ${n(linea.alto)} ${u} × ${n(linea.piezas)} = ${formatearCantidad(cantidad)} m²`
    : `${n(linea.ancho)} ${u} × ${n(linea.piezas)} = ${formatearCantidad(cantidad)} m`;
}

/** El borrador del editor con la forma de la cotización (S06), para la vista previa del cliente. */
export function borradorParaVista({ datos, materiales = [], base = {} }) {
  const totales = calcularTotales(datos);
  return {
    ...base,
    materiales: datos.lineas.map((linea) => {
      const material = materiales.find((m) => String(m.idMaterial) === String(linea.idMaterial));
      return {
        idMaterial: linea.idMaterial,
        material: material?.nombre ?? 'Material sin elegir',
        unidad: material?.unidadMedida ?? '',
        medidaAplicada: esPorMedidas(linea) ? textoMedidas(linea) : linea.medidaAplicada.trim(),
        cantidad: numeroO0(cantidadDeLinea(linea)),
        costoUnitario: numeroO0(pesosDesdeTexto(linea.costoUnitario)),
        subtotal: subtotalLinea(linea) ?? 0,
      };
    }),
    costoMaterialesTotal: totales.materiales,
    costoManoObra: numeroO0(pesosDesdeTexto(datos.costoManoObra)),
    otrosCostos: numeroO0(pesosDesdeTexto(datos.otrosCostos)),
    costoInstalacion: numeroO0(pesosDesdeTexto(datos.costoInstalacion ?? '')),
    costoTraslado: numeroO0(pesosDesdeTexto(datos.costoTraslado ?? '')),
    descuento: numeroO0(pesosDesdeTexto(datos.descuento ?? '')),
    total: totales.total,
    totalRedondeado: totales.totalRedondeado,
    observaciones: datos.observaciones.trim(),
  };
}
