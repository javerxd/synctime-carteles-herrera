import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Power, PowerOff, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import { Aviso, Boton, Insignia, Tarjeta } from '../../componentes/ui';
import { ErrorApi } from '../../api/cliente';
import { vitrina } from '../../api/mantenedores';
import { useAvisos } from '../../avisos/Avisos';
import { useSesion } from '../../sesion/sesion';
import { avisoExito, confirmarEliminar, confirmarGuardar, mostrarError, pedirMotivo } from '../compartidos/alertas';
import { mensajeFallaGestion } from '../compartidos/reautenticacion';
import { MENSAJE_LOGO, puedeSerVisible, textoConflicto } from './reglasMantenedores';
import { baseDe } from './tipos';
import estilosPanel from '../panel/Panel.module.css';
import estilos from './Mantenedores.module.css';

export const MENSAJE_CAMBIOS = 'Guarda o descarta tus cambios en «Datos» antes de cambiar el estado: al hacerlo, la ficha se recarga.';

/**
 * Con cambios sin guardar en el formulario, los botones de estado quedan inactivos (siguen enfocables) y dicen
 * por qué. `propio`: si el botón ya tiene otro motivo para estar inactivo.
 */
function inactivo({ hayCambios, idCambios, propio = null, accion }) {
  const motivo = hayCambios ? idCambios : propio;
  const bloqueado = Boolean(motivo);
  return {
    'aria-disabled': bloqueado ? 'true' : undefined,
    'aria-describedby': motivo ?? undefined,
    className: bloqueado ? estilos.inactivo : undefined,
    onClick: bloqueado ? undefined : accion,
  };
}

function AvisoCambios({ hayCambios, id }) {
  return hayCambios ? <p id={id} className={estilos.motivo}>{MENSAJE_CAMBIOS}</p> : null;
}

/** Un 409 con el texto que corresponde (propio, ultimo_dueno, logo_sin_autorizacion), para el diálogo o el aviso. */
function conTexto(falla) {
  if (falla?.estado === 403 || falla?.estado === 429) return new ErrorApi({ estado: falla.estado, codigo: falla.codigo, mensaje: mensajeFallaGestion(falla) });
  if (falla?.estado !== 409 || falla.codigo === 'version_obsoleta') return falla;
  return new ErrorApi({ estado: 409, codigo: falla.codigo, mensaje: textoConflicto(falla) });
}

/**
 * Activar o desactivar (lo desactivado deja de ofrecerse en los formularios). Fase 18: desactivar pide el motivo, que
 * queda en la auditoría, y activar pide confirmación. Para el personal, desactivar además borra su acceso con rostro y
 * cierra sus sesiones. Nadie se desactiva a sí mismo.
 */
