// Reglas de la cotización (fase 8), las mismas que valida la API (docs/plan/fase-08-especificacion.md):
// montos en pesos enteros con IVA incluido. Fase 20 (Fase 5): la cantidad admite los decimales de su unidad (4 en m² y
// m, 2 en L y g, 0 en unidad) y cada línea vale pesos enteros (cantidad × costo, redondeado al peso con la mitad hacia
// arriba). Las cuentas van en enteros (BigInt) para que no queden restos de coma flotante.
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
    // Fase 20 (Fase 5): una línea antigua de m² o m escrita a mano (sin medidas) conserva su cantidad y su medida.
    legado: false,
  };
}

// ── Fase 19 (E): cálculo por medidas, el mismo de la API (CalculoMedidas) ──
// Fase 20 (Fase 5): las unidades son una lista cerrada (m, m², L, g y unidad); los nombres de antes se siguen entendiendo.
const DE_AREA = ['m2', 'm²', 'mt2', 'mts2', 'metro cuadrado', 'metros cuadrados'];
const DE_LINEAL = ['m', 'ml', 'mt', 'mts', 'metro', 'metros', 'metro lineal', 'metros lineales'];
const DE_VOLUMEN = ['l', 'lt', 'lts', 'litro', 'litros'];
const DE_MASA = ['g', 'gr', 'grs', 'gramo', 'gramos'];
export const TEXTOS_TIPO = { m2: 'por m²', ml: 'por metro lineal', L: 'por litro', g: 'por gramo', unidad: 'por unidad' };
/** Lo que se escribe en «Cantidad (…)» según el tipo. */
export const UNIDAD_CANTIDAD = { m2: 'm²', ml: 'm', L: 'L', g: 'g', unidad: 'piezas' };

/** El tipo de cálculo sale de la unidad de medida del material: «m2» (área), «ml» (metro lineal), «L», «g» o «unidad». */
export function tipoDeMaterial(unidadMedida) {
  const u = String(unidadMedida ?? '').trim().toLowerCase();
  if (DE_AREA.includes(u)) return 'm2';
  if (DE_LINEAL.includes(u)) return 'ml';
  if (DE_VOLUMEN.includes(u)) return 'L';
  if (DE_MASA.includes(u)) return 'g';
  return 'unidad';
}

/** Cuántos decimales admite la cantidad de cada tipo (los mismos de la API). */
export const decimalesDeTipo = (tipo) => (tipo === 'L' || tipo === 'g' ? 2 : tipo === 'unidad' ? 0 : 4);

/** Si la línea se calcula con medidas (material por m² o por metro lineal, salvo una línea antigua escrita a mano). */
export const esPorMedidas = (linea) => (linea?.tipo === 'm2' || linea?.tipo === 'ml') && !linea?.legado;

const medidaValida = (texto) => {
  const v = cantidadDesdeTexto(texto);
  return v !== null && Number.isFinite(v) && v > 0 && v <= LIMITES_COTIZACION.cantidadMaxima && decimales(texto) <= 2;
};

/**
 * La cantidad (m², m o piezas) de una línea por medidas, redondeada hacia arriba a 4 decimales (223 × 650 cm = 14,495 m²;
 * nunca queda en 0); null si faltan datos.
 */
