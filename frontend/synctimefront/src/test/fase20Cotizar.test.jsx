import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import authService from '../api/authService';
import { ErrorApi } from '../api/cliente';
import { publico } from '../api/publico';
import { ProveedorAvisos } from '../avisos/Avisos';
import { EstructuraPublica } from '../estructuras/EstructuraPublica';
import Recuperar from '../paginas/cuenta/Recuperar';
import Registro from '../paginas/cuenta/Registro';
import { validarContactoCotizar } from '../paginas/cuenta/reglasCuenta';
import Cotizar from '../paginas/publicas/Cotizar';
import Ingreso from '../paginas/publicas/Ingreso';
import { almacenSesion } from '../sesion/sesion';

// Fase 20 (revisión de la profesora Morelia): cotizar sin cuenta, «Crear cuenta» a la vista, el ojo de la contraseña y la
// cuenta deshabilitada.
vi.mock('../api/publico', () => ({
  publico: {
    productos: vi.fn(),
    documentosLegales: vi.fn(),
    enviarSolicitud: vi.fn(),
    enviarSolicitudConAdjuntos: vi.fn(),
    estadoLocal: vi.fn(),
    atencion: vi.fn(() => Promise.resolve([])),
    categorias: vi.fn(() => Promise.resolve([])),
    aceptarCookies: vi.fn(),
    retirarCookies: vi.fn(),
  },
}));

vi.mock('../api/authService', () => ({
  COOKIE_CSRF: 'synctime_csrf',
  default: { ingresar: vi.fn(), registrarCliente: vi.fn(), recuperar: vi.fn(), restablecer: vi.fn(), salir: vi.fn().mockResolvedValue(undefined) },
}));

const DESHABILITADA = 'Su cuenta ha sido deshabilitada en Letreros Herrera (letrerosherrera.cl). Por favor, ingrese con una nueva cuenta.';
const RECIBIDA = 'Recibimos tu solicitud. Te enviamos el número a tu correo y te contactaremos por teléfono o WhatsApp para conversar tu cotización.';

function Ruta({ nombre }) {
  const { state } = useLocation();
  return <p>{nombre}{state?.correo ? `: ${state.correo}` : ''}</p>;
}

function dibujar(entrada, elemento, ruta) {
  return render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes>
          <Route path={ruta} element={elemento} />
          <Route path="/cuenta/recuperar" element={<Ruta nombre="Recuperar" />} />
        </Routes>
      </MemoryRouter>
    </ProveedorAvisos>,
  );
}

const escribir = (control, valor) => fireEvent.change(control, { target: { value: valor } });

