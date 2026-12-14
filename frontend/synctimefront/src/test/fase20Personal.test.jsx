import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { panel } from '../api/panel';
import { publico } from '../api/publico';
import { ProveedorAvisos } from '../avisos/Avisos';
import { Boton } from '../componentes/ui';
import { EstructuraLateral } from '../estructuras/EstructuraLateral';
import { CampoRut } from '../paginas/compartidos/CampoRut';
import { confirmarGuardar } from '../paginas/compartidos/alertas';
import { textoAtencion } from '../paginas/local/reglasLocal';
import { puedeGestionarPersona, rolesAsignables, ROLES } from '../paginas/mantenedores/reglasMantenedores';
import EstadoLocal from '../paginas/panel/EstadoLocal';
import { urlDelQr } from '../paginas/panel/reglasQr';
import QrPuerta from '../paginas/publicas/QrPuerta';
import { almacenSesion } from '../sesion/sesion';
import { formatearRutMientrasEscribe, tipoDeRut } from '../utilidades/rut';

vi.mock('../api/authService', () => ({ COOKIE_CSRF: 'synctime_csrf', default: { renovar: vi.fn(), salir: vi.fn() } }));
vi.mock('../api/panel', () => ({
  panel: {
    horario: vi.fn(), cartel: vi.fn(), actualizarCartel: vi.fn(), guardarHorario: vi.fn(), miDisponibilidad: vi.fn(), guardarMiDisponibilidad: vi.fn(),
    disponibilidadEquipo: vi.fn(), qr: vi.fn(), regenerarQr: vi.fn(),
  },
}));
vi.mock('../api/publico', () => ({ publico: { qr: vi.fn(), cartel: vi.fn(), estadoLocal: vi.fn() } }));
vi.mock('../paginas/panel/CodigoQr', () => ({
  CodigoQr: ({ texto }) => <p data-testid="qr">{texto}</p>, descargarPng: vi.fn(), descargarSvg: vi.fn(),
}));
vi.mock('../paginas/compartidos/alertas', async (original) => ({ ...(await original()), confirmarGuardar: vi.fn() }));
vi.mock('../paginas/publicas/cartel/CartelLocal', () => ({ CartelMini: () => null }));

const NOMBRES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const HORARIO = NOMBRES.map((nombreDia, i) => ({
  diaSemana: i + 1, nombreDia, abierto: i < 6, horaInicio: i < 6 ? '09:00:00' : null, horaFin: i < 6 ? '18:00:00' : null,
}));
const ABIERTO = {
  abiertoEnLocal: true, mensajeEstado: 'Local abierto y atendiendo', tiempoEstimadoRegreso: null, fechaUltimaModificacion: '2026-12-13T09:00:00',
  rowVersion: 'AAAAAAAACA1=',
};
const CERRADO = { ...ABIERTO, abiertoEnLocal: false, mensajeEstado: 'Salimos a una instalación en terreno', rowVersion: 'AAAAAAAACA2=' };

function entrarComo(rol) {
  act(() => almacenSesion.aplicar({ token: 'jwt', tipo: 'empleado', usuario: { idEmpleado: 2, nombre: 'Hugo', apellido: 'Vera', email: 'hugo@taller.test', rol } }));
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  panel.cartel.mockResolvedValue(ABIERTO);
  panel.horario.mockResolvedValue({ dias: HORARIO, rowVersion: 'AAAAAAAAHO1=' });
  panel.miDisponibilidad.mockResolvedValue([]);
  panel.disponibilidadEquipo.mockResolvedValue([{ idEmpleado: 2, nombre: 'Hugo Vera', franjas: [{ diaSemana: 1, horaInicio: '13:00:00', horaFin: '17:00:00' }] }]);
  panel.qr.mockResolvedValue({ codigo: 'AbCdEfGh12345678', fechaGeneracion: '2026-12-13T08:00:00' });
});
afterEach(() => act(() => almacenSesion.cerrar()));