export function cantidadPorMedidas(linea) {
  const piezas = cantidadDesdeTexto(linea.piezas);
  if (!medidaValida(linea.piezas)) return null;
  const factor = linea.unidadMedidas === 'm' ? 100 : 1; // en centímetros enteros con 2 decimales → centésimas de cm
  const cm = (texto) => Math.round(cantidadDesdeTexto(texto) * 100) * factor; // centésimas de centímetro
  if (linea.tipo === 'm2') {
    if (!medidaValida(linea.ancho) || !medidaValida(linea.alto)) return null;
    // ancho × alto en (centésimas de cm)² = 1e8 por m²; × piezas en centésimas → 1e10 por m². Una diez milésima de m² = 1e6.
    const producto = BigInt(cm(linea.ancho)) * BigInt(cm(linea.alto)) * BigInt(Math.round(piezas * 100));
    return Number((producto + 999_999n) / 1_000_000n) / 10_000;
  }
  if (linea.tipo === 'ml') {
    if (!medidaValida(linea.ancho)) return null;
    const producto = BigInt(cm(linea.ancho)) * BigInt(Math.round(piezas * 100)); // 1e6 por metro; una diez milésima = 100
    return Number((producto + 99n) / 100n) / 10_000;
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

/**
 * Subtotal de una línea en pesos enteros: cantidad × costo unitario, redondeado al peso con la mitad hacia arriba
 * (14,495 m² × $6.500 = $94.217,50 → $94.218), como la columna subtotal de la base. null si falta un dato válido.
 */
export function subtotalLinea(linea) {
  const cantidad = cantidadDeLinea(linea);
  const costo = pesosDesdeTexto(linea.costoUnitario);
  // Fuera de rango (hasta 100.000, como la API) no hay subtotal: así una cantidad enorme no rompe el BigInt ni el total.
  if (!(cantidad > 0) || cantidad > LIMITES_COTIZACION.cantidadMaxima || !Number.isInteger(costo) || costo < 0) return null;
  // En diez milésimas de la unidad (la cantidad tiene a lo más 4 decimales): + 5.000 y división entera = mitad hacia arriba.
  const producto = BigInt(Math.round(cantidad * 10_000)) * BigInt(costo);
  return Number((producto + 5_000n) / 10_000n);
}

/** Fase 20: el descuento como lo ve el cliente: en «%» si se dio en porcentaje; si no, en pesos. */
export function textoDescuento({ descuento, descuentoPorcentaje }) {
  if (descuentoPorcentaje) return `−${String(Number(descuentoPorcentaje)).replace('.', ',')} %`;
  return `−${formatearPesos(Number(descuento))}`;
}

/** Fase 19 (E): el total ya trae el IVA; se desglosa el neto (total / 1,19, al peso) y el IVA (la diferencia). */
export function desgloseIva(total) {
  const t = Number.isFinite(Number(total)) ? Math.round(Number(total)) : 0;
  const neto = Math.round(t / 1.19);
  return { neto, iva: t - neto, total: t };
}

const pesosOCero = (texto) => {
  const valor = pesosDesdeTexto(texto);
  return Number.isInteger(valor) ? valor : 0;
};

/**
 * Totales en vivo: { materiales, total, totalRedondeado, conCentavos }. Las líneas o montos que aún no son
 * válidos cuentan como 0, para que el total se vea mientras se escribe. Fase 20 (Fase 5): cada línea ya va en pesos
 * enteros, así que el total también (totalRedondeado = total y conCentavos es siempre false).
 */
export function calcularTotales({
  lineas = [], costoManoObra = '', otrosCostos = '', costoInstalacion = '', costoTraslado = '', descuento = '', tipoDescuento = 'monto',
  requiereInstalacion = true,
}) {
  const materiales = lineas.reduce((suma, linea) => suma + (subtotalLinea(linea) ?? 0), 0);
  // Fase 20 (Fase 8): sin instalación marcada, su costo no cuenta (y la API recibe $0).
  const instalacion = requiereInstalacion ? pesosOCero(costoInstalacion) : 0;
  const suma = materiales + pesosOCero(costoManoObra) + pesosOCero(otrosCostos) + instalacion + pesosOCero(costoTraslado);
  const rebaja = descuentoEnPesos(suma, descuento, tipoDescuento);
  const total = suma - rebaja;
  return { materiales, suma, descuento: rebaja, total, totalRedondeado: total, conCentavos: false };
}

/** Fase 20 (Fase 8): el porcentaje escrito («12,5» → 12.5), o null si no es válido (mayor que 0, menor que 100, hasta 2 decimales). */
export function porcentajeDesdeTexto(texto) {
  const valor = cantidadDesdeTexto(texto);
  if (valor === null || !Number.isFinite(valor) || valor <= 0 || valor >= 100 || decimales(texto) > 2) return null;
  return valor;
}

/** El descuento en pesos: en porcentaje, sobre la suma y al peso con la mitad hacia arriba (como la API). */
function descuentoEnPesos(suma, descuento, tipoDescuento) {
  if (tipoDescuento !== 'porcentaje') return pesosOCero(descuento);
  const porcentaje = porcentajeDesdeTexto(descuento);
  if (porcentaje === null) return 0;
  // En enteros (centésimas de %), redondeando la mitad hacia arriba como la API (decimal, AwayFromZero): sin errores de coma flotante.
  return Math.floor((suma * Math.round(porcentaje * 100) + 5000) / 10000);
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
  {
    lineas = [], costoManoObra = '', otrosCostos = '', costoInstalacion = '', costoTraslado = '', descuento = '', observaciones = '',
    tipoDescuento = 'monto', requiereInstalacion = true,
  },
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
      // Fase 20 (revisión): las piezas son enteras (la API también lo exige).
      if (!medidaValida(linea.piezas) || !Number.isInteger(cantidadDesdeTexto(linea.piezas))) {
        errores[nombre('piezas')] = 'Escribe cuántas piezas, un número entero mayor que 0, por ejemplo 2.';
      }
      // Fase 20 (Fase 5): el resultado tiene el mismo tope que la API (100.000 m² o m); se marca en el ancho o el largo.
      if (!errores[nombre('ancho')] && (cantidadPorMedidas(linea) ?? 0) > LIMITES_COTIZACION.cantidadMaxima) {
        errores[nombre('ancho')] = `El resultado no puede pasar de 100.000 ${linea.tipo === 'm2' ? 'm²' : 'm'}; revisa las medidas y las piezas.`;
      }
      const costoMedidas = errorMonto(linea.costoUnitario, 'el costo unitario', { obligatorio: true });
      if (costoMedidas) errores[nombre('costoUnitario')] = costoMedidas;
      return;
    }
    const cantidad = cantidadDesdeTexto(linea.cantidad);
    const permitidos = decimalesDeTipo(linea.tipo);
    if (cantidad === null || !Number.isFinite(cantidad) || cantidad <= 0 || cantidad > LIMITES_COTIZACION.cantidadMaxima) {
      errores[nombre('cantidad')] = permitidos === 0
        ? 'Escribe cuántas piezas, un número entero mayor que 0 y hasta 100.000, por ejemplo 2.'
        : 'Escribe una cantidad mayor que 0 y hasta 100.000, por ejemplo 2,5.';
    } else if (decimales(linea.cantidad) > permitidos) {
      errores[nombre('cantidad')] = permitidos === 0
        ? 'Las piezas son un número entero, por ejemplo 2.'
        : `Usa hasta ${permitidos} decimales, por ejemplo ${permitidos === 2 ? '2,75' : '1,2345'}.`;
    }
    const costo = errorMonto(linea.costoUnitario, 'el costo unitario', { obligatorio: true });
    if (costo) errores[nombre('costoUnitario')] = costo;
  });
  const manoObra = errorMonto(costoManoObra, 'la mano de obra');
  if (manoObra) errores.costoManoObra = manoObra;
  const otros = errorMonto(otrosCostos, 'los otros costos');
  if (otros) errores.otrosCostos = otros;
  // Fase 18 (G): vacías son $0 («Sin costo»), como la mano de obra y los otros costos.
  const instalacion = requiereInstalacion ? errorMonto(costoInstalacion, 'la instalación') : null;
  if (instalacion) errores.costoInstalacion = instalacion;
  const traslado = errorMonto(costoTraslado, 'el traslado');
  if (traslado) errores.costoTraslado = traslado;
  const rebaja = tipoDescuento === 'porcentaje'
    ? (String(descuento ?? '').trim() !== '' && porcentajeDesdeTexto(descuento) === null
      ? 'Escribe un porcentaje mayor que 0 y menor que 100, con hasta 2 decimales, por ejemplo 10 o 12,5.' : null)
    : errorMonto(descuento, 'el descuento');
  if (rebaja) errores.descuento = rebaja;
  if (observaciones.length > LIMITES_COTIZACION.observaciones) errores.observaciones = 'Usa hasta 2.000 caracteres.';

  const sinErroresDeMonto = !Object.keys(errores).some((c) => /costoUnitario|cantidad|ancho|alto|piezas|costoManoObra|otrosCostos|costoInstalacion|costoTraslado|descuento/.test(c));
  if (sinErroresDeMonto) {
    const { total, descuento: rebajaPesos } = calcularTotales({
      lineas, costoManoObra, otrosCostos, costoInstalacion, costoTraslado, descuento, tipoDescuento, requiereInstalacion,
    });
    if (total <= 0) {
      if (rebajaPesos > 0) errores.descuento = 'El descuento no puede dejar la cotización en $0 o menos.';
      else errores.costoManoObra = 'La cotización debe sumar más de $0: agrega materiales o escribe la mano de obra.';
    }
    else if (total > LIMITES_COTIZACION.totalMaximo) errores.costoManoObra = 'El total no puede pasar de $2.000.000.000. Revisa los montos.';
  }
  return errores;
}