async function llenarTodo() {
  const tipo = await screen.findByRole('combobox', { name: /Tipo de letrero/ });
  await waitFor(() => expect(within(tipo).getByRole('option', { name: 'Letras corpóreas' })).toBeInTheDocument());
  escribir(tipo, '2');
  escribir(screen.getByRole('textbox', { name: /^Ancho/ }), '120');
  escribir(screen.getByRole('textbox', { name: /^Alto/ }), '60');
  // Fase 20, fase 7: sin «Descripción general»; la cantidad empieza vacía y el detalle va en el letrero.
  escribir(screen.getByRole('textbox', { name: /^Cantidad/ }), '1');
  escribir(screen.getByRole('textbox', { name: /^Detalles/ }), 'Letras rojas para la fachada del almacén');
  escribir(screen.getByRole('textbox', { name: /^Nombre/ }), 'Ana');
  escribir(screen.getByRole('textbox', { name: /^Apellido/ }), 'Pérez');
  escribir(screen.getByRole('textbox', { name: /^Teléfono o WhatsApp/ }), '912345678');
  escribir(screen.getByRole('textbox', { name: /^Correo electrónico/ }), 'ana@correo.test');
  fireEvent.click(screen.getByRole('checkbox', { name: /Leí y acepto/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  almacenSesion.cerrar();
  publico.productos.mockResolvedValue([{ idProducto: 2, nombre: 'Letras corpóreas', anchoMinMm: 10, anchoMaxMm: 50000, altoMinMm: 10, altoMaxMm: 50000, medidasFijas: [], opciones: [] }]);
  publico.documentosLegales.mockResolvedValue([{ tipo: 'terminos', version: '1.0' }, { tipo: 'privacidad', version: '1.1' }]);
  publico.estadoLocal.mockResolvedValue({ abiertoAhora: true, motivo: 'abierto', hoy: null, semana: [] });
});

describe('/cotizar sin cuenta', () => {
  it('pide los datos de contacto, explica la diferencia con «Consultas» y no muestra ningún precio', async () => {
    const { container } = dibujar('/cotizar', <Cotizar />, '/cotizar');
    expect(await screen.findByRole('heading', { level: 1, name: 'Solicitar una cotización' })).toBeInTheDocument();
    expect(screen.getByText(/No necesitas cuenta/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Escríbenos una consulta' })).toHaveAttribute('href', '/consultas');
    expect(screen.getByRole('textbox', { name: /^Teléfono o WhatsApp/ })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\$|precio/i);
  });

  it('envía los letreros y el contacto con las versiones legales, sin la trampa, y explica cómo crear el acceso', async () => {
    publico.enviarSolicitud.mockResolvedValue({ recibida: true, mensaje: RECIBIDA });
    dibujar('/cotizar', <Cotizar />, '/cotizar');
    await llenarTodo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    await waitFor(() => expect(publico.enviarSolicitud).toHaveBeenCalledWith({
      descripcionGeneral: '',
      detalles: [{ idProducto: 2, descripcion: 'Letras rojas para la fachada del almacén', anchoMm: 1200, altoMm: 600, cantidad: 1 }],
      nombre: 'Ana', apellido: 'Pérez', telefono: '912345678', correo: 'ana@correo.test',
      aceptaTerminosYPrivacidad: true, versionTerminos: '1.0', versionPrivacidad: '1.1', sitioWeb: '',
    }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud' })).toBeInTheDocument();
    expect(screen.getByText(RECIBIDA)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Crear mi acceso' }));
    expect(await screen.findByText('Recuperar: ana@correo.test')).toBeInTheDocument();
  });

  // Revisión de la fase 2: archivos opcionales sin cuenta (hasta 3), que viajan con el envío.
  describe('archivos sin cuenta', () => {
    const archivo = (nombre, tipo, bytes = 2048) => {
      const a = new File(['x'], nombre, { type: tipo });
      Object.defineProperty(a, 'size', { value: bytes });
      return a;
    };
    const elegir = (...archivos) => fireEvent.change(screen.getByTestId('entrada-adjuntos'), { target: { files: archivos } });

    beforeEach(() => {
      URL.createObjectURL = vi.fn(() => 'blob:vista-local');
      URL.revokeObjectURL = vi.fn();
    });

    it('el campo es opcional y no envía nada hasta que se envía la solicitud', async () => {
      dibujar('/cotizar', <Cotizar />, '/cotizar');
      expect(await screen.findByText(/Opcional, hasta 3/)).toBeInTheDocument();
      expect(screen.queryByText(/crea una cuenta/)).not.toBeInTheDocument();
      elegir(archivo('logo.png', 'image/png'));
      expect(await screen.findByRole('button', { name: 'Quitar logo.png' })).toBeInTheDocument();
      expect(publico.enviarSolicitud).not.toHaveBeenCalled();
      expect(publico.enviarSolicitudConAdjuntos).not.toHaveBeenCalled();
    });

    it('con archivos, los envía junto con la solicitud y muestra el avance', async () => {
      let terminar;
      let avisar;
      publico.enviarSolicitudConAdjuntos.mockImplementation((_cuerpo, _archivos, { alProgreso }) => {
        avisar = alProgreso;
        return new Promise((resolver) => { terminar = resolver; });
      });
      dibujar('/cotizar', <Cotizar />, '/cotizar');
      await llenarTodo();
      const logo = archivo('logo.svg', 'image/svg+xml');
      const foto = archivo('fachada.jpg', 'image/jpeg');
      elegir(logo, foto);
      await screen.findByRole('button', { name: 'Quitar fachada.jpg' });
      fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

      await waitFor(() => expect(publico.enviarSolicitudConAdjuntos).toHaveBeenCalledTimes(1));
      const [cuerpo, archivos, opciones] = publico.enviarSolicitudConAdjuntos.mock.calls[0];
      expect(cuerpo).toMatchObject({ correo: 'ana@correo.test', aceptaTerminosYPrivacidad: true, versionTerminos: '1.0' });
      expect(archivos).toEqual([logo, foto]);
      // Fase 20, fase 7: cada archivo va con el número de su letrero.
      expect(opciones.letreros).toEqual([1, 1]);
      expect(publico.enviarSolicitud).not.toHaveBeenCalled();
      act(() => avisar(0.4));
      expect(await screen.findByRole('button', { name: 'Enviando… 40 %' })).toHaveAttribute('aria-disabled', 'true');
      await act(async () => terminar({ recibida: true, mensaje: RECIBIDA }));
      expect(await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud' })).toBeInTheDocument();
    });

    // Fase 20, fase 7: cada letrero tiene sus archivos; «Duplicar» copia el letrero sin sus archivos y el tope (3) es entre todos.
    it('cada letrero tiene sus archivos, con su número, y el tope de 3 es entre todos', async () => {
      publico.enviarSolicitudConAdjuntos.mockResolvedValue({ recibida: true, mensaje: RECIBIDA });
      dibujar('/cotizar', <Cotizar />, '/cotizar');
      await llenarTodo();
      fireEvent.click(screen.getByRole('button', { name: 'Duplicar el letrero 1' }));
      const segundo = await screen.findByRole('group', { name: 'Letrero 2' });
      expect(within(segundo).getByRole('textbox', { name: /^Ancho/ })).toHaveValue('120');
      expect(within(segundo).getByRole('textbox', { name: /^Detalles/ })).toHaveValue('Letras rojas para la fachada del almacén');

      const [entradaUno, entradaDos] = screen.getAllByTestId('entrada-adjuntos');
      fireEvent.change(entradaUno, { target: { files: [archivo('uno.png', 'image/png'), archivo('dos.png', 'image/png')] } });
      // Con 2 archivos en el primero, al segundo le queda 1.
      await waitFor(() => expect(within(segundo).getByText('0 de 1')).toBeInTheDocument());
      fireEvent.change(entradaDos, { target: { files: [archivo('tres.png', 'image/png'), archivo('cuatro.png', 'image/png')] } });
      expect((await screen.findByText('cuatro.png')).closest('li')).toHaveTextContent(/máximo/);
      fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

      await waitFor(() => expect(publico.enviarSolicitudConAdjuntos).toHaveBeenCalledTimes(1));
      const [cuerpo, archivos, opciones] = publico.enviarSolicitudConAdjuntos.mock.calls[0];
      expect(cuerpo.detalles).toHaveLength(2);
      expect(archivos.map((a) => a.name)).toEqual(['uno.png', 'dos.png', 'tres.png']);
      expect(opciones.letreros).toEqual([1, 1, 2]);
    });

    it('quitar un archivo lo saca del envío, y un cuarto no se acepta', async () => {
      publico.enviarSolicitudConAdjuntos.mockResolvedValue({ recibida: true, mensaje: RECIBIDA });
      dibujar('/cotizar', <Cotizar />, '/cotizar');
      await llenarTodo();
      elegir(archivo('1.png', 'image/png'), archivo('2.png', 'image/png'), archivo('3.png', 'image/png'), archivo('4.png', 'image/png'));
      expect((await screen.findByText('4.png')).closest('li')).toHaveTextContent(/máximo por solicitud/);
      fireEvent.click(await screen.findByRole('button', { name: 'Quitar 2.png' }));
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Quitar 2.png' })).not.toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

      await waitFor(() => expect(publico.enviarSolicitudConAdjuntos).toHaveBeenCalledTimes(1));
      expect(publico.enviarSolicitudConAdjuntos.mock.calls[0][1].map((a) => a.name)).toEqual(['1.png', '3.png']);
    });

    it('si el servidor rechaza un archivo, lo dice junto al campo y en el aviso, sin perder lo escrito', async () => {
      publico.enviarSolicitudConAdjuntos.mockRejectedValue(new ErrorApi({
        estado: 400, codigo: 'datos_invalidos', mensaje: 'Revisa los datos del formulario.',
        errores: { adjuntos: ['«foto.raw»: Formato no aceptado. Sube una imagen JPG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP o AVIF, o un PDF.'] },
      }));
      dibujar('/cotizar', <Cotizar />, '/cotizar');
      await llenarTodo();
      elegir(archivo('foto.raw', ''));
      await screen.findByRole('button', { name: 'Quitar foto.raw' });
      fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

      expect(await screen.findByText(/Revisa los archivos adjuntos: «foto\.raw»/)).toBeInTheDocument();
      expect(screen.getAllByText(/«foto\.raw»: Formato no aceptado/).length).toBeGreaterThanOrEqual(2);
      expect(screen.getByRole('textbox', { name: /^Correo electrónico/ })).toHaveValue('ana@correo.test');
      expect(screen.getByRole('button', { name: 'Enviar solicitud' })).not.toHaveAttribute('aria-disabled', 'true');
    });
  });

  // Fase 2: mientras se envía, el botón queda inactivo y un segundo clic no repite el envío.
  it('mientras envía, el botón queda inactivo y un segundo clic no envía de nuevo', async () => {
    let terminar;
    publico.enviarSolicitud.mockImplementation(() => new Promise((resolver) => { terminar = resolver; }));
    dibujar('/cotizar', <Cotizar />, '/cotizar');
    await llenarTodo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    const boton = await screen.findByRole('button', { name: 'Enviando…' });
    expect(boton).toHaveAttribute('aria-disabled', 'true');
    expect(boton).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(boton);
    fireEvent.submit(boton.closest('form'));
    expect(publico.enviarSolicitud).toHaveBeenCalledTimes(1);
    terminar({ recibida: true, mensaje: RECIBIDA });
    expect(await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud' })).toBeInTheDocument();
  });

  it('valida en el navegador: sin datos no llama a la API y enfoca el primer error', async () => {
    dibujar('/cotizar', <Cotizar />, '/cotizar');
    await screen.findByRole('combobox', { name: /Tipo de letrero/ });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(screen.getByRole('combobox', { name: /Tipo de letrero/ })).toHaveFocus();
    // Los datos de contacto también quedan marcados en el mismo envío.
    expect(screen.getByRole('textbox', { name: /^Nombre/ })).toHaveAttribute('aria-invalid', 'true');
    expect(publico.enviarSolicitud).not.toHaveBeenCalled();
  });

  it('el correo o el teléfono de una cuenta deshabilitada muestra el mensaje exacto sin perder lo escrito', async () => {
    publico.enviarSolicitud.mockRejectedValue(new ErrorApi({ estado: 403, codigo: 'cuenta_deshabilitada', mensaje: DESHABILITADA }));
    dibujar('/cotizar', <Cotizar />, '/cotizar');
    await llenarTodo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText(DESHABILITADA)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Detalles/ })).toHaveValue('Letras rojas para la fachada del almacén');
  });

  it('errores de la API en letreros y contacto a la vez: pinta los dos y enfoca el letrero', async () => {
    publico.enviarSolicitud.mockRejectedValue(new ErrorApi({
      estado: 400, mensaje: 'Revisa los datos.', errores: { Telefono: ['Teléfono no válido'], 'detalles[0].AnchoMm': ['Muy ancho'] },
    }));
    dibujar('/cotizar', <Cotizar />, '/cotizar');
    await llenarTodo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText('Teléfono no válido')).toBeInTheDocument();
    expect(screen.getByText('Muy ancho')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: /^Ancho/ })).toHaveFocus());
  });

  it('409 contacto directo: muestra cómo contactar al local', async () => {
    publico.enviarSolicitud.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'contacto_directo', mensaje: 'Para esta solicitud es preferible contactarse directamente con el local' }));
    dibujar('/cotizar', <Cotizar />, '/cotizar');
    await llenarTodo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText('Para esta solicitud es preferible contactarse directamente con el local')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Escribir por WhatsApp/ })).toBeInTheDocument();
  });

  it('las reglas del contacto exigen nombre, apellido, teléfono, correo y la aceptación', () => {
    expect(Object.keys(validarContactoCotizar({ nombre: '', apellido: '', telefono: '12', correo: 'x', aceptaTerminosYPrivacidad: false })).sort())
      .toEqual(['aceptaTerminosYPrivacidad', 'apellido', 'correo', 'nombre', 'telefono']);
    expect(validarContactoCotizar({ nombre: 'Ana', apellido: 'Pérez', telefono: '912345678', correo: 'ana@correo.test', aceptaTerminosYPrivacidad: true }))
      .toEqual({});
  });
});

