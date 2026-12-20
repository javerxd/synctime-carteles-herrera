import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { solicitudes } from '../api/solicitudes';
import { ProveedorAvisos } from '../avisos/Avisos';
import { confirmarEliminarAdjunto } from '../paginas/compartidos/alertas';
import FichaSolicitud from '../paginas/solicitudes/panel/FichaSolicitud';
let rolActual = 'administrador';
const entrarComo = (rol) => { rolActual = rol; };

vi.mock('../sesion/sesion', () => ({
  useSesion: () => ({
    usuario: { rol: rolActual, nombre: 'Prueba' },
    tieneRol: (...roles) => roles.includes(rolActual),
  }),
}));

vi.mock('../api/solicitudes', () => ({
  solicitudes: {
    obtener: vi.fn(),
    subirAdjunto: vi.fn(),
    quitarAdjunto: vi.fn(),
    restaurarAdjunto: vi.fn(),
    editar: vi.fn(),
    cambiarEstado: vi.fn(),
    eliminar: vi.fn(),
  },
  adjuntos: {
    miniatura: vi.fn(() => new Promise(() => {})),
    archivo: vi.fn(),
  },
}));

vi.mock('../api/publico', () => ({
  publico: { productos: vi.fn().mockResolvedValue([]) },
}));

vi.mock('../api/cotizaciones', () => ({
  cotizaciones: { emitir: vi.fn(), listar: vi.fn() },
}));

vi.mock('../paginas/compartidos/alertas', () => ({
  avisoExito: vi.fn(),
  confirmarEliminar: vi.fn(),
  confirmarEliminarAdjunto: vi.fn(),
  confirmarGuardar: vi.fn(),
  mostrarError: vi.fn(),
}));

const BASE = {
  idSolicitud: 7,
  numero: '#7',
  fechaChile: '2026-12-15T15:11:00',
  origen: 'online',
  estado: 'solicitado',
  motivoRechazo: null,
  idCliente: 1,
  cliente: { nombre: 'Morelia', apellido: 'Salvo', telefono: '487468732', correo: 'm@correo.cl' },
  detalles: [],
  areaTotalM2: null,
  descripcionGeneral: 'Quiero una taza',
  adjuntos: [
    { idAdjunto: 10, tipo: 'imagen', nombre: 'cliente.png', bytes: 1200, esDelCliente: true },
    { idAdjunto: 11, tipo: 'imagen', nombre: 'taller.png', bytes: 1200, esDelCliente: false },
  ],
  adjuntosEliminados: [
    { idAdjunto: 9, tipo: 'imagen', nombre: 'borrado.png', bytes: 1200, esDelCliente: true, fechaEliminacionChile: '2026-12-16T10:00:00', eliminadoPor: 'Admin', motivoEliminacion: 'Repetido' },
  ],
  rowVersion: 'AAAAAAAAB9E=',
  registradaPor: null,
  historial: [],
  cotizaciones: [],
};

function dibujar() {
  return render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={['/panel/solicitudes/7']}>
        <Routes>
          <Route path="/panel/solicitudes/:id" element={<FichaSolicitud />} />
        </Routes>
      </MemoryRouter>
    </ProveedorAvisos>,
  );
}

describe('Borrado seguro de adjuntos en FichaSolicitud', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    solicitudes.obtener.mockResolvedValue(BASE);
  });

  it('no muestra botón de eliminar fuera del modo «Editar solicitud»', async () => {
    entrarComo('administrador');
    dibujar();
    expect(await screen.findByText('Archivos adjuntos')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Eliminar cliente\.png/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Eliminar taller\.png/i })).not.toBeInTheDocument();
  });

  it('al editar, oculta eliminar en archivos del cliente para operario y muestra solo los del taller', async () => {
    entrarComo('operario');
    dibujar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar solicitud' }));
    expect(await screen.findByRole('button', { name: 'Eliminar taller.png' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Eliminar cliente.png' })).not.toBeInTheDocument();
  });

  it('pide confirmación con motivo para archivo del cliente y envía If-Match; cancelar no llama a la API', async () => {
    entrarComo('administrador');
    confirmarEliminarAdjunto.mockResolvedValueOnce({ confirmado: false, motivo: null });
    dibujar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar solicitud' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar cliente.png' }));
    await waitFor(() => expect(confirmarEliminarAdjunto).toHaveBeenCalledWith({ nombre: 'cliente.png', esDelCliente: true }));
    expect(solicitudes.quitarAdjunto).not.toHaveBeenCalled();

    confirmarEliminarAdjunto.mockResolvedValueOnce({ confirmado: true, motivo: 'Archivo repetido' });
    solicitudes.quitarAdjunto.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar cliente.png' }));
    await waitFor(() => expect(solicitudes.quitarAdjunto).toHaveBeenCalledWith(7, 10, 'AAAAAAAAB9E=', 'Archivo repetido'));
  });

  it('muestra la papelera de 30 días solo para gestión y permite restaurar con If-Match', async () => {
    entrarComo('administrador');
    solicitudes.restaurarAdjunto.mockResolvedValueOnce(undefined);
    dibujar();
    const resumen = await screen.findByText(/Adjuntos eliminados \(1, retención 30 días\)/i);
    fireEvent.click(resumen);
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => expect(solicitudes.restaurarAdjunto).toHaveBeenCalledWith(7, 9, 'AAAAAAAAB9E='));
  });
});