describe('roles (fase 20, Personal)', () => {
  it('sin diseñador: dueño, administrador y operario', () => {
    expect(Object.keys(ROLES)).toEqual(['dueño', 'administrador', 'operario']);
  });

  it('el dueño asigna administrador u operario; el administrador, solo operario; nadie asigna dueño', () => {
    expect(rolesAsignables('dueño')).toEqual(['administrador', 'operario']);
    expect(rolesAsignables('administrador')).toEqual(['operario']);
    expect(rolesAsignables('operario')).toEqual([]);
  });

  it('el administrador gestiona solo operarios; el dueño, a todos', () => {
    expect(puedeGestionarPersona('dueño', 'administrador')).toBe(true);
    expect(puedeGestionarPersona('administrador', 'operario')).toBe(true);
    expect(puedeGestionarPersona('administrador', 'administrador')).toBe(false);
    expect(puedeGestionarPersona('administrador', 'dueño')).toBe(false);
    expect(puedeGestionarPersona('operario', 'operario')).toBe(false);
  });
});

describe('RUN o RUT', () => {
  it('se formatea mientras se escribe, xx.xxx.xxx-x', () => {
    expect(formatearRutMientrasEscribe('1')).toBe('1');
    expect(formatearRutMientrasEscribe('1234')).toBe('123-4');
    expect(formatearRutMientrasEscribe('123456785')).toBe('12.345.678-5');
    expect(formatearRutMientrasEscribe('12.345.678-5')).toBe('12.345.678-5');
    expect(formatearRutMientrasEscribe('7654321k')).toBe('7.654.321-K');
  });

  it('las empresas (desde 50.000.000) son RUT; las personas, RUN', () => {
    expect(tipoDeRut('76.123.456-0')).toBe('RUT');
    expect(tipoDeRut('12.345.678-5')).toBe('RUN');
    expect(tipoDeRut('')).toBe('RUN');
  });

  it('el campo tiene un selector RUN/RUT y formatea lo escrito', () => {
    function Prueba() {
      const [valor, setValor] = useState('');
      return <CampoRut name="rut" value={valor} onChange={(e) => setValor(e.target.value)} />;
    }
    render(<Prueba />);
    const campo = screen.getByRole('textbox');
    fireEvent.change(campo, { target: { value: '123456785' } });
    expect(campo).toHaveValue('12.345.678-5');
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });
});

describe('colores de los botones', () => {
  it('crear en verde y WhatsApp en verde con logo blanco', () => {
    render(<><Boton variante="crear">Crear cliente</Boton><Boton variante="whatsapp">Escribir por WhatsApp</Boton></>);
    expect(screen.getByRole('button', { name: 'Crear cliente' }).className).toMatch(/crear/);
    expect(screen.getByRole('button', { name: 'Escribir por WhatsApp' }).className).toMatch(/whatsapp/);
  });
});

