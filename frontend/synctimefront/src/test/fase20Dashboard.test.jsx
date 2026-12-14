import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { indicadores } from '../api/indicadores';
import { ProveedorAvisos } from '../avisos/Avisos';
import { GESTION, menuPara } from '../estructuras/navegacion';
import Dashboard from '../paginas/dashboard/Dashboard';
import {
  aniosDelPeriodo, COLOR_OTRAS, coloresCategorias, enlaceSaldo, filtrosDashboard, mesDestacado, PALETA_CATEGORIAS,
  parametrosTablero, semanasDelAnio, seriesTendencia, textoVariacion,
} from '../paginas/dashboard/reglasDashboard';
import InicioPanel from '../paginas/panel/InicioPanel';
import { almacenSesion } from '../sesion/sesion';

// Fase 20 (revisión de la profesora Morelia, Fase 4): el dashboard con storytelling es la primera vista del dueño y del
// administrador. Se lee de arriba abajo y de izquierda a derecha, de lo general a lo particular, con un solo período elegido
// en listas compactas y todas las cifras calculadas sobre él. Reemplaza a las pruebas del dashboard de las fases 12, 18 y 19.
// Fase 11: el dashboard conserva estos filtros y suma la exportación a Excel y PDF de lo que muestra; sus pruebas están en
// fase20DashboardExportar.test.jsx.

vi.mock('../api/indicadores', () => ({ indicadores: { tablero: vi.fn(), catalogos: vi.fn() } }));
vi.mock('../paginas/solicitudes/panel/SolicitudesPorAtender', () => ({
  SolicitudesPorAtender: () => <section aria-label="Solicitudes por atender">solicitudes</section>,
}));
vi.mock('../paginas/pedidos/AlertasGestion', () => ({ AlertasGestion: () => <section aria-label="Entregas y cobranza">alertas</section> }));
vi.mock('../paginas/correos/AvisoCorreosNoEnviados', () => ({ AvisoCorreosNoEnviados: () => null }));
vi.mock('../api/pedidos', () => ({ pedidos: { listar: vi.fn(() => Promise.resolve({ total: 4 })) } }));
vi.mock('../api/cotizaciones', () => ({ cotizaciones: { listar: vi.fn(() => Promise.resolve({ total: 2 })) } }));
vi.mock('../api/publico', () => ({ publico: { cartel: vi.fn(() => Promise.resolve({ abiertoEnLocal: true })) } }));

const HOY = new Date('2026-12-12T15:00:00Z');   // sábado 12 de diciembre en Chile

// Los datos de la prueba de integración (TableroFase20Tests): marzo de 2021.
const TABLERO = {
  periodo: { tipo: 'mes', desde: '2021-03-01', hasta: '2021-03-31', etiqueta: 'marzo de 2021' },
  comparacion: { tipo: 'mes', desde: '2021-02-01', hasta: '2021-02-28', etiqueta: 'febrero de 2021' },
  trabajos: {
    total: 3, anterior: 1, variacion: 200,
    porEstado: [{ estado: 'aceptado', cantidad: 0 }, { estado: 'en_proceso', cantidad: 1 }, { estado: 'terminado', cantidad: 0 }, { estado: 'entregado', cantidad: 2 }],
  },
  categorias: [
    { idCategoria: 1, nombre: 'Impresión y publicidad gráfica', trabajos: 2, monto: 120000 },
    { idCategoria: 2, nombre: 'Letreros y estructuras', trabajos: 2, monto: 120000 },
  ],
  dinero: { monto: 240000, pagado: 120000, porcentajePagado: 50, saldo: 120000, pedidosConSaldo: 2, montoAnterior: 120000, variacionMonto: 100 },
  tendencia: {
    anio: 2021,
    categorias: [{ idCategoria: 1, nombre: 'Impresión y publicidad gráfica' }, { idCategoria: 2, nombre: 'Letreros y estructuras' }],
    meses: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'].map((etiqueta, i) => {
      const montos = [[0, 90000], [120000, 0], [120000, 120000]][i] ?? [0, 0];
      return { mes: i + 1, etiqueta, total: montos[0] + montos[1], montos, futuro: false };
    }),
  },
  origen: {
    enLinea: { solicitudes: 4, concretadas: 1, tasa: 25 },
    presenciales: { solicitudes: 2, concretadas: 2, tasa: 100 },
    total: { solicitudes: 6, concretadas: 3, tasa: 50 },
    respondidas: 3, rechazadas: 1, porcentajeRechazo: 33.3,
  },
};

