import { useState } from 'react';
import { hoyChile } from '../../../utilidades/fechas';
import { aniosEnElOficio, trayectoriaCompleta } from '../../mantenedores/reglasNosotros';
import estilos from './Trayectoria.module.css';

/**
 * Fase 20: bloque «Trayectoria» bajo las tarjetas de «Sobre nosotros», en una grilla tipo bento: Hitos (grande, a la
 * izquierda), Formación y Experiencia. Solo se muestra completo; los años en el oficio se calculan con el año actual
 * (`anioActual` se puede fijar en las pruebas). Texto real, sin contadores animados.
 */
export function Trayectoria({ trayectoria, anioActual }) {
  // El año en Chile, como el panel y la API (no el del reloj del visitante, que puede ir en otro año el 31 de diciembre).
  const [anioHoy] = useState(() => Number(hoyChile().slice(0, 4)));
  if (!trayectoriaCompleta(trayectoria)) return null;
  const hitos = [...trayectoria.hitos].sort((a, b) => a.anio - b.anio).slice(0, 5);
  const anios = aniosEnElOficio(trayectoria.anioInicioOficio, anioActual ?? anioHoy);

  return (
    <section className={estilos.trayectoria} aria-labelledby="titulo-trayectoria">
      <h3 id="titulo-trayectoria" className={estilos.subtitulo}>Trayectoria</h3>
      <div className={estilos.grilla}>
        <article className={`${estilos.celda} ${estilos.hitos}`} aria-labelledby="titulo-hitos">
          <h4 id="titulo-hitos" className={estilos.tituloCelda}>Hitos</h4>
          <ol className={estilos.listaHitos}>
            {hitos.map((h, i) => (
              <li key={`${i}-${h.anio}-${h.titulo}`} className={estilos.hito}>
                <span className={estilos.anio}>{h.anio}</span>
                <div className={estilos.textoHito}>
                  <p className={estilos.tituloHito}>{h.titulo}</p>
                  <p className={estilos.frase}>{h.frase}</p>
                </div>
                {(h.imagen?.urlMiniatura || h.imagen?.urlGrande) && (
                  <img className={estilos.fotoHito} src={h.imagen.urlMiniatura || h.imagen.urlGrande} alt="" loading="lazy"
                    decoding="async" width="64" height="64" />
                )}
              </li>
            ))}
          </ol>
        </article>
        <article className={`${estilos.celda} ${estilos.formacion}`} aria-labelledby="titulo-formacion">
          <h4 id="titulo-formacion" className={estilos.tituloCelda}>Formación</h4>
          <p className={estilos.parrafo}>{trayectoria.formacion}</p>
        </article>
        <article className={`${estilos.celda} ${estilos.experiencia}`} aria-labelledby="titulo-experiencia">
          <h4 id="titulo-experiencia" className={estilos.tituloCelda}>Experiencia</h4>
          <p className={estilos.cifra}>
            <span className={estilos.numero}>{anios}</span> {anios === 1 ? 'año' : 'años'}
          </p>
          <p className={estilos.parrafo}>en el oficio desde {trayectoria.anioInicioOficio}</p>
        </article>
      </div>
    </section>
  );
}