/** El orden visual de los campos, para llevar el foco al primer error. */
export function ordenCamposCotizacion(lineas) {
  return [
    ...lineas.flatMap((_, i) => ['idMaterial', 'ancho', 'alto', 'unidadMedidas', 'piezas', 'cantidad', 'costoUnitario'].map((c) => campoLinea(i, c))),
    'costoManoObra', 'otrosCostos', 'costoInstalacion', 'costoTraslado', 'descuento', 'observaciones',
  ];
}

/** El cuerpo que piden POST /solicitudes/{id}/cotizaciones y PUT /cotizaciones/{id}. */
export function cotizacionParaApi({
  lineas, costoManoObra, otrosCostos, costoInstalacion = '', costoTraslado = '', descuento = '', observaciones, tipoDescuento = 'monto',
  requiereInstalacion = true,
}) {
  const enPorcentaje = tipoDescuento === 'porcentaje';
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
        // Fase 20 (Fase 5): la medida la arma la API («2,5 L»); solo una línea antigua conserva la que tenía.
        medidaAplicada: linea.legado ? linea.medidaAplicada.trim() || null : null,
        cantidad: cantidadDesdeTexto(linea.cantidad),
        costoUnitario: pesosDesdeTexto(linea.costoUnitario),
      })),
    // Fase 20 (Fase 8): en porcentaje la API calcula el monto; sin instalación marcada, su costo va en $0.
    descuento: enPorcentaje ? 0 : pesosDesdeTexto(descuento) ?? 0,
    descuentoPorcentaje: enPorcentaje ? porcentajeDesdeTexto(descuento) : null,
    requiereInstalacion: Boolean(requiereInstalacion),
    costoManoObra: pesosDesdeTexto(costoManoObra) ?? 0,
    otrosCostos: pesosDesdeTexto(otrosCostos) ?? 0,
    costoInstalacion: requiereInstalacion ? pesosDesdeTexto(costoInstalacion) ?? 0 : 0,
    costoTraslado: pesosDesdeTexto(costoTraslado) ?? 0,
    observaciones: observaciones.trim() || null,
  };
}