const SIN_DATOS = {
  ...TABLERO,
  comparacion: null,
  trabajos: { total: 0, anterior: null, variacion: null, porEstado: TABLERO.trabajos.porEstado.map((e) => ({ ...e, cantidad: 0 })) },
  categorias: [],
  dinero: { monto: 0, pagado: 0, porcentajePagado: null, saldo: 0, pedidosConSaldo: 0, montoAnterior: null, variacionMonto: null },
  tendencia: { anio: 2021, categorias: [], meses: TABLERO.tendencia.meses.map((m) => ({ ...m, total: 0, montos: [] })) },
  origen: {
    enLinea: { solicitudes: 0, concretadas: 0, tasa: null }, presenciales: { solicitudes: 0, concretadas: 0, tasa: null },
    total: { solicitudes: 0, concretadas: 0, tasa: null }, respondidas: 0, rechazadas: 0, porcentajeRechazo: null,
  },
};

const entrarComoPersonal = (rol) =>
  act(() => almacenSesion.aplicar({ token: 'jwt', tipo: 'empleado', usuario: { idEmpleado: 1, nombre: 'Marta', apellido: 'Fuentes', rol } }));

function Ubicacion() {
  return <p data-testid="ruta">{useLocation().search}</p>;
}
const busqueda = () => screen.getByTestId('ruta').textContent;

function montar(elemento, entrada = '/panel') {
  return render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes><Route path="/panel" element={<>{elemento}<Ubicacion /></>} /></Routes>
      </MemoryRouter>
    </ProveedorAvisos>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  indicadores.tablero.mockResolvedValue(TABLERO);
  indicadores.catalogos.mockResolvedValue({ categorias: [] });
});
afterEach(() => {
  vi.useRealTimers();
  act(() => almacenSesion.cerrar());
});

const bloque = (nombre) => screen.getByRole('region', { name: nombre });

// ── Reglas ──

describe('reglas del dashboard', () => {
  it('por omisión es el mes en curso, y lo que no sirve en la dirección se ignora', () => {
    expect(filtrosDashboard(new URLSearchParams(''), '2026-12-12')).toEqual({ periodo: 'mes', anio: '2026', mes: '12', semana: '2026-12-07' });
    expect(filtrosDashboard(new URLSearchParams('periodo=trimestre&anio=1999&mes=13&semana=2026-12-08'), '2026-12-12'))
      .toEqual({ periodo: 'mes', anio: '2026', mes: '12', semana: '2026-12-07' });
  });

  it('cada período manda a la API solo lo suyo', () => {
    expect(parametrosTablero({ periodo: 'mes', anio: '2026', mes: '3', semana: '2026-12-07' })).toEqual({ periodo: 'mes', anio: '2026', mes: '3' });
    expect(parametrosTablero({ periodo: 'anio', anio: '2025', mes: '3', semana: '2026-12-07' })).toEqual({ periodo: 'anio', anio: '2025' });
    expect(parametrosTablero({ periodo: 'semana', anio: '2026', mes: '3', semana: '2026-11-02' })).toEqual({ periodo: 'semana', semana: '2026-11-02' });
  });

  it('las semanas del año van de lunes a domingo, de la más reciente a la más antigua, y no pasan de hoy', () => {
    const semanas = semanasDelAnio(2026, '2026-12-12');
    expect(semanas[0]).toEqual({ valor: '2026-12-07', texto: '7 al 13 de diciembre' });
    expect(semanas.at(-1)).toEqual({ valor: '2025-12-29', texto: '29 de diciembre al 4 de enero' });
    expect(semanasDelAnio(2025, '2026-12-12')[0]).toEqual({ valor: '2025-12-22', texto: '22 al 28 de diciembre' });
  });

  it('la variación dice contra qué período se compara, y sin base no dice nada', () => {
    expect(textoVariacion(200, { etiqueta: 'febrero de 2021' })).toBe('+200 % frente a febrero de 2021');
    expect(textoVariacion(-12.5, { etiqueta: 'del 01-11-2026 al 12-11-2026' })).toBe('−12,5 % frente al período del 01-11-2026 al 12-11-2026');
    expect(textoVariacion(null, { etiqueta: 'febrero de 2021' })).toBe('');
  });

  it('el saldo enlaza a los pedidos por cobrar del mismo mes o año (la semana no tiene ese filtro)', () => {
    expect(enlaceSaldo({ periodo: 'mes', anio: '2021', mes: '3' })).toBe('/panel/pedidos?cobranza=true&anio=2021&mes=3&orden=saldo_desc');
    expect(enlaceSaldo({ periodo: 'anio', anio: '2021' })).toBe('/panel/pedidos?cobranza=true&anio=2021&orden=saldo_desc');
    expect(enlaceSaldo({ periodo: 'semana', semana: '2021-03-01' })).toBeNull();
  });

});

