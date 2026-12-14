import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { publico } from '../api/publico';
import { nosotros } from '../api/mantenedores';
import { ProveedorAvisos } from '../avisos/Avisos';
import { destinoSolicitud } from '../estructuras/navegacion';
import { PortadaNosotros } from '../paginas/mantenedores/PortadaNosotros';
import {
  aniosEnElOficio, errorAnio, posicionDeEncuadre, trayectoriaCompleta, validarHito, validarTarjeta, validarTrayectoria,
} from '../paginas/mantenedores/reglasNosotros';
import { SobreNosotros } from '../paginas/publicas/nosotros/SobreNosotros';
import { Trayectoria } from '../paginas/publicas/nosotros/Trayectoria';
import { TARJETAS_POR_DEFECTO } from '../paginas/publicas/nosotros/useTarjetasNosotros';
import { Servicios } from '../paginas/publicas/Servicios';

// Fase 20 (Fase 3 del prompt maestro): servicios, «Sobre nosotros» con su trayectoria, testimonios, horario y pie.
vi.mock('../api/publico', () => ({
  publico: {
    categorias: vi.fn(),
    productos: vi.fn(),
    nosotros: vi.fn(),
  },
}));
vi.mock('../api/mantenedores', () => ({
  nosotros: {
    tarjetas: vi.fn(), editarTarjeta: vi.fn(), trayectoria: vi.fn(), editarTrayectoria: vi.fn(), hitos: vi.fn(),
    crearHito: vi.fn(), editarHito: vi.fn(), eliminarHito: vi.fn(),
  },
  testimonios: { listar: vi.fn(), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() },
  vitrina: { subirImagen: vi.fn() },
  todasLasPaginas: vi.fn(() => Promise.resolve([])),
}));

const ANIO = new Date().getFullYear();
const HITOS = [
  { anio: 2010, titulo: 'Letrero de la plaza', frase: 'El primer letrero luminoso grande.', imagen: null },
  { anio: 1998, titulo: 'Primer taller propio', frase: 'Abrimos el taller en Los Ángeles.', imagen: null },
];
const TRAYECTORIA = { formacion: 'Aprendió el oficio con su padre.', anioInicioOficio: 1995, hitos: HITOS };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('nuestros servicios (las categorías activas)', () => {
  it('cada categoría es una tarjeta con su imagen, su descripción y «Cotizar este servicio», sin precios', async () => {
    publico.categorias.mockResolvedValue([
      { idCategoria: 1, nombre: 'Letreros luminosos', descripcion: 'Con luz LED.', imagen: { urlGrande: '/img/1-grande.webp', ancho: 800, alto: 600 } },
      { idCategoria: 2, nombre: 'Vinilos', descripcion: null, imagen: null },
    ]);
    publico.productos.mockResolvedValue([
      { idProducto: 10, idCategoria: 1 },
      { idProducto: 20, idCategoria: 2 }, { idProducto: 21, idCategoria: 2 },
    ]);
    render(<MemoryRouter><Servicios /></MemoryRouter>);
    await screen.findByRole('heading', { level: 3, name: 'Letreros luminosos' });
    const lista = screen.getByRole('list');
    const tarjetas = within(lista).getAllByRole('listitem');
    expect(tarjetas).toHaveLength(2);
    expect(within(tarjetas[0]).getByRole('heading', { level: 3, name: 'Letreros luminosos' })).toBeInTheDocument();
    expect(within(tarjetas[0]).getByText('Con luz LED.')).toBeInTheDocument();
    // Con un solo tipo de letrero en la categoría, llega ya marcado; con varios, solo el servicio.
    await waitFor(() => expect(screen.getAllByRole('link', { name: /Cotizar este servicio/ })[0])
      .toHaveAttribute('href', '/cotizar?producto=10&servicio=Letreros+luminosos'));
    expect(screen.getAllByRole('link', { name: /Cotizar este servicio/ })[1]).toHaveAttribute('href', '/cotizar?servicio=Vinilos');
    expect(lista.textContent).not.toMatch(/\$|precio/i);
  });

  it('si no cargan, lo dice y deja solicitar igual', async () => {
    publico.categorias.mockRejectedValue(new Error('sin red'));
    publico.productos.mockResolvedValue([]);
    render(<MemoryRouter><Servicios /></MemoryRouter>);
    expect(await screen.findByText('No pudimos cargar los servicios')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'solicitar una cotización' })).toHaveAttribute('href', '/cotizar');
  });

  it('el servicio viaja a /cotizar (y el personal va al registro presencial)', () => {
    expect(destinoSolicitud({ trabajo: { servicio: 'Señalética', idProducto: null } })).toBe('/cotizar?servicio=Se%C3%B1al%C3%A9tica');
    expect(destinoSolicitud({ esPersonal: true, trabajo: { servicio: 'Señalética' } })).toBe('/panel/solicitudes/nueva');
  });
});

