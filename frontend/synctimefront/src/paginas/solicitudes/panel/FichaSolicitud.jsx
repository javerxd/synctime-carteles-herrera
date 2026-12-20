import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Pencil, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  Adjuntos, Aviso, Boton, Campo, Dialogo, Enlace, Esqueleto, EstadoSolicitud, ListaAdjuntos, Tarjeta, TEXTOS_ESTADO_SOLICITUD,
} from '../../../componentes/ui';
import { publico } from '../../../api/publico';
import { adjuntos as apiAdjuntos, solicitudes } from '../../../api/solicitudes';
import { useAvisos } from '../../../avisos/Avisos';
import { unirClases } from '../../../componentes/ui/clases';
import { formatearFechaHora } from '../../../utilidades/formato';
import { avisoExito, confirmarEliminar, confirmarEliminarAdjunto, confirmarGuardar, mostrarError } from '../../compartidos/alertas';
import { useSesion } from '../../../sesion/sesion';
import { useConsulta } from '../../../utilidades/useConsulta';
import { SeccionCotizacion } from '../../cotizaciones/SeccionCotizacion';
import { Comprobante } from '../Comprobante';
import { EditorItems } from '../EditorItems';
import { OrigenSolicitud } from '../OrigenSolicitud';
import {
  esEditable, itemsDesdeDetalles, LIMITES_SOLICITUD, nombreCompleto, numeroSolicitud,
} from '../reglasSolicitud';
import { useSolicitudEditable } from '../useSolicitudEditable';
import { registradaPor } from './reglasBandeja';
import estilosPanel from '../../panel/Panel.module.css';
import estilos from '../Solicitudes.module.css';

const textoEstado = (estado) => TEXTOS_ESTADO_SOLICITUD[estado] ?? estado;

/**
 * Fase 20 (decisión A): la solicitud llegó sin cuenta. Muestra lo que escribió quien la envió y, si el correo o el teléfono no
 * coinciden con la ficha del cliente al que se unió, lo avisa: puede ser otra persona con el mismo teléfono.
 */
function SolicitanteSinCuenta({ solicitante }) {
  const distintos = [solicitante.correoDistinto && 'el correo', solicitante.telefonoDistinto && 'el teléfono'].filter(Boolean);
  const frase = distintos.join(' y ');
  return (
    <div className={estilos.datosLaterales}>
      <h3 className={estilos.subtitulo}>Enviada sin cuenta</h3>
      {distintos.length > 0 && (
        <Aviso tono="aviso" titulo="Datos distintos">
          {`${frase.charAt(0).toUpperCase()}${frase.slice(1)} que escribió no ${distintos.length > 1 ? 'coinciden' : 'coincide'} con la ficha del cliente. `}
          Confírmalos antes de responder.
        </Aviso>
      )}
      <dl>
        <div className={estilos.dato}><dt>Nombre</dt><dd>{solicitante.nombre || '—'}</dd></div>
        <div className={estilos.dato}><dt>Correo</dt><dd>{solicitante.correo || '—'}</dd></div>
        <div className={estilos.dato}><dt>Teléfono</dt><dd>{solicitante.telefono || '—'}</dd></div>
      </dl>
    </div>
  );
}

/** Quién hizo el cambio de estado: { actor: 'personal' | 'cliente' | 'sistema', por: nombre }. */
function autorHistorial(h) {
  const por = typeof h.por === 'string' ? h.por : h.por?.nombre ? nombreCompleto(h.por) : '';
  if (h.actor === 'cliente') return por ? `${por} (cliente)` : 'El cliente';
  if (h.actor === 'sistema') return 'El sistema';
  return por || 'El personal';
}

