import { useId, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Aviso, Boton, Esqueleto } from '../../componentes/ui';
import { indicadores } from '../../api/indicadores';
import { hoyChile } from '../../utilidades/fechas';
import { useConsulta } from '../../utilidades/useConsulta';
import { AvisoCorreosEnPausa } from '../correos/AvisoCorreosEnPausa';
import { AvisoCorreosNoEnviados } from '../correos/AvisoCorreosNoEnviados';
import { AlertasGestion } from '../pedidos/AlertasGestion';
import { ResumenDelDia } from '../panel/ResumenDelDia';
import { SolicitudesPorAtender } from '../solicitudes/panel/SolicitudesPorAtender';
import { BloqueCategorias, BloqueDinero, BloqueOrigen, BloqueTendencia, BloqueTrabajos } from './BloquesDashboard';
import {
  aniosDelPeriodo, cambiarFiltro, coloresCategorias, enlaceSaldo, filtrosDashboard, mesesTablero, paraDireccionTablero, parametrosTablero,
  PERIODOS_TABLERO, semanasDelAnio, seriesTendencia,
} from './reglasDashboard';
import { ExportarDashboard } from './ExportarDashboard';
import estilos from './Dashboard.module.css';

/** Una lista compacta con su etiqueta visible. */
function Lista({ etiqueta, valor, alCambiar, opciones }) {
  const id = useId();
  return (
    <div className={estilos.lista}>
      <label htmlFor={id} className={estilos.etiquetaLista}>{etiqueta}</label>
      <span className={estilos.marcoControl}>
        <select id={id} value={valor} onChange={(e) => alCambiar(e.target.value)} className={estilos.control}>
          {opciones.map(({ valor: v, texto }) => <option key={v} value={v}>{texto}</option>)}
        </select>
        <ChevronDown size={16} aria-hidden="true" className={estilos.flecha} />
      </span>
    </div>
  );
}

/** El período: semana, mes o año, y el año, mes o semana que corresponda. Sin botones: al elegir, se aplica. */
function BarraPeriodo({ filtros, cambiar, hoy }) {
  return (
    <div role="search" aria-label="Período del dashboard" className={estilos.barra}>
      <Lista etiqueta="Ver por" valor={filtros.periodo} alCambiar={(v) => cambiar('periodo', v)}
        opciones={Object.entries(PERIODOS_TABLERO).map(([valor, texto]) => ({ valor, texto }))} />
      <Lista etiqueta="Año" valor={filtros.anio} alCambiar={(v) => cambiar('anio', v)}
        opciones={aniosDelPeriodo(filtros.periodo, hoy).map((a) => ({ valor: String(a), texto: String(a) }))} />
      {filtros.periodo === 'mes' && (
        <Lista etiqueta="Mes" valor={filtros.mes} alCambiar={(v) => cambiar('mes', v)} opciones={mesesTablero(filtros.anio, hoy)} />
      )}
      {filtros.periodo === 'semana' && (
        <Lista etiqueta="Semana" valor={filtros.semana} alCambiar={(v) => cambiar('semana', v)} opciones={semanasDelAnio(filtros.anio, hoy)} />
      )}
    </div>
  );
}

function Cargando() {
  return (
    <div className={estilos.rejilla}>
      <p role="status" className="solo-lectores">Cargando el dashboard…</p>
      {['mitad', 'mitad', 'completo', 'completo'].map((ancho, i) => (
        <div key={i} className={estilos[ancho]}><Esqueleto forma="bloque" alto={i < 2 ? '16rem' : '10rem'} /></div>
      ))}
    </div>
  );
}

/**
 * Dashboard de gestión (fase 20, revisión de la profesora Morelia, Fase 4): la primera vista del dueño y del administrador.
 * Cuenta una historia de arriba abajo y de izquierda a derecha, de lo general a lo particular: los trabajos del período,
 * por categoría, el dinero, la tendencia del año y el origen de las solicitudes; debajo, lo que hay que atender hoy.
 * Todas las cifras de los resultados salen de una consulta sobre el mismo período (los pedidos no anulados con fecha de
 * pedido dentro de él), así cuadran entre sí. Fase 11: ya no hay un apartado de reportes; «Exportar a Excel» y «Exportar a
 * PDF» bajan lo mismo que muestra el dashboard, del período elegido.
 */