describe('sobre nosotros: tarjetas que se expanden', () => {
  it('muestra Misión, Nuestra Historia y Visión con sus textos; la primera abierta', async () => {
    publico.nosotros.mockResolvedValue({ tarjetas: TARJETAS_POR_DEFECTO, trayectoria: null });
    render(<SobreNosotros />);
    expect(screen.getByRole('heading', { level: 2, name: 'Sobre nosotros' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Misión' })).toHaveTextContent('Diseñamos y fabricamos publicidad gráfica');
    // Las cerradas se abren con su botón (que dice cuál abre); la abierta no lo ofrece.
    const abrirHistoria = screen.getByRole('button', { name: 'Ver Nuestra Historia' });
    expect(abrirHistoria).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Ver Misión' })).not.toBeInTheDocument();
    fireEvent.click(abrirHistoria);
    expect(screen.getByRole('group', { name: 'Nuestra Historia' })).toHaveTextContent('Miguel Herrera');
    expect(screen.getByRole('button', { name: 'Ver Misión' })).toBeInTheDocument();
  });

  it('las tarjetas no llevan cifras ni años (eso va en la trayectoria)', () => {
    for (const t of TARJETAS_POR_DEFECTO) expect(t.texto).not.toMatch(/\d/);
  });

  it('si la API falla, quedan los textos aprobados y sin trayectoria', async () => {
    publico.nosotros.mockRejectedValue(new Error('sin red'));
    render(<SobreNosotros />);
    await waitFor(() => expect(publico.nosotros).toHaveBeenCalled());
    expect(screen.getByRole('group', { name: 'Misión' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Trayectoria' })).not.toBeInTheDocument();
  });

  it('el encuadre de la foto se traduce a object-position', () => {
    expect(posicionDeEncuadre('arriba')).toBe('50% 20%');
    expect(posicionDeEncuadre('abajo')).toBe('50% 80%');
    expect(posicionDeEncuadre('otro')).toBe('50% 50%');
  });

  it('el CSS respeta prefers-reduced-motion', () => {
    expect(readFileSync('src/paginas/publicas/nosotros/SobreNosotros.module.css', 'utf8')).toMatch(/prefers-reduced-motion: reduce/);
  });
});

describe('trayectoria (bento)', () => {
  it('las celdas van en orden Hitos, Formación, Experiencia, cada una con su título', () => {
    render(<Trayectoria trayectoria={TRAYECTORIA} anioActual={2026} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Trayectoria' })).toBeInTheDocument();
    const titulos = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(titulos).toEqual(['Hitos', 'Formación', 'Experiencia']);
  });

  it('los hitos se ordenan por año, en una lista ordenada', () => {
    render(<Trayectoria trayectoria={TRAYECTORIA} anioActual={2026} />);
    const lista = screen.getByRole('list');
    expect(lista.tagName).toBe('OL');
    expect(within(lista).getAllByRole('listitem').map((h) => h.textContent.slice(0, 4))).toEqual(['1998', '2010']);
  });

  it('los años en el oficio se calculan con el año actual (texto real, sin contador)', () => {
    render(<Trayectoria trayectoria={TRAYECTORIA} anioActual={2026} />);
    const experiencia = screen.getByRole('heading', { level: 4, name: 'Experiencia' }).closest('article');
    expect(experiencia).toHaveTextContent('31 años');
    expect(experiencia).toHaveTextContent('en el oficio desde 1995');
    expect(aniosEnElOficio(1995, 2027)).toBe(32);
    expect(aniosEnElOficio(2030, 2026)).toBe(0);
  });

  it('no se muestra si falta la formación, el año o los hitos', () => {
    for (const incompleta of [
      { ...TRAYECTORIA, formacion: '  ' },
      { ...TRAYECTORIA, anioInicioOficio: null },
      { ...TRAYECTORIA, hitos: [] },
      null,
    ]) {
      const { container, unmount } = render(<Trayectoria trayectoria={incompleta} anioActual={2026} />);
      expect(container).toBeEmptyDOMElement();
      expect(trayectoriaCompleta(incompleta)).toBe(false);
      unmount();
    }
  });

  it('la grilla usa 2fr 1fr, Hitos en dos filas, y sin zoom con movimiento reducido', () => {
    const css = readFileSync('src/paginas/publicas/nosotros/Trayectoria.module.css', 'utf8');
    expect(css).toMatch(/grid-template-columns: 2fr 1fr/);
    expect(css).toMatch(/grid-row: span 2/);
    expect(css).toMatch(/scale\(1\.02\)/);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*transform: none/);
    expect(css).not.toMatch(/#F5F5F7|24px/i);
  });

  it('en la portada aparece bajo las tarjetas cuando la API la manda completa', async () => {
    publico.nosotros.mockResolvedValue({ tarjetas: TARJETAS_POR_DEFECTO, trayectoria: TRAYECTORIA });
    render(<SobreNosotros />);
    expect(await screen.findByRole('heading', { level: 3, name: 'Trayectoria' })).toBeInTheDocument();
  });
});

describe('reglas del mantenedor «Sobre nosotros»', () => {
  it('el año va de 1950 al actual', () => {
    expect(errorAnio('1949', ANIO)).toMatch(/entre 1950/);
    expect(errorAnio('1950', ANIO)).toBeNull();
    expect(errorAnio(String(ANIO), ANIO)).toBeNull();
    expect(errorAnio(String(ANIO + 1), ANIO)).toMatch(/entre 1950/);
    expect(errorAnio('19a5', ANIO)).toMatch(/entre 1950/);
    expect(errorAnio('', ANIO)).toBeNull();
    expect(errorAnio('', ANIO, { requerido: true })).toBe('Indica el año.');
  });

  it('tarjeta, trayectoria, hito y reseña validan obligatorios y largos como la API', () => {
    expect(validarTarjeta({ etiqueta: '', titulo: 'x'.repeat(29), texto: 'ok' })).toEqual({
      etiqueta: 'Falta la etiqueta.', titulo: 'Puede tener hasta 28 caracteres.',
    });
    expect(validarTrayectoria({ formacion: 'x'.repeat(401), anioInicioOficio: '1900' }, ANIO)).toEqual({
      formacion: 'Puede tener hasta 400 caracteres.', anioInicioOficio: `Indica un año entre 1950 y ${ANIO}.`,
    });
    // La trayectoria se puede guardar a medias: la portada la muestra solo completa.
    expect(validarTrayectoria({ formacion: '', anioInicioOficio: '' }, ANIO)).toEqual({});
    expect(validarHito({ anio: '', titulo: '', frase: 'x'.repeat(201) }, ANIO)).toEqual({
      anio: 'Indica el año.', titulo: 'Falta el título.', frase: 'Puede tener hasta 200 caracteres.',
    });
  });
});

describe('portada: orden, horario y botones sin repetir', () => {
  const portada = readFileSync('src/paginas/publicas/Portada.jsx', 'utf8');

  it('el orden es Servicios, Sobre nosotros, Trabajos, Reseñas en Google, Horario, Ubicación y Contacto', () => {
    const orden = ['<Servicios />', '<SobreNosotros />', '<LibroTrabajos />', '<ResenasGoogle />', '<HorarioYUbicacion', '<Ubicacion />', '<Contacto />']
      .map((c) => portada.indexOf(c));
    expect(orden.every((i) => i > 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    expect(portada).not.toMatch(/<Vitrina/);
  });

  it('las filas del horario se resaltan con el mouse y con el teclado (zoom y #C23F0C, sin animación reducida)', () => {
    expect(portada).toMatch(/<tr key=\{dia\.diaSemana\} tabIndex=\{0\}/);
    const css = readFileSync('src/paginas/publicas/Portada.module.css', 'utf8');
    expect(css).toMatch(/\.fila:hover,\s*\.fila:focus-visible \{[^}]*transform: scale\(/);
    expect(css).toMatch(/color: #c23f0c/i);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.fila:focus-visible \{\s*transform: none/);
  });

  it('los botones de mapas y WhatsApp aparecen una sola vez en la portada', () => {
    expect(portada.match(/<BotonesMapa \/>/g)).toHaveLength(1);
    expect(portada.match(/Escribir por WhatsApp/g)).toHaveLength(1);
  });
});

function enPanel(ui) {
  return render(<ProveedorAvisos><MemoryRouter>{ui}</MemoryRouter></ProveedorAvisos>);
}

describe('panel: Sobre nosotros', () => {
  beforeEach(() => {
    nosotros.tarjetas.mockResolvedValue(TARJETAS_POR_DEFECTO.map((t) => ({ ...t, idTarjeta: t.orden, idImagen: null, rowVersion: 'AAA=' })));
    nosotros.trayectoria.mockResolvedValue({ formacion: null, anioInicioOficio: null, completa: false, rowVersion: 'BBB=' });
    nosotros.hitos.mockResolvedValue([]);
  });

  it('valida antes de guardar y envía la tarjeta con su versión', async () => {
    nosotros.editarTarjeta.mockResolvedValue({ titulo: 'Misión' });
    enPanel(<PortadaNosotros />);
    const ficha = (await screen.findByRole('heading', { level: 3, name: /01 · Misión/ })).closest('section');
    const titulo = within(ficha).getByRole('textbox', { name: /Título/ });
    fireEvent.change(titulo, { target: { value: '   ' } });
    fireEvent.click(within(ficha).getByRole('button', { name: 'Guardar' }));
    expect(await within(ficha).findByText('Falta el título.')).toBeInTheDocument();
    expect(nosotros.editarTarjeta).not.toHaveBeenCalled();
    fireEvent.change(titulo, { target: { value: 'Misión' } });
    fireEvent.click(within(ficha).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(nosotros.editarTarjeta)
      .toHaveBeenCalledWith(1, expect.objectContaining({ titulo: 'Misión', encuadre: 'centro', idImagen: null }), 'AAA='));
  });

  it('la trayectoria incompleta lo dice y el año fuera de rango no se envía', async () => {
    enPanel(<PortadaNosotros />);
    expect(await screen.findByText('Incompleta: no se muestra')).toBeInTheDocument();
    const anio = screen.getByRole('textbox', { name: /Año de inicio/ });
    fireEvent.change(anio, { target: { value: '1940' } });
    fireEvent.click(within(anio.closest('form')).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(`Indica un año entre 1950 y ${ANIO}.`)).toBeInTheDocument();
    expect(nosotros.editarTrayectoria).not.toHaveBeenCalled();
  });

  it('con cinco hitos no deja agregar otro', async () => {
    nosotros.hitos.mockResolvedValue([1, 2, 3, 4, 5].map((i) => ({ idHito: i, anio: 2000 + i, titulo: `Hito ${i}`, frase: 'Una frase.', rowVersion: 'CCC=' })));
    enPanel(<PortadaNosotros />);
    expect(await screen.findByText('Hitos (5 de 5)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar hito' })).toBeDisabled();
  });
});

describe('pie: logo oficial del IP Virginio Gómez', () => {
  it('el archivo está en public/imagenes y se usa con su proporción real', () => {
    const fuente = readFileSync('src/estructuras/PieDesarrollo.jsx', 'utf8');
    expect(fuente).toMatch(/\/imagenes\/virginio-gomez\.webp" width="211" height="40"/);
    expect(readFileSync('public/imagenes/virginio-gomez.webp').subarray(8, 12).toString()).toBe('WEBP');
  });
});