// ── Menú ──

describe('reglas del dashboard: colores, semanas que cruzan el año', () => {
  const cat = (idCategoria) => ({ idCategoria, nombre: `Categoría ${idCategoria}` });

  it('el color sigue a la categoría en todos los períodos, aunque en uno falten otras', () => {
    const catalogo = [cat(1), cat(2), cat(3)];
    const en2021 = coloresCategorias([cat(1), cat(2)], catalogo);
    const en2022 = coloresCategorias([cat(2)], catalogo);
    expect(en2022.get(2)).toBe(en2021.get(2));
    expect(en2021.get(2)).toBe(PALETA_CATEGORIAS[1]);
    // Una categoría que ya no está en el catálogo va después de las del catálogo, sin quitarles su color.
    expect(coloresCategorias([cat(9), cat(2)], catalogo).get(2)).toBe(PALETA_CATEGORIAS[1]);
  });

  it('pasadas las seis, el resto va en gris y la tendencia lo suma en «Otras categorías»', () => {
    const catalogo = [1, 2, 3, 4, 5, 6, 7].map(cat);
    const colores = coloresCategorias([], catalogo);
    expect([6, 7].map((id) => colores.get(id))).toEqual([COLOR_OTRAS, COLOR_OTRAS]);
    const { series, meses } = seriesTendencia({ categorias: [cat(2), cat(7)], meses: [{ mes: 1, montos: [100, 40] }] }, colores);
    expect(series.map((s) => s.nombre)).toEqual(['Categoría 2', 'Otras categorías']);
    expect(meses[0].valores).toEqual([100, 40]);
    // Sin categorías en gris no aparece «Otras».
    expect(seriesTendencia({ categorias: [cat(2)], meses: [{ mes: 1, montos: [100] }] }, colores).series).toHaveLength(1);
  });

  it('una semana destaca el mes de su jueves, el mismo año que muestra la lista', () => {
    expect(mesDestacado({ tipo: 'semana', desde: '2025-12-29' })).toBe(1);
    expect(mesDestacado({ tipo: 'semana', desde: '2026-12-28' })).toBe(12);
    expect(mesDestacado({ tipo: 'mes', desde: '2026-03-01' })).toBe(3);
    expect(mesDestacado({ tipo: 'anio', desde: '2026-01-01' })).toBeNull();
  });

  it('del 1 al 3 de enero, viendo por semana, el año nuevo aún no se ofrece (no tiene semanas)', () => {
    expect(aniosDelPeriodo('semana', '2027-01-02')[0]).toBe(2026);
    expect(aniosDelPeriodo('mes', '2027-01-02')[0]).toBe(2027);
    expect(aniosDelPeriodo('semana', '2027-01-04')[0]).toBe(2027);
  });

});

