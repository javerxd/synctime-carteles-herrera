import { TALLER } from '../../configuracion/taller';
import { useRef, useState } from 'react';
import { AvisoConflicto } from '../compartidos/AvisoConflicto';
import { useConflictoDeVersion } from '../compartidos/useConflictoDeVersion';
import { Download, Printer, RefreshCw, Save } from 'lucide-react';
import { Aviso, Boton, Campo, Esqueleto, EstadoCartel, Tarjeta } from '../../componentes/ui';
import { panel } from '../../api/panel';
import { useAvisos } from '../../avisos/Avisos';
import { GESTION } from '../../estructuras/navegacion';
import { useSesion } from '../../sesion/sesion';
import { formatearFechaHora } from '../../utilidades/formato';
import { useConsulta } from '../../utilidades/useConsulta';
import { DisponibilidadEquipo } from '../local/DisponibilidadEquipo';
import { EditorHorario, HorarioLectura } from '../local/HorarioSemanal';
import { MiDisponibilidad } from '../local/MiDisponibilidad';
import { LIMITES_CARTEL } from '../local/reglasLocal';
import { diaDeHoy } from '../publicas/horario';
import { CodigoQr, descargarPng, descargarSvg } from './CodigoQr';
import { urlDelQr } from './reglasQr';
import { confirmarGuardar } from '../compartidos/alertas';
import estilos from './Panel.module.css';

const ID_QR = 'qr-portal';

/**
 * Estado del local (RFS02, fase 9): el cartel electrónico (lo da vuelta todo el personal), el horario semanal
 * (lo edita gestión), la disponibilidad propia de cada persona (RFU20) y, para gestión, la de todo el equipo.
 */
export default function EstadoLocal() {
  const { tieneRol } = useSesion();
  const esGestion = tieneRol(GESTION);
  // Fase 11: el cartel y el horario se leen con su versión (If-Match al guardar).
  const cartel = useConsulta('cartel-version', (senal) => panel.cartel({ senal }));
  const horarios = useConsulta('horario-version', (senal) => panel.horario({ senal }));
  const dias = horarios.datos?.dias;
  const qr = useConsulta('qr-puerta', (senal) => panel.qr({ senal }));
  const urlPortal = TALLER.urlPortal;
  const urlQr = qr.datos?.codigo ? urlDelQr(urlPortal, qr.datos.codigo) : null;
  const hoy = diaDeHoy();

  return (
    <div className={estilos.pagina}>
      <div className={`${estilos.cabecera} ${estilos.noImprimir}`}>
        <div>
          <h1 className={estilos.titulo}>Estado del local</h1>
          <p className={estilos.bajada}>Lo que ven los clientes en la portada y al escanear el código de la puerta.</p>
        </div>
      </div>

      <div className={estilos.dosPaneles}>
        <Tarjeta como="section" aria-labelledby="titulo-cartel" className={`${estilos.cartel} ${estilos.noImprimir}`}>
          <h2 id="titulo-cartel" className={estilos.subtitulo}>Cartel electrónico</h2>
          {cartel.cargando && <Esqueleto forma="bloque" alto="3rem" />}
          {cartel.error && <Aviso tono="peligro" titulo="No pudimos cargar el cartel">{cartel.error.message}</Aviso>}
          {cartel.datos && (
            <>
              <EstadoCartel abierto={cartel.datos.abiertoEnLocal} grande />
              <p>{cartel.datos.mensajeEstado}</p>
              {cartel.datos.tiempoEstimadoRegreso && <p className={estilos.bajada}>Regreso estimado: {cartel.datos.tiempoEstimadoRegreso}</p>}
              <p className={estilos.indicadorFormula}>Actualizado el {formatearFechaHora(cartel.datos.fechaUltimaModificacion)}</p>
              <DarVuelta key={`${cartel.datos.abiertoEnLocal}-${cartel.datos.fechaUltimaModificacion}`} actual={cartel.datos} releer={panel.cartel}
                alGuardar={cartel.recargar} />
            </>
          )}
        </Tarjeta>

        <Tarjeta como="section" aria-labelledby="titulo-qr" className={`${estilos.qr} zona-impresion`}>
          <h2 id="titulo-qr" className={estilos.subtitulo}>Código QR del portal</h2>
          {qr.cargando && <Esqueleto forma="bloque" alto="12rem" />}
          {qr.error && <Aviso tono="peligro" titulo="No pudimos cargar el código QR">{qr.error.message}</Aviso>}
          {urlQr && (
            <>
              <div className={estilos.qrImagen}>
                <CodigoQr texto={urlQr} titulo={`Código QR que abre ${urlPortal}`} idSvg={ID_QR} />
              </div>
              <p className={estilos.bajada}>Escanéalo para ver si estamos abiertos, el horario y nuestros trabajos. Lleva a <span className="cifras">{urlPortal}</span>.</p>
              <p className={estilos.indicadorFormula}>Generado el {formatearFechaHora(qr.datos.fechaGeneracion)}</p>
              <div className={`${estilos.acciones} ${estilos.noImprimir}`}>
                <Boton variante="secundario" tamano="compacto" iconoInicio={Download} onClick={() => descargarPng(ID_QR, 'qr-letreria-los-herrera')}>Descargar PNG</Boton>
                <Boton variante="secundario" tamano="compacto" iconoInicio={Download} onClick={() => descargarSvg(ID_QR, 'qr-letreria-los-herrera')}>Descargar SVG</Boton>
                <Boton variante="secundario" tamano="compacto" iconoInicio={Printer} onClick={() => window.print()}>Imprimir</Boton>
                {esGestion && <RegenerarQr codigoActual={qr.datos.codigo} alRegenerar={qr.recargar} />}
              </div>
            </>
          )}
        </Tarjeta>
      </div>

      <Tarjeta como="section" aria-labelledby="titulo-horario" className={estilos.noImprimir}>
        <h2 id="titulo-horario" className={estilos.subtitulo}>Horario semanal</h2>
        {horarios.cargando && <Esqueleto lineas={7} />}
        {horarios.error && <Aviso tono="peligro" titulo="No pudimos cargar el horario">{horarios.error.message}</Aviso>}
        {dias && (esGestion
          ? (
            <EditorHorario key={horarios.datos.rowVersion ?? JSON.stringify(dias)} dias={dias} rowVersion={horarios.datos.rowVersion}
              releer={panel.horario} alGuardar={horarios.recargar} />
          )
          : (
            <>
              <HorarioLectura dias={dias} hoy={hoy} />
              <p className={estilos.indicadorFormula}>Lo cambian el dueño o el administrador.</p>
            </>
          ))}
      </Tarjeta>

      <Tarjeta como="section" aria-labelledby="titulo-disponibilidad" className={estilos.noImprimir}>
        <h2 id="titulo-disponibilidad" className={estilos.subtitulo}>Mi disponibilidad</h2>
        <p className={`${estilos.bajada} ${estilos.bajadaSeccion}`}>
          Las franjas en que atiendes cada semana. La portada muestra las del equipo juntas, sin nombres.
        </p>
        {dias && <MiDisponibilidad horario={dias} />}
        {horarios.cargando && <Esqueleto lineas={4} />}
      </Tarjeta>

      {esGestion && (
        <Tarjeta como="section" aria-labelledby="titulo-equipo" className={estilos.noImprimir}>
          <h2 id="titulo-equipo" className={estilos.subtitulo}>Disponibilidad del equipo</h2>
          <DisponibilidadEquipo />
        </Tarjeta>
      )}
    </div>
  );
}

