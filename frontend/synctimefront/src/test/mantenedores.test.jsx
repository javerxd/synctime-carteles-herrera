import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorApi } from '../api/cliente';
import { categorias, materialesTaller, personal, vitrina } from '../api/mantenedores';
import { avisoExito, confirmarEliminar, confirmarGuardar, mostrarError, pedirMotivo } from '../paginas/compartidos/alertas';
import { ProveedorAvisos } from '../avisos/Avisos';
import EditorMantenedor from '../paginas/mantenedores/EditorMantenedor';
import ListaMantenedor from '../paginas/mantenedores/ListaMantenedor';
import Mantenedores from '../paginas/mantenedores/Mantenedores';
import Empleados from '../paginas/empleados/Empleados';
import {
  empleadoParaApi, erroresDeApi, requierePasswordEmpleado, FILTROS_MANTENEDOR, logoVigente, parametrosMantenedor, publicacionParaApi, puedeSerVisible, textoConflicto,
  validarCategoria, validarEmpleado, validarMaterial, validarProducto, validarPublicacion,
} from '../paginas/mantenedores/reglasMantenedores';
import { almacenSesion } from '../sesion/sesion';
import { filtrosDesde, parametrosInvalidos } from '../utilidades/filtrosUrl';

vi.mock('../api/authService', () => ({ COOKIE_CSRF: 'synctime_csrf', default: { renovar: vi.fn(), salir: vi.fn() } }));
vi.mock('../api/mantenedores', () => {
  const crud = () => ({ listar: vi.fn(), obtener: vi.fn(), crear: vi.fn(), editar: vi.fn(), cambiarActivo: vi.fn(), eliminar: vi.fn() });
  return {
    categorias: crud(), productos: crud(), materialesTaller: crud(), personal: { ...crud(), eliminar: undefined },
    vitrina: { ...crud(), cambiarVisible: vi.fn(), autorizarLogo: vi.fn(), subirImagen: vi.fn() },
    todasLasPaginas: vi.fn(() => Promise.resolve([{ idProducto: 1, nombre: 'Letrero luminoso' }])),
  };
});

// Fase 18: las confirmaciones de SweetAlert2 se simulan; por defecto, se confirma.
vi.mock('../paginas/compartidos/alertas', () => ({
  confirmarEliminar: vi.fn(), pedirMotivo: vi.fn(), confirmarGuardar: vi.fn(), avisoExito: vi.fn(), mostrarError: vi.fn(),
}));
const MOTIVO = 'Ya no se ofrece';

const escribir = (control, valor) => fireEvent.change(control, { target: { value: valor } });
const pagina = (elementos) => ({ elementos, total: elementos.length, pagina: 1, tamano: 20, totalPaginas: 1 });

function Ruta() {
  const { pathname, search } = useLocation();
  return <p data-testid="ruta">{pathname}{search}</p>;
}

function abrir(entrada) {
  return render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes>
          <Route path="/panel/mantenedores" element={<Mantenedores />}>
            <Route path=":tipo" element={<ListaMantenedor />} />
          </Route>
          <Route path="/panel/mantenedores/:tipo/nuevo" element={<EditorMantenedor />} />
          <Route path="/panel/mantenedores/:tipo/:id" element={<EditorMantenedor />} />
          <Route path="/panel/empleados" element={<Empleados />} />
          <Route path="/panel/empleados/nuevo" element={<EditorMantenedor tipo="personal" />} />
          <Route path="/panel/empleados/:id" element={<EditorMantenedor tipo="personal" />} />
        </Routes>
        <Ruta />
      </MemoryRouter>
    </ProveedorAvisos>,
  );
}

function entrarComo(rol, idEmpleado = 1) {
  act(() => almacenSesion.aplicar({ token: 'jwt', tipo: 'empleado', usuario: { idEmpleado, nombre: 'Marta', apellido: 'Fuentes', rol } }));
}

beforeEach(() => {
  vi.clearAllMocks();
  confirmarEliminar.mockResolvedValue(true);
  confirmarGuardar.mockResolvedValue(true);
  pedirMotivo.mockResolvedValue(MOTIVO);
  entrarComo('dueño');
});
afterEach(() => act(() => almacenSesion.cerrar()));

