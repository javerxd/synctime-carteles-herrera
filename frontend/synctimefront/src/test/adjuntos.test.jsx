import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Adjuntos, ListaAdjuntos } from '../componentes/ui';
import { ErrorApi, tiempoMaximoSubida } from '../api/cliente';
import { ACEPTA_ADJUNTOS, mensajeSubida, tipoLocal, validarArchivo } from '../componentes/ui/reglasAdjuntos';

const MB = 1024 * 1024;

function archivo(nombre, tipo, bytes = 2048) {
  const a = new File(['x'], nombre, { type: tipo });
  Object.defineProperty(a, 'size', { value: bytes });
  return a;
}

let siguienteId = 100;
const respuestaDe = (a) => ({
  idAdjunto: siguienteId++, tipo: a.type === 'application/pdf' ? 'pdf' : 'imagen', nombre: a.name, bytes: a.size,
  urlMiniatura: a.type === 'application/pdf' ? null : '/api/v1/adjuntos/1/miniatura',
});

function dibujar(props = {}) {
  const subir = props.subir ?? vi.fn((a) => Promise.resolve(respuestaDe(a)));
  const quitar = props.quitar ?? vi.fn(() => Promise.resolve());
  const alCambiar = vi.fn();
  const utilidades = render(
    <Adjuntos subir={subir} quitar={quitar} alCambiar={alCambiar} cargarMiniatura={vi.fn(() => Promise.resolve(new Blob(['x'])))}
      cargarArchivo={vi.fn()} {...props} />,
  );
  const elegir = (...archivos) => fireEvent.change(screen.getByTestId('entrada-adjuntos'), { target: { files: archivos } });
  return { ...utilidades, subir, quitar, alCambiar, elegir };
}

const lista = () => screen.queryByRole('list', { name: 'Archivos adjuntados' });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:vista-local');
  URL.revokeObjectURL = vi.fn();
});

