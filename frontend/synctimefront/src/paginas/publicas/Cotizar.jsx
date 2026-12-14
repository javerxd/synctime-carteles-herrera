import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { CircleCheck, Send, UserPlus } from 'lucide-react';
import { Adjuntos, Aviso, Boton, Campo, Casilla, Enlace, Esqueleto, Tarjeta } from '../../componentes/ui';
import { descripcionAdjuntos, tipoLocal } from '../../componentes/ui/reglasAdjuntos';
import { publico } from '../../api/publico';
import { useAvisos } from '../../avisos/Avisos';
import { useSesion } from '../../sesion/sesion';
import { useConsulta } from '../../utilidades/useConsulta';
import { LIMITES, ORDEN_COTIZAR, validarContactoCotizar } from '../cuenta/reglasCuenta';
import { useFormulario } from '../cuenta/useFormulario';
import NuevaSolicitud from '../solicitudes/NuevaSolicitud';
import { ContactoDirecto } from '../solicitudes/ContactoDirecto';
import { EditorItems } from '../solicitudes/EditorItems';
import { useSolicitudEditable } from '../solicitudes/useSolicitudEditable';
import estilos from '../solicitudes/Solicitudes.module.css';
import estilosContacto from './contacto/FormularioContacto.module.css';

const VACIO = { nombre: '', apellido: '', telefono: '', correo: '', aceptaTerminosYPrivacidad: false, sitioWeb: '' };
/** Fase 20 (revisión): sin cuenta se adjuntan hasta 3 archivos, que viajan con el envío (no se suben antes). */
const MAXIMO_ARCHIVOS = 3;
const sinArchivos = () => new Map();
const versionDe = (documentos, tipo) => documentos?.find((d) => d.tipo === tipo)?.version ?? null;

/** Lo que ve quien envió sin cuenta: el aviso, a qué correo llegó el número y cómo crear su acceso para seguirla. */
function SolicitudRecibida({ mensaje, correo }) {
  const refTitulo = useRef(null);
  useEffect(() => {
    window.scrollTo?.(0, 0);
    refTitulo.current?.focus();
  }, []);
  return (
    <div className={estilos.paginaCliente}>
      <div className={estilos.exito}>
        <CircleCheck size={28} strokeWidth={1.75} aria-hidden="true" className={estilos.iconoExito} />
        <div>
          <h1 ref={refTitulo} tabIndex={-1} className={estilos.titulo}>Recibimos tu solicitud</h1>
          <p className={estilos.bajada}>{mensaje}</p>
        </div>
      </div>
      <Tarjeta className={estilos.seccion}>
        <h2 className={estilos.subtitulo}>¿Quieres seguirla en línea?</h2>
        <p className={estilos.explicacion}>
          Crea tu acceso con <strong>{correo}</strong>: te enviaremos un código a ese correo para elegir tu contraseña y verás
          esta solicitud en «Mis solicitudes».
        </p>
        <div>
          <Boton como={Link} to="/cuenta/recuperar" state={{ correo }} variante="secundario" iconoInicio={UserPlus}>Crear mi acceso</Boton>
        </div>
      </Tarjeta>
      <div className={estilos.accionesPie}>
        <Boton como={Link} to="/" variante="fantasma">Volver a la portada</Boton>
      </div>
    </div>
  );
}

/**
 * Fase 20 (revisión de la profesora Morelia): /cotizar, para pedir una cotización sin crear cuenta ni confirmar el correo. Con
 * sesión de cliente es el formulario de siempre (datos de su cuenta y adjuntos). El personal registra la solicitud presencial
 * desde el panel. «Cotizar este servicio» o «Cotizar uno similar» llegan con ?producto=&referencia=. Nunca muestra precios.
 */
export default function Cotizar() {
  const { esCliente, esPersonal, comprobando } = useSesion();
  const { search } = useLocation();
  if (comprobando) {
    return (
      <div className={estilos.paginaCliente}>
        <p role="status" className="solo-lectores">Cargando…</p>
        <Esqueleto lineas={6} />
      </div>
    );
  }
  if (esPersonal) return <Navigate to={`/panel/solicitudes/nueva${search}`} replace />;
  if (esCliente) return <NuevaSolicitud />;
  return <CotizarSinCuenta />;
}