/** Historial de estados y eventos (por ejemplo, un adjunto quitado), del más antiguo al más reciente. */
function Historial({ historial = [] }) {
  if (!historial.length) return <p className={estilos.ninguno}>Sin cambios registrados.</p>;
  const ordenado = [...historial].sort((a, b) => String(a.fechaChile ?? a.fecha).localeCompare(String(b.fechaChile ?? b.fecha)));
  return (
    <ol className={estilos.historial}>
      {ordenado.map((h, i) => (
        <li key={h.idHistorial ?? i} className={unirClases(estilos.paso, esEvento(h) && estilos.evento)}>
          {esEvento(h) ? (
            // El estado no cambió: es un evento (por ejemplo, «Se quitó el adjunto logo.pdf»).
            <p className={estilos.pasoEstado}>{h.motivo || 'Cambio en la solicitud'}</p>
          ) : (
            <p className={estilos.pasoEstado}>
              {h.estadoAnterior ? <>{textoEstado(h.estadoAnterior)} → </> : 'Creada como '}
              <strong>{textoEstado(h.estadoNuevo)}</strong>
            </p>
          )}
          <p className={estilos.pasoMeta}>
            <span className="cifras">{formatearFechaHora(h.fechaChile ?? h.fecha)}</span> · {autorHistorial(h)}
          </p>
          {h.motivo && !esEvento(h) && <p className={estilos.pasoMotivo}>Motivo: {h.motivo}</p>}
        </li>
      ))}
    </ol>
  );
}

const esEvento = (h) => Boolean(h.estadoAnterior) && h.estadoAnterior === h.estadoNuevo;

/** El aviso de una acción que no resultó. Si otra persona la cambió, ofrece cargar la versión actual. */
function AvisoFalla({ falla, alVerActual }) {
  if (!falla) return null;
  // Un 409 (otra persona la cambió o el estado ya no lo permite): la ficha ya se recargó detrás del diálogo.
  if (falla.estado === 409) {
    const obsoleta = falla.codigo === 'version_obsoleta';
    return (
      <Aviso tono="peligro" titulo={obsoleta ? 'Otra persona modificó esta solicitud' : falla.message || 'Esta acción ya no es posible'}
        accion={<Boton variante="secundario" tamano="compacto" iconoInicio={RotateCcw} onClick={alVerActual}>Ver versión actual</Boton>}>
        No se guardó nada. Ya cargamos la versión actual: revísala y vuelve a intentarlo si corresponde.
      </Aviso>
    );
  }
  return <Aviso tono="peligro" titulo={falla.message || 'No pudimos hacerlo. Inténtalo de nuevo.'} />;
}

/** Diálogo para rechazar con motivo obligatorio (10 a 500 caracteres). */
function DialogoRechazo({ solicitud, abierto, alCerrar, alRechazar }) {
  const [motivo, setMotivo] = useState('');
  const [intento, setIntento] = useState(false);
  const [estado, setEstado] = useState({ enviando: false, falla: null });
  const refMotivo = useRef(null);
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setEstado({ enviando: false, falla: null });
      setIntento(false);
    }
  }
  const largo = motivo.trim().length;
  const error = largo < LIMITES_SOLICITUD.motivoMinimo
    ? 'Escribe el motivo del rechazo, con al menos 10 caracteres. El cliente y el personal lo verán en el historial.'
    : largo > LIMITES_SOLICITUD.motivoMaximo ? 'Usa hasta 500 caracteres.' : null;

  async function enviar(evento) {
    evento.preventDefault();
    setIntento(true);
    if (error) {
      refMotivo.current?.focus();
      return;
    }
    setEstado({ enviando: true, falla: null });
    try {
      await alRechazar(motivo.trim());
      setEstado({ enviando: false, falla: null });
      setMotivo('');
      setIntento(false);
    } catch (falla) {
      setEstado({ enviando: false, falla });
      refMotivo.current?.focus();
    }
  }

  return (
    <Dialogo
      abierto={abierto}
      alCerrar={() => !estado.enviando && alCerrar()}
      titulo={`Rechazar la solicitud ${numeroSolicitud(solicitud)}`}
      descripcion="El motivo queda registrado en el historial, con tu nombre y la fecha."
      enfoqueInicial={refMotivo}
      ancho="32rem"
      pie={(
        <>
          <Boton variante="fantasma" onClick={alCerrar} disabled={estado.enviando}>Cancelar</Boton>
          <Boton type="submit" form="formulario-rechazo" variante="peligro" iconoInicio={Ban} cargando={estado.enviando} textoCargando="Rechazando…">
            Rechazar solicitud
          </Boton>
        </>
      )}
    >
      <form id="formulario-rechazo" className={estilosPanel.formulario} onSubmit={enviar} noValidate>
        <AvisoFalla falla={estado.falla} alVerActual={alCerrar} />
        <Campo ref={refMotivo} etiqueta="Motivo del rechazo" como="textarea" requerido rows={4} name="motivo" maxLength={LIMITES_SOLICITUD.motivoMaximo}
          ayuda="Entre 10 y 500 caracteres. Por ejemplo: «No fabricamos letreros de ese tamaño»." value={motivo}
          onChange={(e) => setMotivo(e.target.value)} onBlur={() => motivo && setIntento(true)}
          error={intento ? error ?? undefined : undefined} disabled={estado.enviando} />
      </form>
    </Dialogo>
  );
}