/**
 * Dar vuelta el cartel (todo el personal). Fase 11: con la versión vista (If-Match); si otra persona lo cambió,
 * lo escrito se queda y se ofrece guardar sobre la versión actual o descartar.
 *
 * Fase 20 (Personal): sin el select «Estado»: solo «Dar vuelta el cartel» lo cambia. El mensaje y el regreso
 * estimado siempre se ven, pero mientras el local está abierto no se escriben; con el local cerrado se editan y se
 * guardan con «Guardar mensaje».
 */
const MENSAJE_ABIERTO = 'Local abierto y atendiendo';
const MENSAJE_CERRADO = 'Salimos a una instalación en terreno';

function DarVuelta({ actual, releer, alGuardar }) {
  const { anunciar } = useAvisos();
  const version = useConflictoDeVersion({ releer, versionInicial: actual.rowVersion });
  const abierto = actual.abiertoEnLocal;
  const [mensaje, setMensaje] = useState(actual.mensajeEstado ?? '');
  const [regreso, setRegreso] = useState(actual.tiempoEstimadoRegreso ?? '');
  const [guardando, setGuardando] = useState(null);
  const [errorMensaje, setErrorMensaje] = useState(null);
  const [errorGuardado, setErrorGuardado] = useState(null);
  const refMensaje = useRef(null);
  const pendiente = useRef(null);

  async function guardar(cambio, sobreActual = false) {
    if (guardando) return;
    pendiente.current = cambio;
    setGuardando(cambio.tipo);
    setErrorMensaje(null);
    setErrorGuardado(null);
    try {
      await panel.actualizarCartel(cambio.cuerpo, sobreActual ? version.version : actual.rowVersion);
      version.olvidar();
      anunciar({
        tono: 'exito',
        titulo: cambio.tipo === 'mensaje' ? 'Mensaje guardado' : cambio.cuerpo.abiertoEnLocal ? 'El cartel dice Abierto' : 'El cartel dice Cerrado',
      });
      alGuardar();
    } catch (e) {
      if (e?.codigo === 'version_obsoleta') version.detectar();
      else setErrorGuardado(e?.message || 'No pudimos guardar el cartel.');
    } finally {
      setGuardando(null);
    }
  }

  function darVuelta() {
    const abrir = !abierto;
    guardar({
      tipo: 'vuelta',
      cuerpo: { abiertoEnLocal: abrir, mensajeEstado: abrir ? MENSAJE_ABIERTO : MENSAJE_CERRADO, tiempoEstimadoRegreso: null },
    });
  }

  function guardarMensaje(evento) {
    evento?.preventDefault();
    if (!mensaje.trim()) {
      setErrorMensaje('Escribe el mensaje que verán los clientes.');
      refMensaje.current?.focus();
      return;
    }
    guardar({
      tipo: 'mensaje',
      // Abierto, el mensaje se cambia igual; el regreso estimado solo tiene sentido con el local cerrado.
      cuerpo: { abiertoEnLocal: abierto, mensajeEstado: mensaje.trim(), tiempoEstimadoRegreso: abierto ? null : regreso.trim() || null },
    });
  }

  function descartar() {
    const vigente = version.conflicto?.actual;
    version.olvidar();
    if (vigente) {
      setMensaje(vigente.mensajeEstado ?? '');
      setRegreso(vigente.tiempoEstimadoRegreso ?? '');
    }
    alGuardar();
  }

  const vigente = version.conflicto?.actual;

  return (
    <form className={estilos.formulario} onSubmit={guardarMensaje} noValidate>
      <Campo ref={refMensaje} name="mensaje" etiqueta="Mensaje para los clientes" maxLength={LIMITES_CARTEL.mensaje} value={mensaje}
        onChange={(e) => setMensaje(e.target.value)} error={errorMensaje} disabled={Boolean(guardando)} />
      <Campo name="regreso" etiqueta="Regreso estimado" maxLength={LIMITES_CARTEL.regreso} value={regreso} onChange={(e) => setRegreso(e.target.value)}
        disabled={abierto || Boolean(guardando)} ayuda={abierto ? 'Se escribe cuando el local está cerrado.' : 'Por ejemplo: 16:30, o mañana a las 9:00'} />
      <AvisoConflicto conflicto={version.conflicto} entidad="el cartel" guardando={Boolean(guardando)} refAccion={version.refAccion}
        resumen={vigente ? `dice «${vigente.abiertoEnLocal ? 'Abierto' : 'Cerrado'}»: ${vigente.mensajeEstado ?? ''}` : null}
        alGuardarSobre={() => pendiente.current && guardar(pendiente.current, true)} alReintentar={version.detectar} alDescartar={descartar} />
      {errorGuardado && <Aviso tono="peligro" titulo="No pudimos guardar el cartel">{errorGuardado}</Aviso>}
      <div className={estilos.acciones}>
        <Boton iconoInicio={RefreshCw} cargando={guardando === 'vuelta'} textoCargando="Guardando…" onClick={darVuelta}
          aria-disabled={guardando === 'mensaje' ? 'true' : undefined}>
          Dar vuelta el cartel
        </Boton>
        <Boton type="submit" variante="secundario" iconoInicio={Save} cargando={guardando === 'mensaje'} textoCargando="Guardando…"
          aria-disabled={guardando === 'vuelta' ? 'true' : undefined}>
          Guardar mensaje
        </Boton>
      </div>
    </form>
  );
}