describe('reglas de los mantenedores', () => {
  it('filtros en la dirección: activos por defecto, «todos» no viaja y lo inválido se limpia', () => {
    const filtros = filtrosDesde(new URLSearchParams('q=acrilico&activo=nada&pagina=2'), FILTROS_MANTENEDOR);
    expect(filtros).toEqual({ q: 'acrilico', activo: 'true', pagina: 2 });
    expect(parametrosInvalidos(new URLSearchParams('activo=nada&x=1'), FILTROS_MANTENEDOR)).toEqual(['activo', 'x']);
    expect(parametrosMantenedor(filtros)).toEqual({ q: 'acrilico', activo: 'true', pagina: 2, tamano: 20 });
    expect(parametrosMantenedor({ q: '', activo: 'todos', pagina: 1 })).toEqual({ q: undefined, activo: undefined, pagina: 1, tamano: 20 });
  });

  it('valida categorías, tipos de letrero y materiales con los límites de la API', () => {
    expect(validarCategoria({ nombre: 'L', descripcion: '' })).toEqual({ nombre: 'El nombre debe tener al menos 2 caracteres.' });
    expect(validarCategoria({ nombre: 'Luminosos', descripcion: 'x'.repeat(301) })).toHaveProperty('descripcion');
    expect(validarProducto({ idCategoria: '', nombre: 'Caja de luz', descripcion: '', precioBaseRef: '12,5' })).toEqual({
      idCategoria: 'Elige la categoría.', precioBaseRef: 'Escribe un monto en pesos, sin decimales; por ejemplo 12.990.',
    });
    expect(validarProducto({ idCategoria: '1', nombre: 'Caja de luz', descripcion: '', precioBaseRef: '45.000' })).toEqual({});
    expect(validarMaterial({ nombre: 'Acrílico', unidadMedida: '', costoUnitarioAprox: '' })).toEqual({
      unidadMedida: 'Elige la unidad de medida.', costoUnitarioAprox: 'Escribe el costo unitario aproximado.',
    });
  });

  it('una publicación con logo sin autorización no puede quedar visible', () => {
    const base = { idProducto: '1', titulo: 'Panadería', descripcion: '', ancho: '120', alto: '60', precioReferencial: '', incluyeLogoCliente: true, visible: true };
    expect(puedeSerVisible({ incluyeLogoCliente: true, logoAutorizado: false })).toBe(false);
    expect(puedeSerVisible({ incluyeLogoCliente: false })).toBe(true);
    expect(validarPublicacion(base)).toHaveProperty('visible');
    expect(validarPublicacion(base, { logoAutorizado: true })).toEqual({});
    expect(validarPublicacion({ ...base, alto: '' }, { logoAutorizado: true })).toEqual({ alto: 'Escribe el ancho y el alto, o deja los dos en blanco.' });
    expect(publicacionParaApi({ ...base, ancho: '120,5', imagen: { idImagen: 9 } })).toMatchObject({ anchoMm: 1205, altoMm: 600, idImagen: 9, precioReferencial: null });
    // La autorización vale para la pieza que el cliente vio: otra imagen la anula.
    const registro = { incluyeLogoCliente: true, logoAutorizado: true, idImagen: 9 };
    expect(logoVigente({ incluyeLogoCliente: true, imagen: { idImagen: 9 } }, registro)).toBe(true);
    expect(logoVigente({ incluyeLogoCliente: true, imagen: { idImagen: 10 } }, registro)).toBe(false);
  });

  it('personal: RUT válido, uno de los tres roles (fase 20, sin diseñador) y, al dar el alta, contraseña inicial y la propia', () => {
    const datos = { rut: '12.345.678-5', nombre: 'Hugo', apellido: 'Vera', telefono: '9 1234 5678', email: 'Hugo@Taller.cl', rol: 'operario', password: '', passwordActual: '' };
    expect(validarEmpleado(datos)).toEqual({});
    expect(validarEmpleado({ ...datos, rut: '12.345.678-9', rol: 'jefe' })).toMatchObject({ rut: expect.any(String), rol: 'Elige el rol.' });
    expect(Object.keys(validarEmpleado(datos, { nuevo: true }))).toEqual(['password', 'passwordActual']);
    expect(empleadoParaApi({ ...datos, password: 'secreta123', passwordActual: 'mia12345' }, { nuevo: true })).toEqual({
      // Fase 20: el RUN o RUT viaja sin puntos (el campo lo formatea mientras se escribe).
      rut: '12345678-5', nombre: 'Hugo', apellido: 'Vera', telefono: '912345678', email: 'hugo@taller.cl', rol: 'operario', password: 'secreta123', passwordActual: 'mia12345',
    });
    expect(empleadoParaApi(datos)).not.toHaveProperty('password');
  });

  it('cambiar el correo o el rol de otra persona pide la contraseña de quien lo cambia', () => {
    const registro = { email: 'hugo@taller.cl', rol: 'operario' };
    const datos = { rut: '12.345.678-5', nombre: 'Hugo', apellido: 'Vera', telefono: '912345678', email: 'hugo@taller.cl', rol: 'operario', passwordActual: '' };
    expect(requierePasswordEmpleado({ ...datos, nombre: 'Hugo Andrés' }, registro)).toBe(false);
    expect(requierePasswordEmpleado({ ...datos, email: ' HUGO@taller.cl ' }, registro)).toBe(false);
    expect(requierePasswordEmpleado({ ...datos, email: 'otro@taller.cl' }, registro)).toBe(true);
    expect(requierePasswordEmpleado({ ...datos, rol: 'administrador' }, registro)).toBe(true);
    expect(validarEmpleado({ ...datos, rol: 'administrador' }, { requierePassword: true })).toEqual({
      passwordActual: 'Escribe tu contraseña para confirmar el cambio de correo o de rol.',
    });
    expect(empleadoParaApi({ ...datos, passwordActual: 'mia' }, { requierePassword: true })).toHaveProperty('passwordActual', 'mia');
    expect(empleadoParaApi({ ...datos, passwordActual: 'mia' })).not.toHaveProperty('passwordActual');
  });

  it('traduce los errores de la API', () => {
    expect(erroresDeApi({ Nombre: ['Ya existe'], 'Datos.AnchoMm': ['Muy ancho'] })).toEqual({ nombre: 'Ya existe', ancho: 'Muy ancho' });
    expect(textoConflicto(new ErrorApi({ estado: 409, codigo: 'ultimo_dueno', mensaje: 'Otra persona cambió este registro. Recarga para ver la última versión.' })))
      .toMatch(/al menos un dueño activo/);
    expect(textoConflicto(new ErrorApi({ estado: 409, codigo: 'propio', mensaje: 'No puedes desactivarte.' }))).toBe('No puedes desactivarte.');
  });
});