describe('reglas de los adjuntos', () => {
  it('un nombre con punto pero sin extensión real lo decide el tipo', () => {
    const conTipo = (nombre, tipo) => Object.defineProperty(new File(['x'], nombre, { type: tipo }), 'size', { value: 2048 });
    expect(validarArchivo(conTipo('Logo v2.0 final', 'image/png'))).toBeNull();
    expect(validarArchivo(conTipo('foto.2024', 'image/jpeg'))).toBeNull();
    expect(tipoLocal(conTipo('Logo v2.0 final', 'image/png'))).toBe('imagen');
    expect(validarArchivo(conTipo('foto.2024', ''))).not.toBeNull();
    // Con extensión, manda la extensión aunque el tipo diga otra cosa.
    expect(tipoLocal(conTipo('a.svg', 'application/pdf'))).toBe('archivo');
    expect(validarArchivo(conTipo('foto.3fr', ''))).toBeNull();
  });

  it('un envío grande tiene más tiempo para subir, nunca menos de 2 minutos', () => {
    const grande = Object.defineProperty(new File(['x'], 'foto.nef'), 'size', { value: 75 * 1024 * 1024 });
    const formulario = new FormData();
    formulario.append('solicitud', '{}');
    formulario.append('archivos', grande);
    expect(tiempoMaximoSubida(new File(['x'], 'a.png'))).toBe(120_000);
    expect(tiempoMaximoSubida(formulario)).toBeGreaterThanOrEqual(300_000);
    expect(tiempoMaximoSubida(formulario)).toBeLessThan(302_000);
  });

  it('acepta JPG, PNG, GIF, BMP, WebP y PDF de hasta 10 MB', () => {
    for (const [nombre, tipo] of [['a.jpg', 'image/jpeg'], ['a.png', 'image/png'], ['a.gif', 'image/gif'], ['a.bmp', 'image/bmp'],
      ['a.webp', 'image/webp'], ['a.pdf', 'application/pdf']]) {
      expect(validarArchivo(archivo(nombre, tipo, 10 * MB))).toBeNull();
      expect(validarArchivo(archivo(nombre, tipo, 10 * MB + 1))).toMatch(/demasiado grande.*10 MB/);
    }
  });

  it('acepta TIFF, SVG, EPS, RAW y AVIF de hasta 25 MB', () => {
    for (const [nombre, tipo] of [['a.tif', 'image/tiff'], ['a.tiff', 'image/tiff'], ['logo.svg', 'image/svg+xml'], ['a.eps', 'application/postscript'],
      ['a.avif', 'image/avif'], ['foto.raw', ''], ['foto.dng', 'image/x-adobe-dng'], ['foto.CR2', 'application/octet-stream'],
      ['foto.nef', ''], ['foto.arw', 'application/octet-stream']]) {
      expect(validarArchivo(archivo(nombre, tipo, 25 * MB))).toBeNull();
      expect(validarArchivo(archivo(nombre, tipo, 25 * MB + 1))).toMatch(/demasiado grande.*25 MB/);
    }
  });

  it('rechaza lo que no es de la lista (AI, CDR, HEIC, ZIP) con un mensaje que nombra los formatos', () => {
    for (const [nombre, tipo] of [['logo.ai', 'application/postscript'], ['diseño.cdr', ''], ['foto.heic', 'image/heic'], ['a.zip', 'application/zip']]) {
      expect(validarArchivo(archivo(nombre, tipo))).toMatch(/Formato no aceptado.*JPG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP o AVIF/);
    }
  });

  it('sin tipo informado (algunos teléfonos), decide la extensión; sin extensión, el tipo', () => {
    expect(validarArchivo(archivo('foto.JPG', ''))).toBeNull();
    expect(validarArchivo(archivo('diseño.cdr', ''))).toMatch(/Formato no aceptado/);
    expect(validarArchivo(archivo('foto', 'image/png'))).toBeNull();
    expect(validarArchivo(archivo('foto', ''))).toMatch(/Formato no aceptado/);
  });

  it('el selector filtra por tipo y por extensión (los RAW suelen llegar sin tipo)', () => {
    for (const parte of ['image/gif', 'image/tiff', 'image/svg+xml', 'image/avif', '.raw', '.dng', '.cr2', '.nef', '.arw', '.eps', 'application/pdf']) {
      expect(ACEPTA_ADJUNTOS.split(',')).toContain(parte);
    }
  });

  it('decide cómo se ve mientras sube: imagen con vista previa, PDF u original solo con su nombre', () => {
    expect(tipoLocal(archivo('a.gif', 'image/gif'))).toBe('imagen');
    expect(tipoLocal(archivo('a.pdf', 'application/pdf'))).toBe('pdf');
    expect(tipoLocal(archivo('logo.svg', 'image/svg+xml'))).toBe('archivo');
    expect(tipoLocal(archivo('foto.nef', ''))).toBe('archivo');
  });
});

