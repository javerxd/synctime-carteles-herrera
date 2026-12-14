// Respuesta simulada de GET /api/v1/indicadores/tablero (fase 20, revisión de la profesora Morelia, Fase 4) para Playwright.
// Cumple el contrato de docs/api/openapi.json con cifras fijas y coherentes entre bloques (el desglose por estado suma el total,
// las categorías suman el monto); solo el período sale de los parámetros. Las cifras reales se prueban en el backend
// (TableroFase20Tests), contra SQL Server y con cuentas hechas a mano.

const leer = (params, clave) => (params instanceof URLSearchParams ? params.get(clave) : params?.[clave]) ?? null;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dos = (n) => String(n).padStart(2, '0');
const fecha = (d) => `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
const dia = (texto) => new Date(`${texto}T00:00:00Z`);
const masDias = (texto, n) => fecha(new Date(dia(texto).getTime() + n * 86_400_000));
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

function periodos(params) {
  const tipo = leer(params, 'periodo') ?? 'mes';
  const [anioHoy, mesHoy] = hoy().split('-').map(Number);
  if (tipo === 'semana') {
    const desde = leer(params, 'semana') ?? masDias(hoy(), -((dia(hoy()).getUTCDay() + 6) % 7));
    const etiqueta = (d) => `del ${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)} al ${masDias(d, 6).slice(8, 10)}-${masDias(d, 6).slice(5, 7)}-${masDias(d, 6).slice(0, 4)}`;
    const antes = masDias(desde, -7);
    return [{ tipo, desde, hasta: masDias(desde, 6), etiqueta: etiqueta(desde) }, { tipo, desde: antes, hasta: masDias(antes, 6), etiqueta: etiqueta(antes) }];
  }
  const anio = Number(leer(params, 'anio') ?? anioHoy);
  if (tipo === 'anio') {
    return [{ tipo, desde: `${anio}-01-01`, hasta: `${anio}-12-31`, etiqueta: String(anio) },
      { tipo, desde: `${anio - 1}-01-01`, hasta: `${anio - 1}-12-31`, etiqueta: String(anio - 1) }];
  }
  const mes = Number(leer(params, 'mes') ?? mesHoy);
  const ultimo = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();
  const [aa, ma] = mes === 1 ? [anio - 1, 12] : [anio, mes - 1];
  return [{ tipo, desde: `${anio}-${dos(mes)}-01`, hasta: `${anio}-${dos(mes)}-${ultimo(anio, mes)}`, etiqueta: `${MESES[mes - 1]} de ${anio}` },
    { tipo, desde: `${aa}-${dos(ma)}-01`, hasta: `${aa}-${dos(ma)}-${ultimo(aa, ma)}`, etiqueta: `${MESES[ma - 1]} de ${aa}` }];
}

const CATEGORIAS = [
  { idCategoria: 1, nombre: 'Impresión y publicidad gráfica' },
  { idCategoria: 2, nombre: 'Letreros y estructuras' },
  { idCategoria: 3, nombre: 'Señalética' },
  { idCategoria: 4, nombre: 'Rotulación de vehículos' },
];
const MONTOS_MES = [[180000, 420000, 60000, 90000], [150000, 380000, 0, 120000], [210000, 510000, 45000, 0]];

/** La respuesta de /indicadores/tablero para esos parámetros (un objeto o URLSearchParams). */
export function respuestaTablero(params) {
  const [periodo, comparacion] = periodos(params);
  const anio = Number(periodo.desde.slice(0, 4));
  const hoyTexto = hoy();
  const meses = CORTOS.map((etiqueta, i) => {
    const futuro = `${anio}-${dos(i + 1)}-01` > hoyTexto;
    const montos = futuro ? [0, 0, 0, 0] : MONTOS_MES[i % MONTOS_MES.length];
    return { mes: i + 1, etiqueta, total: montos.reduce((a, b) => a + b, 0), montos, futuro };
  });
  return {
    periodo,
    comparacion,
    trabajos: {
      total: 12, anterior: 10, variacion: 20,
      porEstado: [{ estado: 'aceptado', cantidad: 2 }, { estado: 'en_proceso', cantidad: 4 }, { estado: 'terminado', cantidad: 1 }, { estado: 'entregado', cantidad: 5 }],
    },
    categorias: [
      { idCategoria: 2, nombre: 'Letreros y estructuras', trabajos: 6, monto: 420000 },
      { idCategoria: 1, nombre: 'Impresión y publicidad gráfica', trabajos: 5, monto: 180000 },
      { idCategoria: 4, nombre: 'Rotulación de vehículos', trabajos: 2, monto: 90000 },
      { idCategoria: 3, nombre: 'Señalética', trabajos: 1, monto: 60000 },
    ],
    dinero: { monto: 750000, pagado: 515000, porcentajePagado: 68.7, saldo: 235000, pedidosConSaldo: 3, montoAnterior: 650000, variacionMonto: 15.4 },
    tendencia: { anio, categorias: CATEGORIAS, meses },
    origen: {
      enLinea: { solicitudes: 14, concretadas: 7, tasa: 50 },
      presenciales: { solicitudes: 6, concretadas: 5, tasa: 83.3 },
      total: { solicitudes: 20, concretadas: 12, tasa: 60 },
      respondidas: 15, rechazadas: 3, porcentajeRechazo: 20,
    },
  };
}
