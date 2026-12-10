import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { cotizaciones } from '../api/cotizaciones';
import ListaCotizaciones from '../paginas/cotizaciones/ListaCotizaciones';

vi.mock('../api/cotizaciones', () => ({ cotizaciones: { listar: vi.fn() } }));
vi.mock('../paginas/compartidos/FiltroCliente', () => ({ FiltroCliente: () => null }));

const fila = (id, estado) => ({
  idCotizacion: id, numero: `#${id}`, fechaChile: '2026-11-14T10:32:00', estado, total: 1000, totalRedondeado: 1000,
  cliente: { nombre: 'Rosa', apellido: 'Pino', telefono: '912345678' }, idSolicitud: 9, elaboradaPor: 'Marta',
});

describe('fase 19 E: acciones y color de cada cotización', () => {
  it('cada fila tiene «Ver detalles»; la aprobada se pinta verde y la rechazada roja', async () => {
    cotizaciones.listar.mockResolvedValue({ elementos: [fila(1, 'aprobada'), fila(2, 'rechazada'), fila(3, 'pendiente')], total: 3, pagina: 1, tamano: 20, totalPaginas: 1 });
    render(<MemoryRouter initialEntries={['/panel/cotizaciones']}><Routes><Route path="/panel/cotizaciones" element={<ListaCotizaciones />} /></Routes></MemoryRouter>);
    const ver = await screen.findByRole('link', { name: /^Ver detalles de la cotización .*1$/ });
    expect(ver).toHaveAttribute('href', '/panel/cotizaciones/1');
    expect(screen.getByRole('columnheader', { name: 'Acciones' })).toBeInTheDocument();
    expect(ver.closest('tr')).toHaveAttribute('data-tono', 'exito');
    expect(screen.getByRole('link', { name: /^Ver detalles de la cotización .*2$/ }).closest('tr')).toHaveAttribute('data-tono', 'peligro');
    expect(screen.getByRole('link', { name: /^Ver detalles de la cotización .*3$/ }).closest('tr')).not.toHaveAttribute('data-tono');
  });
});