export default function Dashboard() {
  const [parametros, setParametros] = useSearchParams();
  const hoy = hoyChile();
  const filtros = useMemo(() => filtrosDashboard(parametros, hoy), [parametros, hoy]);
  const pedido = parametrosTablero(filtros);
  const consulta = useConsulta(`tablero:${JSON.stringify(pedido)}`, (senal) => indicadores.tablero(pedido, { senal }), { conservar: true });
  // Con un error no se muestran las cifras que quedaron de otro período bajo el filtro nuevo.
  const datos = consulta.error ? null : consulta.datos;
  // El catálogo de categorías fija el color de cada una para todos los períodos (si no carga, se usan las del período).
  const catalogo = useConsulta('tablero:categorias', (senal) => indicadores.catalogos({ senal }));
  const idResultados = useId();
  const idHoy = useId();

  const cambiar = (campo, valor) => setParametros(paraDireccionTablero(cambiarFiltro(filtros, campo, valor, hoy)), { replace: true });

  const colores = useMemo(() => {
    if (!datos) return new Map();
    const todas = new Map([...datos.tendencia.categorias, ...datos.categorias].map((c) => [c.idCategoria, c]));
    return coloresCategorias([...todas.values()], catalogo.datos?.categorias ?? []);
  }, [datos, catalogo.datos]);
  const tendencia = useMemo(() => (datos ? seriesTendencia(datos.tendencia, colores) : null), [datos, colores]);

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <div>
          <h1 className={estilos.titulo}>Dashboard</h1>
          <p className={estilos.bajada}>Los resultados del período elegido y, debajo, lo que hay que atender hoy.</p>
        </div>
        <BarraPeriodo filtros={filtros} cambiar={cambiar} hoy={hoy} />
      </div>

      <AvisoCorreosEnPausa />
      <AvisoCorreosNoEnviados />

      <ExportarDashboard pedido={pedido} />

      <section aria-labelledby={idResultados} aria-busy={consulta.cargando || consulta.recargando} className={estilos.resultados}>
        <h2 id={idResultados} className={estilos.subtitulo}>{datos ? `Resultados de ${datos.periodo.etiqueta}` : 'Resultados del período'}</h2>
        {/* Al cambiar el período, el lector de pantalla oye que se carga y de qué período son los resultados nuevos. */}
        <p role="status" className="solo-lectores">
          {consulta.recargando ? 'Cargando los resultados del período elegido…' : datos ? `Resultados de ${datos.periodo.etiqueta}` : ''}
        </p>
        {consulta.error && (
          <Aviso tono="peligro" titulo="No pudimos cargar el dashboard"
            accion={<Boton variante="secundario" tamano="compacto" onClick={consulta.recargar}>Reintentar</Boton>}>
            {consulta.error.message}
          </Aviso>
        )}
        {consulta.cargando && <Cargando />}
        {datos && (
          <div className={[estilos.rejilla, consulta.recargando && estilos.recargando].filter(Boolean).join(' ')}>
            <BloqueTrabajos trabajos={datos.trabajos} comparacion={datos.comparacion} />
            <BloqueCategorias categorias={datos.categorias} colores={colores} monto={datos.dinero.monto} />
            <BloqueDinero dinero={datos.dinero} comparacion={datos.comparacion} enlace={enlaceSaldo(filtros)} />
            <BloqueTendencia tendencia={{ ...datos.tendencia, meses: tendencia.meses }} series={tendencia.series} periodo={datos.periodo} />
            <BloqueOrigen origen={datos.origen} />
          </div>
        )}
      </section>

      <section aria-labelledby={idHoy} className={estilos.hoy}>
        <h2 id={idHoy} className={estilos.subtitulo}>Hoy en el taller</h2>
        <ResumenDelDia />
        <div className={estilos.dosColumnas}>
          <SolicitudesPorAtender nivel={3} />
          <AlertasGestion nivel={3} />
        </div>
      </section>
    </div>
  );
}