describe('listado de un mantenedor', () => {
  it('lee los filtros de la dirección, los envía a la API y los cambia en la dirección', async () => {
    categorias.listar.mockResolvedValue(pagina([{ idCategoria: 1, nombre: 'Luminosos', descripcion: null, activo: false }]));
    abrir('/panel/mantenedores/categorias?activo=false&q=lum');
    expect(await screen.findByRole('link', { name: 'Luminosos' })).toHaveAttribute('href', '/panel/mantenedores/categorias/1');
    expect(categorias.listar).toHaveBeenCalledWith({ q: 'lum', activo: 'false', pagina: 1, tamano: 20 }, expect.anything());
    expect(screen.getByText('Inactivo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Categorías' })).toHaveAttribute('aria-current', 'page');
    fireEvent.change(screen.getByRole('combobox', { name: 'Estado' }), { target: { value: 'todos' } });
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent('/panel/mantenedores/categorias?q=lum&activo=todos'));
    await waitFor(() => expect(categorias.listar).toHaveBeenLastCalledWith({ q: 'lum', activo: undefined, pagina: 1, tamano: 20 }, expect.anything()));
    expect(screen.queryByText(/CRUD/)).not.toBeInTheDocument();
  });

  it('en la vitrina, el interruptor de una publicación con logo sin autorización queda bloqueado y lo explica', async () => {
    vitrina.listar.mockResolvedValue(pagina([
      { idCatalogo: 3, titulo: 'Clínica Sonríe', tipoLetrero: 'Luminoso', visible: false, incluyeLogoCliente: true, logoAutorizado: false, rowVersion: 'v3' },
      { idCatalogo: 4, titulo: 'Panadería', tipoLetrero: 'Vinilo', visible: false, incluyeLogoCliente: false, logoAutorizado: false, rowVersion: 'v4' },
    ]));
    vitrina.cambiarVisible.mockResolvedValue({});
    abrir('/panel/mantenedores/vitrina');
    const bloqueado = await screen.findByRole('switch', { name: 'Mostrar «Clínica Sonríe» en la vitrina' });
    // El nombre accesible empieza con el texto visible del control (WCAG 2.5.3).
    expect(bloqueado).toHaveTextContent('Mostrar');
    expect(bloqueado).toHaveAttribute('aria-disabled', 'true');
    expect(bloqueado).toHaveAccessibleDescription(/registra su autorización/);
    fireEvent.click(bloqueado);
    expect(vitrina.cambiarVisible).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('switch', { name: 'Mostrar «Panadería» en la vitrina' }));
    await waitFor(() => expect(vitrina.cambiarVisible).toHaveBeenCalledWith(4, true, 'v4'));
  });
});