describe('/panel/local (fase 20, Personal)', () => {
  it('sin el select «Estado»: abierto, el mensaje se escribe y el regreso no, y «Dar vuelta» lo cierra', async () => {
    entrarComo('operario');
    panel.actualizarCartel.mockResolvedValue(null);
    render(<ProveedorAvisos><EstadoLocal /></ProveedorAvisos>);
    const mensaje = await screen.findByRole('textbox', { name: 'Mensaje para los clientes' });
    expect(screen.queryByRole('combobox', { name: 'Estado' })).not.toBeInTheDocument();
    expect(mensaje).toBeEnabled();
    expect(screen.getByRole('textbox', { name: 'Regreso estimado' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Guardar mensaje' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dar vuelta el cartel' }));
    await waitFor(() => expect(panel.actualizarCartel).toHaveBeenCalledWith(expect.objectContaining({ abiertoEnLocal: false }), 'AAAAAAAACA1='));
  });

  it('cerrado, el regreso se escribe y se guarda; «Dar vuelta» lo abre', async () => {
    entrarComo('operario');
    panel.cartel.mockResolvedValue(CERRADO);
    panel.actualizarCartel.mockResolvedValue(null);
    render(<ProveedorAvisos><EstadoLocal /></ProveedorAvisos>);
    const regreso = await screen.findByRole('textbox', { name: 'Regreso estimado' });
    expect(regreso).toBeEnabled();
    fireEvent.change(regreso, { target: { value: '16:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar mensaje' }));
    await waitFor(() => expect(panel.actualizarCartel).toHaveBeenCalledWith({
      abiertoEnLocal: false, mensajeEstado: 'Salimos a una instalación en terreno', tiempoEstimadoRegreso: '16:30',
    }, 'AAAAAAAACA2='));
  });

  it('el QR lleva su código; el operario no lo regenera', async () => {
    entrarComo('operario');
    render(<ProveedorAvisos><EstadoLocal /></ProveedorAvisos>);
    expect(await screen.findByTestId('qr')).toHaveTextContent(/\/qr\/AbCdEfGh12345678$/);
    expect(screen.queryByRole('button', { name: 'Regenerar QR' })).not.toBeInTheDocument();
  });

  it('gestión regenera el QR solo después de confirmar', async () => {
    entrarComo('administrador');
    panel.regenerarQr.mockResolvedValue({ codigo: 'Nuevo00000000000', fechaGeneracion: '2026-12-13T09:00:00' });
    confirmarGuardar.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<ProveedorAvisos><EstadoLocal /></ProveedorAvisos>);
    const boton = await screen.findByRole('button', { name: 'Regenerar QR' });
    fireEvent.click(boton);
    await waitFor(() => expect(confirmarGuardar).toHaveBeenCalledTimes(1));
    expect(panel.regenerarQr).not.toHaveBeenCalled();
    fireEvent.click(boton);
    await waitFor(() => expect(panel.regenerarQr).toHaveBeenCalledWith('AbCdEfGh12345678'));
    expect(confirmarGuardar.mock.calls[0][0].texto).toMatch(/dejará de servir/);
  });

  it('el horario del equipo dice «X está en el local atendiendo de 13:00 a 17:00»', async () => {
    expect(textoAtencion('Hugo Vera', '13:00:00', '17:00:00')).toBe('Hugo Vera está en el local atendiendo de 13:00 a 17:00');
    entrarComo('dueño');
    render(<ProveedorAvisos><EstadoLocal /></ProveedorAvisos>);
    expect((await screen.findAllByText('Hugo Vera está en el local atendiendo de 13:00 a 17:00')).length).toBeGreaterThan(0);
  });
});

describe('QR de la puerta', () => {
  it('la dirección lleva el código', () => {
    expect(urlDelQr('https://letreros.test/', 'Abc')).toBe('https://letreros.test/qr/Abc');
  });

  it('un QR regenerado dice que ya no está vigente y ofrece la portada', async () => {
    publico.qr.mockRejectedValue(Object.assign(new Error('vencido'), { estado: 404, codigo: 'qr_vencido' }));
    render(<MemoryRouter initialEntries={['/qr/Viejo00000000000']}><Routes><Route path="/qr/:codigo" element={<QrPuerta />} /></Routes></MemoryRouter>);
    expect(await screen.findByText('Este código QR ya no está vigente')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a la portada' })).toHaveAttribute('href', '/');
  });

  it('un QR vigente lleva a la portada', async () => {
    publico.qr.mockResolvedValue({ vigente: true });
    render(<MemoryRouter initialEntries={['/qr/Vigente000000000']}><Routes>
      <Route path="/qr/:codigo" element={<QrPuerta />} /><Route path="/" element={<p>Portada</p>} />
    </Routes></MemoryRouter>);
    expect(await screen.findByText('Portada')).toBeInTheDocument();
  });
});

describe('menú lateral plegable', () => {
  it('se pliega y se despliega, conserva los nombres y lo recuerda', () => {
    render(
      <MemoryRouter initialEntries={['/panel']}>
        <Routes>
          <Route path="/panel" element={<EstructuraLateral nombreMenu="Panel" subtitulo="Panel" destinoMarca="/panel" nombreUsuario="Hugo Vera" rolUsuario="Operario"
            alCerrarSesion={() => {}} menu={[{ grupo: 'Taller', entradas: [{ ruta: '/panel/pedidos', etiqueta: 'Pedidos', icono: () => null }] }]} />}>
            <Route index element={<p>Inicio</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const plegar = screen.getByRole('button', { name: 'Plegar el menú' });
    expect(plegar).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(plegar);
    expect(screen.getByRole('button', { name: 'Desplegar el menú' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('link', { name: 'Pedidos' })[0]).toHaveAttribute('title', 'Pedidos');
    expect(window.localStorage.getItem('synctime:lateral-plegado')).toBe('1');
  });
});
