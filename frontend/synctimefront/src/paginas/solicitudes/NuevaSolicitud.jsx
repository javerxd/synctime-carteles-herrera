import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleCheck, Copy, Send } from 'lucide-react';
import { Adjuntos, Aviso, Boton, DESCRIPCION_ADJUNTOS, Esqueleto, Tarjeta } from '../../componentes/ui';
import { REGLAS_ADJUNTOS } from '../../componentes/ui/reglasAdjuntos';
import { cuenta as apiCuenta } from '../../api/cuenta';
import { publico } from '../../api/publico';
import { adjuntos as apiAdjuntos, misSolicitudes } from '../../api/solicitudes';
import { useAvisos } from '../../avisos/Avisos';
import { useSesion } from '../../sesion/sesion';
import { useConsulta } from '../../utilidades/useConsulta';
import { fallaDeClave, useClaveIdempotencia } from '../compartidos/useClaveIdempotencia';
import { Comprobante } from './Comprobante';
import { ContactoDirecto } from './ContactoDirecto';
import { EditorItems } from './EditorItems';
import { useSolicitudEditable } from './useSolicitudEditable';
import { itemVacio, numeroSolicitud } from './reglasSolicitud';
import estilos from './Solicitudes.module.css';

const textoBorradores = (n) => `${DESCRIPCION_ADJUNTOS} Recuperamos ${n === 1 ? 'el archivo' : `los ${n} archivos`} que subiste antes y no enviaste; quita los que no quieras.`;

/**
 * Lo que ve el cliente al terminar: el comprobante, también enviado a su correo. Fase 20, fase 7: «Enviar otra parecida» vuelve
 * al formulario con los mismos letreros, para cambiarlos sin llenar todo de nuevo.
 */
function SolicitudEnviada({ comprobante, alRepetir }) {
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
          <h1 ref={refTitulo} tabIndex={-1} className={estilos.titulo}>Recibimos tu solicitud {numeroSolicitud(comprobante)}</h1>
          <p className={estilos.bajada}>
            Te enviamos este comprobante a tu correo. Revisaremos lo que necesitas y te responderemos con una cotización.
          </p>
        </div>
      </div>
      <Tarjeta className={estilos.tarjetaComprobante}>
        <Comprobante solicitud={comprobante} />
      </Tarjeta>
      <div className={estilos.accionesPie}>
        <Boton como={Link} to="/cuenta/solicitudes" variante="secundario">Ver mis solicitudes</Boton>
        <Boton variante="secundario" iconoInicio={Copy} onClick={alRepetir}>Enviar otra parecida</Boton>
        <Boton como={Link} to="/" variante="fantasma">Volver a la portada</Boton>
      </div>
    </div>
  );
}

/**
 * /cuenta/solicitud y /cotizar con sesión (RFS04): el cliente describe sus letreros, adjunta su logo o diseño y envía. Fase 20:
 * ya no exige el correo confirmado. Termina en el comprobante. Si la regla contra solicitudes falsas lo frena,
 * muestra el contacto directo sin perder lo escrito. «Cotizar uno similar» llega con ?producto=&referencia=.
 *
 * Fase 20, fase 7 (revisión de usuarios): sin «Descripción general»; los archivos van dentro de cada letrero (hasta 5 entre
 * todos) y hasta 5 solicitudes por día (al pasar el tope, el aviso con el contacto directo).
 */
