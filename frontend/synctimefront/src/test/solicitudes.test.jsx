import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import authService from '../api/authService';
import { ErrorApi } from '../api/cliente';
import { cuenta } from '../api/cuenta';
import { publico } from '../api/publico';
import { misSolicitudes, solicitudes } from '../api/solicitudes';
import { ProveedorAvisos } from '../avisos/Avisos';
import { destinoSolicitud } from '../estructuras/navegacion';
import NuevaSolicitud from '../paginas/solicitudes/NuevaSolicitud';
import BandejaSolicitudes from '../paginas/solicitudes/panel/BandejaSolicitudes';
import FichaSolicitud from '../paginas/solicitudes/panel/FichaSolicitud';
import { parametrosApi } from '../paginas/solicitudes/panel/reglasBandeja';
import {
  areaItem, detallesParaApi, erroresDesdeApi, itemVacio, validarSolicitud,
} from '../paginas/solicitudes/reglasSolicitud';
import { almacenSesion } from '../sesion/sesion';

vi.mock('../api/authService', () => ({
  COOKIE_CSRF: 'synctime_csrf',
  default: { reenviarVerificacion: vi.fn(), renovar: vi.fn(), salir: vi.fn() },
}));
vi.mock('../api/cuenta', () => ({ cuenta: { obtener: vi.fn() } }));
vi.mock('../api/publico', () => ({ publico: { productos: vi.fn(), estadoLocal: vi.fn() } }));
// Fase 18: las confirmaciones de la ficha de la solicitud son de SweetAlert2 (alertas.js); aquí se controlan sus respuestas.
const alertas = vi.hoisted(() => ({
  confirmarEliminar: vi.fn(async () => true), confirmarGuardar: vi.fn(async () => true),
  mostrarError: vi.fn(async () => {}), avisoExito: vi.fn(async () => {}),
}));
vi.mock('../paginas/compartidos/alertas', async (original) => ({ ...(await original()), ...alertas }));
vi.mock('../api/solicitudes', () => ({
  misSolicitudes: { subirAdjunto: vi.fn(), quitarAdjunto: vi.fn(), enviar: vi.fn(), borradores: vi.fn() },
  adjuntos: { miniatura: vi.fn(), archivo: vi.fn() },
  solicitudes: {
    listar: vi.fn(), obtener: vi.fn(), editar: vi.fn(), cambiarEstado: vi.fn(), eliminar: vi.fn(), subirAdjunto: vi.fn(), quitarAdjunto: vi.fn(),
  },
  clientes: {},
}));

// Fase 20: con rango de medidas (tipos de medida variable), como en el catálogo real.
const PRODUCTOS = [{ idProducto: 1, nombre: 'Letrero luminoso', anchoMinMm: 10, anchoMaxMm: 50000, altoMinMm: 10, altoMaxMm: 50000, medidasFijas: [], opciones: [] }, { idProducto: 2, nombre: 'Letras corpóreas', anchoMinMm: 10, anchoMaxMm: 50000, altoMinMm: 10, altoMaxMm: 50000, medidasFijas: [], opciones: [] }];
const MI_CUENTA = { idCliente: 9, nombre: 'Rosa', apellido: 'Pino', correo: 'rosa@correo.test', correoVerificado: true };
const COMPROBANTE = {
  idSolicitud: 123, numero: '#123', fechaChile: '2026-11-14T10:32:00', origen: 'online', estado: 'solicitado',
  cliente: { nombre: 'Rosa', apellido: 'Pino', telefono: '912345678', correo: 'rosa@correo.test' },
  detalles: [{ idProducto: 2, producto: 'Letras corpóreas', descripcion: null, anchoMm: 1200, altoMm: 600, cantidad: 2, areaM2: 1.44 }],
  areaTotalM2: 1.44, descripcionGeneral: 'Letras para la fachada del local', rowVersion: 'AAAAAAAAB9E=',
  adjuntos: [{ idAdjunto: 7, tipo: 'pdf', nombre: 'logo.pdf', bytes: 2048, urlMiniatura: null }],
};

/** Muestra la ruta a la que se llegó (para seguir redirecciones). */
function Ruta() {
  const { pathname, search } = useLocation();
  return <p data-testid="ruta">{pathname}{search}</p>;
}

function dibujar(entrada, ruta, elemento) {
  return render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes>
          <Route path={ruta} element={<>{elemento}<Ruta /></>} />
          <Route path="*" element={<Ruta />} />
        </Routes>
      </MemoryRouter>
    </ProveedorAvisos>,
  );
}

const escribir = (control, valor) => fireEvent.change(control, { target: { value: valor } });

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:prueba');
  URL.revokeObjectURL = vi.fn();
  publico.productos.mockResolvedValue(PRODUCTOS);
  publico.estadoLocal.mockResolvedValue({
    abiertoAhora: true, motivo: 'abierto', hoy: { abierto: true, horaInicio: '09:00:00', horaFin: '18:30:00' }, cartel: { mensajeEstado: 'Atendiendo' },
  });
  cuenta.obtener.mockResolvedValue(MI_CUENTA);
  misSolicitudes.borradores.mockResolvedValue([]);
  sessionStorage.clear();
  adjuntosMiniatura();
});

function adjuntosMiniatura() {
  return import('../api/solicitudes').then(({ adjuntos }) => adjuntos.miniatura.mockResolvedValue(new Blob(['x'])));
}

