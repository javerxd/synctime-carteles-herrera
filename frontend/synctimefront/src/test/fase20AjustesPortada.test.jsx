import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { publico } from '../api/publico';
import { limpiarNumero } from '../componentes/ui/reglasNumero';
import { TALLER } from '../configuracion/taller';
import { PiePublico } from '../estructuras/PiePublico';
import { textoDescuento } from '../paginas/cotizaciones/reglasCotizacion';
import { BotonesMapa } from '../paginas/publicas/BotonesMapa';
import { ResenasGoogle } from '../paginas/publicas/ResenasGoogle';
import { EditorItems } from '../paginas/solicitudes/EditorItems';
import { itemVacio } from '../paginas/solicitudes/reglasSolicitud';

// Fase 20 (ajustes pedidos tras la Fase 10): botones de mapas con su logo y color, reseñas que abren la pestaña
// «Reseñas» de Google, medidas de a lo más 4 cifras, tipos de letrero por categoría, descuento en «%» y Facebook.
vi.mock('../api/publico', () => ({ publico: { resenas: vi.fn() } }));

const fuente = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');

describe('botones de mapas en «Dónde encontrarnos»', () => {
  it('el principal es «Abrir con Google Maps»; abajo solo Waze y Apple Maps, cada uno con su logo', () => {
    render(<BotonesMapa />);
    const google = screen.getByRole('link', { name: /Abrir con Google Maps/ });
    expect(google).toHaveAttribute('href', TALLER.mapa);
    expect(google.querySelector('img')).toHaveAttribute('src', '/imagenes/icono-google-maps.webp');
    const waze = screen.getByRole('link', { name: /^Waze/ });
    expect(waze).toHaveAttribute('href', 'https://ul.waze.com/ul?place=ChIJpbdudPjda5YRnLkbHzzAG0Q&ll=-37.46380360%2C-72.34838640&navigate=yes');
    expect(waze.querySelector('img')).toHaveAttribute('src', '/imagenes/icono-waze.webp');
    const apple = screen.getByRole('link', { name: /^Apple Maps/ });
    expect(apple).toHaveAttribute('href', 'https://maps.apple/p/kJpzAP7z0hXW5N');
    expect(apple.querySelector('img')).toHaveAttribute('src', '/imagenes/icono-apple-maps.webp');
    expect(screen.getAllByRole('link')).toHaveLength(3);
    expect(screen.queryByRole('link', { name: /Cómo llegar/ })).toBeNull();
  });

  it('los colores pedidos, con letras blancas', () => {
    const css = fuente('../paginas/publicas/BotonesMapa.module.css');
    expect(css).toMatch(/\.google\s*\{[^}]*background:\s*#0f9d58/i);
    expect(css).toMatch(/\.waze\s*\{[^}]*background:\s*#33ccff/i);
    expect(css).toMatch(/\.apple\s*\{[^}]*background:\s*#1d1d1f/i);
    expect(css).toMatch(/color:\s*#fff/i);
    expect(fuente('../paginas/publicas/Portada.jsx')).toContain('<BotonesMapa />');
  });
});

describe('reseñas de Google', () => {
  it('sin «Dejar reseña»; «Ver todas en Google» abre la pestaña «Reseñas» del perfil', async () => {
    publico.resenas.mockResolvedValue({ notaPromedio: 4.8, totalResenas: 3, resenas: [] });
    render(<ResenasGoogle />);
    const ver = await screen.findByRole('link', { name: /Ver todas en Google/ });
    expect(ver).toHaveAttribute('href', TALLER.resenasGoogle);
    expect(TALLER.resenasGoogle).toMatch(/^https:\/\/www\.google\.com\/maps\/place\/LETREROS\+HERRERA\/.*!9m1!1b1/);
    expect(screen.queryByRole('link', { name: /Dejar reseña/ })).toBeNull();
  });
});

describe('ancho y alto de a lo más 4 cifras', () => {
  it('la parte entera se corta en 4 cifras; los decimales siguen igual', () => {
    expect(limpiarNumero('12345', { decimales: 1, enteros: 4 })).toBe('1234');
    expect(limpiarNumero('98765,4', { decimales: 1, enteros: 4 })).toBe('9876,4');
    expect(limpiarNumero('120,5', { decimales: 1, enteros: 4 })).toBe('120,5');
    expect(limpiarNumero('12345', { decimales: 1 })).toBe('12345');
  });
});

const CAT_LUM = { idCategoria: 1, nombre: 'Luminosos' };
const CAT_SEN = { idCategoria: 2, nombre: 'Señalética' };
const PRODUCTOS = [
  { idProducto: 10, nombre: 'Letras corpóreas', categoria: CAT_LUM, anchoMinMm: 10, anchoMaxMm: 20000, altoMinMm: 10, altoMaxMm: 20000, medidasFijas: [], opciones: [] },
  { idProducto: 11, nombre: 'Señalizaciones', categoria: CAT_SEN, medidasFijas: [], opciones: [] },
  { idProducto: 12, nombre: 'Caja de luz', categoria: CAT_LUM, anchoMinMm: 10, anchoMaxMm: 20000, altoMinMm: 10, altoMaxMm: 20000, medidasFijas: [], opciones: [] },
];

function Editor() {
  const [items, setItems] = useState([itemVacio()]);
  return (
    <EditorItems items={items} productos={PRODUCTOS} errores={{}} alTocar={() => {}} alAgregar={() => {}} alQuitar={() => {}}
      alCambiar={(i, campo, valor) => setItems((lista) => lista.map((it, k) => (k === i ? { ...it, [campo]: valor } : it)))} />
  );
}

describe('tipo de letrero por categoría', () => {
  it('«Categoría» filtra los tipos; con «Todas» van agrupados por categoría', () => {
    render(<Editor />);
    const tipo = screen.getByLabelText(/Tipo de letrero/);
    expect(within(tipo).getByRole('group', { name: 'Luminosos' })).toBeInTheDocument();
    expect(within(tipo).getByRole('group', { name: 'Señalética' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: '2' } });
    const nombres = within(screen.getByLabelText(/Tipo de letrero/)).getAllByRole('option').map((o) => o.textContent);
    expect(nombres).toEqual(['Elige uno', 'Señalizaciones']);
  });

  it('ancho y alto aceptan a lo más 4 cifras enteras', () => {
    render(<Editor />);
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '10' } });
    const ancho = screen.getByLabelText('Ancho (cm)');
    fireEvent.change(ancho, { target: { value: '123456' } });
    expect(ancho).toHaveValue('1234');
    expect(fuente('../paginas/mantenedores/CamposVitrina.jsx').match(/enteros=\{4\}/g)).toHaveLength(2);
  });
});

describe('descuento de la cotización', () => {
  it('en porcentaje se muestra en «%»; en monto, en pesos', () => {
    expect(textoDescuento({ descuento: 12375, descuentoPorcentaje: 12.5 })).toBe('−12,5 %');
    expect(textoDescuento({ descuento: 10000, descuentoPorcentaje: null })).toMatch(/^−\$\s?10\.000$/);
    expect(fuente('../paginas/cotizaciones/VistaCotizacion.jsx')).toContain('textoDescuento(cotizacion)');
  });
});

describe('Facebook del taller', () => {
  it('está en la configuración y en el pie, con su logo', () => {
    expect(TALLER.facebook).toBe('https://www.facebook.com/letreros.herrera.58');
    render(<MemoryRouter><PiePublico /></MemoryRouter>);
    const enlace = screen.getByRole('link', { name: /Facebook/ });
    expect(enlace).toHaveAttribute('href', TALLER.facebook);
    expect(enlace).toHaveAttribute('target', '_blank');
    expect(enlace.querySelector('img')).toHaveAttribute('src', '/imagenes/icono-facebook.webp');
  });

  it('también en los demás apartados de contacto', () => {
    for (const ruta of ['../paginas/publicas/Portada.jsx', '../paginas/publicas/Consultas.jsx', '../paginas/solicitudes/ContactoDirecto.jsx']) {
      expect(fuente(ruta)).toContain('<EnlaceFacebook');
    }
  });
});

describe('/consultas en dos columnas', () => {
  it('a la izquierda el formulario y el contacto directo; a la derecha los 3 pasos, a todo el alto', () => {
    const jsx = fuente('../paginas/publicas/Consultas.jsx');
    expect(jsx.indexOf('<FormularioContacto />')).toBeLessThan(jsx.indexOf('<PasosConsulta />'));
    expect(jsx.indexOf('className={estilos.directo}')).toBeLessThan(jsx.indexOf('<PasosConsulta />'));
    const css = fuente('../paginas/publicas/Consultas.module.css');
    expect(css).toMatch(/\.columnas\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/max-width:\s*var\(--ancho-contenido\)/);
  });
});