const formatoCantidad = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 4 });
/** 2.5 → «2,5»; 1200 → «1.200»; 14.495 → «14,495». */
export const formatearCantidad = (valor) => (valor === null || valor === undefined || !Number.isFinite(Number(valor)) ? '—' : formatoCantidad.format(Number(valor)));

const legadoOTipo = (tipo) => ({ tipo, legado: tipo === 'm2' || tipo === 'ml' });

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
      // Fase 19 (E): una línea guardada con piezas vuelve a calcularse por medidas; las antiguas de m² o m siguen con su
      // cantidad escrita (legado). Fase 20 (Fase 5): las demás toman el tipo de su unidad (L, g o unidad).
      ...(m.piezas !== null && m.piezas !== undefined && (m.tipo === 'm2' || m.tipo === 'ml')
        ? { tipo: m.tipo, ancho: aTexto(m.ancho), alto: aTexto(m.alto), unidadMedidas: m.unidadMedidas === 'm' ? 'm' : 'cm', piezas: aTexto(m.piezas) }
        : legadoOTipo(m.tipo ?? tipoDeMaterial(m.unidad))),
    })),
    // Fase 20 (Fase 8): un descuento en porcentaje vuelve como porcentaje («12,5»).
    ...(cotizacion?.descuentoPorcentaje
      ? { tipoDescuento: 'porcentaje', descuento: aTexto(Number(cotizacion.descuentoPorcentaje)) }
      : { tipoDescuento: 'monto', descuento: cotizacion?.descuento ? String(Math.round(Number(cotizacion.descuento))) : '' }),
    requiereInstalacion: cotizacion?.requiereInstalacion ?? Number(cotizacion?.costoInstalacion ?? 0) > 0,
    costoManoObra: cotizacion?.costoManoObra ? String(Math.round(Number(cotizacion.costoManoObra))) : '',
    otrosCostos: cotizacion?.otrosCostos ? String(Math.round(Number(cotizacion.otrosCostos))) : '',
    costoInstalacion: cotizacion?.costoInstalacion ? String(Math.round(Number(cotizacion.costoInstalacion))) : '',
    costoTraslado: cotizacion?.costoTraslado ? String(Math.round(Number(cotizacion.costoTraslado))) : '',
    observaciones: cotizacion?.observaciones ?? '',
  };
}

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Busca un material activo cuyo nombre coincida con las opciones o el producto del ítem solicitado. */
export function buscarMaterialParaDetalle(detalle, materiales = []) {
  const activos = (materiales ?? []).filter((m) => m.activo !== false);
  if (!activos.length || !detalle) return null;
  const candidatos = [
    ...Object.values(detalle.opciones ?? {}),
    detalle.material,
    detalle.producto?.nombre ?? (typeof detalle.producto === 'string' ? detalle.producto : ''),
  ].map(sinTildes).filter(Boolean);
  for (const texto of candidatos) {
    const exacto = activos.find((m) => sinTildes(m.nombre) === texto);
    if (exacto) return exacto;
  }
  for (const texto of candidatos) {
    const parcial = activos.find((m) => {
      const n = sinTildes(m.nombre);
      return n.length >= 4 && (texto.includes(n) || n.includes(texto));
    });
    if (parcial) return parcial;
  }
  return null;
}

