import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { estadoCartel } from '../paginas/publicas/cartel/estadoCartel';
import { rutaInterna } from '../sesion/rutas';

// Fase 12C: las reglas puras del portal público (cartel, mapa e ingreso; la búsqueda de la vitrina salió en la fase 20).
const leer = (ruta) => readFileSync(resolve(process.cwd(), ruta), 'utf8');

describe('cartel del local', () => {
  it('dice solo «Abierto» o «Cerrado»', () => {
    expect(estadoCartel({ abiertoAhora: true })).toEqual({ abierto: true, etiqueta: 'Abierto' });
    expect(estadoCartel({ abiertoAhora: false })).toEqual({ abierto: false, etiqueta: 'Cerrado' });
  });

  it('el estado manual manda: dentro del horario pero ausente es cerrado, y fuera de horario también', () => {
    expect(estadoCartel({ abiertoAhora: false, dentroDeHorario: true, motivo: 'ausente' }).abierto).toBe(false);
    expect(estadoCartel({ abiertoAhora: false, motivo: 'fuera_de_horario' }).abierto).toBe(false);
    expect(estadoCartel({ abiertoAhora: false, motivo: 'cerrado_hoy' }).abierto).toBe(false);
    expect(estadoCartel({ abiertoAhora: true, motivo: 'abierto' }).abierto).toBe(true);
  });

  it('mientras no hay datos no afirma nada', () => {
    expect(estadoCartel(undefined)).toBeNull();
  });
});

describe('política de referencia de la página', () => {
  it('no apaga el Referer: los mapas de Google lo necesitan', () => {
    const html = leer('index.html');
    expect(html).not.toMatch(/name="referrer"\s+content="no-referrer"/);
    expect(html).toMatch(/name="referrer"\s+content="strict-origin-when-cross-origin"/);
  });
});

describe('retorno tras el selector de ingreso', () => {
  it('las pantallas de ingreso nunca son un destino de retorno', () => {
    expect(rutaInterna('/ingresar', '/cuenta')).toBe('/cuenta');
    expect(rutaInterna('/ingresar/cliente', '/cuenta')).toBe('/cuenta');
    expect(rutaInterna('/personal/ingresar', '/panel')).toBe('/panel');
    expect(rutaInterna('/cuenta/solicitud?producto=2', '/cuenta')).toBe('/cuenta/solicitud?producto=2');
  });
});

describe('color y animación de los botones', () => {
  const css = leer('src/estilos/tokens.css');
  const tokens = Object.fromEntries([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, n, v]) => [n, v.trim()]));

  it('el naranja #C2410C es el acento y el foco', () => {
    expect(tokens['--primitivo-naranja-700'].toLowerCase()).toBe('#c2410c');
    expect(tokens['--color-acento']).toBe('var(--primitivo-naranja-700)');
    expect(tokens['--color-foco']).toBe('var(--primitivo-naranja-700)');
  });

  it('el botón anima solo con puntero real, con propiedades baratas y respeta la reducción de movimiento', () => {
    const boton = leer('src/componentes/ui/Boton.module.css');
    expect(boton).toMatch(/@media \(hover: hover\) and \(pointer: fine\)/);
    expect(boton).toMatch(/prefers-reduced-motion: reduce/);
    expect(boton).not.toMatch(/transition:[^;]*\b(width|height|margin|top|left)\b/);
    // El panel del taller no lleva estas animaciones: solo donde hay una zona animada.
    expect(boton).toMatch(/\[data-animar\]/);
  });

  it('el zoom de las tarjetas de la vitrina se ve con puntero real aunque se reduzca el movimiento, y solo en la zona animada', () => {
    const portada = leer('src/paginas/publicas/Portada.module.css');
    const regla = portada.match(/@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*:global\(\[data-animar\]\) \.trabajo:hover\s*\{([^}]*)\}/);
    expect(regla).not.toBeNull();
    expect(regla[1]).toMatch(/transform:\s*scale\(1\.03\)/);
    // Con «reducir movimiento» no desaparece: base.css solo lo hace instantáneo (sin recorrido animado).
    expect(portada).not.toMatch(/prefers-reduced-motion:\s*no-preference\)\s*\{\s*:global\(\[data-animar\]\) \.trabajo/);
    expect(leer('src/estilos/base.css')).toMatch(/prefers-reduced-motion: reduce[\s\S]*--duracion-entrada:\s*1ms/);
    // La tarjeta anima solo transform y sombra (propiedades baratas).
    expect(leer('src/componentes/ui/Tarjeta.module.css')).toMatch(/transition:\s*transform[\s\S]*box-shadow/);
  });
});
