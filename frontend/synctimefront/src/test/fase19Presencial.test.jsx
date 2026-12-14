import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { clientes } from '../api/solicitudes';
import { ProveedorAvisos } from '../avisos/Avisos';
import RegistroPresencial from '../paginas/solicitudes/panel/RegistroPresencial';

vi.mock('../api/publico', () => ({ publico: { productos: vi.fn(async () => [{ idProducto: 1, nombre: 'Letrero luminoso' }]) } }));
vi.mock('../api/solicitudes', () => ({
  solicitudes: { crear: vi.fn() },
  clientes: { listar: vi.fn(), crear: vi.fn(), obtener: vi.fn() },
}));
vi.mock('../sesion/sesion', async (original) => ({ ...(await original()), useSesion: () => ({ tieneRol: () => true }) }));

const ROSA = { idCliente: 7, nombre: 'Rosa', apellido: 'Pino', telefono: '912345678', rut: null, activo: true };

function abrir() {
  render(<ProveedorAvisos><MemoryRouter initialEntries={['/panel/solicitudes/nueva']}><Routes>
    <Route path="/panel/solicitudes/nueva" element={<RegistroPresencial />} />
  </Routes></MemoryRouter></ProveedorAvisos>);
}
const escribir = (control, valor) => fireEvent.change(control, { target: { value: valor } });

beforeEach(() => vi.clearAllMocks());

describe('fase 19 C: solicitud presencial con cliente nuevo o existente', () => {
  it('primero «1. Cliente nuevo» y debajo «1. Buscar cliente existente»', () => {
    abrir();
    const titulos = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titulos.slice(0, 3)).toEqual(['1. Cliente nuevo', '1. Buscar cliente existente', '2. Letreros y descripción']);
  });

  it('el cliente nuevo pide nombre, apellido y teléfono; correo, dirección y RUT son opcionales', async () => {
    clientes.crear.mockResolvedValue(ROSA);
    abrir();
    const nuevo = screen.getByRole('region', { name: '1. Cliente nuevo' });
    fireEvent.click(within(nuevo).getByRole('button', { name: 'Guardar datos' }));
    expect(clientes.crear).not.toHaveBeenCalled();
    expect(within(nuevo).getByLabelText(/^Nombre/)).toHaveAttribute('aria-invalid', 'true');
    escribir(within(nuevo).getByLabelText(/^Nombre/), 'Rosa');
    escribir(within(nuevo).getByLabelText(/^Apellido/), 'Pino');
    escribir(within(nuevo).getByLabelText(/^Teléfono/), '912345678');
    // Fase 20: RUN o RUT con puntos y guion (xx.xxx.xxx-x), hasta 12 caracteres.
    expect(within(nuevo).getByLabelText(/^RU[NT]/)).toHaveAttribute('maxLength', '12');
    fireEvent.click(within(nuevo).getByRole('button', { name: 'Guardar datos' }));
    await waitFor(() => expect(clientes.crear).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'Rosa', apellido: 'Pino', telefono: '912345678' })));
    expect(await screen.findByText('Rosa Pino')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Descripción/)).toBeInTheDocument();
  });

  it('busca por nombre, apellido o teléfono entre los clientes activos y permite elegir uno', async () => {
    clientes.listar.mockResolvedValue({ elementos: [ROSA], total: 1, pagina: 1, tamano: 10, totalPaginas: 1 });
    abrir();
    const buscar = screen.getByRole('region', { name: '1. Buscar cliente existente' });
    const campo = within(buscar).getByRole('searchbox', { name: /Nombre, apellido o teléfono/ });
    expect(campo).toHaveAttribute('maxLength', '20');
    escribir(campo, 'Pino');
    fireEvent.click(within(buscar).getByRole('button', { name: 'Buscar cliente' }));
    await waitFor(() => expect(clientes.listar).toHaveBeenCalledWith(expect.objectContaining({ q: 'Pino', activo: true })));
    fireEvent.click(await within(buscar).findByRole('button', { name: 'Elegir a Rosa Pino' }));
    expect(await screen.findByLabelText(/^Descripción/)).toBeInTheDocument();
  });
});
