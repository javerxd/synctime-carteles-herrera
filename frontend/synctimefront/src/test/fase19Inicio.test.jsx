import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { solicitudes } from '../api/solicitudes';
import { SolicitudesPorAtender } from '../paginas/solicitudes/panel/SolicitudesPorAtender';

vi.mock('../api/solicitudes', () => ({ solicitudes: { listar: vi.fn() } }));

describe('fase 19 F: inicio del panel', () => {
  it('«Nuevas solicitudes» muestra las 5 últimas agregadas, de cualquier estado', async () => {
    solicitudes.listar.mockResolvedValue({ elementos: [], total: 0, pagina: 1, tamano: 5, totalPaginas: 0 });
    render(<MemoryRouter><SolicitudesPorAtender /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /^Nuevas solicitudes/ })).toBeInTheDocument();
    await waitFor(() => expect(solicitudes.listar).toHaveBeenCalledWith({ orden: 'fecha_desc', pagina: 1, tamano: 5 }));
  });

  // Fase 20 (revisión): el número lleva a la bandeja filtrada con esas mismas solicitudes.
  it('«Solicitudes por atender: N» cuenta las solicitadas y lleva a la bandeja ya filtrada', async () => {
    solicitudes.listar.mockImplementation((filtro) => Promise.resolve(filtro.estado === 'solicitado'
      ? { elementos: [], total: 3, pagina: 1, tamano: 1, totalPaginas: 3 }
      : { elementos: [], total: 0, pagina: 1, tamano: 5, totalPaginas: 0 }));
    render(<MemoryRouter><SolicitudesPorAtender /></MemoryRouter>);
    const enlace = await screen.findByRole('link', { name: 'Solicitudes por atender: 3' });
    expect(enlace).toHaveAttribute('href', '/panel/solicitudes?estado=solicitado');
  });
});
