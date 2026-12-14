import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import estilos from './FolioFlow.module.css';

/*
 * Fase 20: FolioFlow (componente de Framer) convertido a React para el libro «Trabajos realizados». Un libro abierto:
 * las páginas giran sobre el lomo y las leídas y por leer se abren en abanico a cada lado. Se arrastra, se hace clic
 * en una página, se desliza con el trackpad o se usan las flechas del teclado y los botones.
 * Cambios respecto del original: sin el paquete framer (ni sus controles ni el render estático), sin páginas de
 * ejemplo con fotos de terceros ni fuente incrustada (cada página la dibuja `renderPagina`), sin reproducción
 * automática, textos en español y colores del taller. La geometría es la del original.
 */

const DISENO = {
  anchoPagina: 420,
  altoPagina: 560,
  tamano: 92,
  radio: 14,
  pliegue: 12,
  pasoAbanico: 72,
  fondoAbanico: 120,
  anguloAbanico: 35,
  visibles: 5,
  perspectiva: 2000,
  sombra: 0.18,
  unaPaginaBajo: 640,
  transicion: { type: 'spring', stiffness: 170, damping: 26, mass: 1 },
};

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const mezclar = (a, b, t) => a + (b - a) * t;
const suave = (t) => t * t * (3 - 2 * t);
const RAD = Math.PI / 180;

// Las hojas del libro, con una guarda en blanco dentro de cada tapa. El frente de una hoja es una página derecha y su
// reverso la siguiente página izquierda.
function armarLibro(n, unaPagina) {
  const hojas = [{ clave: 'inicio', orden: -1, frente: null, reverso: 'guarda' }];
  let girables;
  if (unaPagina) {
    for (let i = 0; i < n; i += 1) hojas.push({ clave: `p${i}`, orden: i, frente: i, reverso: 'guarda' });
    girables = n - 1;
  } else {
    const cantidad = Math.ceil(n / 2);
    for (let i = 0; i < cantidad; i += 1) {
      hojas.push({ clave: `h${i}`, orden: i, frente: 2 * i, reverso: 2 * i + 1 < n ? 2 * i + 1 : 'guarda' });
    }
    hojas.push({ clave: 'fin', orden: cantidad, frente: 'guarda', reverso: null });
    girables = n % 2 === 0 ? cantidad : cantidad - 1;
  }
  return { hojas, girables, ultima: Math.max(0, girables) };
}

/** El rótulo de las páginas a la vista: «3 / 8» con una página, «2–3 / 8» con dos. */
function rotuloPaginas(indice, n, unaPagina) {
  if (unaPagina) return `${indice + 1} / ${n}`;
  const a = indice >= 1 && 2 * indice <= n ? 2 * indice : null;
  const b = 2 * indice + 1 <= n ? 2 * indice + 1 : null;
  return a && b ? `${a}–${b} / ${n}` : `${a ?? b ?? n} / ${n}`;
}

// Tamaño del libro (con los abanicos) para que quepa en el componente. En pantallas angostas, donde eso dejaría las
// páginas muy chicas, se aprietan los abanicos en vez de achicar las páginas.
function ajustarLibro({ w, h, unaPagina, J }) {
  const dW = DISENO.anchoPagina;
  const dH = DISENO.altoPagina;
  const espacioControles = 76;
  const altoEscena = Math.max(80, h - espacioControles);
  const P1 = DISENO.perspectiva;
  const alcance = J > 0 ? ((dW + DISENO.pasoAbanico * (J + 1)) * P1) / (P1 + DISENO.fondoAbanico * (J + 1)) : dW;
  const mitad = Math.max(40, w / 2 - 12);
  const kW = mitad / (unaPagina ? Math.max(1, alcance - dW / 2) : alcance);
  const kH = (altoEscena * 0.96) / dH;
  const t = limitar((w - 500) / 700, 0, 1);
  const paginaMinima = unaPagina ? mezclar(0.8, 0.42, t) * w : mezclar(0.8, 0.3, t) * (w / 2);
  const kMin = Math.min(kH, paginaMinima / dW);
  const k = Math.max(Math.min(kW, kH), kMin) * (DISENO.tamano / 100);
  const W = dW * k;
  const H = dH * k;
  const P = P1 * k;
  const lomoX = unaPagina ? -W / 2 : 0;
  let S = DISENO.pasoAbanico * k;
  let D = DISENO.fondoAbanico * k;
  const limite = w / 2 - 8 - lomoX;
  const exterior = (l) => ((W + S * l * (J + 1)) * P) / (P + D * l * (J + 1));
  if (J > 0 && exterior(1) > limite) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 18; i += 1) {
      const m = (lo + hi) / 2;
      if (exterior(m) > limite) hi = m;
      else lo = m;
    }
    S *= lo;
    D *= lo;
  }
  return { W, H, k, P, lomoX, S, D, espacioControles };
}

