import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { Boton } from '../../componentes/ui';
import { formatearPesos } from '../../utilidades/formato';
import {
  COLOR_OTRAS, COLORES_ESTADO, conMayuscula, ESTADOS_TRABAJO, formatearCantidad, formatearPorcentaje, MESES, mesDestacado, textoTendencia, textoVariacion,
} from './reglasDashboard';
import estilos from './Dashboard.module.css';

// Fase 20 (revisión de la profesora Morelia, Fase 4): los cinco bloques del dashboard, de lo general a lo particular. Cada
// cifra lleva su nombre completo y una línea que dice qué mide; la variación aparece solo si el período anterior tuvo datos.

const plural = (n, uno, varios) => (n === 1 ? uno : varios);

/** Un bloque con su título (h3): la región se nombra por él. */
function Bloque({ titulo, className, children }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={[estilos.bloque, className].filter(Boolean).join(' ')}>
      <h3 id={id} className={estilos.tituloBloque}>{titulo}</h3>
      {children}
    </section>
  );
}

/** Una cifra: nombre completo, qué mide, el valor y, si hay base, cuánto cambió frente al período anterior. */
function Cifra({ nombre, descripcion, valor, prueba, variacion, comparacion, children }) {
  const texto = textoVariacion(variacion, comparacion);
  const Icono = variacion > 0 ? TrendingUp : TrendingDown;
  return (
    <div className={estilos.cifra}>
      <p className={estilos.nombreCifra}>{nombre}</p>
      <p className={estilos.descripcionCifra}>{descripcion}</p>
      <p className={estilos.valorCifra} data-testid={prueba}>{valor}</p>
      {texto && (
        <p className={estilos.variacion}>
          {variacion !== 0 && <Icono size={16} aria-hidden="true" className={estilos.iconoVariacion} />}
          <span>{texto}</span>
        </p>
      )}
      {children}
    </div>
  );
}

// ── 1. Trabajos del período ──

export function BloqueTrabajos({ trabajos, comparacion }) {
  const cantidades = ESTADOS_TRABAJO.map((e) => trabajos.porEstado.find((p) => p.estado === e.estado)?.cantidad ?? 0);
  return (
    <Bloque titulo="Trabajos del período" className={estilos.mitad}>
      <Cifra nombre="Pedidos concretados en el período" descripcion="Pedidos no anulados con fecha de pedido en el período."
        valor={formatearCantidad(trabajos.total)} prueba="valor-trabajos" variacion={trabajos.variacion} comparacion={comparacion} />

      {/* Una barra alta dividida en partes: un solo total repartido por estado, en una rampa de un tono (los estados siguen un orden). */}
      <div className={estilos.barraEstados} aria-hidden="true">
        {trabajos.total === 0
          ? <span className={estilos.barraVacia} />
          : cantidades.map((cantidad, i) => cantidad > 0 && (
            <span key={ESTADOS_TRABAJO[i].estado} style={{ flexGrow: cantidad, background: COLORES_ESTADO[i] }} title={`${ESTADOS_TRABAJO[i].nombre}: ${cantidad}`} />
          ))}
      </div>

      <ul className={estilos.leyendaEstados} aria-label="Estados de los pedidos">
        {ESTADOS_TRABAJO.map((e, i) => (
          <li key={e.estado}>
            <span className={estilos.muestra} style={{ background: COLORES_ESTADO[i] }} aria-hidden="true" />
            <span className={estilos.nombreEstado}>{e.nombre}</span>
            <span className={`${estilos.cantidadEstado} cifras`}>{formatearCantidad(cantidades[i])}</span>
            <span className={estilos.descripcionEstado}>{e.descripcion}</span>
          </li>
        ))}
      </ul>
    </Bloque>
  );
}

// ── 2. Por categoría de servicio ──