describe('reglas de la solicitud', () => {
  it('calcula el área en m² con las medidas en cm y la cantidad', () => {
    expect(areaItem({ ancho: '120', alto: '60', cantidad: '2' })).toBe(1.44);
    expect(areaItem({ ancho: '120,5', alto: '100', cantidad: '1' })).toBe(1.21);
    expect(areaItem({ ancho: '', alto: '60', cantidad: '1' })).toBeNull();
  });

  it('convierte los centímetros a milímetros y deja sin medidas si faltan las dos', () => {
    expect(detallesParaApi([{ ...itemVacio(3), ancho: '120,5', alto: '60', cantidad: '2', descripcion: ' Rojo ' }]))
      .toEqual([{ idProducto: 3, descripcion: 'Rojo', anchoMm: 1205, altoMm: 600, cantidad: 2 }]);
    expect(detallesParaApi([{ ...itemVacio(3), cantidad: '1' }])[0]).toMatchObject({ anchoMm: null, altoMm: null, descripcion: null });
  });

  it('exige el tipo, ambas medidas o ninguna y la cantidad de 1 a 999; la descripción general es opcional', () => {
    const errores = validarSolicitud({ items: [{ ...itemVacio(), ancho: '100', cantidad: '0' }], descripcionGeneral: '' });
    expect(Object.keys(errores).sort()).toEqual(['detalles.0.alto', 'detalles.0.cantidad', 'detalles.0.idProducto']);
    // Fase 20, fase 7: la cantidad empieza vacía y es obligatoria.
    expect(itemVacio().cantidad).toBe('');
    expect(validarSolicitud({ items: [{ ...itemVacio(1) }], descripcionGeneral: '' })).toHaveProperty(['detalles.0.cantidad']);
    expect(validarSolicitud({ items: [{ ...itemVacio(1), ancho: '6000', alto: '10', cantidad: '1' }], descripcionGeneral: 'Un letrero grande' }))
      .toEqual({ 'detalles.0.ancho': expect.stringMatching(/entre 0,1 y 5\.000/) });
  });

  it('traduce los errores por campo de la API a los nombres del formulario', () => {
    expect(erroresDesdeApi({ 'detalles[1].AnchoMm': ['Muy ancho'], DescripcionGeneral: ['Muy corta'], adjuntos: ['Ya no existe'] }))
      .toEqual({ 'detalles.1.ancho': 'Muy ancho', descripcionGeneral: 'Muy corta', adjuntos: 'Ya no existe' });
  });

  // Fase 20: «Solicitar cotización» lleva a /cotizar, que no exige sesión.
  it('«Cotizar uno similar» lleva el tipo de letrero y la referencia; el personal va al registro presencial', () => {
    expect(destinoSolicitud({ trabajo: { idProducto: 4, titulo: 'Letrero para panadería' } }))
      .toBe('/cotizar?producto=4&referencia=Letrero+para+panader%C3%ADa');
    expect(destinoSolicitud()).toBe('/cotizar');
    expect(destinoSolicitud({ esPersonal: true })).toBe('/panel/solicitudes/nueva');
  });
});