// Bisagra y ángulo de una página que está j lugares fuera del pliego abierto, a la derecha (j = 0 es la página abierta).
function lugar(j, g) {
  const { W, pliegue, S, D, angulo } = g;
  const ubicar = (q) => {
    const xo = W + S * (q + 1);
    const zo = -D * (q + 1);
    // se inclina hacia atrás, pero nunca tanto que el lado del lomo asome delante de las páginas abiertas
    const a = Math.min(angulo, Math.asin(limitar((-2 - zo) / W, 0, 1)) / RAD);
    return { x: xo - W * Math.cos(a * RAD), z: zo + W * Math.sin(a * RAD), a };
  };
  if (j >= 1) return ubicar(j);
  const uno = ubicar(1);
  const t = suave(limitar(j, 0, 1));
  return { x: uno.x * t, z: uno.z * t, a: mezclar(-pliegue, uno.a, t) };
}

// Dónde está una hoja para una posición del libro: una bisagra (x, z) y un giro alrededor de ella.
function poseHoja(orden, p, g) {
  const u = orden < 0 ? 1 : orden >= g.girables ? 0 : limitar(p - orden, 0, 1);
  if (u > 0 && u < 1) {
    return {
      x: 0, z: 0, rot: -g.pliegue - u * (180 - 2 * g.pliegue),
      opacidad: g.unaPagina ? limitar((1 - u) / 0.3, 0, 1) : 1, sombra: Math.sin(u * Math.PI) * 0.3, zIndex: 3000,
    };
  }
  const derecha = u === 0;
  const distancia = derecha ? orden - p : p - 1 - orden;
  // la página siguiente entra antes, bajo la que gira; la anterior sale tarde, cuando ya está tapada
  const j = distancia < 1 ? limitar((distancia - 0.55) / 0.45, 0, 1) : distancia;
  const s = lugar(j, g);
  return {
    x: derecha ? s.x : -s.x,
    z: s.z,
    rot: derecha ? s.a : -180 - s.a,
    opacidad: g.unaPagina && !derecha ? 0 : limitar(g.visibles + 1 - j, 0, 1),
    sombra: limitar(g.sombra * Math.min(j, 1) + Math.max(0, j - 1) * g.sombra * 0.3, 0, 0.85),
    zIndex: 1000 - Math.round(j * 20),
  };
}

