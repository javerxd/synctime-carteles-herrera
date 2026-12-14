import { ExternalLink, Star } from 'lucide-react';
import { publico } from '../../api/publico';
import { TALLER } from '../../configuracion/taller';
import { formatearFecha } from '../../utilidades/formato';
import { useConsulta } from '../../utilidades/useConsulta';
import { formatearNota } from '../mantenedores/reglasNosotros';
import estilos from './ResenasGoogle.module.css';

/** Cinco estrellas con las llenas en amarillo, como en Google; para el lector, «4,8 de 5 estrellas». */
function Estrellas({ valor, tamano = 16 }) {
  const llenas = Math.round(Number(valor));
  return (
    <span role="img" aria-label={`${formatearNota(valor).replace(/,0$/, '')} de 5 estrellas`} className={estilos.estrellas}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={tamano} strokeWidth={1.5} aria-hidden="true" className={n <= llenas ? estilos.llena : estilos.vacia} />
      ))}
    </span>
  );
}

const inicial = (autor) => ([...autor.trim()][0] ?? '').toUpperCase();

/**
 * Fase 20 (Fase 10): «Reseñas en Google». Las reseñas reales del perfil del taller, que el dueño o un administrador copian a
 * mano en el panel (sin Google Cloud, $0): la nota promedio y el total, y hasta seis reseñas publicadas, de la más reciente.
 * Si no hay ninguna reseña ni nota, la sección no aparece: nunca se inventan.
 */
export function ResenasGoogle() {
  const consulta = useConsulta('portada-resenas', publico.resenas);
  const datos = consulta.datos;
  const lista = Array.isArray(datos?.resenas) ? datos.resenas : [];
  const conNota = datos?.notaPromedio != null && datos?.totalResenas > 0;
  if (!lista.length && !conNota) return null;
  return (
    <section id="resenas" data-fondo="alterno" className={estilos.seccion} aria-labelledby="titulo-resenas">
      <div className={estilos.contenedor}>
        <div className={estilos.encabezado}>
          <div>
            <h2 id="titulo-resenas" className={estilos.titulo}>Reseñas en <strong>Google</strong></h2>
            {conNota && (
              <p className={estilos.resumen}>
                <span className={estilos.nota}>{formatearNota(datos.notaPromedio)}</span>
                <Estrellas valor={datos.notaPromedio} tamano={20} />
                <span className={estilos.total}>{datos.totalResenas === 1 ? '1 reseña' : `${datos.totalResenas} reseñas`}</span>
              </p>
            )}
          </div>
        </div>
        {lista.length > 0 && (
          <ul className={estilos.lista}>
            {lista.map((r) => (
              <li key={r.idTestimonio} className={estilos.resena}>
                <div className={estilos.autor}>
                  <span className={estilos.avatar} aria-hidden="true">{inicial(r.autor)}</span>
                  <span className={estilos.nombre}>
                    <strong>{r.autor}</strong>
                    <span className={estilos.fecha}>{formatearFecha(r.fecha)}</span>
                  </span>
                  <svg className={estilos.logoGoogle} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                    <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" />
                    <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
                    <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
                    <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
                  </svg>
                </div>
                <Estrellas valor={r.estrellas} />
                {r.texto && <p className={estilos.texto}>{r.texto}</p>}
              </li>
            ))}
          </ul>
        )}
        <a href={TALLER.resenasGoogle} target="_blank" rel="noopener noreferrer" className={estilos.verTodas}>
          Ver todas en Google<ExternalLink size={14} aria-hidden="true" /><span className="solo-lectores"> (se abre en otra pestaña)</span>
        </a>
      </div>
    </section>
  );
}
