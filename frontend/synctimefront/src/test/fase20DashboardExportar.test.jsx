import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { indicadores } from '../api/indicadores';
import { reportes } from '../api/reportes';
import { ProveedorAvisos } from '../avisos/Avisos';
import { GESTION, menuPara, PERSONAL } from '../estructuras/navegacion';
import Dashboard from '../paginas/dashboard/Dashboard';
import { FORMATOS, nombreDelReporte, REPORTES } from '../paginas/reportes/reglasReportes';
import { REDIRECCIONES } from '../../e2e/rutas.js';
import { almacenSesion } from '../sesion/sesion';

// Fase 20 (revisión de la profesora Morelia, Fase 11): ya no hay un apartado de reportes ni reportes aparte (operativo,
// gerencial, por cobrar). El dashboard conserva sus filtros de siempre (Ver por, Año, Mes o Semana) y suma dos botones,
// «Exportar a Excel» y «Exportar a PDF», que bajan lo mismo que muestra, del período elegido. Sin imprimir ni CSV.

vi.mock('../api/reportes', () => ({
  reportes: { pedirExportacion: vi.fn(), estado: vi.fn(), descargar: vi.fn() },
}));
vi.mock('../api/indicadores', () => ({ indicadores: { tablero: vi.fn(), catalogos: vi.fn() } }));
vi.mock('../paginas/solicitudes/panel/SolicitudesPorAtender', () => ({
  SolicitudesPorAtender: () => <section aria-label="Solicitudes por atender">solicitudes</section>,
}));
vi.mock('../paginas/pedidos/AlertasGestion', () => ({ AlertasGestion: () => <section aria-label="Entregas y cobranza">alertas</section> }));
vi.mock('../paginas/correos/AvisoCorreosNoEnviados', () => ({ AvisoCorreosNoEnviados: () => null }));
vi.mock('../paginas/correos/AvisoCorreosEnPausa', () => ({ AvisoCorreosEnPausa: () => null }));
vi.mock('../api/pedidos', () => ({ pedidos: { listar: vi.fn(() => Promise.resolve({ total: 4 })) } }));
vi.mock('../api/cotizaciones', () => ({ cotizaciones: { listar: vi.fn(() => Promise.resolve({ total: 2 })) } }));
vi.mock('../api/publico', () => ({ publico: { cartel: vi.fn(() => Promise.resolve({ abiertoEnLocal: true })) } }));

const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const TABLERO = {
  periodo: { tipo: 'mes', desde: '2026-12-01', hasta: '2026-12-31', etiqueta: 'diciembre de 2026' },
  comparacion: null,
  trabajos: { total: 0, anterior: null, variacion: null, porEstado: [] },
  categorias: [],
  dinero: { monto: 0, pagado: 0, porcentajePagado: null, saldo: 0, pedidosConSaldo: 0, montoAnterior: null, variacionMonto: null },
  tendencia: { anio: 2026, categorias: [], meses: meses.map((etiqueta, i) => ({ mes: i + 1, etiqueta, total: 0, montos: [], futuro: false })) },
  origen: {
    enLinea: { solicitudes: 0, concretadas: 0, tasa: null }, presenciales: { solicitudes: 0, concretadas: 0, tasa: null },
    total: { solicitudes: 0, concretadas: 0, tasa: null }, respondidas: 0, rechazadas: 0, porcentajeRechazo: null,
  },
};

function Ruta() {
  const { pathname, search } = useLocation();
  return <output data-testid="ruta">{`${pathname}${search}`}</output>;
}

const entrarComo = (rol) =>
  act(() => almacenSesion.aplicar({ token: 'jwt', tipo: 'empleado', usuario: { idEmpleado: 1, nombre: 'Marta', apellido: 'Fuentes', rol } }));

function dibujar(entrada = '/panel') {
  return render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes><Route path="/panel" element={<><Dashboard /><Ruta /></>} /></Routes>
      </MemoryRouter>
    </ProveedorAvisos>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T12:00:00-03:00'));
  vi.clearAllMocks();
  indicadores.tablero.mockResolvedValue(TABLERO);
  indicadores.catalogos.mockResolvedValue({ categorias: [] });
  reportes.pedirExportacion.mockReturnValue(new Promise(() => {}));   // queda «preparando»: aquí solo importa lo que se pide
});
afterEach(() => {
  vi.useRealTimers();
  act(() => almacenSesion.cerrar());
});