/** Edición de los letreros y la descripción, con control de concurrencia (If-Match). */
function EdicionSolicitud({ solicitud, productos, alCancelar, alGuardar, alRecargar }) {
  const {
    agregarItem, aplicarErroresApi, cambiarItem, comprobar, items, paraApi, propiedades, quitarItem, refFormulario, tocar, visibles,
  } = useSolicitudEditable({
    itemsIniciales: itemsDesdeDetalles(solicitud.detalles, productos),
    descripcionInicial: solicitud.descripcionGeneral ?? '',
    productos,
  });
  const [estado, setEstado] = useState({ guardando: false, error: null, conflicto: false });
  const refAviso = useRef(null);

  useEffect(() => {
    if (!estado.guardando && (estado.error || estado.conflicto)) refAviso.current?.focus();
  }, [estado]);

  async function guardar(evento) {
    evento.preventDefault();
    if (estado.guardando || !comprobar()) return;
    setEstado({ guardando: true, error: null, conflicto: false });
    try {
      const respuesta = await solicitudes.editar(solicitud.idSolicitud, paraApi(), solicitud.rowVersion);
      setEstado({ guardando: false, error: null, conflicto: false });
      alGuardar(respuesta);
    } catch (falla) {
      if (falla?.codigo === 'version_obsoleta') {
        setEstado({ guardando: false, error: falla.message, conflicto: true });
      } else if (aplicarErroresApi(falla)) {
        setEstado({ guardando: false, error: null, conflicto: false });
      } else {
        setEstado({ guardando: false, error: falla?.message || 'No pudimos guardar los cambios. Inténtalo de nuevo.', conflicto: false });
      }
    }
  }

  return (
    <form ref={refFormulario} className={estilosPanel.formulario} onSubmit={guardar} noValidate aria-labelledby="titulo-edicion">
      <h2 id="titulo-edicion" className={estilos.subtitulo}>Editar la solicitud</h2>
      {solicitud.estado === 'cotizado' && (
        <Aviso tono="aviso" titulo="Esta solicitud ya tiene una cotización pendiente">
          Al guardar, esa cotización quedará rechazada y la solicitud volverá a «Solicitada» para cotizarla de nuevo.
        </Aviso>
      )}
      <div ref={refAviso} tabIndex={-1} className={estilos.foco}>
        {estado.conflicto && (
          <Aviso tono="peligro" titulo="Otra persona modificó esta solicitud"
            accion={<Boton variante="secundario" tamano="compacto" iconoInicio={RotateCcw} onClick={alRecargar}>Cargar la versión actual</Boton>}>
            {estado.error && !/^Otra persona/.test(estado.error) ? `${estado.error} ` : ''}
            Tus cambios siguen aquí, pero no se guardaron. Si cargas la versión actual, se descartará lo que escribiste:
            copia antes lo que quieras conservar.
          </Aviso>
        )}
        {estado.error && !estado.conflicto && <Aviso tono="peligro" titulo={estado.error} />}
      </div>
      <EditorItems items={items} productos={productos} errores={visibles} alCambiar={cambiarItem}
        alTocar={tocar} alAgregar={agregarItem} alQuitar={quitarItem} deshabilitado={estado.guardando} />
      <Campo etiqueta="Descripción" como="textarea" requerido rows={5} maxLength={LIMITES_SOLICITUD.descripcionMaxima}
        disabled={estado.guardando} {...propiedades('descripcionGeneral')} />
      <div className={estilosPanel.pieFormulario}>
        <Boton variante="fantasma" onClick={alCancelar} disabled={estado.guardando}>Cancelar</Boton>
        <Boton type="submit" iconoInicio={Save} cargando={estado.guardando} textoCargando="Guardando…">Guardar cambios</Boton>
      </div>
    </form>
  );
}