function CotizarSinCuenta() {
  const [parametros] = useSearchParams();
  const { search } = useLocation();
  const productoInicial = parametros.get('producto');
  const referencia = parametros.get('referencia')?.slice(0, 120) || null;
  // Fase 20: desde «Cotizar este servicio» de la portada.
  const servicio = parametros.get('servicio')?.slice(0, 80) || null;
  const productos = useConsulta('productos', publico.productos);
  const documentos = useConsulta('documentos-legales', publico.documentosLegales);
  const { anunciar } = useAvisos();
  const contacto = useFormulario({ inicial: VACIO, validar: validarContactoCotizar, orden: ORDEN_COTIZAR });
  const solicitud = useSolicitudEditable({
    productoInicial,
    detalleInicial: referencia ? `Me interesa un trabajo similar a «${referencia}». ` : servicio ? `Me interesa el servicio «${servicio}». ` : '',
    guardarEn: 'synctime_solicitud_publica',
    productos: productos.datos,
    exigirDiseno: true,
  });
  const refEnviando = useRef(false);
  const [estado, setEstado] = useState({ enviando: false, error: null, contacto: null, avance: null });
  // Los archivos elegidos, en el orden en que se agregaron, con el letrero al que acompañan (fase 20, fase 7). La zona de
  // adjuntos de cada letrero los «sube» al instante a esta lista local.
  const refArchivos = useRef(sinArchivos());
  const refSiguiente = useRef(1);
  const [errorArchivos, setErrorArchivos] = useState(null);
  // Cuántos archivos lleva cada letrero: entre todos, hasta MAXIMO_ARCHIVOS.
  const [porLetrero, setPorLetrero] = useState({});
  const [recibida, setRecibida] = useState(null);
  const refContacto = useRef(null);
  const refError = useRef(null);
  const enfocar = useRef(null);

  useEffect(() => {
    const destino = enfocar.current;
    if (!destino || estado.enviando) return;
    enfocar.current = null;
    ({ contacto: refContacto, error: refError })[destino]?.current?.focus();
  }, [estado]);

  if (recibida) return <SolicitudRecibida mensaje={recibida.mensaje} correo={recibida.correo} />;

  function fallo(error) {
    enfocar.current = 'error';
    setEstado({ enviando: false, error, contacto: null, avance: null });
  }

  const agregarArchivoDe = (clave) => (archivo, { senal } = {}) => {
    const id = refSiguiente.current++;
    refArchivos.current.set(id, { archivo, clave });
    // Si la zona cancela el archivo antes de darlo por listo, no viaja con el envío.
    senal?.addEventListener('abort', () => refArchivos.current.delete(id), { once: true });
    setErrorArchivos(null);
    return Promise.resolve({ idAdjunto: id, tipo: tipoLocal(archivo), nombre: archivo.name, bytes: archivo.size, urlMiniatura: null });
  };

  function quitarArchivo(id) {
    refArchivos.current.delete(id);
    setErrorArchivos(null);
    return Promise.resolve();
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (refEnviando.current) return;
    // Se marcan los errores de las dos partes a la vez. Los letreros se comprueban al final porque van arriba: así su primer
    // error se queda con el foco.
    const contactoBien = contacto.comprobar();
    const letrerosBien = solicitud.comprobar();
    if (!letrerosBien || !contactoBien) return;
    const versionTerminos = versionDe(documentos.datos, 'terminos');
    const versionPrivacidad = versionDe(documentos.datos, 'privacidad');
    if (!versionTerminos || !versionPrivacidad) {
      documentos.recargar();
      fallo('No pudimos cargar los términos y la política de privacidad vigentes. Espera unos segundos y vuelve a enviar.');
      return;
    }

    refEnviando.current = true;
    // Solo los archivos de letreros que siguen en el formulario, cada uno con el número de su letrero.
    const numeros = new Map(solicitud.items.map((item, i) => [item.clave, i + 1]));
    const elegidos = [...refArchivos.current.values()].filter((a) => numeros.has(a.clave));
    const archivos = elegidos.map((a) => a.archivo);
    setEstado({ enviando: true, error: null, contacto: null, avance: archivos.length ? 0 : null });
    const { datos } = contacto;
    const cuerpo = {
      ...solicitud.paraApi(),
      nombre: datos.nombre.trim(),
      apellido: datos.apellido.trim(),
      telefono: datos.telefono.trim(),
      correo: datos.correo.trim(),
      aceptaTerminosYPrivacidad: datos.aceptaTerminosYPrivacidad,
      versionTerminos,
      versionPrivacidad,
      sitioWeb: datos.sitioWeb,
    };
    try {
      const respuesta = archivos.length
        ? await publico.enviarSolicitudConAdjuntos(cuerpo, archivos, {
          letreros: elegidos.map((a) => numeros.get(a.clave)),
          // De a 1 %: el formulario no se vuelve a dibujar por cada evento de la subida.
          alProgreso: (avance) => {
            const paso = Math.floor(avance * 100) / 100;
            setEstado((actual) => (actual.enviando && actual.avance !== paso ? { ...actual, avance: paso } : actual));
          },
        })
        : await publico.enviarSolicitud(cuerpo);
      solicitud.olvidar();
      anunciar({ tono: 'exito', titulo: 'Recibimos tu solicitud' });
      setRecibida({ mensaje: respuesta?.mensaje ?? 'Te contactaremos para conversar tu cotización.', correo: datos.correo.trim() });
    } catch (error) {
      refEnviando.current = false;
      const errorDeArchivos = error?.errores?.adjuntos?.[0] ?? (error?.codigo === 'archivo_muy_grande' ? error.message : null);
      setErrorArchivos(errorDeArchivos);
      if (error?.codigo === 'contacto_directo') {
        enfocar.current = 'contacto';
        setEstado({ enviando: false, error: null, contacto: error.message, avance: null });
      } else if (errorDeArchivos) {
        // El servidor revisa los archivos después de los datos: este error llega solo. El aviso general lo repite para que el
        // foco llegue a un mensaje que se lee.
        fallo(`Revisa los archivos adjuntos: ${errorDeArchivos}`);
      } else if ([contacto.aplicarErroresApi(error), solicitud.aplicarErroresApi(error)].some(Boolean)) {
        // Se pintan los errores de las dos partes; el foco pendiente de los letreros se aplica después y gana.
        setEstado({ enviando: false, error: null, contacto: null, avance: null });
      } else {
        if (error?.estado === 409) documentos.recargar();
        fallo(error?.message || 'No pudimos enviar tu solicitud. Inténtalo de nuevo.');
      }
    }
  }

  const deshabilitado = estado.enviando;
  const texto = (campo) => ({ ...contacto.propiedades(campo), disabled: deshabilitado });
  const { refFormulario: refLetreros } = solicitud;
  const { refFormulario: refDatos } = contacto;

  return (
    <div className={estilos.paginaCliente}>
      <div>
        <h1 className={estilos.titulo}>Solicitar una cotización</h1>
        <p className={estilos.bajada}>
          Indica qué letrero necesitas y cómo contactarte. No necesitas cuenta: te llamamos o escribimos por WhatsApp para
          conversar el diseño y el valor, sin compromiso.
        </p>
        <p className={estilos.nota}>
          ¿Solo tienes una pregunta rápida? <Enlace como={Link} to="/consultas">Escríbenos una consulta</Enlace>.
          {' '}¿Ya tienes cuenta? <Enlace como={Link} to="/ingresar" state={{ desde: { pathname: '/cotizar', search } }}>Ingresa</Enlace> y la verás en «Mis solicitudes».
        </p>
      </div>

      {estado.contacto !== null && <ContactoDirecto ref={refContacto} />}

      <form ref={refLetreros} className={estilos.formulario} onSubmit={enviar} noValidate>
        {referencia && <p className={estilos.referencia}>Trabajo de referencia: <strong>{referencia}</strong></p>}
        {!referencia && servicio && <p className={estilos.referencia}>Servicio: <strong>{servicio}</strong></p>}
        {solicitud.restaurado && <p className={estilos.nota} role="status">Recuperamos lo que habías escrito en esta pestaña.</p>}

        <Tarjeta como="section" aria-labelledby="titulo-letreros" className={estilos.seccion}>
          <h2 id="titulo-letreros" className={estilos.subtitulo}>Tu letrero</h2>
          <p className={estilos.explicacion}>En los letreros de medida libre, si no sabes las medidas exactas, déjalas en blanco o escribe unas aproximadas.</p>
          <EditorItems
            items={solicitud.items}
            productos={productos.datos}
            cargandoProductos={productos.cargando}
            errores={solicitud.visibles}
            alCambiar={solicitud.cambiarItem}
            alTocar={solicitud.tocar}
            alAgregar={solicitud.agregarItem}
            alQuitar={solicitud.quitarItem}
            deshabilitado={deshabilitado}
            disenoObligatorio
            adjuntosDe={(item, i) => {
              const usados = solicitud.items.reduce((suma, otro) => (otro.clave === item.clave ? suma : suma + (porLetrero[otro.clave] ?? 0)), 0);
              return (
                <Adjuntos
                  titulo="Archivos de este letrero"
                  descripcion={`Tu logo, diseño o una foto del lugar. ${descripcionAdjuntos(MAXIMO_ARCHIVOS)} entre todos los letreros. Se envían junto con la solicitud.`}
                  maximo={Math.max(MAXIMO_ARCHIVOS - usados, porLetrero[item.clave] ?? 0)}
                  subir={agregarArchivoDe(item.clave)}
                  quitar={quitarArchivo}
                  cargarMiniatura={() => Promise.reject(new Error('Sin vista previa'))}
                  cargarArchivo={() => Promise.reject(new Error('Sin descarga'))}
                  deshabilitado={deshabilitado}
                  error={i === 0 ? errorArchivos : undefined}
                  alCambiar={(_listos, { total }) => setPorLetrero((actual) => (actual[item.clave] === total ? actual : { ...actual, [item.clave]: total }))}
                />
              );
            }}
          />
          {productos.error && (
            <Aviso tono="peligro" titulo="No pudimos cargar los tipos de letrero"
              accion={<Boton variante="secundario" tamano="compacto" onClick={productos.recargar}>Reintentar</Boton>} />
          )}
        </Tarjeta>

        {/* Los datos de contacto tienen su propio formulario (useFormulario): su contenedor sirve para enfocar el primer error. */}
        <div ref={refDatos}>
        <Tarjeta como="section" aria-labelledby="titulo-contacto" className={estilos.seccion}>
          <h2 id="titulo-contacto" className={estilos.subtitulo}>Cómo contactarte</h2>
          <Campo etiqueta="Nombre" soloLetras requerido maxLength={LIMITES.nombre} autoComplete="given-name" {...texto('nombre')} />
          <Campo etiqueta="Apellido" soloLetras requerido maxLength={LIMITES.nombre} autoComplete="family-name" {...texto('apellido')} />
          <Campo etiqueta="Teléfono o WhatsApp" requerido type="tel" inputMode="tel" autoComplete="tel-national"
            ayuda="9 dígitos, por ejemplo 912345678." {...texto('telefono')} />
          <Campo etiqueta="Correo electrónico" requerido type="email" inputMode="email" maxLength={LIMITES.correo} autoComplete="email"
            ayuda="Te enviamos el número de tu solicitud." {...texto('correo')} />
          <Casilla
            name="aceptaTerminosYPrivacidad"
            aria-required="true"
            etiqueta="Leí y acepto los términos y condiciones y la política de privacidad"
            descripcion={(
              <>
                Obligatorio para enviar la solicitud. Léelos aquí: <Enlace como={Link} to="/terminos" externo>términos y
                condiciones</Enlace> y <Enlace como={Link} to="/privacidad" externo>política de privacidad</Enlace>.
              </>
            )}
            checked={contacto.datos.aceptaTerminosYPrivacidad}
            disabled={deshabilitado}
            onChange={(e) => { contacto.cambiar('aceptaTerminosYPrivacidad', e.target.checked); contacto.tocar('aceptaTerminosYPrivacidad'); }}
            error={contacto.visibles.aceptaTerminosYPrivacidad}
          />
          {/* Trampa para robots: fuera de la vista, del orden de tabulación y del árbol accesible (inert). */}
          <div className={estilosContacto.trampa} aria-hidden="true" inert>
            <label htmlFor="cotizar-sitio">Sitio web</label>
            <input id="cotizar-sitio" name="sitioWeb" tabIndex={-1} autoComplete="off" value={contacto.datos.sitioWeb}
              onChange={(e) => contacto.cambiar('sitioWeb', e.target.value)} />
          </div>
        </Tarjeta>
        </div>

        <div ref={refError} tabIndex={-1} className={estilos.foco}>
          {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
        </div>

        <div className={estilos.envio}>
          <Boton type="submit" iconoInicio={Send} cargando={estado.enviando}
            textoCargando={estado.avance === null ? 'Enviando…' : `Enviando… ${Math.round(estado.avance * 100)} %`}>
            Enviar solicitud
          </Boton>
        </div>
      </form>
    </div>
  );
}