function useTamano(ref) {
  const [tamano, setTamano] = useState({ w: 1200, h: 760 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const medir = () => {
      const w = el.offsetWidth || 1200;
      const h = el.offsetHeight || 760;
      setTamano((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    medir();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [ref]);
  return tamano;
}

function Escalada({ escala, children }) {
  return (
    <div className={estilos.escalada} style={{ width: DISENO.anchoPagina, height: DISENO.altoPagina, transform: `scale(${escala})` }}>
      {children}
    </div>
  );
}

/**
 * El libro. `paginas` es la lista de datos; `renderPagina(pagina, indice, total)` dibuja cada una a 420 × 560 (se escala
 * sola). `diseno`: 'auto' (una página bajo 640 px de ancho, dos sobre eso), 'pliego' o 'una'.
 */
export default function FolioFlow({ paginas, renderPagina, etiqueta = 'Libro', diseno = 'auto', paginaInicial = 1 }) {
  const refRaiz = useRef(null);
  const tamano = useTamano(refRaiz);
  const reducido = useReducedMotion() ?? false;
  const idContador = useId();
  const n = Math.max(1, paginas.length);
  const unaPagina = diseno === 'una' || (diseno === 'auto' && tamano.w < DISENO.unaPaginaBajo);
  const { hojas, girables, ultima } = armarLibro(n, unaPagina);
  const J = Math.min(Math.max(0, Math.floor(DISENO.visibles)), hojas.length - 2);
  const ajuste = ajustarLibro({ w: tamano.w, h: tamano.h, unaPagina, J });
  const geo = {
    W: ajuste.W, pliegue: DISENO.pliegue, S: ajuste.S, D: ajuste.D, angulo: DISENO.anguloAbanico, visibles: DISENO.visibles,
    sombra: DISENO.sombra, girables, unaPagina,
  };

  const pagina1 = limitar(Math.round(paginaInicial), 1, n);
  const inicio = unaPagina ? limitar(pagina1 - 1, 0, ultima) : limitar(Math.floor(pagina1 / 2), 0, ultima);
  const pos = useMotionValue(inicio);
  const [redondeado, setRedondeado] = useState(() => Math.round(pos.get()));
  useEffect(() => pos.on('change', (v) => {
    const r = Math.round(v);
    setRedondeado((c) => (c === r ? c : r));
  }), [pos]);
  const indice = limitar(redondeado, 0, ultima);

  const ir = useCallback((destino) => {
    const t = limitar(Math.round(destino), 0, ultima);
    if (reducido) pos.set(t);
    else animate(pos, t, DISENO.transicion);
  }, [pos, ultima, reducido]);

  // al pasar de una a dos páginas (o al revés) sigue abierta la misma página
  const refModo = useRef(unaPagina);
  useEffect(() => {
    if (refModo.current === unaPagina) return;
    refModo.current = unaPagina;
    const p = Math.round(pos.get());
    pos.set(limitar(unaPagina ? 2 * p : Math.floor((p + 1) / 2), 0, ultima));
  }, [pos, unaPagina, ultima]);
  useEffect(() => {
    const v = limitar(Math.round(pos.get()), 0, ultima);
    if (v !== pos.get()) pos.set(v);
  }, [pos, ultima]);

  // arrastrar: más o menos un ancho de página gira una hoja
  const arrastre = useRef({ x: 0, inicio: 0, ultimoX: 0, ultimoT: 0, v: 0, movido: false, id: -1, activo: false });
  const recorrido = Math.max(220, ajuste.W * 0.9);
  const alBajar = (e) => {
    if (e.button !== 0) return;
    const d = arrastre.current;
    d.x = e.clientX;
    d.ultimoX = e.clientX;
    d.ultimoT = performance.now();
    d.v = 0;
    d.inicio = pos.get();
    d.movido = false;
    d.id = e.pointerId;
    d.activo = true;
    pos.stop();
  };
  const alMover = (e) => {
    const d = arrastre.current;
    if (!d.activo || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    if (!d.movido && Math.abs(dx) > 6) {
      d.movido = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (!d.movido) return;
    let v = d.inicio - dx / recorrido;
    if (v < 0) v *= 0.3;
    if (v > ultima) v = ultima + (v - ultima) * 0.3;
    pos.set(v);
    const ahora = performance.now();
    d.v = d.v * 0.5 + ((e.clientX - d.ultimoX) / Math.max(1, ahora - d.ultimoT)) * 0.5;
    d.ultimoX = e.clientX;
    d.ultimoT = ahora;
  };
  const alSoltar = (e) => {
    const d = arrastre.current;
    if (!d.activo || e.pointerId !== d.id) return;
    d.activo = false;
    if (!d.movido) return;
    // un golpe rápido termina de girar la hoja; soltar despacio deja el pliego más cercano
    const velocidad = performance.now() - d.ultimoT > 80 ? 0 : d.v;
    const actual = pos.get();
    ir(velocidad < -0.3 ? Math.ceil(actual) : velocidad > 0.3 ? Math.floor(actual) : Math.round(actual));
  };

  // clic: el lado derecho avanza, el izquierdo retrocede
  const alClic = (e) => {
    if (arrastre.current.movido) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const escala = el.offsetWidth ? r.width / el.offsetWidth : 1;
    const x = (e.clientX - r.left) / escala - el.offsetWidth / 2 - ajuste.lomoX;
    ir(indice + (x >= 0 ? 1 : -1));
  };

  const ruedaAcumulada = useRef(0);
  const ruedaBloqueo = useRef(0);
  const alRueda = (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    ruedaAcumulada.current += e.deltaX;
    const ahora = performance.now();
    if (ahora < ruedaBloqueo.current) return;
    if (Math.abs(ruedaAcumulada.current) > 40) {
      ir(Math.round(pos.get()) + Math.sign(ruedaAcumulada.current));
      ruedaAcumulada.current = 0;
      ruedaBloqueo.current = ahora + 420;
    }
  };

  const alTecla = (e) => {
    const destinos = { ArrowRight: indice + 1, ArrowLeft: indice - 1, Home: 0, End: ultima };
    if (!(e.key in destinos)) return;
    e.preventDefault();
    ir(destinos[e.key]);
  };

  const dibujar = (p) => {
    if (p === null) return null;
    if (p === 'guarda') {
      const punto = Math.max(8, 16 * ajuste.k);
      return <div className={estilos.guarda} style={{ backgroundSize: `${punto}px ${punto}px` }} />;
    }
    return <Escalada escala={ajuste.H / DISENO.altoPagina}>{renderPagina(paginas[p], p, n)}</Escalada>;
  };

  return (
    <div ref={refRaiz} role="region" aria-roledescription="libro" aria-label={etiqueta} aria-describedby={idContador}
      tabIndex={0} onKeyDown={alTecla} className={estilos.raiz}>
      <div className={estilos.escena} onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSoltar}
        onPointerCancel={alSoltar} onWheel={alRueda} onClick={alClic}
        style={{ bottom: ajuste.espacioControles, perspective: ajuste.P, perspectiveOrigin: `calc(50% + ${ajuste.lomoX}px) 50%` }}>
        <div aria-hidden="true" className={estilos.sombraLibro} style={{
          width: ajuste.W * 2.6, height: ajuste.H * 0.16, marginLeft: -ajuste.W * 1.3 + ajuste.lomoX,
          marginTop: ajuste.H / 2 - ajuste.H * 0.06,
        }} />
        {hojas.map((hoja) => (
          <Hoja key={hoja.clave} orden={hoja.orden} pos={pos} geo={geo} ajuste={ajuste} radio={DISENO.radio * ajuste.k}
            activa={hoja.orden === indice || hoja.orden === indice - 1}
            frente={dibujar(hoja.frente)} reverso={dibujar(hoja.reverso)} />
        ))}
      </div>
      <div className={estilos.controles}>
        <div className={estilos.barra}>
          <BotonRedondo etiqueta="Páginas anteriores" deshabilitado={indice <= 0} alPulsar={() => ir(indice - 1)} direccion={-1} />
          <span id={idContador} aria-live="polite" className={estilos.contador}>
            <span className="solo-lectores">Páginas </span>{rotuloPaginas(indice, n, unaPagina)}
          </span>
          <BotonRedondo etiqueta="Páginas siguientes" deshabilitado={indice >= ultima} alPulsar={() => ir(indice + 1)} direccion={1} />
        </div>
      </div>
    </div>
  );
}

const radioCara = (lado, r) => (lado === 'frente' ? `0 ${r}px ${r}px 0` : `${r}px 0 0 ${r}px`);

function Hoja({ orden, pos, geo, ajuste, radio, activa, frente, reverso }) {
  const pose = (p) => poseHoja(orden, p, geo);
  const x = useTransform(pos, (p) => pose(p).x + ajuste.lomoX);
  const z = useTransform(pos, (p) => pose(p).z);
  const rotateY = useTransform(pos, (p) => pose(p).rot);
  const opacidad = useTransform(pos, (p) => pose(p).opacidad);
  const sombra = useTransform(pos, (p) => pose(p).sombra);
  const zIndex = useTransform(pos, (p) => pose(p).zIndex);
  const display = useTransform(pos, (p) => (pose(p).opacidad <= 0 ? 'none' : 'block'));
  // la opacidad va en las caras: en la hoja aplanaría sus caras 3D
  const cara = (lado, nodo) => (nodo === null ? null : (
    <motion.div className={estilos.cara}
      style={{ borderRadius: radioCara(lado, radio), transform: lado === 'reverso' ? 'rotateY(180deg)' : undefined, opacity: opacidad }}>
      {nodo}
      <div className={lado === 'frente' ? estilos.canaletaFrente : estilos.canaletaReverso} />
      <div className={lado === 'frente' ? estilos.bordeFrente : estilos.bordeReverso} style={{ borderRadius: radioCara(lado, radio) }} />
      <motion.div aria-hidden="true" className={estilos.oscuro} style={{ opacity: sombra }} />
    </motion.div>
  ));
  return (
    <motion.div role="group" aria-roledescription="hoja" aria-hidden={!activa} className={estilos.hoja}
      style={{
        width: ajuste.W, height: ajuste.H, marginTop: -ajuste.H / 2, x, z, rotateY, zIndex, display, originX: 0, originY: 0.5,
      }}>
      {cara('frente', frente)}
      {cara('reverso', reverso)}
    </motion.div>
  );
}

function BotonRedondo({ etiqueta, deshabilitado, alPulsar, direccion }) {
  return (
    <button type="button" aria-label={etiqueta} disabled={deshabilitado} onClick={alPulsar} className={estilos.botonRedondo}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
        strokeLinejoin="round" aria-hidden="true">
        {direccion < 0 ? <path d="M15 5l-7 7 7 7" /> : <path d="M9 5l7 7-7 7" />}
      </svg>
    </button>
  );
}
