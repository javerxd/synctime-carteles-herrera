import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { auditoria } from '../api/auditoria';
import { empleados } from '../api/pedidos';
import { publico } from '../api/publico';
import { ProveedorAvisos } from '../avisos/Avisos';
import { EstructuraLateral } from '../estructuras/EstructuraLateral';
import Auditoria from '../paginas/auditoria/Auditoria';
import { textoValor } from '../paginas/auditoria/reglasAuditoria';
import { CampoRut } from '../paginas/compartidos/CampoRut';
import { formatearFechaHora } from '../utilidades/formato';

// Fase 20 (revisión de la profesora Morelia, cierre): correcciones de diseño en todo el sistema.
//   1. Los campos de una misma fila quedan parejos: la etiqueta y el cuadro no suben ni bajan porque un vecino tenga una ayuda
//      o un error más largo (antes las filas se alineaban por abajo).
//   2. El detalle de la auditoría se abre en una ventana con todo el registro (quién, acción, registro y detalle), con un
//      botón azul de letras blancas, en vez de desplegarse dentro de la fila.
//   3. Sin el cartel pequeño «Abierto/Cerrado» en las barras: queda solo el cartel grande de la portada.

vi.mock('../api/auditoria', () => ({ auditoria: { listar: vi.fn(), consentimientos: vi.fn() } }));
vi.mock('../api/pedidos', () => ({ empleados: { listar: vi.fn() } }));
vi.mock('../api/publico', () => ({ publico: { estadoLocal: vi.fn(), cartel: vi.fn() } }));

const SRC = resolve(__dirname, '..');
const leer = (ruta) => readFileSync(join(SRC, ruta), 'utf8');

/** Las reglas de un CSS: { selector, cuerpo } (solo los bloques más internos; las @media se recorren igual). */
function reglas(css) {
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...sinComentarios.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, cuerpo]) => ({ selector: selector.trim(), cuerpo }));
}
const alineacion = (css, clase) => reglas(css)
  .filter((r) => r.selector.split(',').some((s) => s.trim() === `.${clase}`))
  .map((r) => r.cuerpo.match(/align-items:\s*([\w-]+)/)?.[1])
  .filter(Boolean);

function modulosCss(carpeta = SRC) {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) return modulosCss(ruta);
    return nombre.endsWith('.module.css') ? [ruta] : [];
  });
}

describe('los campos de una fila quedan parejos (etiqueta y cuadro a la misma altura)', () => {
  it.each([
    ['componentes/ui/BarraFiltros.module.css', 'controles'],
    ['paginas/solicitudes/Solicitudes.module.css', 'camposCliente'],
    ['paginas/panel/Panel.module.css', 'dosColumnas'],
    ['paginas/panel/Panel.module.css', 'tresColumnas'],
    ['paginas/cotizaciones/Cotizaciones.module.css', 'cuatroMontos'],
    ['paginas/cotizaciones/Cotizaciones.module.css', 'dosMontos'],
    ['paginas/indicadores/Indicadores.module.css', 'camposRango'],
  ])('%s .%s alinea arriba', (archivo, clase) => {
    expect(alineacion(leer(archivo), clase)).toEqual(['start']);
  });

  it('en todo el sistema, nada alinea por abajo salvo las cabeceras y filas de botones, que no llevan campos con ayuda', () => {
    const permitidos = new Set([
      'estructuras/BannerCookies.module.css .interior',
      'paginas/cuenta/Cuenta.module.css .cabecera',
      'paginas/dashboard/Dashboard.module.css .cabecera',
      'paginas/dashboard/Dashboard.module.css .barra',
      'paginas/dashboard/Dashboard.module.css .area',
      'paginas/mantenedores/MedidasYOpciones.module.css .fila',
      'paginas/mantenedores/MedidasYOpciones.module.css .cabeceraGrupo',
      'paginas/panel/Panel.module.css .cabecera',
      'paginas/panel/Panel.module.css .chips',
      'paginas/publicas/ResenasGoogle.module.css .encabezado',
      'paginas/solicitudes/Solicitudes.module.css .cabecera',
    ]);
    const abajo = modulosCss().flatMap((ruta) => reglas(readFileSync(ruta, 'utf8'))
      .filter((r) => /align-items:\s*(end|flex-end)\b/.test(r.cuerpo))
      .map((r) => `${relative(SRC, ruta).replaceAll('\\', '/')} ${r.selector}`));
    expect(abajo.filter((r) => !permitidos.has(r))).toEqual([]);
  });

  it('el descuento (con su «$ / %» encima) ocupa su propia fila: no descuadra a los otros montos', () => {
    const descuento = reglas(leer('paginas/cotizaciones/Cotizaciones.module.css')).find((r) => r.selector === '.descuento');
    expect(descuento.cuerpo).toMatch(/grid-column:\s*1\s*\/\s*-1/);
  });

  it('el selector RUN / RUT va en la línea de la etiqueta, puesto encima sin ocupar lugar (no empuja el campo hacia abajo)', () => {
    render(<CampoRut name="rut" value="" onChange={() => {}} opcional />);
    expect(screen.getByRole('textbox', { name: /RUN \(opcional\)/ })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Tipo de documento' })).toBeInTheDocument();
    const tipo = reglas(leer('paginas/compartidos/CampoRut.module.css')).find((r) => r.selector === '.tipo');
    expect(tipo.cuerpo).toMatch(/position:\s*absolute/);
    expect(tipo.cuerpo).toMatch(/right:\s*0/);
  });
});

// ── Auditoría ──

const REGISTRO = {
  idAuditoria: 41, fecha: '2026-12-13T23:48:00-03:00', usuario: { tipo: 'empleado', id: 1, nombre: 'Marta Fuentes' }, rol: 'dueño',
  accion: 'crear', entidad: 'Pedido', idEntidad: 7,
  detalle: { reporte: 'dashboard', formato: 'pdf', estado: 'pedido', filtros: '{"periodo":"mes","anio":"2026","mes":"11"}' }, ip: '10.0.0.1',
};

function dibujarAuditoria() {
  return render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={['/panel/auditoria']}>
        <Routes><Route path="/panel/auditoria" element={<Auditoria />} /></Routes>
      </MemoryRouter>
    </ProveedorAvisos>,
  );
}