/**
 * /panel/solicitudes/:id: ficha con el comprobante, los adjuntos (se abren en grande; el PDF se descarga),
 * el historial de estados y quién la registró. Todo el personal (RFU11) edita, adjunta, rechaza con motivo,
 * la devuelve a «Solicitada» o la elimina (borrado lógico); cada acción envía la versión vista (If-Match).
 * Desde la fase 8 trae la sección «Cotización»: cotizar, registrar la respuesta del cliente y crear el pedido.
 * Es el destino del botón «Ver solicitud» del correo al taller.
 */
export default function FichaSolicitud() {
  const { id } = useParams();
  const navegar = useNavigate();
  const { state } = useLocation();
  const { anunciar } = useAvisos();
  const { tieneRol } = useSesion();
  const esGestion = tieneRol('administrador', 'dueño');
  const consulta = useConsulta(`solicitud:${id}`, () => solicitudes.obtener(id));
  const [editando, setEditando] = useState(false);
  const [dialogo, setDialogo] = useState(null);
  const productos = useConsulta('productos', publico.productos);
  const refTitulo = useRef(null);
  const solicitud = consulta.datos;
  // Mientras sube un adjunto del personal (o justo después, hasta recargar), no se edita: la versión cambia.
  const [adjuntosOcupados, setAdjuntosOcupados] = useState(false);
  const firmaAdjuntos = useRef(null);
  const editable = solicitud && esEditable(solicitud.estado);
  const actualizando = adjuntosOcupados || consulta.recargando;

  /** Ejecuta una acción de estado; ante un 409 recarga la ficha (detrás del diálogo) y deja que el diálogo lo explique. */
  async function conRecargaEnConflicto(accion) {
    try {
      await accion();
    } catch (falla) {
      if (falla?.estado === 409) consulta.recargar();
      throw falla;
    }
  }

  // B11: el h1 recibe el foco cuando llegan los datos (y al cambiar de solicitud).
  const cargada = Boolean(solicitud);
  useEffect(() => {
    if (cargada) refTitulo.current?.focus();
  }, [id, cargada]);

  function terminarEdicion() {
    setEditando(false);
    requestAnimationFrame(() => refTitulo.current?.focus());
  }

  async function rechazar(motivo) {
    await conRecargaEnConflicto(() => solicitudes.cambiarEstado(id, { estado: 'rechazado', motivo }, solicitud.rowVersion));
    setDialogo(null);
    anunciar({ tono: 'exito', titulo: `Solicitud ${numeroSolicitud(solicitud)} rechazada`, texto: 'El motivo quedó en el historial.' });
    consulta.recargar();
  }

  // Fase 18: devolver y eliminar confirman con SweetAlert2 (alertas.js), como el resto de los mantenedores y los pedidos.
  async function devolver() {
    const confirmado = await confirmarGuardar({
      titulo: `¿Volver la solicitud ${numeroSolicitud(solicitud)} a «Solicitada»?`,
      texto: 'La cotización pendiente quedará rechazada y la solicitud se podrá cotizar de nuevo.',
      boton: 'Sí, volver a «Solicitada»',
    });
    if (!confirmado) return;
    try {
      await conRecargaEnConflicto(() => solicitudes.cambiarEstado(id, { estado: 'solicitado' }, solicitud.rowVersion));
    } catch (falla) {
      await mostrarError('No pudimos devolver la solicitud', falla?.message || 'Inténtalo de nuevo.');
      return;
    }
    avisoExito('La solicitud volvió a «Solicitada»');
    consulta.recargar();
  }

  async function eliminar() {
    const nombre = `Solicitud ${numeroSolicitud(solicitud)}`;
    if (!(await confirmarEliminar(nombre))) return;
    try {
      await conRecargaEnConflicto(() => solicitudes.eliminar(id, solicitud.rowVersion));
    } catch (falla) {
      await mostrarError('No pudimos eliminar la solicitud', falla?.message || 'Inténtalo de nuevo.');
      return;
    }
    avisoExito(`${nombre} eliminada`);
    navegar('/panel/solicitudes', { replace: true });
  }

  async function quitarAdjuntoSeguro(idAdjunto, elemento) {
    const esDelCliente = Boolean(elemento?.esDelCliente);
    if (esDelCliente && !esGestion) {
      await mostrarError('No permitido', 'Solo el dueño o un administrador puede eliminar un archivo enviado por el cliente.');
      return { cancelado: true };
    }
    const { confirmado, motivo } = await confirmarEliminarAdjunto({ nombre: elemento?.nombre, esDelCliente });
    if (!confirmado) return { cancelado: true };
    await conRecargaEnConflicto(() => solicitudes.quitarAdjunto(solicitud.idSolicitud, idAdjunto, solicitud.rowVersion, motivo));
    avisoExito('Archivo enviado a papelera', 'Podrá restaurarse durante 30 días.');
    consulta.recargar();
    return { cancelado: false };
  }

  async function restaurarAdjunto(adjunto) {
    try {
      await conRecargaEnConflicto(() => solicitudes.restaurarAdjunto(solicitud.idSolicitud, adjunto.idAdjunto, solicitud.rowVersion));
    } catch (falla) {
      await mostrarError('No pudimos restaurar el archivo', falla?.message || 'Inténtalo de nuevo.');
      return;
    }
    avisoExito(`«${adjunto.nombre}» restaurado`);
    consulta.recargar();
  }

  if (consulta.cargando) {
    return (
      <div className={estilosPanel.pagina}>
        <h1 ref={refTitulo} tabIndex={-1} className={estilosPanel.titulo}>Solicitud</h1>
        <p role="status" className="solo-lectores">Cargando la solicitud…</p>
        <Esqueleto lineas={8} />
      </div>
    );
  }

  if (!solicitud) {
    const noExiste = consulta.error?.estado === 404;
    return (
      <div className={estilosPanel.pagina}>
        <Enlace como={Link} to="/panel/solicitudes" className={estilos.volver}><ArrowLeft size={16} aria-hidden="true" />Solicitudes</Enlace>
        <h1 ref={refTitulo} tabIndex={-1} className={estilosPanel.titulo}>Solicitud</h1>
        <Aviso tono="peligro" titulo={noExiste ? 'No encontramos esta solicitud' : 'No pudimos cargar la solicitud'}
          accion={noExiste ? null : <Boton variante="secundario" tamano="compacto" onClick={consulta.recargar}>Reintentar</Boton>}>
          {noExiste ? 'Puede que se haya eliminado o que el número no sea correcto.' : consulta.error?.message}
        </Aviso>
      </div>
    );
  }

  return (
    <div className={estilosPanel.pagina}>
      <div className={estilosPanel.cabecera}>
        <div>
          <Enlace como={Link} to="/panel/solicitudes" className={estilos.volver}><ArrowLeft size={16} aria-hidden="true" />Solicitudes</Enlace>
          <h1 ref={refTitulo} tabIndex={-1} className={estilosPanel.titulo}>
            Solicitud <span className="cifras">{numeroSolicitud(solicitud)}</span>
          </h1>
          <div className={estilos.insignias}>
            <EstadoSolicitud estado={solicitud.estado} />
            <OrigenSolicitud origen={solicitud.origen} />
          </div>
        </div>
      </div>

      {state?.registrada && (
        <Aviso tono="exito" titulo={`Solicitud ${numeroSolicitud(solicitud)} registrada`}>
          {solicitud.cliente?.correo || solicitud.cliente?.email ? 'Le enviamos el comprobante al cliente. ' : ''}
          Si trajo su logo o diseño, adjúntalo más abajo.
        </Aviso>
      )}
      {consulta.error && <Aviso tono="peligro" titulo="No pudimos actualizar la ficha">{consulta.error.message}</Aviso>}

      <div className={estilos.fichaRejilla}>
        <div className={estilos.fichaPrincipal}>
          <Tarjeta como="section" className={estilos.seccion}>
            {editando ? (
              productos.datos ? (
                <EdicionSolicitud solicitud={solicitud} productos={productos.datos} alCancelar={terminarEdicion}
                  alRecargar={() => { consulta.recargar(); terminarEdicion(); }}
                  alGuardar={() => {
                    anunciar({ tono: 'exito', titulo: 'Guardamos los cambios de la solicitud' });
                    consulta.recargar();
                    terminarEdicion();
                  }} />
              ) : productos.error ? (
                <Aviso tono="peligro" titulo="No pudimos cargar los tipos de letrero"
                  accion={<Boton variante="secundario" tamano="compacto" onClick={productos.recargar}>Reintentar</Boton>} />
              ) : (
                <>
                  <p role="status" className="solo-lectores">Preparando la edición…</p>
                  <Esqueleto lineas={6} />
                </>
              )
            ) : (
              <>
                <h2 className="solo-lectores">Comprobante</h2>
                <Comprobante solicitud={solicitud} nivel={3} conContacto sinAdjuntos encabezado={false} />
              </>
            )}
          </Tarjeta>

          <SeccionCotizacion solicitud={solicitud} alCambiar={consulta.recargar} />

          <Tarjeta como="section" className={estilos.seccion}>
            {editable ? (
              <Adjuntos
                key={`${solicitud.idSolicitud}-${(solicitud.adjuntos ?? []).map((a) => a.idAdjunto).join(',')}`}
                titulo="Archivos adjuntos"
                descripcion={editando
                  ? 'Toca una miniatura para verla en grande; el botón «Eliminar» envía el archivo a papelera por 30 días.'
                  : 'Toca una miniatura para verla en grande; el PDF y los TIFF, SVG, EPS, RAW y AVIF se descargan. Para eliminar un archivo, pulsa «Editar solicitud».'}
                iniciales={solicitud.adjuntos ?? []}
                subir={(archivo, opciones) => solicitudes.subirAdjunto(solicitud.idSolicitud, archivo, opciones)}
                quitar={quitarAdjuntoSeguro}
                mostrarQuitar={editando}
                puedeQuitar={(a) => !a.esDelCliente || esGestion}
                estiloQuitarSeguro
                cargarMiniatura={apiAdjuntos.miniatura}
                cargarArchivo={apiAdjuntos.archivo}
                permitirVer
                alCambiar={(listos, { subiendo }) => {
                  // Subir o quitar un adjunto cambia la versión y suma una entrada al historial: se recarga la ficha.
                  const firma = listos.map((a) => a.idAdjunto).join(',');
                  if (firmaAdjuntos.current !== null && firmaAdjuntos.current !== firma) consulta.recargar();
                  firmaAdjuntos.current = firma;
                  setAdjuntosOcupados(subiendo);
                }}
              />
            ) : (
              <>
                <h2 className={estilos.subtitulo}>Archivos adjuntos{solicitud.adjuntos?.length ? ` (${solicitud.adjuntos.length})` : ''}</h2>
                <ListaAdjuntos adjuntos={solicitud.adjuntos ?? []} cargarMiniatura={apiAdjuntos.miniatura} cargarArchivo={apiAdjuntos.archivo} />
              </>
            )}
            {esGestion && (solicitud.adjuntosEliminados?.length ?? 0) > 0 && (
              <details>
                <summary className={estilos.nota}>Adjuntos eliminados ({solicitud.adjuntosEliminados.length}, retención 30 días)</summary>
                <ul className={estilos.historial}>
                  {solicitud.adjuntosEliminados.map((a) => (
                    <li key={a.idAdjunto} className={estilos.paso}>
                      <p className={estilos.pasoEstado}>
                        <strong>{a.nombre}</strong>{a.esDelCliente ? ' (cliente)' : ' (taller)'}
                      </p>
                      <p className={estilos.pasoMeta}>
                        <span className="cifras">{formatearFechaHora(a.fechaEliminacionChile)}</span>
                        {a.eliminadoPor ? ` · ${a.eliminadoPor}` : ''}
                      </p>
                      {a.motivoEliminacion && <p className={estilos.pasoMotivo}>Motivo: {a.motivoEliminacion}</p>}
                      <Boton variante="secundario" tamano="compacto" iconoInicio={RotateCcw} onClick={() => restaurarAdjunto(a)}>
                        Restaurar
                      </Boton>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Tarjeta>
        </div>

        <aside className={estilos.fichaLateral} aria-label="Acciones e historial">
          <Tarjeta como="section" className={estilos.seccion}>
            <h2 className={estilos.subtitulo}>Acciones</h2>
            {editable ? (
              <div className={estilos.acciones}>
                {!editando && (
                  <Boton variante="secundario" iconoInicio={Pencil} anchoCompleto
                    aria-disabled={actualizando ? 'true' : undefined}
                    onClick={() => !actualizando && setEditando(true)}>
                    Editar solicitud
                  </Boton>
                )}
                {actualizando && <p className={estilos.nota} role="status">Actualizando la ficha…</p>}
                {solicitud.estado === 'cotizado' && (
                  <Boton variante="fantasma" iconoInicio={RotateCcw} anchoCompleto onClick={devolver}>Volver a «Solicitada»</Boton>
                )}
                <Boton variante="peligro" iconoInicio={Ban} anchoCompleto onClick={() => setDialogo('rechazar')}>Rechazar con motivo</Boton>
              </div>
            ) : (
              <p className={estilos.explicacion}>
                Una solicitud {textoEstado(solicitud.estado).toLowerCase()} ya no se edita ni cambia de estado.
              </p>
            )}
            {(solicitud.estado === 'solicitado' || solicitud.estado === 'rechazado') && (
              <Boton variante="peligro" iconoInicio={Trash2} anchoCompleto onClick={eliminar}>Eliminar solicitud</Boton>
            )}
            <dl className={estilos.datosLaterales}>
              <div className={estilos.dato}><dt>Registrada por</dt><dd>{registradaPor(solicitud)}</dd></div>
              {solicitud.idCliente && (
                <div className={estilos.dato}>
                  <dt>Cliente</dt>
                  <dd><Enlace como={Link} to={`/panel/clientes/${solicitud.idCliente}`}>{nombreCompleto(solicitud.cliente)}</Enlace></dd>
                </div>
              )}
            </dl>
            {solicitud.solicitante && <SolicitanteSinCuenta solicitante={solicitud.solicitante} />}
          </Tarjeta>

          <Tarjeta como="section" className={estilos.seccion}>
            <h2 className={estilos.subtitulo}>Historial</h2>
            <Historial historial={solicitud.historial} />
          </Tarjeta>
        </aside>
      </div>

      <DialogoRechazo solicitud={solicitud} abierto={dialogo === 'rechazar'} alCerrar={() => setDialogo(null)} alRechazar={rechazar} />
    </div>
  );
}