describe('zona de adjuntos', () => {
  it('muestra la zona, el contador y un botón para elegir que acepta solo los formatos permitidos', () => {
    dibujar();
    expect(screen.getByRole('group', { name: /Adjunta tu logo o diseño/ })).toBeInTheDocument();
    expect(screen.getByText('0 de 5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elegir archivos' })).not.toHaveAttribute('aria-disabled');
    expect(screen.getByTestId('entrada-adjuntos')).toHaveAttribute('accept', ACEPTA_ADJUNTOS);
  });

  it('rechaza en el navegador el formato y el tamaño, por archivo, sin perder el que sí sirve', async () => {
    const { subir, elegir } = dibujar();
    elegir(archivo('logo.ai', 'application/postscript'), archivo('enorme.png', 'image/png', 12 * MB), archivo('logo.png', 'image/png'));

    expect(screen.getByRole('status')).toHaveTextContent(/logo\.ai no se adjuntó: Formato no aceptado/);
    await waitFor(() => expect(subir).toHaveBeenCalledTimes(1));
    expect(subir.mock.calls[0][0].name).toBe('logo.png');
    expect(screen.getByText(/logo\.ai/).closest('li')).toHaveTextContent(/Formato no aceptado/);
    expect(screen.getByText(/enorme\.png/).closest('li')).toHaveTextContent(/demasiado grande \(12 MB\)/);
    await waitFor(() => expect(screen.getByText('1 de 5')).toBeInTheDocument());
    expect(within(lista()).getByRole('button', { name: 'Quitar logo.png' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('logo.png adjuntado. 1 de 5.');
  });

  it('el tope es 5: el sexto se rechaza y la zona queda inactiva', async () => {
    const { subir, elegir, alCambiar } = dibujar();
    elegir(...[1, 2, 3, 4, 5, 6].map((n) => archivo(`foto${n}.jpg`, 'image/jpeg')));
    await waitFor(() => expect(subir).toHaveBeenCalledTimes(5));
    expect(screen.getByText(/foto6\.jpg/).closest('li')).toHaveTextContent(/máximo por solicitud/);
    await waitFor(() => expect(alCambiar).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({ nombre: 'foto5.jpg' })]), expect.objectContaining({ subiendo: false })));
    expect(screen.getByText('5 de 5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elegir archivos' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/Llegaste al máximo de 5 archivos/)).toBeInTheDocument();
  });

  it('muestra el avance de cada subida y lo quita al terminar', async () => {
    let terminar;
    let avisar;
    const subir = vi.fn((a, { alProgreso }) => {
      avisar = alProgreso;
      return new Promise((resolver) => { terminar = () => resolver(respuestaDe(a)); });
    });
    const { elegir, alCambiar } = dibujar({ subir });
    elegir(archivo('logo.png', 'image/png'));
    await waitFor(() => expect(subir).toHaveBeenCalled());
    act(() => avisar(0.5));
    expect(screen.getByRole('progressbar', { name: 'Subiendo logo.png' })).toHaveAttribute('value', '50');
    expect(alCambiar).toHaveBeenLastCalledWith([], expect.objectContaining({ subiendo: true }));
    await act(async () => terminar());
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(alCambiar).toHaveBeenLastCalledWith([expect.objectContaining({ nombre: 'logo.png', tipo: 'imagen' })], expect.objectContaining({ subiendo: false }));
  });

  it('un error del servidor afecta solo a ese archivo', async () => {
    const subir = vi.fn((a) => (a.name === 'malo.pdf'
      ? Promise.reject(new ErrorApi({ estado: 400, mensaje: 'Formato no aceptado. Sube JPG, PNG, WebP o PDF.' }))
      : Promise.resolve(respuestaDe(a))));
    const { elegir } = dibujar({ subir });
    elegir(archivo('malo.pdf', 'application/pdf'), archivo('bueno.pdf', 'application/pdf'));
    await waitFor(() => expect(screen.getByText(/malo\.pdf/).closest('li')).toHaveTextContent(/Formato no aceptado/));
    await waitFor(() => expect(within(lista()).queryByRole('button', { name: 'Quitar malo.pdf' })).not.toBeInTheDocument());
    expect(within(lista()).getByRole('button', { name: 'Quitar bueno.pdf' })).toBeInTheDocument();
    expect(within(lista()).getByText('bueno.pdf')).toBeInTheDocument();
    expect(screen.getByText('1 de 5')).toBeInTheDocument();
  });

  it('«×» quita el borrador en la API, lo retira de la lista y devuelve el foco a «Elegir archivos»', async () => {
    const { elegir, quitar, alCambiar } = dibujar();
    elegir(archivo('logo.png', 'image/png'));
    const boton = await within(lista()).findByRole('button', { name: 'Quitar logo.png' });
    await waitFor(() => expect(alCambiar).toHaveBeenLastCalledWith([expect.objectContaining({ nombre: 'logo.png' })], expect.objectContaining({ subiendo: false })));
    const { idAdjunto } = alCambiar.mock.lastCall[0][0];
    fireEvent.click(boton);
    await waitFor(() => expect(quitar).toHaveBeenCalledWith(idAdjunto));
    await waitFor(() => expect(lista()).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Elegir archivos' })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Quitaste logo.png. 0 de 5.');
    expect(alCambiar).toHaveBeenLastCalledWith([], expect.objectContaining({ subiendo: false }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-local');
  });

  it('si la API no puede quitarlo, el archivo se queda y se explica', async () => {
    const quitar = vi.fn(() => Promise.reject(new ErrorApi({ estado: 404, mensaje: 'No encontramos lo que buscas.' })));
    const { elegir } = dibujar({ quitar });
    elegir(archivo('logo.png', 'image/png'));
    fireEvent.click(await within(lista()).findByRole('button', { name: 'Quitar logo.png' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('logo.png: No pudimos quitarlo. No encontramos lo que buscas.'));
    expect(screen.getAllByText(/No pudimos quitarlo/)[0].closest('li')).toHaveTextContent('logo.png');
    expect(within(lista()).getByRole('button', { name: 'Quitar logo.png' })).toBeInTheDocument();
  });

  it('cancelar una subida en curso no llama a la API de borrado', async () => {
    const subir = vi.fn((_, { senal }) => new Promise((_r, rechazar) => senal.addEventListener('abort', () => rechazar(new DOMException('x', 'AbortError')))));
    const { elegir, quitar } = dibujar({ subir });
    elegir(archivo('logo.png', 'image/png'));
    fireEvent.click(await within(lista()).findByRole('button', { name: 'Quitar logo.png' }));
    await waitFor(() => expect(lista()).not.toBeInTheDocument());
    expect(quitar).not.toHaveBeenCalled();
  });

  it('arrastrar y soltar también adjunta', async () => {
    const { subir, container } = dibujar();
    const zona = container.querySelector('[class*="zona"]');
    fireEvent.drop(zona, { dataTransfer: { files: [archivo('plano.pdf', 'application/pdf')] } });
    await waitFor(() => expect(subir).toHaveBeenCalledTimes(1));
    expect(await within(lista()).findByText('plano.pdf')).toBeInTheDocument();
  });

  it('los adjuntos ya guardados se muestran con su miniatura privada (descargada con la sesión)', async () => {
    const cargarMiniatura = vi.fn(() => Promise.resolve(new Blob(['x'], { type: 'image/webp' })));
    dibujar({ cargarMiniatura, iniciales: [{ idAdjunto: 5, tipo: 'imagen', nombre: 'fachada.jpg', bytes: 1000, urlMiniatura: '/api/v1/adjuntos/5/miniatura' }] });
    // Desde la 15B la descarga lleva una señal para poder cancelarla (RNFP23).
    await waitFor(() => expect(cargarMiniatura).toHaveBeenCalledWith(expect.objectContaining({ idAdjunto: 5 }), { senal: expect.any(AbortSignal) }));
    expect(screen.getByText('1 de 5')).toBeInTheDocument();
    await waitFor(() => expect(lista().querySelector('img')).toHaveAttribute('src', 'blob:vista-local'));
  });

  it('403 correo sin confirmar y 429 se explican por archivo con un texto claro', async () => {
    const subir = vi.fn((a) => Promise.reject(a.name === 'uno.png'
      ? new ErrorApi({ estado: 403, codigo: 'correo_sin_confirmar', mensaje: 'x' })
      : new ErrorApi({ estado: 429, codigo: 'demasiados_intentos', mensaje: 'x' })));
    const { elegir } = dibujar({ subir });
    elegir(archivo('uno.png', 'image/png'), archivo('dos.png', 'image/png'));
    await waitFor(() => expect(screen.getByText('uno.png', { selector: 'strong' }).closest('li')).toHaveTextContent(/Confirma tu correo para adjuntar archivos/));
    expect(screen.getByText('dos.png', { selector: 'strong' }).closest('li')).toHaveTextContent(/Subiste muchos archivos seguidos/);
  });

  it('al salir de la pantalla cancela las subidas en curso', async () => {
    let senal;
    const subir = vi.fn((_, opciones) => { senal = opciones.senal; return new Promise(() => {}); });
    const { elegir, unmount } = dibujar({ subir });
    elegir(archivo('logo.png', 'image/png'));
    await waitFor(() => expect(subir).toHaveBeenCalled());
    expect(senal.aborted).toBe(false);
    unmount();
    expect(senal.aborted).toBe(true);
  });

  it('un archivo que se está quitando no cuenta como listo y deja el formulario ocupado', async () => {
    let terminar;
    const quitar = vi.fn(() => new Promise((r) => { terminar = r; }));
    const { elegir, alCambiar } = dibujar({ quitar });
    elegir(archivo('logo.png', 'image/png'));
    fireEvent.click(await within(lista()).findByRole('button', { name: 'Quitar logo.png' }));
    await waitFor(() => expect(alCambiar).toHaveBeenLastCalledWith([], expect.objectContaining({ subiendo: true })));
    await act(async () => terminar());
    await waitFor(() => expect(alCambiar).toHaveBeenLastCalledWith([], expect.objectContaining({ subiendo: false })));
  });

  it('tras quitar, el foco va al «×» del archivo vecino', async () => {
    const { elegir } = dibujar();
    elegir(archivo('a.png', 'image/png'), archivo('b.png', 'image/png'));
    const quitarA = await within(lista()).findByRole('button', { name: 'Quitar a.png' });
    await within(lista()).findByRole('button', { name: 'Quitar b.png' });
    await waitFor(() => expect(screen.getByText('2 de 5', { exact: true })).toBeInTheDocument());
    fireEvent.click(quitarA);
    await waitFor(() => expect(within(lista()).getByRole('button', { name: 'Quitar b.png' })).toHaveFocus());
  });

  it('un anuncio igual al anterior se vuelve a anunciar', async () => {
    const { elegir } = dibujar();
    elegir(archivo('logo.ai', 'application/postscript'));
    const primero = screen.getByRole('status').textContent;
    elegir(archivo('logo.ai', 'application/postscript'));
    const segundo = screen.getByRole('status').textContent;
    expect(segundo).not.toBe(primero);
    expect(segundo).toMatch(/logo\.ai no se adjuntó/);
  });

  it('una subida que tarda demasiado se explica', () => {
    expect(mensajeSubida({ codigo: 'tiempo_agotado' })).toMatch(/tardó demasiado/);
  });
});

// Fase 20 (revisión): TIFF, SVG, EPS, RAW y AVIF nunca se muestran como imagen (un SVG puede llevar código): solo se descargan.
describe('originales', () => {
  it('mientras sube, un SVG o un RAW muestra su nombre, sin vista previa', () => {
    const { elegir } = dibujar({ subir: vi.fn(() => new Promise(() => {})) });
    elegir(archivo('logo.svg', 'image/svg+xml'), archivo('foto.nef', ''));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(within(lista()).queryByRole('img')).not.toBeInTheDocument();
    expect(within(lista()).getByText('logo.svg')).toBeInTheDocument();
    expect(within(lista()).getByText('foto.nef')).toBeInTheDocument();
  });

  it('en la lista, el original se descarga y no se abre en el visor', async () => {
    const blob = new Blob(['<svg/>'], { type: 'application/octet-stream' });
    const cargarArchivo = vi.fn(() => Promise.resolve(blob));
    const cargarMiniatura = vi.fn();
    render(
      <ListaAdjuntos cargarMiniatura={cargarMiniatura} cargarArchivo={cargarArchivo}
        adjuntos={[{ idAdjunto: 7, tipo: 'svg', nombre: 'logo.svg', bytes: 6, urlMiniatura: null }]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Descargar logo.svg' }));
    await waitFor(() => expect(cargarArchivo).toHaveBeenCalledTimes(1));
    expect(cargarMiniatura).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