/**
 * Fase 21: al abrir «Cotizar» desde una solicitud, hereda las medidas (ancho, alto en cm y piezas) y el
 * material si coincide con uno del catálogo, para evitar reingresar todo manualmente.
 */
export function formularioDesdeSolicitud(solicitud, materiales = []) {
  const detalles = solicitud?.detalles ?? [];
  const lineas = detalles.map((d) => {
    const mat = buscarMaterialParaDetalle(d, materiales);
    const tipoMat = mat ? tipoDeMaterial(mat.unidadMedida) : null;
    const tieneMedidas = (d.anchoMm ?? 0) > 0 || (d.altoMm ?? 0) > 0;
    const tipo = tipoMat ?? (tieneMedidas ? 'm2' : 'unidad');
    const sugerido = mat ? String(Math.round(Number(mat.costoUnitarioAprox ?? 0))) : null;
    const piezas = String(Math.max(1, Math.round(Number(d.cantidad ?? 1))));
    return {
      ...lineaVacia(),
      idMaterial: mat ? String(mat.idMaterial) : '',
      sugerido,
      costoUnitario: sugerido ?? '',
      tipo,
      ancho: d.anchoMm ? aTexto(d.anchoMm / 10) : '',
      alto: d.altoMm ? aTexto(d.altoMm / 10) : '',
      unidadMedidas: 'cm',
      piezas,
      cantidad: piezas,
      _detalleOrigen: mat ? null : d,
    };
  });
  return {
    lineas,
    costoManoObra: '', otrosCostos: '', costoInstalacion: '', costoTraslado: '', descuento: '', observaciones: '',
    tipoDescuento: 'monto', requiereInstalacion: false,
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

/**
 * El texto de la medida como lo arma la API: «40 × 20 cm × 3 = 0,24 m²», «2,5 L», «250 g» o «3 unidades». Una línea
 * antigua conserva la suya. Vacío si faltan datos.
 */
export function textoMedidas(linea) {
  if (!esPorMedidas(linea)) {
    if (linea.legado) return linea.medidaAplicada.trim();
    const q = cantidadDesdeTexto(linea.cantidad);
    if (!(q > 0) || !Number.isFinite(q)) return '';
    if (linea.tipo === 'L' || linea.tipo === 'g') return `${formatearCantidad(q)} ${linea.tipo}`;
    return `${formatearCantidad(q)} ${q === 1 ? 'unidad' : 'unidades'}`;
  }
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
        medidaAplicada: textoMedidas(linea),
        cantidad: numeroO0(cantidadDeLinea(linea)),
        costoUnitario: numeroO0(pesosDesdeTexto(linea.costoUnitario)),
        subtotal: subtotalLinea(linea) ?? 0,
      };
    }),
    costoMaterialesTotal: totales.materiales,
    costoManoObra: numeroO0(pesosDesdeTexto(datos.costoManoObra)),
    otrosCostos: numeroO0(pesosDesdeTexto(datos.otrosCostos)),
    costoInstalacion: datos.requiereInstalacion === false ? 0 : numeroO0(pesosDesdeTexto(datos.costoInstalacion ?? '')),
    costoTraslado: numeroO0(pesosDesdeTexto(datos.costoTraslado ?? '')),
    // Fase 20: la vista previa muestra el descuento ya calculado, y en «%» si se dio en porcentaje.
    descuento: totales.descuento,
    descuentoPorcentaje: datos.tipoDescuento === 'porcentaje' ? porcentajeDesdeTexto(datos.descuento) : null,
    total: totales.total,
    totalRedondeado: totales.totalRedondeado,
    observaciones: datos.observaciones.trim(),
  };
}
