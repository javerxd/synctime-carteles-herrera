import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { indicadores } from '../api/indicadores';
import { solicitudes } from '../api/solicitudes';
import { MetricasInicio } from '../paginas/indicadores/MetricasInicio';
import { SolicitudesPorAtender } from '../paginas/solicitudes/panel/SolicitudesPorAtender';

vi.mock('../api/indicadores', () => ({ indicadores: { resumen: vi.fn() } }));
vi.mock('../api/solicitudes', () => ({ solicitudes: { listar: vi.fn() } }));

describe('fase 19 F: inicio del panel', () => {
  it('el saldo por cobrar del inicio es el del mes, no toda la deuda vigente', async () => {
    indicadores.resumen.mockResolvedValue({ periodo: { etiqueta: 'diciembre de 2026' }, saldo: { valor: 50000 }, tarjetas: [] });
    render(<MemoryRouter><MetricasInicio /></MemoryRouter>);
    await waitFor(() => expect(indicadores.resumen).toHaveBeenCalledWith(expect.objectContaining({ periodo: 'mes', alcanceSaldo: 'periodo' }), expect.anything()));
    expect(await screen.findByText('Pedidos del mes que aún deben saldo')).toBeInTheDocument();
    expect(screen.queryByText(/Toda la deuda vigente/)).not.toBeInTheDocument();
  });

  it('«Nuevas solicitudes» muestra las 5 últimas agregadas, de cualquier estado', async () => {
    solicitudes.listar.mockResolvedValue({ elementos: [], total: 0, pagina: 1, tamano: 5, totalPaginas: 0 });
    render(<MemoryRouter><SolicitudesPorAtender /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /^Nuevas solicitudes/ })).toBeInTheDocument();
    await waitFor(() => expect(solicitudes.listar).toHaveBeenCalledWith({ orden: 'fecha_desc', pagina: 1, tamano: 5 }));
  });
});
