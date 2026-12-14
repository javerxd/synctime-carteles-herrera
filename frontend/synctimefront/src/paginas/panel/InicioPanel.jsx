import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { Esqueleto, Insignia, Tarjeta } from '../../componentes/ui';
import { menuPara, GESTION } from '../../estructuras/navegacion';
import { useSesion } from '../../sesion/sesion';
import { SolicitudesPorAtender } from '../solicitudes/panel/SolicitudesPorAtender';
import { ResumenDelDia } from './ResumenDelDia';
import estilos from './Panel.module.css';

// Fase 20: el dashboard es la primera vista del dueño y del administrador; se descarga solo para ellos.
const Dashboard = lazy(() => import('../dashboard/Dashboard'));

const DESCRIPCIONES = {
  '/panel/solicitudes': 'Bandeja de solicitudes, con filtros y comprobante.',
  '/panel/cotizaciones': 'Cotizaciones enviadas y por aprobar.',
  '/panel/pedidos': 'Estados, cobranza y fichas de los pedidos.',
  '/panel/calendario': 'Entregas por día, pendientes y entregadas.',
  '/panel/clientes': 'Listado y ficha, con búsqueda por RUT o teléfono.',
  '/panel/local': 'Cartel abierto o cerrado, horario y código QR.',
  '/panel/mantenedores': 'Catálogo, materiales y categorías.',
  '/panel/empleados': 'Dar de alta, cambiar el rol o desactivar al personal.',
  '/panel/rostros': 'Quién entra con su rostro y la calibración.',
  '/panel/correos-no-enviados': 'Correos que no salieron, para reenviarlos.',
  '/panel/auditoria': 'Quién cambió qué y cuándo, y los consentimientos.',
  '/panel/perfil': 'Tus datos y el acceso con rostro.',
};

/**
 * Inicio del panel. Fase 20: el dueño y el administrador llegan al dashboard (resultados del período y, debajo, lo de hoy);
 * el operario, a las nuevas solicitudes, el resumen del día y el menú general, sin cifras de gestión.
 */
export default function InicioPanel() {
  const { usuario, tieneRol } = useSesion();

  if (tieneRol(GESTION)) {
    return (
      <Suspense fallback={<Esqueleto forma="bloque" alto="20rem" />}>
        <Dashboard />
      </Suspense>
    );
  }

  return (
    <div className={estilos.pagina}>
      <div>
        <h1 className={estilos.titulo}>Hola, {usuario?.nombre}</h1>
        <p className={estilos.bajada}>Resumen del taller.</p>
      </div>

      <SolicitudesPorAtender />

      <section aria-labelledby="titulo-resumen">
        <h2 id="titulo-resumen" className={estilos.subtitulo}>Hoy en el taller</h2>
        <ResumenDelDia />
      </section>

      <section aria-labelledby="titulo-menu">
        <h2 id="titulo-menu" className={estilos.subtitulo}>Menú general</h2>
        {menuPara(tieneRol).map((grupo) => (
          <div key={grupo.grupo} className={estilos.pagina}>
            <h3 className={estilos.indicadorNombre}>{grupo.grupo}</h3>
            <ul className={estilos.secciones}>
              {grupo.entradas.filter((e) => e.ruta !== '/panel').map(({ ruta, etiqueta, icono: Icono, fase }) => (
                <li key={ruta}>
                  <Tarjeta interactiva className={estilos.seccionMenu}>
                    <Icono size={22} strokeWidth={1.5} aria-hidden="true" className={estilos.iconoSeccion} />
                    <Link to={ruta}>{etiqueta}</Link>
                    <p className={estilos.textoSeccion}>{DESCRIPCIONES[ruta]}</p>
                    {fase && <Insignia tono="neutro">Llega en la fase {fase}</Insignia>}
                  </Tarjeta>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