// ── El dashboard con sus filtros de siempre y la exportación de lo que muestra ──

describe('el dashboard: sus filtros de siempre y la exportación a Excel y PDF de lo que muestra', () => {
  it('conserva sus filtros de siempre arriba (Ver por, Año y Mes), sin panel lateral ni lista de reportes', async () => {
    entrarComo('dueño');
    dibujar();
    const barra = screen.getByRole('search', { name: 'Período del dashboard' });
    expect(within(barra).getAllByRole('combobox').map((c) => c.labels[0].textContent)).toEqual(['Ver por', 'Año', 'Mes']);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByLabelText('Reporte')).not.toBeInTheDocument();
    await waitFor(() => expect(indicadores.tablero).toHaveBeenCalledWith({ periodo: 'mes', anio: '2026', mes: '12' }, expect.anything()));
  });

  it('solo dos botones: «Exportar a Excel» y «Exportar a PDF»; no hay CSV ni «Imprimir»', () => {
    entrarComo('dueño');
    dibujar();
    const exportar = screen.getByRole('region', { name: 'Exportar' });
    expect(within(exportar).getAllByRole('button')).toHaveLength(2);
    expect(within(exportar).getByRole('button', { name: 'Exportar a Excel' })).toBeInTheDocument();
    expect(within(exportar).getByRole('button', { name: 'Exportar a PDF' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Imprimir/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/CSV/)).not.toBeInTheDocument();
    expect(within(exportar).getByText('El archivo lleva lo mismo que muestra el dashboard, del período elegido.')).toBeInTheDocument();
  });

  it('exporta el dashboard con el mismo período que se ve: mes, año o semana', () => {
    entrarComo('dueño');
    const { unmount } = dibujar('/panel?anio=2026&mes=3');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar a Excel' }));
    expect(reportes.pedirExportacion).toHaveBeenLastCalledWith('dashboard', 'xlsx', { periodo: 'mes', anio: '2026', mes: '3' });
    unmount();

    const anio = dibujar('/panel?periodo=anio&anio=2025');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar a PDF' }));
    expect(reportes.pedirExportacion).toHaveBeenLastCalledWith('dashboard', 'pdf', { periodo: 'anio', anio: '2025' });
    anio.unmount();

    dibujar('/panel?periodo=semana&semana=2026-11-30');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar a PDF' }));
    expect(reportes.pedirExportacion).toHaveBeenLastCalledWith('dashboard', 'pdf', { periodo: 'semana', semana: '2026-11-30' });
  });

  it('al cambiar el período, el aviso de un archivo anterior se cierra (ya no corresponde a lo que se ve)', async () => {
    reportes.pedirExportacion.mockRejectedValue(Object.assign(new Error('El servidor tuvo un problema.'), { estado: 500 }));
    entrarComo('dueño');
    dibujar();
    fireEvent.click(screen.getByRole('button', { name: 'Exportar a Excel' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos preparar tu archivo');
    expect(screen.getByRole('alert')).toHaveTextContent('Dashboard en Excel');

    fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '11' } });
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('solo hay un reporte (el dashboard) y dos formatos: Excel y PDF', () => {
    expect(Object.keys(REPORTES)).toEqual(['dashboard']);
    expect(nombreDelReporte('dashboard')).toBe('Dashboard');
    expect(FORMATOS.map((f) => f.etiqueta)).toEqual(['Excel', 'PDF']);
  });
});

describe('ya no hay un apartado de reportes', () => {
  it('el menú no lo ofrece a nadie del personal', () => {
    for (const rol of [...GESTION, ...PERSONAL]) {
      const rutas = menuPara((roles) => roles.includes(rol)).flatMap((g) => g.entradas.map((e) => e.ruta));
      expect(rutas).not.toContain('/panel/reportes');
    }
  });

  it('una dirección antigua de reportes lleva al dashboard (y el recorrido e2e lo comprueba)', () => {
    const app = readFileSync(resolve(__dirname, '../App.jsx'), 'utf8');
    expect(app).toMatch(/<Route path="reportes" element=\{<Navigate to="\/panel" replace \/>\} \/>/);
    expect(REDIRECCIONES).toContainEqual(['/panel/reportes', '/panel', 'Dashboard']);
  });
});