describe('el detalle de la auditoría se abre en una ventana', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auditoria.listar.mockResolvedValue({ elementos: [REGISTRO], total: 1, pagina: 1, tamano: 20, totalPaginas: 1 });
    empleados.listar.mockResolvedValue([]);
  });

  it('«Ver detalle» es un botón azul que abre una ventana con todo el registro: fecha, quién, acción, registro y detalle', async () => {
    dibujarAuditoria();
    const boton = await screen.findByRole('button', { name: /Ver detalle/ });
    expect(boton.className).toMatch(/info/);
    expect(document.querySelector('details')).toBeNull();

    fireEvent.click(boton);
    const ventana = await screen.findByRole('dialog', { name: 'Detalle del registro de auditoría' });
    const dato = (etiqueta) => within(ventana).getByText(etiqueta, { selector: 'dt' }).nextElementSibling;
    expect(dato('Fecha (Chile)')).toHaveTextContent(formatearFechaHora(REGISTRO.fecha));
    expect(dato('Quién')).toHaveTextContent('Marta Fuentes');
    expect(dato('Quién')).toHaveTextContent('dueño');
    expect(dato('Acción')).toHaveTextContent('Creó');
    expect(dato('Registro')).toHaveTextContent('Pedido #7');
    expect(dato('Formato')).toHaveTextContent('PDF');
    expect(dato('Reporte')).toHaveTextContent('Dashboard');
    // Los filtros se leen como texto, no como JSON crudo.
    expect(dato('Filtros')).toHaveTextContent('Período: mes · Año: 2026 · Mes: 11');
    expect(dato('IP')).toHaveTextContent('10.0.0.1');
  });

  it('un objeto o un JSON del detalle se leen como «Campo: valor», separados', () => {
    expect(textoValor({ periodo: 'mes', anio: 2026 })).toBe('Período: mes · Año: 2026');
    expect(textoValor('{"formato":"pdf"}')).toBe('Formato: pdf');
    expect(textoValor(['a', 'b'])).toBe('a, b');
    expect(textoValor('{no es json')).toBe('{no es json');
  });
});

// ── Sin el cartel pequeño ──

describe('el cartel pequeño «Abierto/Cerrado» ya no va en las barras', () => {
  it('ni en el panel', async () => {
    publico.estadoLocal.mockResolvedValue({ abierto: true });
    const { container } = render(
      <MemoryRouter initialEntries={['/panel']}>
        <Routes>
          <Route path="/panel" element={<EstructuraLateral nombreMenu="Panel del taller" subtitulo="Panel del taller" destinoMarca="/panel" menu={[]}
            nombreUsuario="Ana Díaz" rolUsuario="Dueño" alCerrarSesion={() => {}} conEstadoLocal />}>
            <Route index element={<p>Inicio</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText('Inicio');
    expect(container.querySelector('[data-estado]')).toBeNull();
  });

  it('ni en la barra pública: queda solo el cartel grande de la portada', () => {
    expect(leer('estructuras/EstructuraPublica.jsx')).not.toMatch(/CartelMini/);
    expect(leer('estructuras/EstructuraLateral.jsx')).not.toMatch(/CartelMini/);
    expect(leer('paginas/publicas/cartel/CartelLocal.jsx')).not.toMatch(/export function CartelMini/);
  });
});

// ── Pendiente de la Fase 10: el total de reseñas tiene tope ──

describe('el total de reseñas de Google', () => {
  it('acepta hasta 99.999 y, sobre eso, lo dice en el campo (no un error genérico de la API)', async () => {
    const { validarResumenGoogle } = await import('../paginas/mantenedores/reglasNosotros');
    expect(validarResumenGoogle({ notaPromedio: '4,9', totalResenas: '99999' })).toEqual({});
    expect(validarResumenGoogle({ notaPromedio: '4,9', totalResenas: '100000' })).toEqual({ totalResenas: 'Escribe un total de 1 a 99.999 reseñas.' });
    expect(leer('paginas/mantenedores/PortadaNosotros.jsx')).toMatch(/etiqueta="Total de reseñas"[^>]*max=\{99999\}/);
  });
});
