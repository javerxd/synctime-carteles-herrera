import { Link } from 'react-router-dom';
import { Esqueleto, EstadoCartel, Tarjeta } from '../../componentes/ui';
import { cotizaciones } from '../../api/cotizaciones';
import { pedidos } from '../../api/pedidos';
import { publico } from '../../api/publico';
import { useConsulta } from '../../utilidades/useConsulta';
import estilos from './Panel.module.css';

/** Cuántos hay de algo: la API lo cuenta (total del listado), sin traer las filas. */
const contar = (listar, filtros) => () => listar({ ...filtros, pagina: 1, tamano: 1 }).then((r) => r?.total ?? 0);

const CONTADORES = [
  { clave: 'en-proceso', nombre: 'Pedidos en proceso', ruta: '/panel/pedidos?estadoPedido=en_proceso', consulta: contar(pedidos.listar, { estadoPedido: 'en_proceso' }) },
  { clave: 'terminados', nombre: 'Terminados por entregar', ruta: '/panel/pedidos?estadoPedido=terminado', consulta: contar(pedidos.listar, { estadoPedido: 'terminado' }) },
  { clave: 'por-responder', nombre: 'Cotizaciones por responder', ruta: '/panel/cotizaciones?estado=pendiente', consulta: contar(cotizaciones.listar, { estado: 'pendiente' }) },
];

function Contador({ nombre, ruta, consulta: consultar, clave }) {
  const consulta = useConsulta(`inicio:${clave}`, consultar);
  return (
    <Tarjeta interactiva className={estilos.indicador}>
      <Link to={ruta} className={estilos.enlaceIndicador}>{nombre}</Link>
      {consulta.cargando && <Esqueleto alto="2rem" ancho="4rem" forma="bloque" />}
      {consulta.error && <span className={estilos.indicadorFormula}>No pudimos contarlos</span>}
      {consulta.datos !== undefined && <span className={estilos.indicadorValor}>{consulta.datos}</span>}
    </Tarjeta>
  );
}

/**
 * Lo que hay que atender hoy en el taller, sin período: pedidos en proceso, terminados por entregar, cotizaciones por
 * responder y el cartel del local. Fase 20: lo comparten el dashboard de la gestión y el inicio del operario.
 */
export function ResumenDelDia() {
  const cartel = useConsulta('cartel', publico.cartel);
  return (
    <ul className={estilos.indicadores}>
      {CONTADORES.map((c) => <li key={c.clave}><Contador {...c} /></li>)}
      <li>
        <Tarjeta className={estilos.indicador}>
          <span className={estilos.indicadorNombre}>Cartel del local</span>
          {cartel.cargando && <Esqueleto alto="2rem" forma="bloque" />}
          {cartel.datos && <EstadoCartel abierto={cartel.datos.abiertoEnLocal} />}
          <Link to="/panel/local" className={estilos.textoSeccion}>Cambiar el estado del local</Link>
        </Tarjeta>
      </li>
    </ul>
  );
}