describe('«Crear cuenta» a la vista', () => {
  it('la barra superior sin sesión tiene «Crear cuenta» a la izquierda de «Iniciar sesión», con su nombre accesible', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes><Route element={<EstructuraPublica />}><Route index element={<p>Portada</p>} /></Route></Routes>
      </MemoryRouter>,
    );
    // Bajo 360 px el CSS lo pasa al menú (la otra copia, dentro del nav): aquí se mira el de la barra.
    const copias = screen.getAllByRole('link', { name: 'Crear cuenta' });
    const crear = copias.find((a) => !a.closest('nav'));
    expect(copias.filter((a) => a.closest('nav'))).toHaveLength(1);
    const ingresar = screen.getByRole('link', { name: 'Iniciar sesión' });
    expect(crear).toHaveAttribute('href', '/cuenta/registro');
    expect(crear.compareDocumentPosition(ingresar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('/ingresar muestra «Crear cuenta» arriba, antes del formulario', () => {
    dibujar('/ingresar', <Ingreso />, '/ingresar');
    const crear = screen.getByRole('link', { name: /Crear cuenta/ });
    const correo = screen.getByLabelText(/Correo electrónico/);
    expect(crear.compareDocumentPosition(correo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('una cuenta deshabilitada recibe el mensaje exacto al ingresar', async () => {
    authService.ingresar.mockRejectedValue(new ErrorApi({ estado: 403, codigo: 'cuenta_deshabilitada', mensaje: DESHABILITADA }));
    dibujar('/ingresar', <Ingreso />, '/ingresar');
    escribir(screen.getByLabelText(/Correo electrónico/), 'ana@correo.test');
    escribir(screen.getByLabelText(/^Contraseña/), 'Clave-segura-1');
    fireEvent.click(screen.getByRole('button', { name: /^Iniciar sesión$/ }));
    expect(await screen.findByText(DESHABILITADA)).toBeInTheDocument();
  });
});

describe('/cuenta/registro con un correo que ya pidió una cotización', () => {
  it('409 activar_con_codigo ofrece crear el acceso con un código, llevando el correo', async () => {
    authService.registrarCliente.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'activar_con_codigo', mensaje: 'Ya recibimos una solicitud con este correo.' }));
    dibujar('/cuenta/registro', <Registro />, '/cuenta/registro');
    escribir(screen.getByRole('textbox', { name: /^Nombre/ }), 'Ana');
    escribir(screen.getByRole('textbox', { name: /^Apellido/ }), 'Pérez');
    escribir(screen.getByRole('textbox', { name: /^Teléfono/ }), '912345678');
    escribir(screen.getByRole('textbox', { name: /^Correo electrónico/ }), 'ana@correo.test');
    escribir(screen.getByLabelText(/^Contraseña/), 'Clave-segura-2026');
    fireEvent.click(screen.getByRole('checkbox', { name: /Leí y acepto/ }));
    await waitFor(() => expect(publico.documentosLegales).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/ }));
    fireEvent.click(await screen.findByRole('link', { name: 'Crear mi acceso con un código' }));
    expect(await screen.findByText('Recuperar: ana@correo.test')).toBeInTheDocument();
  });
});

describe('/cuenta/recuperar: el ojo de la contraseña', () => {
  it('cada contraseña nueva tiene su botón, con aria-label y aria-pressed, que la muestra y la oculta', async () => {
    authService.recuperar.mockResolvedValue({ mensaje: 'Si el correo está registrado, te enviamos un código.' });
    dibujar('/cuenta/recuperar', <Recuperar />, '/cuenta/recuperar');
    escribir(screen.getByLabelText(/Correo electrónico/), 'ana@correo.test');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }));

    const nueva = await screen.findByLabelText(/^Contraseña nueva/);
    const repetida = screen.getByLabelText(/^Repite la contraseña nueva/);
    const ojos = screen.getAllByRole('button', { name: 'Mostrar contraseña' });
    expect(ojos).toHaveLength(2);
    expect(ojos[0]).toHaveAttribute('aria-pressed', 'false');
    expect(nueva).toHaveAttribute('type', 'password');

    fireEvent.click(ojos[0]);
    expect(ojos[0]).toHaveAttribute('aria-pressed', 'true');
    expect(nueva).toHaveAttribute('type', 'text');
    expect(repetida).toHaveAttribute('type', 'password');

    fireEvent.click(ojos[0]);
    expect(nueva).toHaveAttribute('type', 'password');
  });
});