describe('formulario de solicitud del cliente', () => {
  const abrir = (entrada = '/cuenta/solicitud') => dibujar(entrada, '/cuenta/solicitud', <NuevaSolicitud />);

  async function llenarMinimo() {
    const tipo = await screen.findByRole('combobox', { name: /Tipo de letrero/ });
    await waitFor(() => expect(within(tipo).getByRole('option', { name: 'Letras corpóreas' })).toBeInTheDocument());
    escribir(tipo, '2');
    escribir(screen.getByRole('textbox', { name: /^Ancho/ }), '120');
    escribir(screen.getByRole('textbox', { name: /^Alto/ }), '60');
    escribir(screen.getByRole('textbox', { name: /^Cantidad/ }), '2');
    // Fase 20, fase 7: sin «Descripción general»; el detalle va en cada letrero.
    escribir(screen.getByRole('textbox', { name: /^Detalles/ }), 'Letras para la fachada del local');
  }

  it('precarga el tipo de letrero de «Cotizar uno similar» y la referencia', async () => {
    abrir('/cuenta/solicitud?producto=2&referencia=Letras%20doradas');
    const tipo = await screen.findByRole('combobox', { name: /Tipo de letrero/ });
    await waitFor(() => expect(tipo).toHaveValue('2'));
    expect(screen.getByText('Letras doradas', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Detalles/ })).toHaveValue('Me interesa un trabajo similar a «Letras doradas». ');
  });

  it('agrega y quita letreros, con el área estimada en vivo', async () => {
    abrir();
    await llenarMinimo();
    expect(screen.getByText('1,44 m²', { selector: '[class*="area"] strong' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar otro letrero' }));
    const segundo = screen.getByRole('group', { name: 'Letrero 2' });
    await waitFor(() => expect(within(segundo).getByRole('combobox', { name: /Tipo de letrero/ })).toHaveFocus());
    // Fase 20: ancho y alto aparecen al elegir un tipo de medida variable.
    expect(within(segundo).queryByRole('textbox', { name: /^Ancho/ })).toBeNull();
    escribir(within(segundo).getByRole('combobox', { name: /Tipo de letrero/ }), '1');
    escribir(within(segundo).getByRole('textbox', { name: /^Ancho/ }), '100');
    escribir(within(segundo).getByRole('textbox', { name: /^Alto/ }), '100');
    escribir(within(segundo).getByRole('textbox', { name: /^Cantidad/ }), '1');
    expect(screen.getByText(/Área total estimada/)).toHaveTextContent('2,44 m²');
    fireEvent.click(within(segundo).getByRole('button', { name: 'Quitar el letrero 2' }));
    expect(screen.queryByRole('group', { name: 'Letrero 2' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar otro letrero' })).toHaveFocus();
  });

  it('al enviar con errores enfoca el primero y no llama a la API', async () => {
    abrir();
    await screen.findByRole('combobox', { name: /Tipo de letrero/ });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    const tipo = screen.getByRole('combobox', { name: /Tipo de letrero/ });
    expect(tipo).toHaveFocus();
    expect(tipo).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('textbox', { name: /^Cantidad/ })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('textbox', { name: /^Descripción/ })).not.toBeInTheDocument();
    expect(misSolicitudes.enviar).not.toHaveBeenCalled();
  });

  it('envía los letreros en mm con los ids de los adjuntos y muestra el comprobante', async () => {
    misSolicitudes.subirAdjunto.mockImplementation((archivo) => Promise.resolve({ idAdjunto: 7, tipo: 'pdf', nombre: archivo.name, bytes: 2048, urlMiniatura: null }));
    misSolicitudes.enviar.mockResolvedValue(COMPROBANTE);
    abrir();
    await llenarMinimo();
    fireEvent.change(screen.getByTestId('entrada-adjuntos'), { target: { files: [new File(['%PDF-'], 'logo.pdf', { type: 'application/pdf' })] } });
    await screen.findByRole('button', { name: 'Quitar logo.pdf' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Quitar logo.pdf' }).closest('li').querySelector('progress')).toBeNull());
    // El aviso al formulario («ya no queda nada subiendo») llega en un efecto: se deja terminar antes de enviar.
    await act(async () => { await new Promise((resolver) => { setTimeout(resolver, 0); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(screen.queryByText(/Espera a que terminen/)).not.toBeInTheDocument();
    await waitFor(() => expect(misSolicitudes.enviar).toHaveBeenCalledWith({
      descripcionGeneral: '',
      detalles: [{ idProducto: 2, descripcion: 'Letras para la fachada del local', anchoMm: 1200, altoMm: 600, cantidad: 2, adjuntos: [7] }],
      adjuntos: [],
    }, { clave: expect.stringMatching(/^[0-9a-f-]{36}$/) }), { timeout: 3000 });
    const titulo = await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud #123' });
    await waitFor(() => expect(titulo).toHaveFocus());
    expect(screen.getByText('14-11-2026 10:32')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Letras corpóreas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descargar logo.pdf' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mis solicitudes' })).toHaveAttribute('href', '/cuenta/solicitudes');
  });

  // Fase 20, fase 7 (revisión de usuarios).
  it('parte con «Diseño del cliente», duplica un letrero y envía cada archivo con su letrero', async () => {
    publico.productos.mockResolvedValue([{
      ...PRODUCTOS[1], opciones: [{ grupo: 'Diseño', valor: 'Del cliente' }, { grupo: 'Diseño', valor: 'Desarrollado por la oficina' }],
    }]);
    let siguiente = 40;
    misSolicitudes.subirAdjunto.mockImplementation((archivo) => Promise.resolve({ idAdjunto: siguiente++, tipo: 'imagen', nombre: archivo.name, bytes: 10, urlMiniatura: null }));
    misSolicitudes.enviar.mockResolvedValue(COMPROBANTE);
    abrir();
    await llenarMinimo();
    const diseno = screen.getByRole('combobox', { name: /^Diseño/ });
    await waitFor(() => expect(diseno).toHaveValue('Del cliente'));
    expect(within(diseno).getByRole('option', { name: 'Diseño del cliente' })).toBeInTheDocument();
    expect(within(diseno).getByRole('option', { name: 'Desarrollado por nosotros' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Duplicar el letrero 1' }));
    const segundo = await screen.findByRole('group', { name: 'Letrero 2' });
    expect(within(segundo).getByRole('textbox', { name: /^Ancho/ })).toHaveValue('120');
    expect(within(segundo).getByRole('textbox', { name: /^Cantidad/ })).toHaveValue('2');
    const [entradaUno, entradaDos] = screen.getAllByTestId('entrada-adjuntos');
    fireEvent.change(entradaUno, { target: { files: [new File(['x'], 'logo.png', { type: 'image/png' })] } });
    fireEvent.change(entradaDos, { target: { files: [new File(['x'], 'fachada.jpg', { type: 'image/jpeg' })] } });
    await screen.findByRole('button', { name: 'Quitar fachada.jpg' });
    await act(async () => { await new Promise((resolver) => { setTimeout(resolver, 0); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    await waitFor(() => expect(misSolicitudes.enviar).toHaveBeenCalledTimes(1));
    const [cuerpo] = misSolicitudes.enviar.mock.calls[0];
    expect(cuerpo.adjuntos).toEqual([]);
    expect(cuerpo.detalles.map((d) => [d.opciones, d.adjuntos])).toEqual([[{ Diseño: 'Del cliente' }, [40]], [{ Diseño: 'Del cliente' }, [41]]]);
  });

  it('al pasar las 5 solicitudes del día muestra el aviso con el contacto directo, sin perder lo escrito', async () => {
    const mensaje = 'Ya enviaste 5 solicitudes hoy, el máximo por día. Mañana puedes enviar otra, o escríbenos por WhatsApp si es urgente.';
    misSolicitudes.enviar.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'tope_diario', mensaje }));
    abrir();
    await llenarMinimo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText(/Ya enviaste 5 solicitudes hoy/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Escribir por WhatsApp/ })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Detalles/ })).toHaveValue('Letras para la fachada del local');
  });

  it('tras enviar, «Enviar otra parecida» vuelve al formulario con los mismos letreros', async () => {
    misSolicitudes.enviar.mockResolvedValue(COMPROBANTE);
    abrir();
    await llenarMinimo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar otra parecida' }));
    expect(await screen.findByRole('combobox', { name: /Tipo de letrero/ })).toHaveValue('2');
    expect(screen.getByRole('textbox', { name: /^Ancho/ })).toHaveValue('120');
    expect(screen.getByRole('textbox', { name: /^Detalles/ })).toHaveValue('Letras para la fachada del local');
    expect(screen.getByRole('button', { name: 'Enviar solicitud' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('no deja enviar mientras un archivo sigue subiendo', async () => {
    misSolicitudes.subirAdjunto.mockImplementation(() => new Promise(() => {}));
    abrir();
    await llenarMinimo();
    fireEvent.change(screen.getByTestId('entrada-adjuntos'), { target: { files: [new File(['x'], 'foto.jpg', { type: 'image/jpeg' })] } });
    await screen.findByRole('progressbar', { name: 'Subiendo foto.jpg' });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText('Espera a que terminen de subir tus archivos y vuelve a enviar.')).toBeInTheDocument();
    expect(misSolicitudes.enviar).not.toHaveBeenCalled();
  });

  // Fase 20 (revisión de la profesora Morelia): el correo sin confirmar ya no impide solicitar.
  it('con el correo sin confirmar muestra el formulario y envía', async () => {
    cuenta.obtener.mockResolvedValue({ ...MI_CUENTA, correoVerificado: false });
    misSolicitudes.enviar.mockResolvedValue(COMPROBANTE);
    abrir();
    await llenarMinimo();
    expect(screen.queryByText('Confirma tu correo para enviar solicitudes')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud #123' })).toBeInTheDocument();
  });

  it('409 contacto directo: muestra el horario, el estado del local, WhatsApp y teléfono sin perder lo escrito', async () => {
    const mensaje = 'Para esta solicitud es preferible contactarse directamente con el local.';
    misSolicitudes.enviar.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'contacto_directo', mensaje }));
    abrir();
    await llenarMinimo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText('Para esta solicitud es preferible contactarse directamente con el local')).toBeInTheDocument();
    expect(screen.getByText(/Escríbenos por WhatsApp o llámanos/)).toBeInTheDocument();
    expect(await screen.findByText('Hoy: 9:00 a 18:30 (hora de Chile)')).toBeInTheDocument();
    expect(screen.getByText('Abierto / Disponible')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Escribir por WhatsApp/ })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\//));
    expect(screen.getByRole('link', { name: /^Llamar al/ })).toHaveAttribute('href', expect.stringMatching(/^tel:\+56/));
    expect(screen.getByRole('textbox', { name: /^Detalles/ })).toHaveValue('Letras para la fachada del local');
  });

  it('503 ocupado (ya reintentado): explica que vuelva en unos segundos sin perder lo escrito', async () => {
    misSolicitudes.enviar.mockRejectedValue(new ErrorApi({
      estado: 503, codigo: 'servicio_ocupado', mensaje: 'Estamos recibiendo muchas solicitudes; vuelve a intentarlo en unos segundos.',
    }));
    abrir();
    await llenarMinimo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText('Estamos recibiendo muchas solicitudes; vuelve a intentarlo en unos segundos.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Detalles/ })).toHaveValue('Letras para la fachada del local');
    expect(screen.getByRole('button', { name: 'Enviar solicitud' })).toBeInTheDocument();
  });

  it('400 con errores por campo los pone junto a su campo', async () => {
    misSolicitudes.enviar.mockRejectedValue(new ErrorApi({ estado: 400, mensaje: 'Revisa', errores: { 'detalles[0].anchoMm': ['El ancho va de 1 a 50.000 mm.'] } }));
    abrir();
    await llenarMinimo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    const ancho = screen.getByRole('textbox', { name: /^Ancho/ });
    await waitFor(() => expect(ancho).toHaveAttribute('aria-invalid', 'true'));
    expect(ancho).toHaveAccessibleDescription('El ancho va de 1 a 50.000 mm.');
    await waitFor(() => expect(ancho).toHaveFocus());
  });
});

describe('bandeja de solicitudes', () => {
  const PAGINA = {
    elementos: [{
      idSolicitud: 123, numero: '#123', fechaChile: '2026-11-14T10:32:00', estado: 'solicitado', origen: 'online',
      cliente: { nombre: 'Rosa', apellido: 'Pino', telefono: '912345678' }, cantidadItems: 2, cantidadAdjuntos: 1, registradaPor: null,
    }],
    total: 1, pagina: 1, tamano: 20, totalPaginas: 1,
  };

  beforeEach(() => solicitudes.listar.mockResolvedValue(PAGINA));

  it('los filtros se convierten en parámetros de la API; un rango de fechas al revés no se envía', () => {
    expect(parametrosApi({ estado: 'rechazado', origen: '', desde: '2026-11-01', hasta: '2026-11-30', q: ' 9123 ', orden: 'fecha_asc', pagina: 2 }))
      .toEqual({ estado: 'rechazado', origen: undefined, desde: '2026-11-01', hasta: '2026-11-30', q: '9123', orden: 'fecha_asc', pagina: 2, tamano: 20 });
    expect(parametrosApi({ estado: '', origen: '', desde: '2026-11-30', hasta: '2026-11-01', q: '', orden: 'fecha_desc', pagina: 1 }))
      .toMatchObject({ desde: undefined, hasta: undefined });
  });

  it('pide la primera página y cada filtro vuelve a pedir desde la página 1', async () => {
    dibujar('/panel/solicitudes?pagina=3', '/panel/solicitudes', <BandejaSolicitudes />);
    await waitFor(() => expect(solicitudes.listar).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 3, orden: 'fecha_desc', tamano: 20 })));
    expect(await screen.findByRole('link', { name: 'Solicitud #123' })).toHaveAttribute('href', '/panel/solicitudes/123');

    escribir(screen.getByRole('combobox', { name: 'Estado' }), 'rechazado');
    await waitFor(() => expect(solicitudes.listar).toHaveBeenLastCalledWith(expect.objectContaining({ estado: 'rechazado', pagina: 1 })));
    escribir(screen.getByRole('combobox', { name: 'Origen' }), 'presencial');
    escribir(screen.getByLabelText('Desde'), '2026-11-01');
    escribir(screen.getByLabelText('Hasta'), '2026-11-30');
    escribir(screen.getByRole('combobox', { name: 'Orden' }), 'fecha_asc');
    await waitFor(() => expect(solicitudes.listar).toHaveBeenLastCalledWith({
      estado: 'rechazado', origen: 'presencial', desde: '2026-11-01', hasta: '2026-11-30', q: undefined, orden: 'fecha_asc', pagina: 1, tamano: 20,
    }));
    expect(screen.getByTestId('ruta')).toHaveTextContent('/panel/solicitudes?estado=rechazado&origen=presencial&desde=2026-11-01&hasta=2026-11-30&orden=fecha_asc');
  });

  it('un parámetro inválido en la dirección se ignora y se limpia, sin mostrar error', async () => {
    dibujar('/panel/solicitudes?estado=borrado&origen=presencial&orden=azar&desde=ayer&pagina=x', '/panel/solicitudes', <BandejaSolicitudes />);
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/solicitudes\?origen=presencial$/));
    expect(solicitudes.listar).toHaveBeenCalledWith({
      estado: undefined, origen: 'presencial', desde: undefined, hasta: undefined, q: undefined, orden: 'fecha_desc', pagina: 1, tamano: 20,
    });
    expect(screen.getByRole('combobox', { name: 'Estado' })).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si la API rechaza un filtro con 400, se quita de la dirección y se vuelve a pedir', async () => {
    solicitudes.listar
      .mockRejectedValueOnce(new ErrorApi({ estado: 400, codigo: 'datos_invalidos', mensaje: 'x', errores: { origen: ['Origen no válido.'] } }));
    dibujar('/panel/solicitudes?origen=online', '/panel/solicitudes', <BandejaSolicitudes />);
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/solicitudes$/));
    expect(await screen.findByRole('link', { name: 'Solicitud #123' })).toBeInTheDocument();
    expect(screen.queryByText('No pudimos cargar las solicitudes')).not.toBeInTheDocument();
  });

  it('la búsqueda se aplica al dejar de escribir y «Limpiar filtros» vuelve a todo', async () => {
    dibujar('/panel/solicitudes?estado=solicitado', '/panel/solicitudes', <BandejaSolicitudes />);
    await screen.findByRole('link', { name: 'Solicitud #123' });
    escribir(screen.getByRole('searchbox', { name: 'Buscar' }), '912345678');
    await waitFor(() => expect(solicitudes.listar).toHaveBeenLastCalledWith(expect.objectContaining({ q: '912345678', estado: 'solicitado' })), { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await waitFor(() => expect(solicitudes.listar).toHaveBeenLastCalledWith({
      estado: undefined, origen: undefined, desde: undefined, hasta: undefined, q: undefined, orden: 'fecha_desc', pagina: 1, tamano: 20,
    }));
  });
});

describe('fase 19 B: acciones y color de cada solicitud', () => {
  const fila = (id, estado) => ({ idSolicitud: id, numero: `#${id}`, fechaChile: '2026-11-14T10:32:00', estado, origen: 'online',
    cliente: { nombre: 'Rosa', apellido: 'Pino', telefono: '912345678' }, cantidadItems: 1, cantidadAdjuntos: 0, registradaPor: null });

  it('cada fila tiene «Ver detalles»; la aceptada se pinta verde y la rechazada roja', async () => {
    solicitudes.listar.mockResolvedValue({ elementos: [fila(1, 'aceptado'), fila(2, 'rechazado'), fila(3, 'solicitado')], total: 3, pagina: 1, tamano: 20, totalPaginas: 1 });
    dibujar('/panel/solicitudes', '/panel/solicitudes', <BandejaSolicitudes />);
    const ver = await screen.findByRole('link', { name: 'Ver detalles de la solicitud #1' });
    expect(ver).toHaveAttribute('href', '/panel/solicitudes/1');
    expect(screen.getByRole('columnheader', { name: 'Acciones' })).toBeInTheDocument();
    expect(ver.closest('tr')).toHaveAttribute('data-tono', 'exito');
    expect(screen.getByRole('link', { name: 'Ver detalles de la solicitud #2' }).closest('tr')).toHaveAttribute('data-tono', 'peligro');
    expect(screen.getByRole('link', { name: 'Ver detalles de la solicitud #3' }).closest('tr')).not.toHaveAttribute('data-tono');
  });

  it('el orden dice «Más recientes» y «Más antiguas»', async () => {
    solicitudes.listar.mockResolvedValue({ elementos: [], total: 0, pagina: 1, tamano: 20, totalPaginas: 0 });
    dibujar('/panel/solicitudes', '/panel/solicitudes', <BandejaSolicitudes />);
    const orden = screen.getByRole('combobox', { name: 'Orden' });
    expect(within(orden).getAllByRole('option').map((o) => o.textContent)).toEqual(['Más recientes', 'Más antiguas']);
  });
});

describe('ficha de la solicitud', () => {
  const FICHA = {
    ...COMPROBANTE,
    adjuntos: [{ idAdjunto: 8, tipo: 'imagen', nombre: 'fachada.jpg', bytes: 4096, urlMiniatura: '/api/v1/adjuntos/8/miniatura' }],
    historial: [
      { estadoAnterior: null, estadoNuevo: 'solicitado', motivo: null, fechaChile: '2026-11-14T10:32:00', actor: 'cliente', por: 'Rosa Pino' },
      { estadoAnterior: 'solicitado', estadoNuevo: 'solicitado', motivo: 'Se quitó el adjunto boceto.png', fechaChile: '2026-11-14T11:00:00', actor: 'personal', por: 'Hugo Vera' },
    ],
    registradaPor: null,
  };

  function entrarComo(rol) {
    act(() => almacenSesion.aplicar({ token: 'jwt', tipo: 'empleado', usuario: { idEmpleado: 1, nombre: 'Marta', apellido: 'Fuentes', rol } }));
  }

  const abrir = () => dibujar('/panel/solicitudes/123', '/panel/solicitudes/:id', <FichaSolicitud />);

  beforeEach(() => {
    solicitudes.obtener.mockResolvedValue(FICHA);
  });
  afterEach(() => act(() => almacenSesion.cerrar()));

  // Fase 20 (decisión A): enviada sin cuenta con el teléfono de otro cliente y otro correo.
  it('una solicitud enviada sin cuenta muestra lo que se escribió y avisa si no coincide con la ficha', async () => {
    solicitudes.obtener.mockResolvedValue({
      ...FICHA,
      solicitante: { nombre: 'Ana Pérez', correo: 'ana@correo.test', telefono: '912345678', correoDistinto: true, telefonoDistinto: false },
    });
    entrarComo('operario');
    abrir();
    expect(await screen.findByRole('heading', { level: 3, name: 'Enviada sin cuenta' })).toBeInTheDocument();
    expect(screen.getByText('Datos distintos')).toBeInTheDocument();
    expect(screen.getByText(/El correo que escribió no coincide con la ficha del cliente/)).toBeInTheDocument();
    expect(screen.getByText('ana@correo.test')).toBeInTheDocument();
  });

  it('muestra el comprobante, los adjuntos que se abren en grande, el historial y quién la registró', async () => {
    entrarComo('operario');
    abrir();
    expect(await screen.findByRole('heading', { level: 1, name: 'Solicitud #123' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '9 1234 5678' })).toHaveAttribute('href', 'tel:912345678');
    expect(screen.getByRole('button', { name: 'Ver fachada.jpg en grande' })).toBeInTheDocument();
    expect(screen.getByText(/Creada como/)).toHaveTextContent('Creada como Solicitada');
    expect(screen.getByText('El cliente, en línea')).toBeInTheDocument();
    // Quitar un adjunto queda como evento, no como cambio de estado.
    expect(screen.getByText('Se quitó el adjunto boceto.png')).toBeInTheDocument();
    expect(screen.queryByText(/Solicitada → /)).not.toBeInTheDocument();
    expect(screen.queryByText(/Motivo: Se quitó/)).not.toBeInTheDocument();
    // RFU11: todo el personal edita, rechaza y elimina (borrado lógico).
    expect(screen.getByRole('button', { name: 'Editar solicitud' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rechazar con motivo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar solicitud' })).toBeInTheDocument();
  });

  it('rechazar exige un motivo de al menos 10 caracteres y lo envía', async () => {
    entrarComo('dueño');
    solicitudes.cambiarEstado.mockResolvedValue({});
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Rechazar con motivo' }));
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar la solicitud #123' });
    const motivo = within(dialogo).getByRole('textbox', { name: /Motivo del rechazo/ });
    escribir(motivo, 'Corto');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(motivo).toHaveAttribute('aria-invalid', 'true');
    expect(motivo).toHaveFocus();
    expect(solicitudes.cambiarEstado).not.toHaveBeenCalled();

    escribir(motivo, 'No fabricamos letreros de ese tamaño');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    await waitFor(() => expect(solicitudes.cambiarEstado).toHaveBeenCalledWith(
      '123', { estado: 'rechazado', motivo: 'No fabricamos letreros de ese tamaño' }, 'AAAAAAAAB9E=',
    ));
    await waitFor(() => expect(solicitudes.obtener).toHaveBeenCalledTimes(2));
  });

  it('un 409 version_obsoleta al rechazar recarga la ficha y ofrece ver la versión actual', async () => {
    entrarComo('operario');
    solicitudes.cambiarEstado.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'version_obsoleta', mensaje: 'Otra persona modificó esta solicitud mientras la veías.' }));
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Rechazar con motivo' }));
    const dialogo = screen.getByRole('dialog');
    escribir(within(dialogo).getByRole('textbox', { name: /Motivo/ }), 'El cliente desistió del trabajo');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(await within(dialogo).findByText('Otra persona modificó esta solicitud')).toBeInTheDocument();
    // La ficha ya se recargó detrás del diálogo.
    await waitFor(() => expect(solicitudes.obtener).toHaveBeenCalledTimes(2));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ver versión actual' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Al reabrirlo, el diálogo empieza sin el error anterior.
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar con motivo' }));
    expect(within(screen.getByRole('dialog')).queryByText('Otra persona modificó esta solicitud')).not.toBeInTheDocument();
  });

  it('al llegar los datos, el foco va al título de la ficha', async () => {
    entrarComo('operario');
    abrir();
    const titulo = await screen.findByRole('heading', { level: 1, name: 'Solicitud #123' });
    await waitFor(() => expect(titulo).toHaveFocus());
  });

  it('el comprobante muestra dos letreros iguales como filas distintas', async () => {
    entrarComo('operario');
    const igual = { idProducto: 2, producto: 'Letras corpóreas', descripcion: null, anchoMm: 100, altoMm: 100, cantidad: 1, areaM2: 0.01 };
    solicitudes.obtener.mockResolvedValue({ ...FICHA, detalles: [igual, igual] });
    abrir();
    await screen.findByRole('heading', { level: 1, name: 'Solicitud #123' });
    expect(screen.getAllByRole('rowheader', { name: 'Letras corpóreas' })).toHaveLength(2);
  });

  it('eliminar pide la confirmación de SweetAlert2 y envía la versión vista', async () => {
    entrarComo('operario');
    solicitudes.eliminar.mockResolvedValue();
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar solicitud' }));
    await waitFor(() => expect(alertas.confirmarEliminar).toHaveBeenCalledWith('Solicitud #123'));
    await waitFor(() => expect(solicitudes.eliminar).toHaveBeenCalledWith('123', 'AAAAAAAAB9E='));
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/solicitudes$/));
    expect(alertas.avisoExito).toHaveBeenCalledWith('Solicitud #123 eliminada');
  });

  it('volver a «Solicitada» pide la confirmación y, si se cancela, no cambia nada (fase 18)', async () => {
    entrarComo('administrador');
    solicitudes.obtener.mockResolvedValue({ ...FICHA, estado: 'cotizado' });
    solicitudes.cambiarEstado.mockResolvedValue({});
    alertas.confirmarGuardar.mockResolvedValueOnce(false);
    abrir();
    const boton = await screen.findByRole('button', { name: 'Volver a «Solicitada»' });
    fireEvent.click(boton);
    await waitFor(() => expect(alertas.confirmarGuardar).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Volver la solicitud #123 a «Solicitada»?' })));
    expect(solicitudes.cambiarEstado).not.toHaveBeenCalled();
    fireEvent.click(boton);
    await waitFor(() => expect(solicitudes.cambiarEstado).toHaveBeenCalledWith('123', { estado: 'solicitado' }, 'AAAAAAAAB9E='));
    expect(alertas.avisoExito).toHaveBeenCalledWith('La solicitud volvió a «Solicitada»');
  });

  it('si se cancela la confirmación, no elimina (fase 18)', async () => {
    entrarComo('operario');
    alertas.confirmarEliminar.mockResolvedValueOnce(false);
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar solicitud' }));
    await waitFor(() => expect(alertas.confirmarEliminar).toHaveBeenCalled());
    expect(solicitudes.eliminar).not.toHaveBeenCalled();
  });

  it('un 409 al eliminar se explica con SweetAlert2 y recarga la ficha (fase 18)', async () => {
    entrarComo('operario');
    solicitudes.eliminar.mockRejectedValueOnce(new ErrorApi({ estado: 409, codigo: 'version_obsoleta', mensaje: 'Otra persona modificó esta solicitud.' }));
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar solicitud' }));
    await waitFor(() => expect(alertas.mostrarError).toHaveBeenCalledWith('No pudimos eliminar la solicitud', 'Otra persona modificó esta solicitud.'));
    await waitFor(() => expect(solicitudes.obtener).toHaveBeenCalledTimes(2));
  });

  it('un 409 al rechazar se explica dentro del diálogo', async () => {
    entrarComo('administrador');
    solicitudes.cambiarEstado.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'transicion_invalida', mensaje: 'La solicitud ya fue aceptada y no se puede rechazar.' }));
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Rechazar con motivo' }));
    const dialogo = screen.getByRole('dialog');
    escribir(within(dialogo).getByRole('textbox', { name: /Motivo/ }), 'El cliente desistió del trabajo');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(await within(dialogo).findByText('La solicitud ya fue aceptada y no se puede rechazar.')).toBeInTheDocument();
  });

  it('editar envía la versión vista (If-Match) y un 409 avisa que otra persona la modificó, sin perder lo escrito', async () => {
    entrarComo('operario');
    publico.productos.mockResolvedValue(PRODUCTOS);
    solicitudes.editar.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'version_obsoleta', mensaje: 'Otra persona modificó esta solicitud mientras la veías. Recarga para ver la última versión.' }));
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar solicitud' }));
    const descripcion = await screen.findByRole('textbox', { name: /^Descripción/ });
    await waitFor(() => expect(screen.getByRole('combobox', { name: /Tipo de letrero/ })).toHaveValue('2'));
    expect(screen.getByRole('textbox', { name: /^Ancho/ })).toHaveValue('120');
    escribir(descripcion, 'Letras doradas para la fachada');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(solicitudes.editar).toHaveBeenCalledWith(123, {
      descripcionGeneral: 'Letras doradas para la fachada',
      detalles: [{ idProducto: 2, descripcion: null, anchoMm: 1200, altoMm: 600, cantidad: 2 }],
    }, 'AAAAAAAAB9E='));
    expect(await screen.findByText('Otra persona modificó esta solicitud')).toBeInTheDocument();
    expect(descripcion).toHaveValue('Letras doradas para la fachada');
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la versión actual' }));
    await waitFor(() => expect(solicitudes.obtener).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument();
  });

