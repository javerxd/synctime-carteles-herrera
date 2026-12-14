import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { testimonios } from '../api/mantenedores';
import { publico } from '../api/publico';
import { ProveedorAvisos } from '../avisos/Avisos';
import { TALLER } from '../configuracion/taller';
import { PiePublico } from '../estructuras/PiePublico';
import { PanelResenasGoogle } from '../paginas/mantenedores/PortadaNosotros';
import {
  resenaGoogleParaApi, resumenGoogleParaApi, validarResenaGoogle, validarResumenGoogle,
} from '../paginas/mantenedores/reglasNosotros';
import { MapaUbicacion } from '../paginas/publicas/mapa/MapaUbicacion';
import { PasosConsulta } from '../paginas/publicas/PasosConsulta';
import { ResenasGoogle } from '../paginas/publicas/ResenasGoogle';
import { Valoranos } from '../paginas/solicitudes/Valoranos';

// Fase 20 (Fase 10, Portada): las reseñas internas se reemplazan por las de Google copiadas a mano en el panel; el mapa
// oficial de Google Maps; un solo pie como el de Protea; los «3 pasos» en /consultas; el cartel de la barra sin icono.
vi.mock('../api/publico', () => ({ publico: { resenas: vi.fn() } }));
vi.mock('../api/mantenedores', () => ({
  nosotros: {},
  testimonios: {
    listar: vi.fn(), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn(), resumen: vi.fn(), guardarResumen: vi.fn(),
  },
}));

const HOY = '2026-12-13';
const conAvisos = (ui) => render(<ProveedorAvisos><MemoryRouter>{ui}</MemoryRouter></ProveedorAvisos>);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('reglas de la reseña de Google', () => {
  it('pide autor, fecha (no futura) y de 1 a 5 estrellas; el texto es opcional', () => {
    expect(validarResenaGoogle({ autor: '', fecha: '', estrellas: '', texto: '' }, HOY)).toEqual({
      autor: 'Falta el nombre.', fecha: 'Indica la fecha de la reseña.', estrellas: 'Elige de 1 a 5 estrellas.',
    });
    expect(validarResenaGoogle({ autor: 'Ana', fecha: '2026-12-14', estrellas: '5', texto: '' }, HOY)).toEqual({ fecha: 'La fecha no puede ser futura.' });
    expect(validarResenaGoogle({ autor: 'Ana', fecha: HOY, estrellas: '4', texto: 'x'.repeat(601) }, HOY)).toHaveProperty('texto');
    expect(validarResenaGoogle({ autor: 'Ana', fecha: HOY, estrellas: '4', texto: '' }, HOY)).toEqual({});
    expect(resenaGoogleParaApi({ autor: ' Ana ', fecha: HOY, estrellas: '4', texto: '  ', publicado: true }))
      .toEqual({ autor: 'Ana', fecha: HOY, estrellas: 4, texto: null, publicado: true });
  });

  it('la nota va de 1,0 a 5,0 con un decimal y el total es positivo; los dos vacíos quitan el resumen', () => {
    expect(validarResumenGoogle({ notaPromedio: '', totalResenas: '' })).toEqual({});
    expect(validarResumenGoogle({ notaPromedio: '5,5', totalResenas: '0' })).toEqual({
      notaPromedio: 'Escribe la nota de Google, de 1,0 a 5,0 (con un decimal).',
      totalResenas: 'Escribe cuántas reseñas tiene el taller en Google.',
    });
    expect(validarResumenGoogle({ notaPromedio: '4,8', totalResenas: '37' })).toEqual({});
    expect(resumenGoogleParaApi({ notaPromedio: '4,8', totalResenas: '37' })).toEqual({ notaPromedio: 4.8, totalResenas: 37 });
    expect(resumenGoogleParaApi({ notaPromedio: '', totalResenas: '' })).toEqual({ notaPromedio: null, totalResenas: null });
  });
});