export function BloqueCategorias({ categorias, colores, monto }) {
  const maximo = Math.max(1, ...categorias.map((c) => c.monto));
  return (
    <Bloque titulo="Por categoría de servicio" className={estilos.mitad}>
      <p className={estilos.descripcionBloque}>Cuántos trabajos tuvo cada categoría y cuánto vendió, de mayor a menor venta.</p>
      {categorias.length === 0 ? <p className={estilos.vacio}>No hubo pedidos en este período.</p> : (
        <>
          <div className={estilos.marcoTabla}>
            <table className={estilos.tabla}>
              <caption className="solo-lectores">Trabajos y ventas por categoría en el período</caption>
              <thead>
                <tr>
                  <th scope="col">Categoría</th>
                  <th scope="col" className={estilos.numero}>Trabajos</th>
                  <th scope="col" className={estilos.columnaBarra}>Ventas</th>
                </tr>
              </thead>
              <tbody>
                {categorias.map((c) => (
                  <tr key={c.idCategoria}>
                    <th scope="row">
                      <span className={estilos.conMuestra}>
                        <span className={estilos.muestra} style={{ background: colores.get(c.idCategoria) ?? COLOR_OTRAS }} aria-hidden="true" />
                        {c.nombre}
                      </span>
                    </th>
                    <td className={`${estilos.numero} cifras`}>{formatearCantidad(c.trabajos)}</td>
                    <td className={estilos.columnaBarra}>
                      <span className={estilos.celdaBarra}>
                        <span className={estilos.pista} aria-hidden="true">
                          <span className={estilos.relleno} style={{ width: `${(c.monto / maximo) * 100}%`, background: colores.get(c.idCategoria) ?? COLOR_OTRAS }} />
                        </span>
                        <span className="cifras">{formatearPesos(c.monto)}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td />
                  <td className={`${estilos.columnaBarra} cifras`}><span className={estilos.totalBarra}>{formatearPesos(monto)}</span></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className={estilos.nota}>
            Un pedido con letreros de varias categorías cuenta en cada una, por eso los trabajos no se suman; su monto se reparte
            entre sus letreros, y las ventas suman el monto del período.
          </p>
        </>
      )}
    </Bloque>
  );
}

// ── 3. Dinero del período ──

export function BloqueDinero({ dinero, comparacion, enlace }) {
  const { pedidosConSaldo: conSaldo } = dinero;
  return (
    <Bloque titulo="Dinero del período" className={estilos.completo}>
      <div className={estilos.cifras3}>
        <Cifra nombre="Monto de los pedidos" descripcion="Lo que suman los pedidos del período."
          valor={formatearPesos(dinero.monto)} prueba="valor-monto" variacion={dinero.variacionMonto} comparacion={comparacion} />
        <Cifra nombre="Pagado" descripcion="Abonos y pagos recibidos por esos pedidos." valor={formatearPesos(dinero.pagado)} prueba="valor-pagado">
          {dinero.porcentajePagado !== null && dinero.porcentajePagado !== undefined && (
            <>
              <p className={estilos.detalleCifra}>{formatearPorcentaje(dinero.porcentajePagado)} del monto</p>
              <span className={estilos.medidor} aria-hidden="true">
                <span style={{ width: `${Math.min(100, dinero.porcentajePagado)}%` }} />
              </span>
            </>
          )}
        </Cifra>
        <Cifra nombre="Saldo por cobrar" descripcion="Lo que todavía deben esos pedidos." valor={formatearPesos(dinero.saldo)} prueba="valor-saldo">
          <p className={estilos.detalleCifra}>
            {conSaldo === 0
              ? 'Ningún pedido del período tiene saldo pendiente.'
              : `${plural(conSaldo, 'Lo forma', 'Lo forman')} ${formatearCantidad(conSaldo)} ${plural(conSaldo, 'pedido', 'pedidos')} con saldo pendiente.`}
          </p>
          {conSaldo > 0 && (
            <span className={estilos.enlacesCifra}>
              {enlace && <Link to={enlace} className={estilos.enlaceCifra}>{conSaldo === 1 ? 'Ver el pedido' : `Ver los ${formatearCantidad(conSaldo)} pedidos`}</Link>}
            </span>
          )}
        </Cifra>
      </div>
    </Bloque>
  );
}

// ── 4. Tendencia mensual ──

const nombreMes = (mes) => conMayuscula(MESES[mes - 1]);

/** Un tope «redondo» para el eje: 1, 2, 2,5 o 5 por una potencia de 10. */
function topeRedondo(maximo) {
  const potencia = 10 ** Math.floor(Math.log10(maximo));
  return [1, 2, 2.5, 5, 10].map((f) => f * potencia).find((t) => t >= maximo);
}

function TablaTendencia({ series, meses, anio }) {
  const totales = series.map((_, s) => meses.reduce((suma, m) => suma + (m.valores[s] ?? 0), 0));
  return (
    <div className={estilos.marcoTabla} tabIndex={0} role="group" aria-label={`Tabla: ventas por mes de ${anio}`}>
      <table className={estilos.tabla}>
        <caption className="solo-lectores">Ventas por mes de {anio}, por categoría</caption>
        <thead>
          <tr>
            <th scope="col">Mes</th>
            {series.map((s) => <th key={s.clave} scope="col" className={estilos.numero}>{s.nombre}</th>)}
            <th scope="col" className={estilos.numero}>Total</th>
          </tr>
        </thead>
        <tbody>
          {meses.map((m) => (
            <tr key={m.mes}>
              <th scope="row">{nombreMes(m.mes)}</th>
              {series.map((s, i) => <td key={s.clave} className={`${estilos.numero} cifras`}>{m.futuro ? '—' : formatearPesos(m.valores[i] ?? 0)}</td>)}
              <td className={`${estilos.numero} cifras`}>{m.futuro ? '—' : formatearPesos(m.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total del año</th>
            {series.map((s, i) => <td key={s.clave} className={`${estilos.numero} cifras`}>{formatearPesos(totales[i])}</td>)}
            <td className={`${estilos.numero} cifras`}>{formatearPesos(meses.reduce((suma, m) => suma + m.total, 0))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/**
 * Columnas apiladas por categoría, una por mes. Se recorren con el puntero o, con el foco en el gráfico, con las flechas; el
 * mes elegido se anuncia en una región viva y se ve en un globo. El mes del período lleva una franja de fondo.
 */
function GraficoTendencia({ series, meses, anio, destacado }) {
  const id = useId();
  const [activo, setActivo] = useState(null);
  // Solo se anuncia lo que se recorre con el teclado: pasar el mouse no debe llenar de anuncios al lector de pantalla.
  const [porTeclado, setPorTeclado] = useState(false);
  const tope = topeRedondo(Math.max(1, ...meses.map((m) => m.total)));
  const mes = activo === null ? null : meses[activo];
  const detalle = mes
    ? `${nombreMes(mes.mes)} de ${anio}: ${mes.futuro ? 'aún no llega' : `${formatearPesos(mes.total)}${series.length > 1 ? `; ${series.map((s, i) => `${s.nombre} ${formatearPesos(mes.valores[i] ?? 0)}`).join('; ')}` : ''}`}`
    : '';

  function alTeclear(evento) {
    setPorTeclado(true);
    const mover = { ArrowRight: 1, ArrowLeft: -1 }[evento.key];
    if (evento.key === 'Home' || evento.key === 'End') {
      evento.preventDefault();
      setActivo(evento.key === 'Home' ? 0 : meses.length - 1);
    } else if (mover) {
      evento.preventDefault();
      setActivo((a) => Math.min(meses.length - 1, Math.max(0, (a ?? (mover > 0 ? -1 : meses.length)) + mover)));
    } else if (evento.key === 'Escape') {
      setActivo(null);
    }
  }

  return (
    <div className={estilos.figuraTendencia}>
      <div
        className={estilos.lienzo}
        role="group"
        tabIndex={0}
        aria-label={`Gráfico: ventas por mes de ${anio}`}
        aria-describedby={`${id}-uso`}
        onKeyDown={alTeclear}
        onFocus={() => setActivo((a) => (a === null ? (destacado ?? meses.length) - 1 : a))}
        onBlur={() => setActivo(null)}
        // Con el dedo, el globo queda hasta tocar otro mes (al levantar el dedo el puntero «sale» y se perdería).
        onPointerLeave={(evento) => evento.pointerType === 'mouse' && setActivo(null)}
      >
        <div className={estilos.guias} aria-hidden="true">
          <span style={{ bottom: '100%' }}><em>{formatearPesos(tope)}</em></span>
          <span style={{ bottom: '50%' }}><em>{formatearPesos(tope / 2)}</em></span>
          <span className={estilos.base} style={{ bottom: 0 }} />
        </div>
        <div className={estilos.trazado}>
        <ol className={estilos.columnas} aria-hidden="true">
          {meses.map((m, i) => (
            <li key={m.mes} onPointerEnter={() => { setPorTeclado(false); setActivo(i); }}
              className={[estilos.columna, m.mes === destacado && estilos.destacada, activo === i && estilos.activa, m.futuro && estilos.futura].filter(Boolean).join(' ')}>
              <span className={estilos.area}>
                {m.total > 0 && (
                  <span className={estilos.pila} style={{ height: `${(m.total / tope) * 100}%` }}>
                    {m.valores.map((v, s) => v > 0 && <span key={series[s].clave} style={{ flexGrow: v, background: series[s].color }} />)}
                  </span>
                )}
              </span>
              <span className={estilos.etiquetaMes}>
                <span className={estilos.mesLargo}>{m.etiqueta}</span>
                <span className={estilos.mesCorto}>{m.etiqueta.charAt(0).toUpperCase()}</span>
              </span>
            </li>
          ))}
        </ol>
        {mes && (
          <div className={[estilos.globo, activo < 2 && estilos.globoInicio, activo > meses.length - 3 && estilos.globoFin].filter(Boolean).join(' ')}
            style={{ left: `${((activo + 0.5) / meses.length) * 100}%` }} aria-hidden="true">
            <strong>{nombreMes(mes.mes)} de {anio}</strong>
            {mes.futuro ? <span>Aún no llega</span> : (
              <>
                {series.map((s, i) => (mes.valores[i] ?? 0) > 0 && (
                  <span key={s.clave} className={estilos.lineaGlobo}>
                    <span className={estilos.muestra} style={{ background: s.color }} />
                    {s.nombre}: <span className="cifras">{formatearPesos(mes.valores[i])}</span>
                  </span>
                ))}
                <span className={estilos.totalGlobo}>Total: <span className="cifras">{formatearPesos(mes.total)}</span></span>
              </>
            )}
          </div>
        )}
        </div>
      </div>
      <p id={`${id}-uso`} className="solo-lectores">Flechas izquierda y derecha para recorrer los meses; Inicio y Fin para ir a los extremos; Escape para cerrar.</p>
      <p role="status" className="solo-lectores">{porTeclado ? detalle : ''}</p>
    </div>
  );
}

export function BloqueTendencia({ tendencia, series, periodo }) {
  const [comoTabla, setComoTabla] = useState(false);
  const destacado = mesDestacado(periodo);
  const hayVentas = tendencia.meses.some((m) => m.total > 0);
  return (
    <Bloque titulo="Tendencia mensual" className={estilos.completo}>
      <div className={estilos.cabeceraBloque}>
        <p className={estilos.descripcionBloque}>{textoTendencia(tendencia, periodo)}</p>
        {hayVentas && (
          <Boton variante="secundario" tamano="compacto" onClick={() => setComoTabla((t) => !t)}>
            {comoTabla ? 'Ver como gráfico' : 'Ver como tabla'}
          </Boton>
        )}
      </div>
      {!hayVentas ? <p className={estilos.vacio}>No hubo ventas en {tendencia.anio}.</p> : (
        <>
          <ul className={estilos.leyendaCategorias} aria-label="Categorías">
            {series.map((s) => (
              <li key={s.clave}><span className={estilos.muestra} style={{ background: s.color }} aria-hidden="true" />{s.nombre}</li>
            ))}
          </ul>
          {comoTabla
            ? <TablaTendencia series={series} meses={tendencia.meses} anio={tendencia.anio} />
            : <GraficoTendencia series={series} meses={tendencia.meses} anio={tendencia.anio} destacado={destacado} />}
        </>
      )}
    </Bloque>
  );
}

// ── 5. Origen y conversión ──

const FILAS_ORIGEN = [['enLinea', 'En línea'], ['presenciales', 'Presencial']];

function FilaOrigen({ nombre, datos }) {
  return (
    <tr>
      <th scope="row">{nombre}</th>
      <td className={`${estilos.numero} cifras`}>{formatearCantidad(datos.solicitudes)}</td>
      <td className={`${estilos.numero} cifras`}>{formatearCantidad(datos.concretadas)}</td>
      <td className={estilos.columnaBarra}>
        <span className={estilos.celdaBarra}>
          <span className={estilos.pista} aria-hidden="true">
            {datos.tasa > 0 && <span className={estilos.rellenoTinta} style={{ width: `${Math.min(100, datos.tasa)}%` }} />}
          </span>
          <span className="cifras">{formatearPorcentaje(datos.tasa)}</span>
        </span>
      </td>
    </tr>
  );
}

export function BloqueOrigen({ origen }) {
  const { total } = origen;
  return (
    <Bloque titulo="Origen y conversión" className={estilos.completo}>
      <div className={estilos.origen}>
        <Cifra nombre="Solicitudes recibidas en el período" descripcion="En línea (desde la web) y presenciales (registradas en el taller)."
          valor={formatearCantidad(total.solicitudes)} prueba="valor-solicitudes" />
        <div>
          {total.solicitudes === 0 ? <p className={estilos.vacio}>No llegaron solicitudes en este período.</p> : (
            <div className={estilos.marcoTabla}>
              <table className={estilos.tabla}>
                <caption className="solo-lectores">Solicitudes del período por origen y cuántas pasaron a pedido</caption>
                <thead>
                  <tr>
                    <th scope="col">Origen</th>
                    <th scope="col" className={estilos.numero}>Solicitudes</th>
                    <th scope="col" className={estilos.numero}>Pasaron a pedido</th>
                    <th scope="col" className={estilos.columnaBarra}>Tasa de concreción</th>
                  </tr>
                </thead>
                <tbody>
                  {FILAS_ORIGEN.map(([clave, nombre]) => <FilaOrigen key={clave} nombre={nombre} datos={origen[clave]} />)}
                </tbody>
                <tfoot>
                  <FilaOrigen nombre="Total" datos={total} />
                </tfoot>
              </table>
            </div>
          )}
          <p className={estilos.nota}>
            Tasa de concreción: de las solicitudes recibidas en el período, cuántas ya tienen un pedido (no anulado).
          </p>
          <p className={estilos.detalleCifra}>
            {origen.respondidas === 0
              ? 'No se respondieron cotizaciones en el período.'
              : `Cotizaciones rechazadas: ${formatearCantidad(origen.rechazadas)} de ${formatearCantidad(origen.respondidas)} respondidas en el período (${formatearPorcentaje(origen.porcentajeRechazo)}).`}
          </p>
        </div>
      </div>
    </Bloque>
  );
}