export default function NuevaSolicitud() {
  const [parametros] = useSearchParams();
  const productoInicial = parametros.get('producto');
  // La referencia viene en la dirección: se recorta igual donde se muestra y donde se escribe.
  const referencia = parametros.get('referencia')?.slice(0, 120) || null;
  // Fase 20: desde «Cotizar este servicio» de la portada.
  const servicio = parametros.get('servicio')?.slice(0, 80) || null;
  const { usuario } = useSesion();
  const datosCuenta = useConsulta('mi-cuenta', apiCuenta.obtener);
  const productos = useConsulta('productos', publico.productos);
  const { anunciar } = useAvisos();
  const {
    agregarItem, aplicarErroresApi, cambiarItem, comprobar, items, limpiarErrorApi, olvidar, paraApi, quitarItem, refFormulario,
    reiniciar, restaurado, tocar, visibles,
  } = useSolicitudEditable({
    productoInicial,
    detalleInicial: referencia ? `Me interesa un trabajo similar a «${referencia}». ` : servicio ? `Me interesa el servicio «${servicio}». ` : '',
    // Lo escrito (sin adjuntos) se guarda en esta pestaña y vuelve si el cliente sale y regresa.
    guardarEn: usuario?.id ? `synctime_solicitud_${usuario.id}` : null,
    productos: productos.datos,
    exigirDiseno: true,
  });
  // Los archivos que subió antes y no envió siguen como borradores: se muestran para verlos o quitarlos.
  const borradores = useConsulta('mis-adjuntos', misSolicitudes.borradores);
  const refEnviando = useRef(false);
  // Los archivos de cada letrero: { [clave]: { listos, subiendo } }.
  const [adjuntos, setAdjuntos] = useState({});
  // Tras «Enviar otra parecida» los borradores ya quedaron en la solicitud anterior: no se vuelven a ofrecer.
  const [conBorradores, setConBorradores] = useState(true);
  // Los borradores van al letrero que era el primero al abrir (si se quita, no reaparecen en otro con datos viejos).
  const refClaveBorradores = useRef(items[0]?.clave);
  const [estado, setEstado] = useState({ enviando: false, error: null, contacto: null, tope: false });
  const [comprobante, setComprobante] = useState(null);
  // Fase 11: la misma clave en cada reintento de este formulario; una nueva tras enviarlo.
  const idempotencia = useClaveIdempotencia();
  const refContacto = useRef(null);
  const refError = useRef(null);
  const enfocar = useRef(null);

  // Tras responder la API, el foco va al aviso que explica qué pasó.
  useEffect(() => {
    const destino = enfocar.current;
    if (!destino || estado.enviando) return;
    enfocar.current = null;
    ({ contacto: refContacto, error: refError })[destino]?.current?.focus();
  }, [estado]);

  function repetir() {
    reiniciar(items.map((item) => ({ ...item, clave: itemVacio().clave, opciones: { ...item.opciones } })));
    setAdjuntos({});
    setConBorradores(false);
    refEnviando.current = false;
    setEstado({ enviando: false, error: null, contacto: null });
    setComprobante(null);
  }

  if (comprobante) return <SolicitudEnviada comprobante={comprobante} alRepetir={repetir} />;

  const mostrarFormulario = !datosCuenta.cargando;
  const deLetrero = (clave) => adjuntos[clave]?.listos ?? [];
  // Solo cuentan los letreros que siguen en el formulario (uno quitado a mitad de una subida no deja nada pendiente).
  const subiendo = items.some((item) => adjuntos[item.clave]?.subiendo);

  async function enviar(evento) {
    evento.preventDefault();
    // Un ref (síncrono) evita un segundo envío por doble clic antes de que el estado se actualice.
    if (refEnviando.current) return;
    if (!comprobar()) return;
    if (subiendo) {
      enfocar.current = 'error';
      setEstado((e) => ({ ...e, error: 'Espera a que terminen de subir tus archivos y vuelve a enviar.' }));
      return;
    }
    refEnviando.current = true;
    setEstado({ enviando: true, error: null, contacto: null });
    try {
      const respuesta = await misSolicitudes.enviar({ ...paraApi((clave) => deLetrero(clave).map((a) => a.idAdjunto)), adjuntos: [] },
        { clave: idempotencia.clave });
      idempotencia.renovar();
      olvidar();
      anunciar({ tono: 'exito', titulo: `Recibimos tu solicitud ${numeroSolicitud(respuesta)}` });
      setComprobante(respuesta);
    } catch (falla) {
      refEnviando.current = false;
      const error = fallaDeClave(falla, idempotencia.renovar);
      if (error?.codigo === 'contacto_directo' || error?.codigo === 'tope_diario') {
        enfocar.current = 'contacto';
        setEstado({ enviando: false, error: null, contacto: error.message, tope: error.codigo === 'tope_diario' });
      } else if (aplicarErroresApi(error)) {
        setEstado({ enviando: false, error: null, contacto: null });
      } else {
        enfocar.current = 'error';
        setEstado({ enviando: false, error: error?.message || 'No pudimos enviar tu solicitud. Inténtalo de nuevo.', contacto: null });
      }
    }
  }

  return (
    <div className={estilos.paginaCliente}>
      <div>
        <h1 className={estilos.titulo}>Solicitar una cotización</h1>
        <p className={estilos.bajada}>Indica qué letreros necesitas y adjunta tu logo o diseño si lo tienes. Te responderemos con una cotización sin compromiso.</p>
      </div>

      {datosCuenta.cargando && (
        <Tarjeta>
          <p role="status" className="solo-lectores">Cargando…</p>
          <Esqueleto lineas={5} />
        </Tarjeta>
      )}

      {estado.contacto !== null && <ContactoDirecto ref={refContacto} explicacion={estado.tope ? estado.contacto : null} />}

      {mostrarFormulario && (
        <form ref={refFormulario} className={estilos.formulario} onSubmit={enviar} noValidate>
          {referencia && <p className={estilos.referencia}>Trabajo de referencia: <strong>{referencia}</strong></p>}
          {!referencia && servicio && <p className={estilos.referencia}>Servicio: <strong>{servicio}</strong></p>}
          {restaurado && conBorradores && (
            <p className={estilos.nota} role="status">Recuperamos lo que habías escrito en esta pestaña.</p>
          )}

          <Tarjeta como="section" aria-labelledby="titulo-letreros" className={estilos.seccion}>
            <h2 id="titulo-letreros" className={estilos.subtitulo}>Tus letreros</h2>
            <p className={estilos.explicacion}>En los letreros de medida libre, si no sabes las medidas exactas, déjalas en blanco o escribe unas aproximadas.</p>
            <EditorItems
              items={items}
              productos={productos.datos}
              cargandoProductos={productos.cargando}
              errores={visibles}
              alCambiar={cambiarItem}
              alTocar={tocar}
              alAgregar={agregarItem}
              alQuitar={quitarItem}
              deshabilitado={estado.enviando}
              disenoObligatorio
              adjuntosDe={(item, i) => {
                // Los archivos que subió antes y no envió vuelven en el primer letrero, para verlos o quitarlos.
                const conEstos = conBorradores && item.clave === refClaveBorradores.current;
                const iniciales = conEstos ? borradores.datos ?? [] : [];
                if (conEstos && borradores.cargando) {
                  return (
                    <>
                      <p role="status" className="solo-lectores">Cargando tus archivos…</p>
                      <Esqueleto forma="bloque" alto="9rem" />
                    </>
                  );
                }
                const usados = items.reduce((suma, otro) => (otro.clave === item.clave ? suma : suma + (adjuntos[otro.clave]?.total ?? 0)), 0);
                return (
                  <Adjuntos
                    titulo="Archivos de este letrero"
                    iniciales={iniciales}
                    descripcion={iniciales.length ? textoBorradores(iniciales.length) : `Tu logo o diseño. ${DESCRIPCION_ADJUNTOS}`}
                    maximo={Math.max(REGLAS_ADJUNTOS.maximo - usados, deLetrero(item.clave).length)}
                    subir={misSolicitudes.subirAdjunto}
                    quitar={misSolicitudes.quitarAdjunto}
                    cargarMiniatura={apiAdjuntos.miniatura}
                    cargarArchivo={apiAdjuntos.archivo}
                    deshabilitado={estado.enviando}
                    error={i === 0 ? visibles.adjuntos : undefined}
                    alCambiar={(listos, { subiendo: enCurso, total }) => {
                      setAdjuntos((actual) => ({ ...actual, [item.clave]: { listos, subiendo: enCurso, total } }));
                      limpiarErrorApi('adjuntos');
                    }}
                  />
                );
              }}
            />
            {productos.error && (
              <Aviso tono="peligro" titulo="No pudimos cargar los tipos de letrero"
                accion={<Boton variante="secundario" tamano="compacto" onClick={productos.recargar}>Reintentar</Boton>} />
            )}
          </Tarjeta>

          <div ref={refError} tabIndex={-1} className={estilos.foco}>
            {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
          </div>

          <div className={estilos.envio}>
            <Boton type="submit" iconoInicio={Send} cargando={estado.enviando} textoCargando="Enviando…">Enviar solicitud</Boton>
            {datosCuenta.datos?.correo && (
              <p className={estilos.nota}>Te enviaremos el comprobante a <strong>{datosCuenta.datos.correo}</strong>.</p>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
