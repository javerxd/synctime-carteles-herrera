import { TALLER } from '../../configuracion/taller';
import estilos from './BotonesMapa.module.css';

const SECUNDARIOS = [
  { nombre: 'Waze', href: TALLER.waze, icono: '/imagenes/icono-waze.webp', clase: estilos.waze },
  { nombre: 'Apple Maps', href: TALLER.appleMaps, icono: '/imagenes/icono-apple-maps.webp', clase: estilos.apple },
];

function Icono({ src }) {
  return <img src={src} alt="" width="20" height="20" className={estilos.icono} />;
}

/**
 * Fase 20 (pedido del usuario): «Abrir con Google Maps» arriba, a todo el ancho, y Waze y Apple Maps debajo, cada uno
 * con el logo y el color de su app y letras blancas.
 */
export function BotonesMapa() {
  return (
    <div className={estilos.botones}>
      <a href={TALLER.mapa} target="_blank" rel="noopener noreferrer" className={`${estilos.boton} ${estilos.google}`} data-color-de-marca="">
        <Icono src="/imagenes/icono-google-maps.webp" />
        Abrir con Google Maps<span className="solo-lectores"> (se abre en otra pestaña)</span>
      </a>
      <ul className={estilos.secundarios} aria-label="Abrir la ubicación en otra app">
        {SECUNDARIOS.map(({ nombre, href, icono, clase }) => (
          <li key={nombre}>
            <a href={href} target="_blank" rel="noopener noreferrer" className={`${estilos.boton} ${clase}`} data-color-de-marca="">
              <Icono src={icono} />
              {nombre}<span className="solo-lectores"> (se abre en otra pestaña)</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
