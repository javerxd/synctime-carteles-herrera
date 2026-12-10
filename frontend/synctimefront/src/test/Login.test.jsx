import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Ingreso from '../paginas/publicas/Ingreso';
import { almacenSesion } from '../sesion/sesion';
import { destinoTrasIngresar } from '../sesion/rutas';
import authService from '../api/authService';
import { ErrorApi } from '../api/cliente';
import { ProveedorAvisos } from '../avisos/Avisos';

vi.mock('../api/authService', () => ({
  default: {
    ingresar: vi.fn(),
  },
}));

const EMPLEADO = { token: 'token-empleado', tipo: 'empleado', usuario: { id: 1, email: 'admin@letrerosherrera.cl', nombre: 'Admin Dueño', rol: 'dueno' } };
const CLIENTE = { token: 'token-cliente', tipo: 'cliente', usuario: { id: 7, email: 'cliente@correo.cl', nombre: 'Cliente Web' } };

function renderLogin(entrada = '/ingresar') {
  return render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes>
          <Route path="/ingresar" element={<Ingreso />} />
          <Route path="/panel/*" element={<h1>Panel del taller</h1>} />
          <Route path="/cuenta/*" element={<h1>Mi cuenta</h1>} />
        </Routes>
      </MemoryRouter>
    </ProveedorAvisos>
  );
}

function escribir(correo, password) {
  fireEvent.change(screen.getByLabelText(/correo electrónico/i), { target: { value: correo } });
  fireEvent.change(screen.getByLabelText(/^contraseña/i), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: /^ingresar$/i }));
}

describe('Ingreso único para clientes y personal (fase 18, I)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    almacenSesion.cerrar();
  });

  it('muestra un solo formulario con correo, contraseña, rostro y la creación de cuenta de cliente', () => {
    renderLogin();

    expect(screen.getByRole('heading', { level: 1, name: 'Ingresar' })).toBeInTheDocument();
    expect(screen.getByLabelText(/correo electrónico/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^contraseña/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^ingresar$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /entrar con rostro/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /crear cuenta/i })).toHaveAttribute('href', '/cuenta/registro');
    expect(screen.getByText(/las cuentas del personal las crea la administración/i)).toBeInTheDocument();
  });

  it('valida en el navegador antes de llamar a la API', async () => {
    renderLogin();

    fireEvent.click(screen.getByRole('button', { name: /^ingresar$/i }));

    await waitFor(() => {
      expect(screen.getByText(/el correo es obligatorio/i)).toBeInTheDocument();
      expect(screen.getByText(/la contraseña es obligatoria/i)).toBeInTheDocument();
    });
    expect(authService.ingresar).not.toHaveBeenCalled();
  });

  it('el personal entra al panel y el token queda solo en memoria', async () => {
    authService.ingresar.mockResolvedValueOnce(EMPLEADO);
    renderLogin();

    escribir('admin@letrerosherrera.cl', 'Password123!');

    expect(await screen.findByRole('heading', { name: 'Panel del taller' })).toBeInTheDocument();
    expect(authService.ingresar).toHaveBeenCalledWith('admin@letrerosherrera.cl', 'Password123!', undefined);
    expect(almacenSesion.obtenerToken()).toBe('token-empleado');
    expect(almacenSesion.obtener().usuario).toMatchObject({ tipo: 'empleado', email: 'admin@letrerosherrera.cl' });
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('token-empleado');
    expect(JSON.stringify({ ...localStorage })).not.toContain('token-empleado');
  });

  it('el cliente entra a Mi cuenta con el mismo formulario', async () => {
    authService.ingresar.mockResolvedValueOnce(CLIENTE);
    renderLogin();

    escribir('cliente@correo.cl', 'otra-clave-1');

    expect(await screen.findByRole('heading', { name: 'Mi cuenta' })).toBeInTheDocument();
    expect(almacenSesion.obtener().usuario).toMatchObject({ tipo: 'cliente' });
  });

  it('si el correo tiene las dos cuentas, pregunta con cuál entrar y repite con la elegida', async () => {
    authService.ingresar
      .mockRejectedValueOnce(new ErrorApi({ estado: 409, codigo: 'elegir_cuenta', mensaje: 'Elige con cuál quieres entrar.' }))
      .mockResolvedValueOnce(CLIENTE);
    renderLogin();

    escribir('doble@correo.cl', 'clave-doble-1');

    const grupo = await screen.findByRole('group', { name: /este correo tiene dos cuentas/i });
    expect(grupo).toHaveFocus();
    expect(screen.queryByText(/correo o contraseña incorrectos/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Entrar como cliente' }));

    expect(await screen.findByRole('heading', { name: 'Mi cuenta' })).toBeInTheDocument();
    expect(authService.ingresar).toHaveBeenLastCalledWith('doble@correo.cl', 'clave-doble-1', 'cliente');
  });

  it('un 401 muestra el mismo mensaje exista o no el correo', async () => {
    authService.ingresar.mockRejectedValueOnce({ estado: 401, message: 'Credenciales inválidas.' });
    renderLogin();

    escribir('test@invalid.cl', 'wrongpass');

    expect(await screen.findByText(/correo o contraseña incorrectos/i)).toBeInTheDocument();
  });
});

describe('destinoTrasIngresar', () => {
  it('vuelve a lo que pidió la guarda si es del lado de esa cuenta', () => {
    expect(destinoTrasIngresar({ desde: { pathname: '/panel/pedidos' } }, 'empleado')).toBe('/panel/pedidos');
    expect(destinoTrasIngresar({ desde: { pathname: '/cuenta/solicitudes' } }, 'cliente')).toBe('/cuenta/solicitudes');
  });

  it('no manda al cliente al panel ni al personal a Mi cuenta', () => {
    expect(destinoTrasIngresar({ desde: { pathname: '/panel/pedidos' } }, 'cliente')).toBe('/cuenta');
    expect(destinoTrasIngresar({ desde: { pathname: '/cuenta' } }, 'empleado')).toBe('/panel');
    expect(destinoTrasIngresar({ desde: { pathname: '/panelfalso' } }, 'empleado')).toBe('/panel');
  });

  it('tras una salida (otra persona) o con una ruta externa, parte en el inicio', () => {
    expect(destinoTrasIngresar({ motivo: 'salida', desde: { pathname: '/panel/pedidos' } }, 'empleado')).toBe('/panel');
    expect(destinoTrasIngresar({ desde: { pathname: '//malicioso.test' } }, 'cliente')).toBe('/cuenta');
    expect(destinoTrasIngresar(null, 'cliente')).toBe('/cuenta');
  });
});
