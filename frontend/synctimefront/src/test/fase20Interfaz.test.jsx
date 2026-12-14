import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { publico } from '../api/publico';
import { EstructuraLateral } from '../estructuras/EstructuraLateral';
import { BotonSolicitar } from '../estructuras/Solicitud';
import { almacenSesion } from '../sesion/sesion';

// Fase 20, fase 2 (revisión de la profesora Morelia): interfaz ruta por ruta.
vi.mock('../api/publico', () => ({ publico: { estadoLocal: vi.fn() } }));

const ABIERTO = { abiertoAhora: true, motivo: 'abierto', hoy: null, semana: [], cartel: { abiertoEnLocal: true, mensajeEstado: 'En el taller', fechaUltimaModificacion: '2026-12-11T09:00:00' } };

beforeEach(() => {
  vi.clearAllMocks();
  almacenSesion.cerrar();
});

// Fase 20 (cierre): el cartel pequeño «Abierto/Cerrado» ya no va en las barras (solo queda el cartel grande de la portada);
// sus pruebas nuevas están en fase20CierreDiseno.test.jsx.
describe('cartel «Abierto/Cerrado»', () => {
  it('la cuenta del cliente no lo lleva (no se pide el estado del local)', () => {
    render(
      <MemoryRouter initialEntries={['/cuenta']}>
        <Routes>
          <Route path="/cuenta" element={<EstructuraLateral nombreMenu="Mi cuenta" subtitulo="Mi cuenta" destinoMarca="/cuenta" menu={[]}
            nombreUsuario="Rosa Pino" rolUsuario="Cliente" alCerrarSesion={() => {}} />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(publico.estadoLocal).not.toHaveBeenCalled();
  });
});

describe('«Solicitar cotización» de la portada', () => {
  it('en una sola línea, con su nombre accesible aunque quede solo el icono', () => {
    render(<MemoryRouter><BotonSolicitar iconoEnAngosto /></MemoryRouter>);
    const boton = screen.getByRole('link', { name: 'Solicitar cotización' });
    expect(boton).toHaveAttribute('href', '/cotizar');
    expect(boton).toHaveAttribute('aria-label', 'Solicitar cotización');
    expect(boton.className).toMatch(/unaLinea/);
  });
});
