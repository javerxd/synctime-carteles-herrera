import { Link } from 'react-router-dom';
import { ArrowRight, Paperclip } from 'lucide-react';
import { Aviso, Boton, Esqueleto, EstadoSolicitud, EstadoVacio, Tarjeta } from '../../../componentes/ui';
import { solicitudes } from '../../../api/solicitudes';
import { formatearFechaHora } from '../../../utilidades/formato';
import { useConsulta } from '../../../utilidades/useConsulta';
import { OrigenSolicitud } from '../OrigenSolicitud';
import { nombreCompleto, numeroSolicitud } from '../reglasSolicitud';
import { FILTRO_PENDIENTES, FILTRO_POR_ATENDER, resumenProducto, RUTA_POR_ATENDER } from './reglasBandeja';
import estilos from '../Solicitudes.module.css';

/**
 * Inicio del panel (fase 19): «Nuevas solicitudes», las 5 últimas agregadas al sistema, de cualquier estado. Ahí llega el operario al ingresar. Cada fila es corta: cliente,
 * producto, fecha y origen, sin líneas largas (fase 12D).
 */
export function SolicitudesPorAtender({ nivel = 2 }) {
  // Fase 20: en el dashboard va dentro de «Hoy en el taller», un nivel más abajo.
  const Titulo = `h${nivel}`;
  const consulta = useConsulta('pendientes-inicio', () => solicitudes.listar(FILTRO_PENDIENTES));
  const lista = consulta.datos?.elementos ?? [];
  const total = consulta.datos?.total ?? 0;
  // Fase 20: cuántas faltan por cotizar; el enlace abre la bandeja filtrada con esas mismas.
  const porAtender = useConsulta('por-atender-inicio', () => solicitudes.listar(FILTRO_POR_ATENDER));
  const cuantasPorAtender = porAtender.datos?.total;

  return (
    <section aria-labelledby="titulo-pendientes">
      <div className={estilos.cabeceraSeccion}>
        <Titulo id="titulo-pendientes" className={estilos.subtituloPanel}>
          Nuevas solicitudes
        </Titulo>
        {total > 0 && (
          <Link to="/panel/solicitudes" className={estilos.verTodas}>
            Ver todas<ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
      </div>
      {cuantasPorAtender !== undefined && (
        <p className={estilos.porAtender}>
          <Link to={RUTA_POR_ATENDER}>
            Solicitudes por atender: <span className="cifras">{cuantasPorAtender}</span>
          </Link>
        </p>
      )}
      {consulta.cargando && (
        <div className={estilos.listaPendientes}>
          <p role="status" className="solo-lectores">Cargando las nuevas solicitudes…</p>
          <Esqueleto forma="bloque" alto="3.5rem" />
          <Esqueleto forma="bloque" alto="3.5rem" />
        </div>
      )}
      {consulta.error && (
        <Aviso tono="peligro" titulo="No pudimos cargar las nuevas solicitudes"
          accion={<Boton variante="secundario" tamano="compacto" onClick={consulta.recargar}>Reintentar</Boton>}>
          {consulta.error.message}
        </Aviso>
      )}
      {consulta.datos && lista.length === 0 && (
        <EstadoVacio nivelTitulo={nivel + 1} titulo="Aún no hay solicitudes"
          descripcion="Cuando llegue una nueva, aparecerá aquí y llegará un aviso al correo del taller." />
      )}
      {lista.length > 0 && (
        <ul className={estilos.listaPendientes}>
          {lista.map((s) => (
            <li key={s.idSolicitud}>
              <Tarjeta interactiva className={estilos.tarjetaSolicitud}>
                <div className={estilos.filaTarjeta}>
                  <Link to={`/panel/solicitudes/${s.idSolicitud}`} className={estilos.enlaceTarjeta}>
                    <span className="cifras">{numeroSolicitud(s)}</span> · {nombreCompleto(s.cliente)}
                  </Link>
                  <span className={estilos.insigniasTarjeta}><EstadoSolicitud estado={s.estado} /><OrigenSolicitud origen={s.origen} /></span>
                </div>
                <p className={estilos.metaTarjeta}>
                  {resumenProducto(s) && <>{resumenProducto(s)}{' · '}</>}
                  <span className="cifras">{formatearFechaHora(s.fechaChile)}</span>
                  {s.cantidadAdjuntos > 0 && (
                    <>{' · '}<span className={estilos.clip}>
                      <Paperclip size={14} aria-hidden="true" />{s.cantidadAdjuntos}
                      <span className="solo-lectores"> {s.cantidadAdjuntos === 1 ? 'archivo' : 'archivos'}</span>
                    </span></>
                  )}
                </p>
              </Tarjeta>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