describe('revisión ECC del formulario y la bandeja', () => {
  const abrir = (entrada = '/cuenta/solicitud') => dibujar(entrada, '/cuenta/solicitud', <NuevaSolicitud />);

  beforeEach(() => act(() => almacenSesion.aplicar({ token: 'jwt', tipo: 'cliente', usuario: { idCliente: 9, nombre: 'Rosa', apellido: 'Pino' } })));
  afterEach(() => act(() => almacenSesion.cerrar()));

  async function tipoListo() {
    const tipo = await screen.findByRole('combobox', { name: /Tipo de letrero/ });
    await waitFor(() => expect(within(tipo).getByRole('option', { name: 'Letras corpóreas' })).toBeInTheDocument());
    return tipo;
  }

  it('muestra los borradores que el cliente subió antes y los envía con la solicitud', async () => {
    misSolicitudes.borradores.mockResolvedValue([{ idAdjunto: 31, tipo: 'pdf', nombre: 'logo-antes.pdf', bytes: 900, urlMiniatura: null }]);
    misSolicitudes.enviar.mockResolvedValue(COMPROBANTE);
    abrir();
    expect(await screen.findByRole('button', { name: 'Quitar logo-antes.pdf' })).toBeInTheDocument();
    expect(screen.getByText(/Recuperamos el archivo que subiste antes/)).toBeInTheDocument();
    escribir(await tipoListo(), '2');
    escribir(screen.getByRole('textbox', { name: /^Cantidad/ }), '1');
    escribir(screen.getByRole('textbox', { name: /^Detalles/ }), 'Letras para la fachada del local');
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    await waitFor(() => expect(misSolicitudes.enviar).toHaveBeenCalledWith(expect.objectContaining({ detalles: [expect.objectContaining({ adjuntos: [31] })] }), { clave: expect.stringMatching(/^[0-9a-f-]{36}$/) }));
  });

  it('409 tope_adjuntos se explica junto al archivo', async () => {
    misSolicitudes.subirAdjunto.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'tope_adjuntos', mensaje: 'x' }));
    abrir();
    await tipoListo();
    fireEvent.change(screen.getByTestId('entrada-adjuntos'), { target: { files: [new File(['x'], 'sexto.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getByText('sexto.png', { selector: 'strong' }).closest('li'))
      .toHaveTextContent(/contando los que subiste antes y no enviaste/));
  });

  it('guarda lo escrito en la pestaña, lo recupera al volver y lo borra al enviar', async () => {
    const { unmount } = abrir();
    escribir(await tipoListo(), '2');
    escribir(screen.getByRole('textbox', { name: /^Ancho/ }), '90');
    escribir(screen.getByRole('textbox', { name: /^Cantidad/ }), '1');
    escribir(screen.getByRole('textbox', { name: /^Detalles/ }), 'Un letrero con mi logo');
    unmount();

    misSolicitudes.enviar.mockResolvedValue(COMPROBANTE);
    abrir();
    expect(await screen.findByText('Recuperamos lo que habías escrito en esta pestaña.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Detalles/ })).toHaveValue('Un letrero con mi logo');
    expect(screen.getByRole('textbox', { name: /^Ancho/ })).toHaveValue('90');
    escribir(screen.getByRole('textbox', { name: /^Alto/ }), '40');
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud #123' });
    expect(sessionStorage.getItem('synctime_solicitud_9')).toBeNull();
  });

  it('un doble clic en «Enviar solicitud» envía una sola vez', async () => {
    let terminar;
    misSolicitudes.enviar.mockImplementation(() => new Promise((r) => { terminar = () => r(COMPROBANTE); }));
    abrir();
    escribir(await tipoListo(), '2');
    escribir(screen.getByRole('textbox', { name: /^Cantidad/ }), '1');
    escribir(screen.getByRole('textbox', { name: /^Detalles/ }), 'Letras para la fachada del local');
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    const boton = screen.getByRole('button', { name: 'Enviar solicitud' });
    fireEvent.click(boton);
    fireEvent.click(boton);
    await waitFor(() => expect(misSolicitudes.enviar).toHaveBeenCalledTimes(1));
    await act(async () => terminar());
    expect(misSolicitudes.enviar).toHaveBeenCalledTimes(1);
  });

  it('un letrero recién agregado no muestra errores hasta tocarlo, y quitar uno se anuncia', async () => {
    abrir();
    await tipoListo();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(screen.getByRole('combobox', { name: /Tipo de letrero/ })).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar otro letrero' }));
    const segundo = screen.getByRole('group', { name: 'Letrero 2' });
    expect(within(segundo).getByRole('combobox', { name: /Tipo de letrero/ })).not.toHaveAttribute('aria-invalid');
    fireEvent.blur(within(segundo).getByRole('combobox', { name: /Tipo de letrero/ }));
    expect(within(segundo).getByRole('combobox', { name: /Tipo de letrero/ })).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(within(segundo).getByRole('button', { name: 'Quitar el letrero 2' }));
    expect(screen.getByText('Quitaste el letrero 2. Quedan 1.')).toBeInTheDocument();
  });
});

describe('bandeja: búsqueda y páginas', () => {
  beforeEach(() => solicitudes.listar.mockResolvedValue({ elementos: [], total: 3, pagina: 1, tamano: 20, totalPaginas: 1 }));

  it('una página fuera de rango lleva a la última', async () => {
    dibujar('/panel/solicitudes?pagina=9', '/panel/solicitudes', <BandejaSolicitudes />);
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/solicitudes$/));
    await waitFor(() => expect(solicitudes.listar).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 1 })));
  });

  it('el campo de búsqueda sigue a la dirección al navegar, sin volver a aplicar lo anterior', async () => {
    const { Link } = await import('react-router-dom');
    render(
      <ProveedorAvisos>
        <MemoryRouter initialEntries={['/panel/solicitudes?q=rosa']}>
          <Routes>
            <Route path="/panel/solicitudes" element={<><Link to="/panel/solicitudes">Menú: Solicitudes</Link><BandejaSolicitudes /><Ruta /></>} />
          </Routes>
        </MemoryRouter>
      </ProveedorAvisos>,
    );
    const buscar = screen.getByRole('searchbox', { name: 'Buscar' });
    expect(buscar).toHaveValue('rosa');
    fireEvent.click(screen.getByRole('link', { name: 'Menú: Solicitudes' }));
    await waitFor(() => expect(buscar).toHaveValue(''));
    await new Promise((r) => { setTimeout(r, 450); });
    expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/solicitudes$/);
  });
});
});
