import { NavLink, Navigate, Outlet, useParams } from 'react-router-dom';
import { Pagina404 } from '../errores/PaginasDeError';
import { ORDEN_TIPOS, TIPOS } from './tipos';
import estilosPanel from '../panel/Panel.module.css';
import estilos from './Mantenedores.module.css';

const PAGINAS_PORTADA = [['sobre-nosotros', 'Sobre nosotros'], ['testimonios', 'Reseñas de Google']];

/**
 * /panel/mantenedores (fase 9, solo gestión): «Catálogo y mantenedores». Cada mantenedor es una subruta, así el
 * listado con sus filtros y cada ficha tienen su propia dirección (atrás, recargar y compartir funcionan). Las
 * fichas (/panel/mantenedores/:tipo/:id y …/nuevo) son páginas aparte, fuera de este marco.
 */
export default function Mantenedores() {
  const { tipo } = useParams();
  if (tipo && !TIPOS[tipo]) return <Pagina404 />;
  return (
    <div className={estilosPanel.pagina}>
      <div>
        <h1 className={estilosPanel.titulo}>Catálogo y mantenedores</h1>
        <p className={estilosPanel.bajada}>Administra lo que se ofrece en la portada y en los formularios: servicios, tipos de letrero, trabajos realizados, materiales y la historia del taller.</p>
      </div>
      <nav aria-label="Mantenedores" className={estilos.secciones}>
        <ul>
          {ORDEN_TIPOS.map((clave) => (
            <li key={clave}>
              <NavLink to={`/panel/mantenedores/${clave}`} className={estilos.seccion}>{TIPOS[clave].titulo}</NavLink>
            </li>
          ))}
          {/* Fase 20: lo que se ve en la portada y no es un listado (las tarjetas y la trayectoria, y las reseñas). */}
          {PAGINAS_PORTADA.map(([ruta, titulo]) => (
            <li key={ruta}>
              <NavLink to={`/panel/mantenedores/${ruta}`} className={estilos.seccion}>{titulo}</NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}

export function InicioMantenedores() {
  return <Navigate to="/panel/mantenedores/categorias" replace />;
}
