import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { clientes } from '../api/solicitudes';
import { ProveedorAvisos } from '../avisos/Avisos';
import Clientes, { FichaCliente, NuevoCliente } from '../paginas/solicitudes/panel/Clientes';

const alertas = vi.hoisted(() => ({
  confirmarDesactivar: vi.fn(async () => true), confirmarGuardar: vi.fn(async () => true), confirmarNoExiste: vi.fn(async () => true),
  avisoCreado: vi.fn(async () => {}), avisoExito: vi.fn(async () => {}), mostrarError: vi.fn(async () => {}),
}));
vi.mock('../paginas/compartidos/alertas', async (original) => ({ ...(await original()), ...alertas }));
vi.mock('../api/solicitudes', () => ({
  clientes: { listar: vi.fn(), obtener: vi.fn(), crear: vi.fn(), actualizar: vi.fn(), coincidencias: vi.fn() },
}));
vi.mock('../sesion/sesion', async (original) => ({ ...(await original()), useSesion: () => ({ tieneRol: () => true }) }));

const ROSA = { idCliente: 7, nombre: 'Rosa', apellido: 'Pino', telefono: '912345678', rut: null, email: null, activo: true, rowVersion: 'r7' };
const pagina = (elementos) => ({ elementos, total: elementos.length, pagina: 1, tamano: 20, totalPaginas: 1 });

function Ruta() {
  const { pathname, search } = useLocation();
  return <p data-testid="ruta">{pathname}{search}</p>;
}
function abrir(entrada) {
  render(<ProveedorAvisos><MemoryRouter initialEntries={[entrada]}><Routes>
    <Route path="/panel/clientes" element={<><Clientes /><Ruta /></>} />
    <Route path="/panel/clientes/nuevo" element={<><NuevoCliente /><Ruta /></>} />
  </Routes></MemoryRouter></ProveedorAvisos>);
}
const escribir = (control, valor) => fireEvent.change(control, { target: { value: valor } });

beforeEach(() => vi.clearAllMocks());

describe('fase 19 D: clientes', () => {
  // Fase 20: «Desactivar» y «Activar» pasan a llamarse «Deshabilitar» y «Habilitar».
  it('lista solo los habilitados por omisión y cada fila tiene «Editar» y «Deshabilitar»', async () => {
    clientes.listar.mockResolvedValue(pagina([ROSA]));
    abrir('/panel/clientes');
    await waitFor(() => expect(clientes.listar).toHaveBeenCalledWith(expect.objectContaining({ activo: true })));
    expect(await screen.findByRole('link', { name: 'Editar a Rosa Pino' })).toHaveAttribute('href', '/panel/clientes/7');
    expect(screen.getByRole('button', { name: 'Deshabilitar a Rosa Pino' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Crear cliente/ })).toHaveAttribute('href', '/panel/clientes/nuevo');
    expect(screen.queryByRole('link', { name: /Solicitud presencial/ })).not.toBeInTheDocument();
  });

  it('deshabilitar confirma con el aviso, guarda activo=false con la versión y recarga', async () => {
    clientes.listar.mockResolvedValue(pagina([ROSA]));
    clientes.obtener.mockResolvedValue(ROSA);
    clientes.actualizar.mockResolvedValue({ ...ROSA, activo: false });
    abrir('/panel/clientes');
    fireEvent.click(await screen.findByRole('button', { name: 'Deshabilitar a Rosa Pino' }));
    await waitFor(() => expect(clientes.actualizar).toHaveBeenCalledWith(7, expect.objectContaining({ activo: false, nombre: 'Rosa' }), 'r7'));
    expect(alertas.confirmarDesactivar).toHaveBeenCalledWith('Rosa Pino');
    await waitFor(() => expect(clientes.listar).toHaveBeenCalledTimes(2));
  });

  it('guardar la ficha del cliente pide confirmación y, si se cancela, no guarda', async () => {
    clientes.obtener.mockResolvedValue(ROSA);
    alertas.confirmarGuardar.mockResolvedValueOnce(false);
    render(<ProveedorAvisos><MemoryRouter initialEntries={['/panel/clientes/7']}><Routes>
      <Route path="/panel/clientes/:id" element={<FichaCliente />} />
    </Routes></MemoryRouter></ProveedorAvisos>);
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar datos' }));
    await waitFor(() => expect(alertas.confirmarGuardar).toHaveBeenCalled());
    expect(clientes.actualizar).not.toHaveBeenCalled();
  });

  it('el texto de la confirmación dice que no podrá ingresar, que recibe un correo y que lo registrado no cambia', async () => {
    const { textoDesactivarCliente } = await vi.importActual('../paginas/compartidos/alertas');
    expect(textoDesactivarCliente).toMatch(/No podrá ingresar y le enviaremos un correo/);
    expect(textoDesactivarCliente).toMatch(/deja de aparecer en el sistema, pero lo ya registrado no cambia/i);
  });

  it('crear cliente: muestra antes los parecidos, crea, avisa «Cliente creado» y vuelve a Clientes', async () => {
    clientes.coincidencias.mockResolvedValue([ROSA]);
    clientes.crear.mockResolvedValue({ ...ROSA, idCliente: 9 });
    clientes.listar.mockResolvedValue(pagina([]));
    abrir('/panel/clientes/nuevo');
    escribir(screen.getByLabelText(/^Nombre/), 'Rosa');
    escribir(screen.getByLabelText(/^Apellido/), 'Pino');
    escribir(screen.getByLabelText(/^Teléfono/), '987654321');
    fireEvent.click(screen.getByRole('button', { name: 'Crear cliente' }));
    await waitFor(() => expect(clientes.coincidencias).toHaveBeenCalledWith({ nombre: 'Rosa', apellido: 'Pino', telefono: '987654321' }));
    expect(alertas.confirmarNoExiste).toHaveBeenCalledWith([ROSA]);
    await waitFor(() => expect(clientes.crear).toHaveBeenCalled());
    expect(alertas.avisoCreado).toHaveBeenCalledWith('Cliente creado');
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/clientes$/));
  });

  it('si cancela en la lista de parecidos, no crea nada', async () => {
    clientes.coincidencias.mockResolvedValue([ROSA]);
    alertas.confirmarNoExiste.mockResolvedValueOnce(false);
    abrir('/panel/clientes/nuevo');
    escribir(screen.getByLabelText(/^Nombre/), 'Rosa');
    escribir(screen.getByLabelText(/^Apellido/), 'Pino');
    escribir(screen.getByLabelText(/^Teléfono/), '987654321');
    fireEvent.click(screen.getByRole('button', { name: 'Crear cliente' }));
    await waitFor(() => expect(alertas.confirmarNoExiste).toHaveBeenCalled());
    expect(clientes.crear).not.toHaveBeenCalled();
    expect(within(document.body).getByTestId('ruta')).toHaveTextContent('/panel/clientes/nuevo');
  });
});