describe('fase 18: editar y eliminar desde cada fila', () => {
  it('cada fila tiene «Editar», que abre su ficha, y «Eliminar», que pide confirmar y borra con la versión vista', async () => {
    categorias.listar.mockResolvedValue(pagina([{ idCategoria: 1, nombre: 'Luminosos', activo: true, rowVersion: 'v1' }]));
    categorias.eliminar.mockResolvedValue();
    abrir('/panel/mantenedores/categorias');
    expect(await screen.findByRole('link', { name: 'Editar «Luminosos»' })).toHaveAttribute('href', '/panel/mantenedores/categorias/1');
    const eliminar = screen.getByRole('button', { name: 'Eliminar «Luminosos»' });
    confirmarEliminar.mockResolvedValueOnce(false);
    fireEvent.click(eliminar);
    await waitFor(() => expect(confirmarEliminar).toHaveBeenCalledWith('Luminosos'));
    expect(categorias.eliminar).not.toHaveBeenCalled();
    const llamadas = categorias.listar.mock.calls.length;
    fireEvent.click(eliminar);
    await waitFor(() => expect(categorias.eliminar).toHaveBeenCalledWith(1, 'v1'));
    expect(avisoExito).toHaveBeenCalledWith('«Luminosos» quedó eliminado');
    await waitFor(() => expect(categorias.listar.mock.calls.length).toBeGreaterThan(llamadas));
  });

  it('si la fila no trae la versión, la lee antes de borrar', async () => {
    materialesTaller.listar.mockResolvedValue(pagina([{ idMaterial: 2, nombre: 'Acrílico', unidadMedida: 'm²', costoUnitarioAprox: 1000, activo: true }]));
    materialesTaller.obtener.mockResolvedValue({ idMaterial: 2, nombre: 'Acrílico', rowVersion: 'm2' });
    materialesTaller.eliminar.mockResolvedValue();
    abrir('/panel/mantenedores/materiales');
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar «Acrílico»' }));
    await waitFor(() => expect(materialesTaller.eliminar).toHaveBeenCalledWith(2, 'm2'));
    expect(materialesTaller.obtener).toHaveBeenCalledWith(2);
  });

  it('algo en uso (409 en_uso) se explica con mostrarError y la fila se queda', async () => {
    materialesTaller.listar.mockResolvedValue(pagina([{ idMaterial: 2, nombre: 'Acrílico', unidadMedida: 'm²', costoUnitarioAprox: 1000, activo: true, rowVersion: 'm2' }]));
    materialesTaller.eliminar.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'en_uso', mensaje: 'Este material está en cotizaciones: desactívalo en lugar de borrarlo.' }));
    abrir('/panel/mantenedores/materiales');
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar «Acrílico»' }));
    await waitFor(() => expect(mostrarError).toHaveBeenCalledWith('No se puede eliminar', 'Este material está en cotizaciones: desactívalo en lugar de borrarlo.'));
    expect(avisoExito).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Eliminar «Acrílico»' })).toBeInTheDocument();
  });

  it('tras eliminar, el foco vuelve al título del listado; dos clics seguidos abren una sola confirmación', async () => {
    categorias.listar.mockResolvedValue(pagina([{ idCategoria: 1, nombre: 'Luminosos', activo: true, rowVersion: 'v1' }]));
    categorias.eliminar.mockResolvedValue();
    let confirmar;
    confirmarEliminar.mockImplementationOnce(() => new Promise((r) => { confirmar = r; }));
    abrir('/panel/mantenedores/categorias');
    const boton = await screen.findByRole('button', { name: 'Eliminar «Luminosos»' });
    fireEvent.click(boton);
    fireEvent.click(boton);
    expect(confirmarEliminar).toHaveBeenCalledTimes(1);
    await act(async () => confirmar(true));
    await waitFor(() => expect(categorias.eliminar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Categorías' })).toHaveFocus());
  });

  it('versión vieja (409 version_obsoleta): lo explica y recarga el listado', async () => {
    categorias.listar.mockResolvedValue(pagina([{ idCategoria: 1, nombre: 'Luminosos', activo: true, rowVersion: 'v1' }]));
    categorias.eliminar.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'version_obsoleta', mensaje: 'Otra persona cambió este registro.' }));
    abrir('/panel/mantenedores/categorias');
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar «Luminosos»' }));
    await waitFor(() => expect(mostrarError).toHaveBeenCalledWith('No se pudo eliminar', expect.stringMatching(/Otra persona lo modificó/)));
    await waitFor(() => expect(categorias.listar).toHaveBeenCalledTimes(2));
    expect(avisoExito).not.toHaveBeenCalled();
  });

  it('en Empleados cada fila tiene «Editar» pero no «Eliminar»: el personal solo se desactiva', async () => {
    personal.listar.mockResolvedValue(pagina([{ idEmpleado: 5, rut: '12.345.678-5', nombre: 'Hugo', apellido: 'Vera', email: 'hugo@taller.cl', rol: 'operario', activo: true }]));
    abrir('/panel/empleados');
    expect(await screen.findByRole('link', { name: 'Editar «Hugo Vera»' })).toHaveAttribute('href', '/panel/empleados/5');
    expect(screen.queryByRole('button', { name: /^Eliminar/ })).not.toBeInTheDocument();
  });
});