export function ZonaActivo({ tipo, registro, id, alCambiar, hayCambios = false }) {
  const { anunciar } = useAvisos();
  const { usuario } = useSesion();
  const [estado, setEstado] = useState({ enviando: false, error: null });
  const idMotivo = useId();
  const idCambios = useId();
  const activo = registro.activo !== false;
  const esPersonal = tipo.clave === 'personal';
  // La sesión expone el id del empleado como usuario.id (sesion.js, usuarioDesde).
  const esUnoMismo = esPersonal && Number(registro.idEmpleado) === Number(usuario?.id);
  const nombre = tipo.nombreDe(registro);

  async function cambiar(nuevoActivo, motivo) {
    try {
      await tipo.api.cambiarActivo(id, nuevoActivo, registro.rowVersion, motivo);
    } catch (falla) {
      if (falla?.estado === 409 || falla?.estado === 404) alCambiar();
      throw conTexto(falla);
    }
    anunciar({ tono: 'exito', titulo: nuevoActivo ? `${nombre} quedó activo` : `${nombre} quedó desactivado` });
    alCambiar();
  }

  // Fase 18: se confirma antes de llamar a la API; si se cancela, no se llama.
  async function directo(nuevoActivo) {
    let motivo;
    if (nuevoActivo) {
      if (!(await confirmarGuardar({ titulo: `¿Activar «${nombre}»?`, boton: 'Sí, activar' }))) return;
    } else {
      motivo = await pedirMotivo(esPersonal ? `Desactivar a «${nombre}»` : `Desactivar «${nombre}»`, {
        boton: 'Sí, desactivar',
        texto: esPersonal ? 'Se borrará su acceso con rostro y se cerrarán sus sesiones. Su historial se conserva.' : tipo.ayudaDesactivar,
      });
      if (motivo == null) return;
    }
    setEstado({ enviando: true, error: null });
    try {
      await cambiar(nuevoActivo, motivo);
      setEstado({ enviando: false, error: null });
    } catch (falla) {
      setEstado({
        enviando: false,
        error: falla?.codigo === 'version_obsoleta' ? 'Otra persona modificó este registro. Ya cargamos la versión actual: revísala y vuelve a intentarlo.' : falla?.message,
      });
    }
  }

  return (
    <Tarjeta como="section" aria-labelledby="titulo-estado">
      <div className={estilos.zona}>
        <h2 id="titulo-estado" className={estilosPanel.subtitulo}>Estado</h2>
        <p className={estilos.lineaEstado}>
          {activo ? <Insignia tono="exito">Activo</Insignia> : <Insignia tono="neutro">Inactivo</Insignia>}
          <span>
            {activo
              ? (esPersonal ? 'Puede ingresar al panel.' : 'Se ofrece en los formularios.')
              : (esPersonal ? 'No puede ingresar al panel.' : 'No se ofrece en los formularios. Lo ya registrado no cambia.')}
          </span>
        </p>
        {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
        <AvisoCambios hayCambios={hayCambios} id={idCambios} />
        {activo ? (
          <div className={estilos.accionZona}>
            <Boton variante={esPersonal ? 'peligro' : 'secundario'} iconoInicio={PowerOff} cargando={estado.enviando} textoCargando="Desactivando…"
              {...inactivo({ hayCambios, idCambios, propio: esUnoMismo ? idMotivo : null, accion: () => directo(false) })}
              aria-describedby={hayCambios ? `${idCambios} ${idMotivo}` : idMotivo}>
              {esPersonal ? 'Desactivar a esta persona' : `Desactivar ${tipo.singular}`}
            </Boton>
            <p id={idMotivo} className={estilos.motivo}>
              {esUnoMismo
                ? 'No puedes desactivarte a ti mismo. Pídeselo a otra persona de gestión.'
                : esPersonal ? 'Se borrará su acceso con rostro y se cerrarán sus sesiones.' : tipo.ayudaDesactivar}
            </p>
          </div>
        ) : (
          <div>
            <Boton variante="secundario" iconoInicio={Power} cargando={estado.enviando} textoCargando="Activando…"
              {...inactivo({ hayCambios, idCambios, accion: () => directo(true) })}>
              {esPersonal ? 'Activar a esta persona' : `Activar ${tipo.singular}`}
            </Boton>
          </div>
        )}
      </div>
    </Tarjeta>
  );
}

/**
 * Fase 18: eliminar lo que no tiene nada asociado (una categoría de prueba sin tipos de letrero, por ejemplo). Pide
 * confirmación antes de llamar a la API; si el registro está en uso, la API responde 409 en_uso y se explica.
 */
export function ZonaEliminar({ tipo, registro, id, hayCambios = false }) {
  const navegar = useNavigate();
  const [estado, setEstado] = useState({ enviando: false, error: null });
  const idAyuda = useId();
  const idCambios = useId();
  const nombre = tipo.nombreDe(registro);

  async function eliminar() {
    if (!(await confirmarEliminar(nombre))) return;
    setEstado({ enviando: true, error: null });
    try {
      await tipo.api.eliminar(id, registro.rowVersion);
    } catch (falla) {
      setEstado({ enviando: false, error: null });
      if (falla?.codigo === 'en_uso') {
        await mostrarError('No se puede eliminar', falla.message || tipo.ayudaEliminar);
        return;
      }
      setEstado({
        enviando: false,
        error: falla?.codigo === 'version_obsoleta'
          ? 'Otra persona modificó este registro. Recarga la página y vuelve a intentarlo.'
          : conTexto(falla)?.message ?? 'No pudimos eliminarlo.',
      });
      return;
    }
    avisoExito(`«${nombre}» quedó eliminado`);
    navegar(baseDe(tipo.clave), { replace: true });
  }

  return (
    <Tarjeta como="section" aria-labelledby="titulo-eliminar">
      <div className={estilos.zona}>
        <h2 id="titulo-eliminar" className={estilosPanel.subtitulo}>Eliminar</h2>
        {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
        <AvisoCambios hayCambios={hayCambios} id={idCambios} />
        <div className={estilos.accionZona}>
          <Boton variante="peligro" iconoInicio={Trash2} cargando={estado.enviando} textoCargando="Eliminando…"
            {...inactivo({ hayCambios, idCambios, accion: eliminar })} aria-describedby={hayCambios ? `${idCambios} ${idAyuda}` : idAyuda}>
            Eliminar {tipo.singular}
          </Boton>
          <p id={idAyuda} className={estilos.motivo}>{tipo.ayudaEliminar}</p>
        </div>
      </div>
    </Tarjeta>
  );
}

/**
 * La vitrina: autorización del logo del cliente (RNFO17, queda quién y cuándo) y si se muestra. Con logo y sin
 * autorización, «Mostrar en la vitrina» queda bloqueado y lo explica; la API responde 409 logo_sin_autorizacion.
 */
export function ZonaVitrina({ registro, id, alCambiar, hayCambios = false }) {
  const { anunciar } = useAvisos();
  const [estado, setEstado] = useState({ enviando: null, error: null });
  const idMotivo = useId();
  const idCambios = useId();
  const visible = Boolean(registro.visible);
  const sePuedeMostrar = puedeSerVisible(registro);

  async function cambiarVisible() {
    setEstado({ enviando: 'visible', error: null });
    try {
      await vitrina.cambiarVisible(id, !visible, registro.rowVersion);
      anunciar({ tono: 'exito', titulo: visible ? 'La publicación quedó oculta' : 'La publicación ya se ve en la vitrina' });
      setEstado({ enviando: null, error: null });
      alCambiar();
    } catch (falla) {
      if (falla?.estado === 409 || falla?.estado === 404) alCambiar();
      setEstado({
        enviando: null,
        error: falla?.codigo === 'version_obsoleta'
          ? 'Otra persona modificó esta publicación. Ya cargamos la versión actual: revísala y vuelve a intentarlo.'
          : conTexto(falla)?.message,
      });
    }
  }

  // Fase 18: se confirma con alertas.js antes de llamar a la API.
  async function autorizar(autorizado) {
    const confirmado = autorizado
      ? await confirmarGuardar({
        titulo: 'Registrar la autorización del cliente',
        texto: 'Confirma que el cliente autorizó mostrar su logo en la vitrina. Queda registrado quién lo registró y cuándo.',
        boton: 'Registrar autorización',
      })
      : await confirmarGuardar({
        titulo: 'Retirar la autorización',
        texto: 'Sin autorización, la publicación no se puede mostrar en la vitrina.',
        boton: 'Retirar autorización',
      });
    if (!confirmado) return;
    setEstado({ enviando: 'logo', error: null });
    try {
      await vitrina.autorizarLogo(id, autorizado, registro.rowVersion);
    } catch (falla) {
      if (falla?.estado === 409 || falla?.estado === 404) alCambiar();
      setEstado({ enviando: null, error: conTexto(falla)?.message ?? 'No pudimos registrar el cambio.' });
      return;
    }
    setEstado({ enviando: null, error: null });
    anunciar({ tono: 'exito', titulo: autorizado ? 'Autorización registrada' : 'Autorización retirada' });
    alCambiar();
  }

  return (
    <Tarjeta como="section" aria-labelledby="titulo-visibilidad">
      <div className={estilos.zona}>
        <h2 id="titulo-visibilidad" className={estilosPanel.subtitulo}>Autorización y visibilidad</h2>
        <AvisoCambios hayCambios={hayCambios} id={idCambios} />
        {registro.incluyeLogoCliente && (
          <div className={estilos.bloqueZona}>
            <p className={estilos.lineaEstado}>
              {registro.logoAutorizado
                ? <Insignia tono="exito" icono={ShieldCheck}>Autorización registrada</Insignia>
                : <Insignia tono="aviso" icono={ShieldOff}>Falta la autorización del cliente</Insignia>}
              <span>Lleva el logo de un cliente.</span>
            </p>
            <div className={estilos.accionZona}>
              {registro.logoAutorizado ? (
                <Boton variante="secundario" iconoInicio={ShieldOff} {...inactivo({ hayCambios, idCambios, accion: () => autorizar(false) })}>Retirar autorización</Boton>
              ) : (
                <Boton variante="secundario" iconoInicio={ShieldCheck} {...inactivo({ hayCambios, idCambios, accion: () => autorizar(true) })}>
                  Registrar autorización del cliente
                </Boton>
              )}
            </div>
          </div>
        )}
        <div className={estilos.bloqueZona}>
          <p className={estilos.lineaEstado}>
            {visible ? <Insignia tono="exito" icono={Eye}>Visible en la vitrina</Insignia> : <Insignia tono="neutro" icono={EyeOff}>Oculta</Insignia>}
          </p>
          {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
          <div className={estilos.accionZona}>
            {visible ? (
              <Boton variante="secundario" iconoInicio={EyeOff} cargando={estado.enviando === 'visible'} textoCargando="Ocultando…"
                {...inactivo({ hayCambios, idCambios, accion: cambiarVisible })}>
                Ocultar de la vitrina
              </Boton>
            ) : (
              <Boton variante="secundario" iconoInicio={Eye} cargando={estado.enviando === 'visible'} textoCargando="Publicando…"
                {...inactivo({ hayCambios, idCambios, propio: sePuedeMostrar ? null : idMotivo, accion: cambiarVisible })}>
                Mostrar en la vitrina
              </Boton>
            )}
            {!sePuedeMostrar && !visible && <p id={idMotivo} className={estilos.motivo}>{MENSAJE_LOGO}</p>}
          </div>
        </div>
      </div>
    </Tarjeta>
  );
}