describe('el dashboard es la primera vista de la gestión', () => {
  const primera = (rol) => menuPara((roles) => roles.includes(rol))[0].entradas[0];

  it.each(['dueño', 'administrador'])('%s ve «Dashboard» como primer ítem del menú, en /panel', (rol) => {
    expect(primera(rol)).toMatchObject({ ruta: '/panel', etiqueta: 'Dashboard' });
  });

  it.each(['operario'])('%s ve «Inicio» como primer ítem', (rol) => {
    expect(primera(rol)).toMatchObject({ ruta: '/panel', etiqueta: 'Inicio' });
  });

  it('«Indicadores» ya no es un ítem aparte', () => {
    const rutas = menuPara((roles) => roles.some((r) => GESTION.includes(r))).flatMap((g) => g.entradas.map((e) => e.ruta));
    expect(rutas).not.toContain('/panel/indicadores');
    expect(rutas.filter((r) => r === '/panel')).toHaveLength(1);
  });

  it('el inicio de la gestión es el dashboard; el del operario, el resumen del día sin cifras de gestión', async () => {
    entrarComoPersonal('dueño');
    const { unmount } = montar(<InicioPanel />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    unmount();

    entrarComoPersonal('operario');
    montar(<InicioPanel />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Hola, Marta' })).toBeInTheDocument();
    expect(screen.queryByText(/Indicadores del mes/)).not.toBeInTheDocument();
    expect(indicadores.tablero).toHaveBeenCalledTimes(1);   // solo el del dueño
  });
});

// ── La vista ──

describe('dashboard: de lo general a lo particular', () => {
  const dashboard = async (entrada = '/panel?anio=2021&mes=3') => {
    entrarComoPersonal('dueño');
    montar(<Dashboard />, entrada);
    await screen.findByText('Pedidos concretados en el período');
  };

  it('los bloques van en el orden de la historia: trabajos, categorías, dinero, tendencia y origen; y después, hoy', async () => {
    await dashboard();

    const titulos = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    // Fase 11: «Exportar» (Excel y PDF de lo que se ve) va antes de los resultados.
    expect(titulos).toEqual(['Exportar', 'Resultados de marzo de 2021', 'Hoy en el taller']);
    const bloques = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(bloques.slice(0, 5)).toEqual(['Trabajos del período', 'Por categoría de servicio', 'Dinero del período', 'Tendencia mensual', 'Origen y conversión']);
  });

  it('los filtros son listas compactas: período y el año, mes o semana que corresponda', async () => {
    await dashboard();
    const barra = screen.getByRole('search', { name: 'Período del dashboard' });
    const listas = () => within(barra).getAllByRole('combobox').map((c) => c.labels[0].textContent);

    expect(listas()).toEqual(['Ver por', 'Año', 'Mes']);
    expect(within(barra).queryAllByRole('button')).toHaveLength(0);

    fireEvent.change(within(barra).getByLabelText('Ver por'), { target: { value: 'semana' } });
    expect(listas()).toEqual(['Ver por', 'Año', 'Semana']);

    fireEvent.change(within(barra).getByLabelText('Ver por'), { target: { value: 'anio' } });
    expect(listas()).toEqual(['Ver por', 'Año']);
    await waitFor(() => expect(indicadores.tablero).toHaveBeenLastCalledWith({ periodo: 'anio', anio: '2021' }, expect.anything()));
    expect(busqueda()).toBe('?periodo=anio&anio=2021');
  });

  it('cambiar el mes pide ese mes y lo deja en la dirección', async () => {
    await dashboard();

    fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '2' } });

    await waitFor(() => expect(indicadores.tablero).toHaveBeenLastCalledWith({ periodo: 'mes', anio: '2021', mes: '2' }, expect.anything()));
    expect(busqueda()).toBe('?anio=2021&mes=2');
  });

  it('trabajos: el total con su nombre completo, y un desglose por estado que suma exactamente el total, con su leyenda', async () => {
    await dashboard();
    const trabajos = bloque('Trabajos del período');

    expect(within(trabajos).getByText('Pedidos concretados en el período')).toBeInTheDocument();
    expect(within(trabajos).getByText('Pedidos no anulados con fecha de pedido en el período.')).toBeInTheDocument();
    expect(within(trabajos).getByTestId('valor-trabajos')).toHaveTextContent('3');
    expect(within(trabajos).getByText('+200 % frente a febrero de 2021')).toBeInTheDocument();

    const leyenda = within(trabajos).getByRole('list', { name: 'Estados de los pedidos' });
    const filas = within(leyenda).getAllByRole('listitem').map((li) => li.textContent);
    expect(filas).toEqual([
      expect.stringMatching(/^Aceptado0.*aprobó la cotización/),
      expect.stringMatching(/^En proceso1.*fabricando/),
      expect.stringMatching(/^Terminado0.*falta entregarlo/),
      expect.stringMatching(/^Entregado2.*en manos del cliente/),
    ]);
    // Fase 20 (cierre): sin la suma «0 + 1 + 0 + 2 = 3 pedidos» al pie, para que se vea más limpio.
    expect(within(trabajos).queryByText(/= 3 pedidos/)).not.toBeInTheDocument();
  });

  it('categorías: cuántos trabajos y cuánto vendió cada una, y su suma es el monto del período', async () => {
    await dashboard();
    const categorias = bloque('Por categoría de servicio');

    const filas = within(within(categorias).getByRole('table')).getAllByRole('row').map((f) => f.textContent);
    expect(filas).toEqual([
      'CategoríaTrabajosVentas',
      expect.stringMatching(/^Impresión y publicidad gráfica2\$120\.000$/),
      expect.stringMatching(/^Letreros y estructuras2\$120\.000$/),
      expect.stringMatching(/^Total\$240\.000$/),
    ]);
    expect(within(categorias).getByText(/Un pedido con letreros de varias categorías cuenta en cada una/)).toBeInTheDocument();
  });

  it('dinero: el monto, lo pagado con su porcentaje y el saldo con cuántos pedidos lo forman', async () => {
    await dashboard();
    const dinero = bloque('Dinero del período');

    expect(within(dinero).getByTestId('valor-monto')).toHaveTextContent('$240.000');
    expect(within(dinero).getByText('+100 % frente a febrero de 2021')).toBeInTheDocument();
    expect(within(dinero).getByTestId('valor-pagado')).toHaveTextContent('$120.000');
    expect(within(dinero).getByText('50 % del monto')).toBeInTheDocument();
    expect(within(dinero).getByTestId('valor-saldo')).toHaveTextContent('$120.000');
    expect(within(dinero).getByText('Lo forman 2 pedidos con saldo pendiente.')).toBeInTheDocument();
    expect(within(dinero).getByRole('link', { name: 'Ver los 2 pedidos' })).toHaveAttribute('href', '/panel/pedidos?cobranza=true&anio=2021&mes=3&orden=saldo_desc');
    // Fase 11: ya no hay reportes aparte; el dashboard se exporta entero con «Exportar a Excel» o «Exportar a PDF».
    expect(within(dinero).queryByRole('link', { name: 'Exportar la cobranza' })).not.toBeInTheDocument();
  });

  it('tendencia: las ventas de cada mes del año por categoría, con el mes elegido destacado y su tabla de datos', async () => {
    await dashboard();
    const tendencia = bloque('Tendencia mensual');

    expect(within(tendencia).getByText('Ventas por mes de 2021, por categoría. Marzo, el mes elegido, va destacado.')).toBeInTheDocument();
    expect(within(tendencia).getByRole('list', { name: 'Categorías' })).toHaveTextContent('Impresión y publicidad gráficaLetreros y estructuras');
    fireEvent.click(within(tendencia).getByRole('button', { name: 'Ver como tabla' }));
    const filas = within(within(tendencia).getByRole('table')).getAllByRole('row').map((f) => f.textContent);
    expect(filas[0]).toBe('MesImpresión y publicidad gráficaLetreros y estructurasTotal');
    expect(filas[3]).toBe('Marzo$120.000$120.000$240.000');
    expect(filas).toHaveLength(14);   // encabezado, 12 meses y el total del año
  });

  it('origen y conversión: en línea frente a presenciales, la tasa de concreción y el rechazo de las cotizaciones', async () => {
    await dashboard();
    const origen = bloque('Origen y conversión');

    expect(within(origen).getByText('Solicitudes recibidas en el período')).toBeInTheDocument();
    expect(within(origen).getByTestId('valor-solicitudes')).toHaveTextContent('6');
    const filas = within(within(origen).getByRole('table')).getAllByRole('row').map((f) => f.textContent);
    expect(filas).toEqual(['OrigenSolicitudesPasaron a pedidoTasa de concreción', 'En línea4125 %', 'Presencial22100 %', 'Total6350 %']);
    expect(within(origen).getByText('Cotizaciones rechazadas: 1 de 3 respondidas en el período (33,3 %).')).toBeInTheDocument();
  });

  it('sin pedidos en el período no muestra porcentajes vacíos ni «sin base para comparar»', async () => {
    indicadores.tablero.mockResolvedValue(SIN_DATOS);
    await dashboard('/panel?anio=2021&mes=7');

    expect(screen.queryByText(/sin base/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/frente a/)).not.toBeInTheDocument();
    expect(within(bloque('Por categoría de servicio')).getByText('No hubo pedidos en este período.')).toBeInTheDocument();
    expect(within(bloque('Dinero del período')).queryByText(/del monto/)).not.toBeInTheDocument();
    expect(within(bloque('Origen y conversión')).getByText('No llegaron solicitudes en este período.')).toBeInTheDocument();
  });

  it('si la API falla, lo dice y deja reintentar', async () => {
    indicadores.tablero.mockRejectedValueOnce(new Error('caída'));
    entrarComoPersonal('dueño');
    montar(<Dashboard />, '/panel?anio=2021&mes=3');

    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Pedidos concretados en el período')).toBeInTheDocument();
    expect(indicadores.tablero).toHaveBeenCalledTimes(2);
  });

  it('si falla al cambiar de período, no deja las cifras del período anterior bajo el filtro nuevo', async () => {
    entrarComoPersonal('dueño');
    montar(<Dashboard />, '/panel?anio=2021&mes=3');
    expect(await screen.findByText('Pedidos concretados en el período')).toBeInTheDocument();

    indicadores.tablero.mockRejectedValueOnce(new Error('caída'));
    fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '2' } });

    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.queryByText('Pedidos concretados en el período')).not.toBeInTheDocument();
  });

  it('el gráfico anuncia el mes recorrido con el teclado, y no lo que pasa bajo el mouse', async () => {
    await dashboard();
    const grafico = screen.getByRole('group', { name: 'Gráfico: ventas por mes de 2021' });
    const estado = within(grafico.parentElement).getByRole('status');

    fireEvent.pointerEnter(grafico.querySelectorAll('li')[0]);
    expect(estado).toHaveTextContent('');
    fireEvent.keyDown(grafico, { key: 'Home' });
    expect(estado).toHaveTextContent(/^Enero de 2021: /);
    fireEvent.keyDown(grafico, { key: 'ArrowRight' });
    expect(estado).toHaveTextContent(/^Febrero de 2021: /);
  });

  it('«Hoy en el taller» va después de los resultados, con lo que hay que atender hoy', async () => {
    await dashboard();
    const hoy = screen.getByRole('region', { name: 'Hoy en el taller' });

    expect(within(hoy).getByLabelText('Solicitudes por atender')).toBeInTheDocument();
    expect(within(hoy).getByLabelText('Entregas y cobranza')).toBeInTheDocument();
    expect(await within(hoy).findByText('Pedidos en proceso')).toBeInTheDocument();
  });
});