describe('ficha de un mantenedor', () => {
  it('nueva publicación: con logo, «Mostrar en la vitrina» queda bloqueado y explica cómo seguir', async () => {
    abrir('/panel/mantenedores/vitrina/nuevo');
    const mostrar = await screen.findByRole('checkbox', { name: 'Mostrar en la vitrina' });
    fireEvent.click(mostrar);
    expect(mostrar).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Incluye el logo de un cliente' }));
    expect(mostrar).not.toBeChecked();
    expect(mostrar).toBeDisabled();
    expect(mostrar).toHaveAccessibleDescription(/Guárdala oculta/);
  });

  it('versión vieja: lo escrito se queda y se puede guardar sobre la versión actual', async () => {
    categorias.obtener
      .mockResolvedValueOnce({ idCategoria: 1, nombre: 'Luminosos', descripcion: null, activo: true, rowVersion: 'v1' })
      .mockResolvedValue({ idCategoria: 1, nombre: 'Luminosos LED', descripcion: null, activo: true, rowVersion: 'v2' });
    categorias.editar
      .mockRejectedValueOnce(new ErrorApi({ estado: 409, codigo: 'version_obsoleta', mensaje: 'Otra persona la cambió.' }))
      .mockResolvedValue({});
    abrir('/panel/mantenedores/categorias/1');
    const nombre = await screen.findByRole('textbox', { name: /Nombre/ });
    escribir(nombre, 'Cajas de luz');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Otra persona modificó esta categoría mientras lo editabas')).toBeInTheDocument();
    expect(await screen.findByText('Versión actual: Luminosos LED.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Nombre/ })).toHaveValue('Cajas de luz');
    expect(categorias.editar).toHaveBeenCalledWith('1', { nombre: 'Cajas de luz', descripcion: null, idImagen: null }, 'v1');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar sobre la versión actual' }));
    await waitFor(() => expect(categorias.editar).toHaveBeenLastCalledWith('1', { nombre: 'Cajas de luz', descripcion: null, idImagen: null }, 'v2'));
  });

  it('con cambios sin guardar, los botones de estado esperan y dicen por qué; sin cambios, la ficha se actualiza', async () => {
    categorias.obtener
      .mockResolvedValueOnce({ idCategoria: 1, nombre: 'Luminosos', descripcion: null, activo: true, rowVersion: 'v1' })
      .mockResolvedValue({ idCategoria: 1, nombre: 'Luminosos', descripcion: null, activo: false, rowVersion: 'v2' });
    categorias.cambiarActivo.mockResolvedValue({});
    categorias.editar.mockResolvedValue({});
    abrir('/panel/mantenedores/categorias/1');
    const nombre = await screen.findByRole('textbox', { name: /Nombre/ });
    escribir(nombre, 'Cajas de luz');
    const desactivar = screen.getByRole('button', { name: 'Desactivar categoría' });
    expect(desactivar).toHaveAttribute('aria-disabled', 'true');
    expect(desactivar).toHaveAccessibleDescription(/Guarda o descarta tus cambios/);
    fireEvent.click(desactivar);
    expect(categorias.cambiarActivo).not.toHaveBeenCalled();
    // Vuelve a lo guardado: el botón se libera, desactiva con la versión vista y la ficha toma la versión nueva.
    escribir(nombre, 'Luminosos');
    expect(desactivar).not.toHaveAttribute('aria-disabled');
    fireEvent.click(desactivar);
    await waitFor(() => expect(categorias.cambiarActivo).toHaveBeenCalledWith('1', false, 'v1', MOTIVO));
    expect(await screen.findByRole('button', { name: 'Activar categoría' })).toBeInTheDocument();
    // Guardar después usa la versión nueva, sin desmontar el formulario.
    escribir(screen.getByRole('textbox', { name: /Nombre/ }), 'Cajas de luz');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(categorias.editar).toHaveBeenCalledWith('1', { nombre: 'Cajas de luz', descripcion: null, idImagen: null }, 'v2'));
  });

  it('mientras sube la imagen no se guarda, y se anuncia «Imagen subida» al terminar', async () => {
    vitrina.obtener.mockResolvedValue({
      idCatalogo: 3, titulo: 'Panadería', descripcion: '', idProducto: 1, visible: false, incluyeLogoCliente: false, logoAutorizado: false, rowVersion: 'v3',
    });
    let terminar;
    vitrina.subirImagen.mockImplementation(() => new Promise((resolver) => { terminar = resolver; }));
    vitrina.editar.mockResolvedValue({});
    const { container } = abrir('/panel/mantenedores/vitrina/3');
    await screen.findByRole('textbox', { name: /Título/ });
    const archivo = new File(['x'], 'foto.webp', { type: 'image/webp' });
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [archivo] } });
    const guardar = await screen.findByRole('button', { name: 'Guardar cambios' });
    await waitFor(() => expect(guardar).toHaveAttribute('aria-disabled', 'true'));
    expect(guardar).toHaveAccessibleDescription('Espera a que termine de subir la imagen.');
    expect(vitrina.subirImagen).toHaveBeenCalledWith(archivo, expect.objectContaining({ senal: expect.any(AbortSignal) }));
    fireEvent.click(guardar);
    expect(vitrina.editar).not.toHaveBeenCalled();
    await act(async () => terminar({ idImagen: 12, urlMiniatura: '/api/v1/imagenes/a.webp', urlGrande: '/api/v1/imagenes/b.webp' }));
    expect(await screen.findByText('Imagen subida')).toBeInTheDocument();
    expect(guardar).not.toHaveAttribute('aria-disabled');
    fireEvent.click(guardar);
    await waitFor(() => expect(vitrina.editar).toHaveBeenCalledWith('3', expect.objectContaining({ idImagen: 12 }), 'v3'));
  });

  it('al salir de la ficha, la subida en curso se corta', async () => {
    vitrina.obtener.mockResolvedValue({ idCatalogo: 3, titulo: 'Panadería', idProducto: 1, visible: false, incluyeLogoCliente: false, rowVersion: 'v3' });
    let senal;
    vitrina.subirImagen.mockImplementation((_, opciones) => {
      senal = opciones.senal;
      return new Promise(() => {});
    });
    const { container, unmount } = abrir('/panel/mantenedores/vitrina/3');
    await screen.findByRole('textbox', { name: /Título/ });
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'f.png', { type: 'image/png' })] } });
    await waitFor(() => expect(senal).toBeDefined());
    unmount();
    expect(senal.aborted).toBe(true);
  });

  it('cambiar el correo de otra persona pide la contraseña y la envía; una equivocada se marca en su campo', async () => {
    personal.obtener.mockResolvedValue({
      idEmpleado: 5, rut: '12.345.678-5', nombre: 'Hugo', apellido: 'Vera', telefono: '912345678', email: 'hugo@taller.cl', rol: 'operario', activo: true, rowVersion: 'e5',
    });
    personal.editar
      .mockRejectedValueOnce(new ErrorApi({ estado: 400, codigo: 'datos_invalidos', mensaje: 'La contraseña actual no es correcta.' }))
      .mockResolvedValue({});
    abrir('/panel/empleados/5');
    escribir(await screen.findByRole('textbox', { name: /^Nombre/ }), 'Hugo Andrés');
    expect(screen.queryByLabelText(/Tu contraseña, para confirmar el cambio/)).not.toBeInTheDocument();
    escribir(screen.getByRole('textbox', { name: /^Correo/ }), 'hugo.vera@taller.cl');
    const password = screen.getByLabelText(/Tu contraseña, para confirmar el cambio/);
    expect(screen.getByText(/se cerrarán las sesiones abiertas de esta persona/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Escribe tu contraseña para confirmar el cambio de correo o de rol.')).toBeInTheDocument();
    expect(personal.editar).not.toHaveBeenCalled();
    escribir(password, 'equivocada');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeInTheDocument();
    expect(password).toHaveValue('');
    escribir(password, 'mia12345');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(personal.editar).toHaveBeenLastCalledWith('5', expect.objectContaining({
      email: 'hugo.vera@taller.cl', nombre: 'Hugo Andrés', passwordActual: 'mia12345',
    }), 'e5'));
  });

  it('desactivar una categoría envía la versión vista', async () => {
    categorias.obtener.mockResolvedValue({ idCategoria: 1, nombre: 'Luminosos', activo: true, rowVersion: 'v1' });
    categorias.cambiarActivo.mockResolvedValue({});
    abrir('/panel/mantenedores/categorias/1');
    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar categoría' }));
    await waitFor(() => expect(categorias.cambiarActivo).toHaveBeenCalledWith('1', false, 'v1', MOTIVO));
    expect(pedirMotivo).toHaveBeenCalledWith('Desactivar «Luminosos»', expect.objectContaining({ boton: 'Sí, desactivar' }));
  });

  // Fase 18 (bloque C): cada pantalla confirma antes de llamar a la API y no la llama si se cancela.
  it('desactivar sin motivo (cancelado) no llama a la API; activar pide confirmar', async () => {
    categorias.obtener.mockResolvedValue({ idCategoria: 1, nombre: 'Luminosos', activo: true, rowVersion: 'v1' });
    pedirMotivo.mockResolvedValueOnce(null);
    abrir('/panel/mantenedores/categorias/1');
    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar categoría' }));
    await waitFor(() => expect(pedirMotivo).toHaveBeenCalled());
    expect(categorias.cambiarActivo).not.toHaveBeenCalled();
  });

  it('activar una categoría inactiva pide confirmar; si se cancela no se llama a la API', async () => {
    categorias.obtener.mockResolvedValue({ idCategoria: 1, nombre: 'Luminosos', activo: false, rowVersion: 'v1' });
    categorias.cambiarActivo.mockResolvedValue({});
    confirmarGuardar.mockResolvedValueOnce(false);
    abrir('/panel/mantenedores/categorias/1');
    const activar = await screen.findByRole('button', { name: 'Activar categoría' });
    fireEvent.click(activar);
    await waitFor(() => expect(confirmarGuardar).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Activar «Luminosos»?' })));
    expect(categorias.cambiarActivo).not.toHaveBeenCalled();
    fireEvent.click(activar);
    await waitFor(() => expect(categorias.cambiarActivo).toHaveBeenCalledWith('1', true, 'v1', undefined));
  });

  it('editar pide «¿Guardar los cambios?»; si se cancela no se llama a la API', async () => {
    categorias.obtener.mockResolvedValue({ idCategoria: 1, nombre: 'Luminosos', descripcion: null, activo: true, rowVersion: 'v1' });
    categorias.editar.mockResolvedValue({});
    confirmarGuardar.mockResolvedValueOnce(false);
    abrir('/panel/mantenedores/categorias/1');
    escribir(await screen.findByRole('textbox', { name: /Nombre/ }), 'Cajas de luz');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(confirmarGuardar).toHaveBeenCalledTimes(1));
    expect(categorias.editar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(categorias.editar).toHaveBeenCalledWith('1', { nombre: 'Cajas de luz', descripcion: null, idImagen: null }, 'v1'));
  });

  it('crear una categoría vuelve a la lista', async () => {
    categorias.crear.mockResolvedValue({ idCategoria: 7, nombre: 'CATEGORIA1' });
    categorias.listar.mockResolvedValue(pagina([]));
    abrir('/panel/mantenedores/categorias/nuevo');
    escribir(await screen.findByRole('textbox', { name: /Nombre/ }), 'CATEGORIA1');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/mantenedores\/categorias$/));
    expect(confirmarGuardar).not.toHaveBeenCalled();
  });

  it('eliminar: pide confirmar con el nombre, borra con la versión vista y vuelve a la lista', async () => {
    categorias.obtener.mockResolvedValue({ idCategoria: 1, nombre: 'CATEGORIA1', activo: true, rowVersion: 'v1' });
    categorias.eliminar.mockResolvedValue();
    categorias.listar.mockResolvedValue(pagina([]));
    abrir('/panel/mantenedores/categorias/1');
    const boton = await screen.findByRole('button', { name: 'Eliminar categoría' });
    expect(boton).toHaveAccessibleDescription(/no tiene tipos de letrero/);
    confirmarEliminar.mockResolvedValueOnce(false);
    fireEvent.click(boton);
    await waitFor(() => expect(confirmarEliminar).toHaveBeenCalledWith('CATEGORIA1'));
    expect(categorias.eliminar).not.toHaveBeenCalled();
    fireEvent.click(boton);
    await waitFor(() => expect(categorias.eliminar).toHaveBeenCalledWith('1', 'v1'));
    expect(avisoExito).toHaveBeenCalledWith('«CATEGORIA1» quedó eliminado');
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/mantenedores\/categorias$/));
  });

  it('eliminar algo en uso (409 en_uso) lo explica con mostrarError y no sale de la ficha', async () => {
    materialesTaller.obtener.mockResolvedValue({ idMaterial: 2, nombre: 'Acrílico', unidadMedida: 'm²', costoUnitarioAprox: 1000, activo: true, rowVersion: 'm2' });
    materialesTaller.eliminar.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'en_uso', mensaje: 'Este material está en cotizaciones: desactívalo en lugar de borrarlo.' }));
    abrir('/panel/mantenedores/materiales/2');
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar material' }));
    await waitFor(() => expect(mostrarError).toHaveBeenCalledWith('No se puede eliminar', 'Este material está en cotizaciones: desactívalo en lugar de borrarlo.'));
    expect(screen.getByTestId('ruta')).toHaveTextContent('/panel/mantenedores/materiales/2');
  });

  it('el personal no se elimina: solo se desactiva', async () => {
    personal.obtener.mockResolvedValue({ idEmpleado: 5, rut: '12.345.678-5', nombre: 'Hugo', apellido: 'Vera', telefono: '912345678', email: 'hugo@taller.cl', rol: 'operario', activo: true, rowVersion: 'e5' });
    abrir('/panel/empleados/5');
    await screen.findByRole('button', { name: 'Desactivar a esta persona' });
    expect(screen.queryByRole('button', { name: /^Eliminar/ })).not.toBeInTheDocument();
  });

  it('vitrina: sin autorización, «Mostrar en la vitrina» queda bloqueado; el 409 logo_sin_autorizacion se explica', async () => {
    const publicacion = {
      idCatalogo: 3, titulo: 'Clínica Sonríe', descripcion: '', idProducto: 1, tipoLetrero: 'Letrero luminoso', anchoMm: null, altoMm: null,
      precioReferencial: null, imagen: null, visible: false, incluyeLogoCliente: true, logoAutorizado: false, rowVersion: 'v3',
    };
    vitrina.obtener.mockResolvedValue(publicacion);
    vitrina.editar.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'logo_sin_autorizacion', mensaje: 'Una publicación con el logotipo de un cliente necesita su autorización.' }));
    abrir('/panel/mantenedores/vitrina/3');
    const zona = await screen.findByRole('region', { name: 'Autorización y visibilidad' });
    expect(within(zona).getByText('Falta la autorización del cliente')).toBeInTheDocument();
    const mostrar = within(zona).getByRole('button', { name: 'Mostrar en la vitrina' });
    expect(mostrar).toHaveAttribute('aria-disabled', 'true');
    expect(mostrar).toHaveAccessibleDescription(/registra su autorización/);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Una publicación con el logotipo de un cliente necesita su autorización.')).toBeInTheDocument();
  });

  it('vitrina: registrar la autorización la pide confirmar y la envía', async () => {
    vitrina.obtener.mockResolvedValue({
      idCatalogo: 3, titulo: 'Clínica Sonríe', idProducto: 1, visible: false, incluyeLogoCliente: true, logoAutorizado: false, rowVersion: 'v3',
    });
    vitrina.autorizarLogo.mockResolvedValue({});
    abrir('/panel/mantenedores/vitrina/3');
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar autorización del cliente' }));
    await waitFor(() => expect(vitrina.autorizarLogo).toHaveBeenCalledWith('3', true, 'v3'));
    expect(confirmarGuardar).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Registrar la autorización del cliente', boton: 'Registrar autorización' }));
  });

  const HUGO = { idEmpleado: 5, rut: '12.345.678-5', nombre: 'Hugo', apellido: 'Vera', telefono: '912345678', email: 'hugo@taller.cl', rol: 'operario', activo: true, rowVersion: 'e5' };

  it('desactivar a una persona pide confirmar: se borra su rostro y se cierran sus sesiones', async () => {
    personal.obtener.mockResolvedValue(HUGO);
    personal.cambiarActivo.mockResolvedValue({});
    abrir('/panel/empleados/5');
    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar a esta persona' }));
    await waitFor(() => expect(personal.cambiarActivo).toHaveBeenCalledWith('5', false, 'e5', MOTIVO));
    expect(pedirMotivo).toHaveBeenCalledWith('Desactivar a «Hugo Vera»', expect.objectContaining({
      texto: expect.stringContaining('Se borrará su acceso con rostro y se cerrarán sus sesiones.'),
    }));
  });

  it('si es el último dueño (409 ultimo_dueno), el diálogo lo explica', async () => {
    personal.obtener.mockResolvedValue({ ...HUGO, rol: 'dueño' });
    personal.cambiarActivo.mockRejectedValue(new ErrorApi({ estado: 409, codigo: 'ultimo_dueno', mensaje: 'Otra persona cambió este registro. Recarga para ver la última versión.' }));
    abrir('/panel/empleados/5');
    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar a esta persona' }));
    expect(await screen.findByText(/al menos un dueño activo/)).toBeInTheDocument();
  });

  it('nadie se desactiva ni se cambia el rol a sí mismo', async () => {
    entrarComo('administrador', 5);
    personal.obtener.mockResolvedValue({ ...HUGO, rol: 'administrador' });
    abrir('/panel/empleados/5');
    const boton = await screen.findByRole('button', { name: 'Desactivar a esta persona' });
    expect(boton).toHaveAttribute('aria-disabled', 'true');
    expect(boton).toHaveAccessibleDescription(/No puedes desactivarte a ti mismo/);
    fireEvent.click(boton);
    expect(pedirMotivo).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox', { name: /Rol/ })).toBeDisabled();
  });

  it('el alta lleva la contraseña inicial que escribe quien la da y su propia contraseña', async () => {
    personal.crear.mockResolvedValue({ ...HUGO, idEmpleado: 9 });
    abrir('/panel/empleados/nuevo');
    escribir(await screen.findByRole('textbox', { name: /^Nombre/ }), 'Hugo');
    escribir(screen.getByRole('textbox', { name: /^Apellido/ }), 'Vera');
    escribir(screen.getByRole('textbox', { name: /^RU[NT]/ }), '12.345.678-5');
    escribir(screen.getByRole('textbox', { name: /^Teléfono/ }), '912345678');
    escribir(screen.getByRole('textbox', { name: /^Correo/ }), 'hugo@taller.cl');
    escribir(screen.getByRole('combobox', { name: /^Rol/ }), 'operario');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Escribe la contraseña inicial.')).toBeInTheDocument();
    expect(personal.crear).not.toHaveBeenCalled();
    // Fase 18: «admin123» es común; el mensaje dice qué falta y nunca habla de «la contraseña actual».
    escribir(screen.getByLabelText(/^Contraseña inicial/), 'admin123');
    escribir(screen.getByLabelText(/^Repite la contraseña inicial/), 'admin123');
    escribir(screen.getByLabelText(/^Tu contraseña \(la de tu cuenta\)/), 'mia12345');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Esa contraseña es muy común y fácil de adivinar. Elige otra.')).toBeInTheDocument();
    expect(personal.crear).not.toHaveBeenCalled();
    escribir(screen.getByLabelText(/^Contraseña inicial/), 'inicial123');
    escribir(screen.getByLabelText(/^Repite la contraseña inicial/), 'inicial124');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeInTheDocument();
    expect(personal.crear).not.toHaveBeenCalled();
    escribir(screen.getByLabelText(/^Repite la contraseña inicial/), 'inicial123');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(personal.crear).toHaveBeenCalledWith(expect.objectContaining({ password: 'inicial123', passwordActual: 'mia12345', rol: 'operario' })));
    expect(personal.crear.mock.calls[0][0]).not.toHaveProperty('passwordRepetida');
    // Fase 18: tras crear se vuelve a la lista.
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(/^\/panel\/empleados$/));
  });
});
