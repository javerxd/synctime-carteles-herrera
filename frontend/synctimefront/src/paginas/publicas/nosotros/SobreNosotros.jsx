import { useEffect, useId, useRef, useState } from 'react';
import { posicionDeEncuadre } from '../../mantenedores/reglasNosotros';
import { Trayectoria } from './Trayectoria';
import { useTarjetasNosotros } from './useTarjetasNosotros';
import estilos from './SobreNosotros.module.css';

/**
 * Fase 20: «Sobre nosotros» de la portada: las tres tarjetas (Misión, Nuestra Historia, Visión) que se expanden y,
 * debajo, el bloque «Trayectoria» (solo si está completo). Las tarjetas son la adaptación a React de ExpandImageCards
 * (Framer): sin el paquete framer ni sus controles, con los colores del taller y sin fotos de terceros.
 */
export function SobreNosotros() {
  const { tarjetas, trayectoria } = useTarjetasNosotros();
  return (
    <section id="nosotros" className={estilos.seccion} aria-labelledby="titulo-nosotros">
      <div className={estilos.contenedor}>
        <header className={estilos.cabecera}>
          <h2 id="titulo-nosotros" className={estilos.titulo}>Sobre <strong>nosotros</strong></h2>
          <p className={estilos.bajada}>Un taller de Los Ángeles que diseña, fabrica e instala cada letrero con trato directo.</p>
        </header>
        <TarjetasExpandibles tarjetas={tarjetas} />
        {trayectoria && <Trayectoria trayectoria={trayectoria} />}
      </div>
    </section>
  );
}

// Fondo de cada tarjeta (sin foto, o mientras carga): tonos oscuros del taller, para que el texto blanco se lea.
const TINTES = ['#7c2d12', '#1e293b', '#9a3412'];

function IconoMas() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Tres tarjetas en fila (en columna en pantallas angostas). Una está abierta: muestra su texto; las demás muestran la
 * etiqueta y el título. Se abren con clic o con el teclado (Tab y Enter), y al abrir con el teclado el foco pasa al texto.
 */
export function TarjetasExpandibles({ tarjetas, inicial = 0 }) {
  const [activa, setActiva] = useState(() => Math.min(Math.max(0, inicial), tarjetas.length - 1));
  const base = useId();
  const refsDetalle = useRef([]);
  const focoPendiente = useRef(null);
  const seleccionada = Math.min(activa, tarjetas.length - 1);

  useEffect(() => {
    if (focoPendiente.current === null || focoPendiente.current !== seleccionada) return;
    focoPendiente.current = null;
    refsDetalle.current[seleccionada]?.focus({ preventScroll: true });
  }, [seleccionada]);

  return (
    <div className={estilos.raiz}>
      <div className={estilos.fila}>
        {tarjetas.map((t, i) => {
          const abierta = i === seleccionada;
          const idDetalle = `${base}-detalle-${i}`;
          const foto = t.imagen?.urlGrande || t.imagen?.urlMiniatura;
          const etiquetaCorta = String(t.etiqueta ?? '').split('/')[0].trim();
          return (
            <article key={t.orden ?? i} className={estilos.tarjeta} data-abierta={abierta}
              style={{ backgroundColor: TINTES[i % TINTES.length] }}>
              <div className={estilos.superficie}>
                <div ref={(el) => { refsDetalle.current[i] = el; }} className={estilos.interior} role="group"
                  aria-label={t.titulo} aria-hidden={!abierta} tabIndex={-1}>
                  {foto && (
                    <img className={estilos.foto} src={foto} alt="" loading="lazy" decoding="async" draggable={false}
                      width={t.imagen.ancho} height={t.imagen.alto} style={{ objectPosition: posicionDeEncuadre(t.encuadre) }} />
                  )}
                  <span className={estilos.tinte} aria-hidden="true" style={{ backgroundColor: TINTES[i % TINTES.length] }} />
                  <span className={estilos.velo} aria-hidden="true" />
                  <div className={estilos.contenido}>
                    <div className={estilos.arriba}>
                      <p className={estilos.etiqueta}>
                        <span className={estilos.etiquetaLarga}>{t.etiqueta}</span>
                        <span className={estilos.etiquetaCorta} aria-hidden="true">{etiquetaCorta}</span>
                      </p>
                      <span className={estilos.icono} aria-hidden="true"><IconoMas /></span>
                    </div>
                    <div className={estilos.abajo}>
                      <div className={estilos.marcoTitulo}>
                        <h3 className={estilos.tituloTarjeta}>{t.titulo}</h3>
                      </div>
                      <div className={estilos.revelar} id={idDetalle}>
                        <div className={estilos.revelarInterior}>
                          <p className={estilos.texto}>{t.texto}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <button type="button" className={estilos.abrir} disabled={abierta} tabIndex={abierta ? -1 : 0}
                  aria-hidden={abierta} aria-expanded={abierta} aria-controls={idDetalle} aria-label={`Ver ${t.titulo}`}
                  onClick={(e) => {
                    if (e.detail === 0) focoPendiente.current = i;
                    setActiva(i);
                  }} />
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
