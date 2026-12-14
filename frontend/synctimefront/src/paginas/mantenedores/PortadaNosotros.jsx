import { useId, useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Aviso, Boton, Campo, Casilla, Dialogo, Enlace, Esqueleto, EstadoVacio, Insignia, Tarjeta } from '../../componentes/ui';
import { nosotros, testimonios } from '../../api/mantenedores';
import { useAvisos } from '../../avisos/Avisos';
import { useConsulta } from '../../utilidades/useConsulta';
import { hoyChile } from '../../utilidades/fechas';
import { mensajeFallaGestion } from '../compartidos/reautenticacion';
import { SubidaImagen } from './CamposVitrina';
import { erroresDeApi } from './reglasMantenedores';
import {
  ENCUADRES, HITO_VACIO, LIMITES_NOSOTROS, RESENA_GOOGLE_VACIA, aniosEnElOficio, hitoDesdeApi, hitoParaApi, resenaGoogleDesdeApi,
  resenaGoogleParaApi, resumenGoogleDesdeApi, resumenGoogleParaApi, tarjetaDesdeApi, tarjetaParaApi, trayectoriaDesdeApi,
  trayectoriaParaApi, validarHito, validarResenaGoogle, validarResumenGoogle, validarTarjeta, validarTrayectoria,
} from './reglasNosotros';
import { TALLER } from '../../configuracion/taller';
import { formatearFecha } from '../../utilidades/formato';
import estilos from './Mantenedores.module.css';

const anioActual = () => Number(hoyChile().slice(0, 4));
const MENSAJE_VERSION = 'Otra persona cambió esto mientras lo editabas. Cargamos lo último: revisa y vuelve a guardar.';

/**
 * Un formulario del contenido de la portada: valida como la API, guarda, muestra los errores de cada campo y, si otra
 * persona lo cambió (409 version_obsoleta), recarga lo último. `children` dibuja los campos con `campo(nombre)`.
 */