describe('reseñas de Google en la portada', () => {
  it('sin reseñas ni nota la sección no aparece', async () => {
    publico.resenas.mockResolvedValue({ notaPromedio: null, totalResenas: null, resenas: [] });
    const { container } = render(<ResenasGoogle />);
    await waitFor(() => expect(publico.resenas).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('muestra la nota, el total, cada reseña con sus estrellas y los enlaces al perfil de Google', async () => {
    publico.resenas.mockResolvedValue({
      notaPromedio: 4.8, totalResenas: 37,
      resenas: [{ idTestimonio: 1, autor: 'Ana Pino', fecha: '2026-11-02', texto: 'Quedó tal como lo pedimos.', estrellas: 5 }],
    });
    render(<ResenasGoogle />);
    expect(await screen.findByRole('heading', { level: 2, name: /Reseñas en Google/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '4,8 de 5 estrellas' })).toBeInTheDocument();
    expect(screen.getByText('37 reseñas')).toBeInTheDocument();
    const resena = screen.getByRole('listitem');
    expect(within(resena).getByText('Ana Pino')).toBeInTheDocument();
    expect(within(resena).getByRole('img', { name: '5 de 5 estrellas' })).toBeInTheDocument();
    expect(within(resena).getByText('Quedó tal como lo pedimos.')).toBeInTheDocument();
    expect(within(resena).getByText('02-11-2026')).toBeInTheDocument();
    const verTodas = screen.getByRole('link', { name: /Ver todas en Google/ });
    expect(verTodas).toHaveAttribute('href', TALLER.resenasGoogle);
    expect(verTodas).toHaveAttribute('target', '_blank');
  });
});

describe('panel: reseñas de Google', () => {
  it('agrega una reseña con fecha y estrellas, y guarda la nota de Google', async () => {
    testimonios.listar.mockResolvedValue([]);
    testimonios.resumen.mockResolvedValue({ notaPromedio: null, totalResenas: null, rowVersion: 'AAA=' });
    testimonios.crear.mockResolvedValue({ autor: 'Ana Pino' });
    testimonios.guardarResumen.mockResolvedValue({ notaPromedio: 4.8, totalResenas: 37, rowVersion: 'BBB=' });
    conAvisos(<PanelResenasGoogle />);
    expect(await screen.findByText('Todavía no hay reseñas')).toBeInTheDocument();

    fireEvent.change(await screen.findByRole('textbox', { name: /Nota en Google/ }), { target: { value: '4,8' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: /Total de reseñas/ }), { target: { value: '37' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar nota' }));
    await waitFor(() => expect(testimonios.guardarResumen).toHaveBeenCalledWith({ notaPromedio: 4.8, totalResenas: 37 }, 'AAA='));

    fireEvent.click(screen.getByRole('button', { name: 'Agregar reseña' }));
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre en Google/ }), { target: { value: 'Ana Pino' } });
    fireEvent.change(screen.getByLabelText(/Fecha de la reseña/), { target: { value: '2026-11-02' } });
    fireEvent.change(screen.getByRole('combobox', { name: /Estrellas/ }), { target: { value: '5' } });
    const formulario = screen.getByRole('textbox', { name: /Nombre en Google/ }).closest('form');
    fireEvent.click(within(formulario).getByRole('button', { name: 'Agregar reseña' }));
    await waitFor(() => expect(testimonios.crear).toHaveBeenCalledWith({
      autor: 'Ana Pino', fecha: '2026-11-02', estrellas: 5, texto: null, publicado: false,
    }));
  });
});

describe('«¿Estás satisfecho? ¡Valóranos!» lleva a Google', () => {
  const ENTREGADO = { idPedido: 77, estadoPedido: 'entregado', eliminado: false };

  it('no aparece antes de la entrega ni en un pedido eliminado', () => {
    const { rerender } = conAvisos(<Valoranos pedido={{ ...ENTREGADO, estadoPedido: 'en_proceso' }} />);
    expect(screen.queryByText(/Valóranos/)).toBeNull();
    rerender(<ProveedorAvisos><MemoryRouter><Valoranos pedido={{ ...ENTREGADO, eliminado: true }} /></MemoryRouter></ProveedorAvisos>);
    expect(screen.queryByText(/Valóranos/)).toBeNull();
  });

  it('entregado: un enlace al perfil de Google, sin formulario propio', () => {
    conAvisos(<Valoranos pedido={ENTREGADO} />);
    expect(screen.getByText(/¿Estás satisfecho con tu compra\?/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Valóranos en Google/ })).toHaveAttribute('href', TALLER.resenaGoogle);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('mapa oficial de Google Maps', () => {
  it('se ve directo, con carga diferida y sin botón «Ver mapa»', () => {
    render(<MapaUbicacion />);
    const mapa = screen.getByTitle(`Mapa de ${TALLER.nombre} en Google Maps`);
    expect(mapa.tagName).toBe('IFRAME');
    expect(mapa).toHaveAttribute('loading', 'lazy');
    expect(mapa.getAttribute('src')).toBe(TALLER.mapaIncrustado);
    expect(TALLER.mapaIncrustado).toMatch(/^https:\/\/www\.google\.com\/maps\/embed\?pb=.*LETREROS%20HERRERA/);
    expect(screen.queryByRole('button', { name: /Ver mapa/ })).toBeNull();
  });

  it('«Cómo llegar» y «Google Maps» abren el perfil del taller', () => {
    expect(TALLER.mapa).toBe('https://maps.app.goo.gl/qRvKiXbEUMYFhKiy5');
  });

  it('la política de privacidad explica que el mapa lo entrega Google', () => {
    const privacidad = readFileSync('src/paginas/publicas/legales/textos.js', 'utf8');
    expect(privacidad).toMatch(/Google Maps/);
    expect(privacidad).not.toMatch(/OpenStreetMap/);
  });
});

describe('un solo pie, como el de Protea', () => {
  it('tres columnas (marca, navegación, contacto directo con el equipo) y la línea final de derechos y legales', () => {
    render(<MemoryRouter><PiePublico /></MemoryRouter>);
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Navegación' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Contacto directo' })).toBeInTheDocument();
    expect(screen.getByText('Desarrollado por:')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Equipo de desarrollo' })).getAllByRole('link')).toHaveLength(3);
    expect(screen.getByText(/Todos los derechos reservados/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Términos' })).toHaveAttribute('href', '/terminos');
    expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute('href', '/privacidad');
    expect(screen.getByRole('button', { name: 'Cookies' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Villagrán 810/ })).toHaveAttribute('href', TALLER.mapa);
  });

  it('la estructura pública usa ese pie y ya no arma uno propio', () => {
    const fuente = readFileSync('src/estructuras/EstructuraPublica.jsx', 'utf8');
    expect(fuente).toMatch(/<PiePublico \/>/);
    expect(fuente).not.toMatch(/<footer/);
  });
});

describe('«3 pasos» en /consultas', () => {
  it('de la idea al letrero, y el tercero dice cómo se retira', () => {
    render(<MemoryRouter><PasosConsulta /></MemoryRouter>);
    const pasos = within(screen.getByRole('list', { name: 'Tres pasos' })).getAllByRole('listitem');
    expect(pasos).toHaveLength(3);
    expect(pasos[2]).toHaveTextContent('(una vez terminada la elaboración, lo retiras en el local o a domicilio)');
    expect(readFileSync('src/paginas/publicas/Consultas.jsx', 'utf8')).toMatch(/<PasosConsulta \/>/);
  });
});

describe('barra superior', () => {
  it('ya no lleva el cartel pequeño «Abierto/Cerrado» (fase 20, cierre: queda solo el cartel grande de la portada)', () => {
    expect(readFileSync('src/estructuras/EstructuraPublica.jsx', 'utf8')).not.toMatch(/CartelMini/);
  });
});