/**
 * Fase 20 (Personal): regenerar el QR pide confirmación; el código anterior deja de servir (quien lo escanee ve que
 * ya no está vigente y un enlace a la portada). Solo gestión.
 */
function RegenerarQr({ codigoActual, alRegenerar }) {
  const { anunciar } = useAvisos();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  async function regenerar() {
    if (enviando) return;
    const confirmado = await confirmarGuardar({
      titulo: '¿Regenerar el código QR?',
      texto: 'El QR impreso que está en la puerta dejará de servir. Tendrás que imprimir y pegar el nuevo.',
      boton: 'Sí, regenerar',
    });
    if (!confirmado) return;
    setEnviando(true);
    setError(null);
    try {
      await panel.regenerarQr(codigoActual);
      anunciar({ tono: 'exito', titulo: 'Código QR nuevo', texto: 'El anterior ya no sirve. Descarga o imprime el nuevo.' });
      alRegenerar();
    } catch (e) {
      setError(e?.message || 'No pudimos regenerar el código QR.');
      // 409 qr_cambiado: otra persona lo regeneró; se muestra el vigente.
      if (e?.codigo === 'qr_cambiado') alRegenerar();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Boton variante="peligro" tamano="compacto" iconoInicio={RefreshCw} cargando={enviando} textoCargando="Regenerando…" onClick={regenerar}>
        Regenerar QR
      </Boton>
      {error && <Aviso tono="peligro" titulo={error} />}
    </>
  );
}