function FormularioPortada({ inicial, validar, guardar, alGuardar, textoGuardar = 'Guardar', pie, children }) {
  const { anunciar } = useAvisos();
  const [form, setForm] = useState(inicial);
  const [errores, setErrores] = useState({});
  const [estado, setEstado] = useState({ guardando: false, error: null });
  const [subiendo, setSubiendo] = useState(false);
  const refForm = useRef(null);

  const cambiar = (nombre, valor) => {
    setForm((actual) => ({ ...actual, [nombre]: valor }));
    setErrores((actual) => (actual[nombre] ? { ...actual, [nombre]: null } : actual));
  };
  const campo = (nombre) => ({
    name: nombre,
    value: form[nombre] ?? '',
    onChange: (e) => cambiar(nombre, e.target.value),
    error: errores[nombre] ?? undefined,
    disabled: estado.guardando,
  });

  function enfocar(conError) {
    const primero = Object.keys(conError)[0];
    requestAnimationFrame(() => refForm.current?.querySelector(`[name="${primero}"]`)?.focus());
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (estado.guardando || subiendo) return;
    const locales = validar(form);
    if (Object.keys(locales).length) {
      setErrores(locales);
      enfocar(locales);
      return;
    }
    setEstado({ guardando: true, error: null });
    try {
      const resultado = await guardar(form);
      setEstado({ guardando: false, error: null });
      alGuardar?.(resultado);
    } catch (falla) {
      if (falla?.estado === 400 && falla.errores && Object.keys(falla.errores).length) {
        const deApi = erroresDeApi(falla.errores);
        setErrores(deApi);
        setEstado({ guardando: false, error: null });
        enfocar(deApi);
        return;
      }
      const error = falla?.codigo === 'version_obsoleta'
        ? MENSAJE_VERSION
        : falla?.estado === 409 ? (falla.message || 'No se pudo guardar.') : mensajeFallaGestion(falla, 'No pudimos guardar.');
      setEstado({ guardando: false, error });
      // Versión vieja: se carga lo último (el formulario se vuelve a armar o se cierra), así que el aviso va aparte, donde no se pierde.
      if (falla?.codigo === 'version_obsoleta') {
        anunciar({ tono: 'aviso', titulo: MENSAJE_VERSION });
        alGuardar?.(null);
      }
    }
  }

  return (
    <form ref={refForm} className={estilos.formulario} onSubmit={enviar} noValidate>
      {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
      {children({ campo, form, cambiar, errores, deshabilitado: estado.guardando, alSubiendo: setSubiendo })}
      <div className={estilos.pieFicha}>
        {pie}
        <Boton type="submit" cargando={estado.guardando} textoCargando="Guardando…" disabled={subiendo}>{textoGuardar}</Boton>
      </div>
    </form>
  );
}

function Cargando() {
  return <Esqueleto alto="12rem" />;
}

/**
 * /panel/mantenedores/sobre-nosotros (fase 20): las tres tarjetas de «Sobre nosotros» (texto, foto y encuadre) y la
 * trayectoria del taller (formación, año de inicio y hasta cinco hitos). La portada muestra la trayectoria solo completa.
 */
export function PortadaNosotros() {
  const tarjetas = useConsulta('nosotros-tarjetas', nosotros.tarjetas);
  return (
    <div className={estilos.contenidoPortada}>
      <Tarjeta como="section" aria-labelledby="titulo-tarjetas-nosotros">
        <h2 id="titulo-tarjetas-nosotros" className={estilos.tituloSeccion}>Tarjetas de «Sobre nosotros»</h2>
        <p className={estilos.ayudaSeccion}>
          Misión, Nuestra Historia y Visión. Sin cifras ni años: la trayectoria va en su propio bloque, más abajo.
        </p>
        {tarjetas.error && <Aviso tono="peligro" titulo="No pudimos cargar las tarjetas." accion={<Boton variante="secundario" tamano="compacto" onClick={tarjetas.recargar}>Reintentar</Boton>} />}
        {!tarjetas.datos && !tarjetas.error && <Cargando />}
        <div className={estilos.listaFichas}>
          {(tarjetas.datos ?? []).map((t) => <FichaTarjetaNosotros key={`${t.orden}-${t.rowVersion}`} tarjeta={t} alCambiar={tarjetas.recargar} />)}
        </div>
      </Tarjeta>
      <BloqueTrayectoria />
    </div>
  );
}

function FichaTarjetaNosotros({ tarjeta, alCambiar }) {
  const { anunciar } = useAvisos();
  const idTitulo = useId();
  return (
    <section className={estilos.ficha} aria-labelledby={idTitulo}>
      <h3 id={idTitulo} className={estilos.tituloFicha}>{String(tarjeta.orden).padStart(2, '0')} · {tarjeta.titulo}</h3>
      <FormularioPortada
        inicial={tarjetaDesdeApi(tarjeta)}
        validar={validarTarjeta}
        guardar={(f) => nosotros.editarTarjeta(tarjeta.orden, tarjetaParaApi(f), tarjeta.rowVersion)}
        alGuardar={(r) => {
          if (r) anunciar({ tono: 'exito', titulo: `«${r.titulo}» quedó guardada` });
          alCambiar();
        }}
      >
        {({ campo, form, cambiar, errores, deshabilitado, alSubiendo }) => (
          <>
            <div className={estilos.dosColumnas}>
              <Campo etiqueta="Etiqueta" requerido maxLength={LIMITES_NOSOTROS.etiqueta} ayuda="Por ejemplo: 01 / PROPÓSITO." {...campo('etiqueta')} />
              <Campo etiqueta="Título" requerido maxLength={LIMITES_NOSOTROS.tituloTarjeta} {...campo('titulo')} />
            </div>
            <Campo etiqueta="Texto" como="textarea" rows={4} requerido maxLength={LIMITES_NOSOTROS.textoTarjeta} {...campo('texto')} />
            <SubidaImagen titulo="Foto de la tarjeta" ayuda="JPG, PNG o WebP. Sin foto se muestra un fondo con los colores del taller."
              imagen={form.imagen} error={errores.imagen} deshabilitado={deshabilitado} alSubiendo={alSubiendo}
              alCambiar={(imagen) => cambiar('imagen', imagen)} />
            <Campo etiqueta="Encuadre de la foto" como="select" ayuda="Qué parte de la foto se ve cuando la tarjeta está cerrada." {...campo('encuadre')}>
              {ENCUADRES.map((e) => <option key={e.valor} value={e.valor}>{e.texto}</option>)}
            </Campo>
          </>
        )}
      </FormularioPortada>
    </section>
  );
}

function BloqueTrayectoria() {
  const trayectoria = useConsulta('nosotros-trayectoria', nosotros.trayectoria);
  const hitos = useConsulta('nosotros-hitos', nosotros.hitos);
  const { anunciar } = useAvisos();
  const actual = anioActual();
  const datos = trayectoria.datos;
  const recargarTodo = () => {
    trayectoria.recargar();
    hitos.recargar();
  };

  return (
    <Tarjeta como="section" aria-labelledby="titulo-trayectoria">
      <div className={estilos.encabezadoSeccion}>
        <h2 id="titulo-trayectoria" className={estilos.tituloSeccion}>Trayectoria</h2>
        {datos && (datos.completa
          ? <Insignia tono="exito">Se muestra en la portada</Insignia>
          : <Insignia tono="neutro">Incompleta: no se muestra</Insignia>)}
      </div>
      <p className={estilos.ayudaSeccion}>
        Se muestra bajo las tarjetas cuando tiene formación, año de inicio y al menos un hito. Los años en el oficio se calculan solos.
      </p>
      {trayectoria.error && <Aviso tono="peligro" titulo="No pudimos cargar la trayectoria." accion={<Boton variante="secundario" tamano="compacto" onClick={trayectoria.recargar}>Reintentar</Boton>} />}
      {!datos && !trayectoria.error && <Cargando />}
      {datos && (
        <FormularioPortada
          key={datos.rowVersion}
          inicial={trayectoriaDesdeApi(datos)}
          validar={(f) => validarTrayectoria(f, actual)}
          guardar={(f) => nosotros.editarTrayectoria(trayectoriaParaApi(f), datos.rowVersion)}
          alGuardar={(r) => {
            if (r) anunciar({ tono: 'exito', titulo: 'La trayectoria quedó guardada' });
            trayectoria.recargar();
          }}
        >
          {({ campo, form }) => (
            <>
              <Campo etiqueta="Formación" como="textarea" rows={3} maxLength={LIMITES_NOSOTROS.formacion}
                ayuda="De quién o dónde aprendió el oficio." {...campo('formacion')} />
              <Campo etiqueta="Año de inicio en el oficio" inputMode="numeric" maxLength={4} autoComplete="off"
                ayuda={/^\d{4}$/.test(form.anioInicioOficio) && Number(form.anioInicioOficio) <= actual
                  ? `En la portada: ${aniosEnElOficio(Number(form.anioInicioOficio), actual)} años en el oficio.`
                  : `Entre ${LIMITES_NOSOTROS.anioMinimo} y ${actual}.`}
                {...campo('anioInicioOficio')} />
            </>
          )}
        </FormularioPortada>
      )}
      <ListaHitos consulta={hitos} anioActual={actual} alCambiar={recargarTodo} />
    </Tarjeta>
  );
}

function ListaHitos({ consulta, anioActual: actual, alCambiar }) {
  const { anunciar } = useAvisos();
  const [editando, setEditando] = useState(null); // null, 'nuevo' o el hito
  const [borrando, setBorrando] = useState(null);
  const [estadoBorrar, setEstadoBorrar] = useState({ borrando: false, error: null });
  const lista = consulta.datos ?? [];
  const lleno = lista.length >= LIMITES_NOSOTROS.maximoHitos;

  async function borrar() {
    setEstadoBorrar({ borrando: true, error: null });
    try {
      await nosotros.eliminarHito(borrando.idHito, borrando.rowVersion);
      anunciar({ tono: 'exito', titulo: `«${borrando.titulo}» se eliminó` });
      setBorrando(null);
      setEstadoBorrar({ borrando: false, error: null });
      alCambiar();
    } catch (falla) {
      // Versión vieja: reintentar con la misma versión fallaría siempre. Se cierra el diálogo y se carga lo último.
      if (falla?.codigo === 'version_obsoleta') {
        setBorrando(null);
        setEstadoBorrar({ borrando: false, error: null });
        anunciar({ tono: 'aviso', titulo: MENSAJE_VERSION });
        alCambiar();
        return;
      }
      setEstadoBorrar({ borrando: false, error: mensajeFallaGestion(falla, 'No pudimos eliminarlo.') });
    }
  }

  return (
    <section aria-labelledby="titulo-hitos" className={estilos.subseccion}>
      <div className={estilos.encabezadoSeccion}>
        <h3 id="titulo-hitos" className={estilos.tituloFicha}>Hitos ({lista.length} de {LIMITES_NOSOTROS.maximoHitos})</h3>
        <Boton variante="crear" tamano="compacto" iconoInicio={Plus} disabled={lleno || editando !== null}
          onClick={() => setEditando('nuevo')}>Agregar hito</Boton>
      </div>
      {lleno && <p className={estilos.motivo}>Ya hay cinco hitos: elimina uno para agregar otro.</p>}
      {consulta.error && <Aviso tono="peligro" titulo="No pudimos cargar los hitos." accion={<Boton variante="secundario" tamano="compacto" onClick={consulta.recargar}>Reintentar</Boton>} />}
      {!consulta.datos && !consulta.error && <Cargando />}
      {consulta.datos && lista.length === 0 && editando === null && (
        <EstadoVacio titulo="Todavía no hay hitos" descripcion="Agrega de 3 a 5 trabajos importantes, con su año y una frase." />
      )}
      <ol className={estilos.listaHitos}>
        {lista.map((h) => (
          <li key={h.idHito} className={estilos.filaHito}>
            {editando?.idHito === h.idHito
              ? <FormularioHito hito={h} anioActual={actual} alTerminar={(guardado) => { setEditando(null); if (guardado) alCambiar(); }} />
              : (
                <>
                  {h.imagen?.urlMiniatura
                    ? <img src={h.imagen.urlMiniatura} alt="" width="48" height="48" loading="lazy" className={estilos.miniatura} />
                    : <span className={estilos.sinImagen} aria-hidden="true" />}
                  <div className={estilos.textoHito}>
                    <strong className="cifras">{h.anio}</strong> · {h.titulo}
                    <span className={estilos.tenue}>{h.frase}</span>
                  </div>
                  <div className={estilos.accionesHito}>
                    <Boton variante="fantasma" tamano="compacto" iconoInicio={Pencil} disabled={editando !== null}
                      onClick={() => setEditando(h)} aria-label={`Editar «${h.titulo}»`}>Editar</Boton>
                    <Boton variante="peligro" tamano="compacto" iconoInicio={Trash2} disabled={editando !== null}
                      onClick={() => { setBorrando(h); setEstadoBorrar({ borrando: false, error: null }); }} aria-label={`Eliminar «${h.titulo}»`}>Eliminar</Boton>
                  </div>
                </>
              )}
          </li>
        ))}
      </ol>
      {editando === 'nuevo' && (
        <div className={estilos.ficha}>
          <FormularioHito anioActual={actual} alTerminar={(guardado) => { setEditando(null); if (guardado) alCambiar(); }} />
        </div>
      )}
      <Dialogo abierto={borrando !== null} alCerrar={() => !estadoBorrar.borrando && setBorrando(null)} titulo="¿Eliminar este hito?"
        descripcion={borrando ? `«${borrando.titulo}» (${borrando.anio}) deja de mostrarse en la portada.` : ''}
        pie={(
          <>
            <Boton variante="secundario" onClick={() => setBorrando(null)} disabled={estadoBorrar.borrando}>Cancelar</Boton>
            <Boton variante="peligro" onClick={borrar} cargando={estadoBorrar.borrando} textoCargando="Eliminando…">Eliminar</Boton>
          </>
        )}>
        {estadoBorrar.error && <Aviso tono="peligro" titulo={estadoBorrar.error} />}
      </Dialogo>
    </section>
  );
}

function FormularioHito({ hito = null, anioActual: actual, alTerminar }) {
  const { anunciar } = useAvisos();
  return (
    <FormularioPortada
      inicial={hito ? hitoDesdeApi(hito) : HITO_VACIO}
      validar={(f) => validarHito(f, actual)}
      guardar={(f) => (hito ? nosotros.editarHito(hito.idHito, hitoParaApi(f), hito.rowVersion) : nosotros.crearHito(hitoParaApi(f)))}
      alGuardar={(r) => {
        if (r) anunciar({ tono: 'exito', titulo: `«${r.titulo}» quedó guardado` });
        alTerminar(true);
      }}
      textoGuardar={hito ? 'Guardar hito' : 'Agregar hito'}
      pie={<Boton variante="secundario" onClick={() => alTerminar(false)}>Cancelar</Boton>}
    >
      {({ campo, form, cambiar, errores, deshabilitado, alSubiendo }) => (
        <>
          <div className={estilos.dosColumnas}>
            <Campo etiqueta="Año" requerido inputMode="numeric" maxLength={4} autoComplete="off"
              ayuda={`Entre ${LIMITES_NOSOTROS.anioMinimo} y ${actual}.`} {...campo('anio')} />
            <Campo etiqueta="Título o cliente" requerido maxLength={LIMITES_NOSOTROS.tituloHito} autoComplete="off" {...campo('titulo')} />
          </div>
          <Campo etiqueta="Frase" requerido maxLength={LIMITES_NOSOTROS.fraseHito} ayuda="Una oración: qué se hizo y por qué importa." {...campo('frase')} />
          <SubidaImagen titulo="Foto del hito (opcional)" ayuda="JPG, PNG o WebP. Se muestra pequeña junto al hito."
            imagen={form.imagen} error={errores.imagen} deshabilitado={deshabilitado} alSubiendo={alSubiendo}
            alCambiar={(imagen) => cambiar('imagen', imagen)} />
        </>
      )}
    </FormularioPortada>
  );
}

/**
 * /panel/mantenedores/testimonios (Fase 20, Fase 10): «Reseñas de Google». El dueño o un administrador copian a mano las reseñas
 * reales del perfil del taller (sin Google Cloud, $0) y la nota promedio con el total. Solo las publicadas se ven en la portada
 * (hasta seis, de la más reciente); sin reseñas ni nota, la sección no aparece.
 */
export function PanelResenasGoogle() {
  const consulta = useConsulta('testimonios-panel', testimonios.listar);
  const { anunciar } = useAvisos();
  const [editando, setEditando] = useState(null);
  const [borrando, setBorrando] = useState(null);
  const [estadoBorrar, setEstadoBorrar] = useState({ borrando: false, error: null });
  const lista = consulta.datos ?? [];

  async function borrar() {
    setEstadoBorrar({ borrando: true, error: null });
    try {
      await testimonios.eliminar(borrando.idTestimonio, borrando.rowVersion);
      anunciar({ tono: 'exito', titulo: `La reseña de ${borrando.autor} se eliminó` });
      setBorrando(null);
      setEstadoBorrar({ borrando: false, error: null });
      consulta.recargar();
    } catch (falla) {
      if (falla?.codigo === 'version_obsoleta') {
        setBorrando(null);
        setEstadoBorrar({ borrando: false, error: null });
        anunciar({ tono: 'aviso', titulo: MENSAJE_VERSION });
        consulta.recargar();
        return;
      }
      setEstadoBorrar({ borrando: false, error: mensajeFallaGestion(falla, 'No pudimos eliminarla.') });
    }
  }

  const terminar = (guardado) => {
    setEditando(null);
    if (guardado) consulta.recargar();
  };

  return (
    <div className={estilos.contenidoPortada}>
      <ResumenGoogle />
      <Tarjeta como="section" aria-labelledby="titulo-testimonios">
        <div className={estilos.encabezadoSeccion}>
          <h2 id="titulo-testimonios" className={estilos.tituloSeccion}>Reseñas de Google</h2>
          <Boton variante="crear" tamano="compacto" iconoInicio={Plus} disabled={editando !== null} onClick={() => setEditando('nuevo')}>
            Agregar reseña
          </Boton>
        </div>
        <p className={estilos.ayudaSeccion}>
          Copia aquí las reseñas reales del perfil del taller en Google. Las publicadas se ven en la portada (hasta seis, de la más reciente).{' '}
          <Enlace href={TALLER.resenaGoogle} externo>Abrir el perfil en Google</Enlace>
        </p>
        {consulta.error && <Aviso tono="peligro" titulo="No pudimos cargar las reseñas." accion={<Boton variante="secundario" tamano="compacto" onClick={consulta.recargar}>Reintentar</Boton>} />}
        {!consulta.datos && !consulta.error && <Cargando />}
        {editando === 'nuevo' && <div className={estilos.ficha}><FormularioResenaGoogle alTerminar={terminar} /></div>}
        {consulta.datos && lista.length === 0 && editando === null && (
          <EstadoVacio titulo="Todavía no hay reseñas" descripcion="Copia aquí las reseñas que el taller tiene en Google." />
        )}
        <ul className={estilos.listaHitos}>
          {lista.map((t) => (
            <li key={t.idTestimonio} className={estilos.filaHito}>
              {editando?.idTestimonio === t.idTestimonio
                ? <FormularioResenaGoogle resena={t} alTerminar={terminar} />
                : (
                  <>
                    <div className={estilos.textoHito}>
                      <strong>{t.autor}</strong>
                      <span className={estilos.tenue}>
                        <span aria-hidden="true">{'★'.repeat(t.estrellas)}{'☆'.repeat(5 - t.estrellas)}</span>
                        <span className="solo-lectores">{t.estrellas} de 5 estrellas</span>
                        {' · '}<span className="cifras">{formatearFecha(t.fecha)}</span>
                      </span>
                      {t.texto && <span className={estilos.tenue}>«{t.texto}»</span>}
                    </div>
                    {t.publicado ? <Insignia tono="exito">Publicada</Insignia> : <Insignia tono="neutro">Oculta</Insignia>}
                    <div className={estilos.accionesHito}>
                      <Boton variante="fantasma" tamano="compacto" iconoInicio={Pencil} disabled={editando !== null}
                        onClick={() => setEditando(t)} aria-label={`Editar la reseña de ${t.autor}`}>Editar</Boton>
                      <Boton variante="peligro" tamano="compacto" iconoInicio={Trash2} disabled={editando !== null}
                        onClick={() => { setBorrando(t); setEstadoBorrar({ borrando: false, error: null }); }} aria-label={`Eliminar la reseña de ${t.autor}`}>Eliminar</Boton>
                    </div>
                  </>
                )}
            </li>
          ))}
        </ul>
        <Dialogo abierto={borrando !== null} alCerrar={() => !estadoBorrar.borrando && setBorrando(null)} titulo="¿Eliminar esta reseña?"
          descripcion={borrando ? `La reseña de ${borrando.autor} se borra de la portada. En Google sigue igual.` : ''}
          pie={(
            <>
              <Boton variante="secundario" onClick={() => setBorrando(null)} disabled={estadoBorrar.borrando}>Cancelar</Boton>
              <Boton variante="peligro" onClick={borrar} cargando={estadoBorrar.borrando} textoCargando="Eliminando…">Eliminar</Boton>
            </>
          )}>
          {estadoBorrar.error && <Aviso tono="peligro" titulo={estadoBorrar.error} />}
        </Dialogo>
      </Tarjeta>
    </div>
  );
}

/** La nota promedio y el total del perfil en Google, tal como se ven allá («4,8 · 37 reseñas»). */
function ResumenGoogle() {
  const consulta = useConsulta('resumen-google', testimonios.resumen);
  const { anunciar } = useAvisos();
  if (consulta.error) {
    return <Aviso tono="peligro" titulo="No pudimos cargar la nota de Google." accion={<Boton variante="secundario" tamano="compacto" onClick={consulta.recargar}>Reintentar</Boton>} />;
  }
  if (!consulta.datos) return <Cargando />;
  return (
    <Tarjeta como="section" aria-labelledby="titulo-resumen-google">
      <h2 id="titulo-resumen-google" className={estilos.tituloSeccion}>Nota en Google</h2>
      <p className={estilos.ayudaSeccion}>La que muestra el perfil del taller. Déjalas vacías para no mostrar la nota en la portada.</p>
      <FormularioPortada
        key={consulta.datos.rowVersion}
        inicial={resumenGoogleDesdeApi(consulta.datos)}
        validar={validarResumenGoogle}
        guardar={(f) => testimonios.guardarResumen(resumenGoogleParaApi(f), consulta.datos.rowVersion)}
        alGuardar={(r) => {
          if (r) anunciar({ tono: 'exito', titulo: 'La nota de Google quedó guardada' });
          consulta.recargar();
        }}
        textoGuardar="Guardar nota"
      >
        {({ campo }) => (
          <div className={estilos.dosColumnas}>
            <Campo etiqueta="Nota en Google" inputMode="decimal" maxLength={3} autoComplete="off" ayuda="De 1,0 a 5,0; por ejemplo, 4,8." {...campo('notaPromedio')} />
            <Campo etiqueta="Total de reseñas" type="number" min={1} max={99999} step={1} inputMode="numeric" autoComplete="off" ayuda="El número que aparece junto a la nota." {...campo('totalResenas')} />
          </div>
        )}
      </FormularioPortada>
    </Tarjeta>
  );
}

function FormularioResenaGoogle({ resena = null, alTerminar }) {
  const { anunciar } = useAvisos();
  const hoy = hoyChile();
  return (
    <FormularioPortada
      inicial={resena ? resenaGoogleDesdeApi(resena) : RESENA_GOOGLE_VACIA}
      validar={(f) => validarResenaGoogle(f, hoy)}
      guardar={(f) => (resena
        ? testimonios.editar(resena.idTestimonio, resenaGoogleParaApi(f), resena.rowVersion)
        : testimonios.crear(resenaGoogleParaApi(f)))}
      alGuardar={(r) => {
        if (r) anunciar({ tono: 'exito', titulo: `La reseña de ${r.autor} quedó guardada` });
        alTerminar(true);
      }}
      textoGuardar={resena ? 'Guardar reseña' : 'Agregar reseña'}
      pie={<Boton variante="secundario" onClick={() => alTerminar(false)}>Cancelar</Boton>}
    >
      {({ campo, form, cambiar, deshabilitado }) => (
        <>
          <div className={estilos.dosColumnas}>
            <Campo etiqueta="Nombre en Google" requerido maxLength={LIMITES_NOSOTROS.autor} autoComplete="off"
              ayuda="Tal como aparece en la reseña." {...campo('autor')} />
            <Campo etiqueta="Fecha de la reseña" type="date" requerido max={hoy} ayuda="Si Google dice «hace 2 meses», usa una fecha aproximada." {...campo('fecha')} />
          </div>
          <Campo etiqueta="Estrellas" como="select" requerido {...campo('estrellas')}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={String(n)}>{`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}</option>)}
          </Campo>
          <Campo etiqueta="Reseña (opcional)" como="textarea" rows={3} maxLength={LIMITES_NOSOTROS.testimonio}
            ayuda="Cópiala tal cual. Si solo dejó estrellas, déjala vacía." {...campo('texto')} />
          <Casilla etiqueta="Publicar en la portada" checked={form.publicado} disabled={deshabilitado}
            onChange={(e) => cambiar('publicado', e.target.checked)} />
        </>
      )}
    </FormularioPortada>
  );
}
