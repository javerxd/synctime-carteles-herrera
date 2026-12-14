import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { Aviso, Boton, Campo, Enlace, Esqueleto, Tarjeta } from '../../../componentes/ui';
import { publico } from '../../../api/publico';
import { clientes, solicitudes } from '../../../api/solicitudes';
import { useAvisos } from '../../../avisos/Avisos';
import { useSesion } from '../../../sesion/sesion';
import { useConsulta } from '../../../utilidades/useConsulta';
import { EditorItems } from '../EditorItems';
import { LIMITES_SOLICITUD, nombreCompleto, numeroSolicitud } from '../reglasSolicitud';
import { useSolicitudEditable } from '../useSolicitudEditable';
import { EDITAN_CLIENTES } from './reglasClientes';
import estilosPanel from '../../panel/Panel.module.css';
import estilos from '../Solicitudes.module.css';
import { fallaDeClave, useClaveIdempotencia } from '../../compartidos/useClaveIdempotencia';
import { ClienteNuevo, BuscarClienteExistente, ClienteElegido } from './ClientePresencial';

/**
 * /panel/solicitudes/nueva: registro presencial (RFS04). Primero se busca al cliente por teléfono o RUT y,
 * si no existe, se crea; luego se describen los letreros. Al registrar se abre la ficha, donde se adjuntan
 * los archivos que trajo el cliente. Las presenciales no avisan al taller; el cliente con correo recibe su
 * comprobante. `?cliente=ID` llega desde la ficha de un cliente.
 */
export default function RegistroPresencial() {
  const navegar = useNavigate();
  const [parametros] = useSearchParams();
  const idClienteInicial = parametros.get('cliente');
  const { tieneRol } = useSesion();
  const { anunciar } = useAvisos();
  const productos = useConsulta('productos', publico.productos);
  const clienteInicial = useConsulta(`cliente:${idClienteInicial ?? 'ninguno'}`, () => (idClienteInicial ? clientes.obtener(idClienteInicial) : null));
  const [cliente, setCliente] = useState(null);
  const {
    agregarItem, aplicarErroresApi, cambiarItem, comprobar, items, paraApi, propiedades, quitarItem, refFormulario, tocar, visibles,
  } = useSolicitudEditable({ productos: productos.datos });
  const [estado, setEstado] = useState({ enviando: false, error: null });
  const refError = useRef(null);
  const refSeccionSolicitud = useRef(null);
  // Fase 11: la misma clave en cada reintento de este formulario abierto.
  const idempotencia = useClaveIdempotencia();
  const puedeCrear = tieneRol(EDITAN_CLIENTES);

  // El cliente que llega desde su ficha queda elegido al cargarse.
  const [inicialAplicado, setInicialAplicado] = useState(false);
  if (!inicialAplicado && clienteInicial.datos) {
    setInicialAplicado(true);
    setCliente(clienteInicial.datos);
  }

  useEffect(() => {
    if (estado.error && !estado.enviando) refError.current?.focus();
  }, [estado]);

  function elegir(elegido) {
    setCliente(elegido);
    anunciar({ tono: 'exito', titulo: `Cliente: ${nombreCompleto(elegido)}` });
    requestAnimationFrame(() => refSeccionSolicitud.current?.querySelector('select, input, textarea')?.focus());
  }

  async function registrar(evento) {
    evento.preventDefault();
    if (estado.enviando || !comprobar()) return;
    setEstado({ enviando: true, error: null });
    try {
      const comprobante = await solicitudes.crear({ idCliente: cliente.idCliente, ...paraApi() }, { clave: idempotencia.clave });
      idempotencia.renovar();
      anunciar({ tono: 'exito', titulo: `Solicitud ${numeroSolicitud(comprobante)} registrada` });
      navegar(`/panel/solicitudes/${comprobante.idSolicitud}`, { state: { registrada: true } });
    } catch (falla) {
      const error = fallaDeClave(falla, idempotencia.renovar);
      if (aplicarErroresApi(error)) setEstado({ enviando: false, error: null });
      else setEstado({ enviando: false, error: error?.message || 'No pudimos registrar la solicitud. Inténtalo de nuevo.' });
    }
  }

  return (
    <div className={estilosPanel.pagina}>
      <div>
        <Enlace como={Link} to="/panel/solicitudes" className={estilos.volver}><ArrowLeft size={16} aria-hidden="true" />Solicitudes</Enlace>
        <h1 className={estilosPanel.titulo}>Registrar solicitud presencial</h1>
        <p className={estilosPanel.bajada}>Para quien pide en el local o por teléfono. Registra al cliente nuevo o busca uno existente para no duplicarlo.</p>
      </div>

      <div className={estilos.columnaFormulario}>
        {cliente ? (
          <Tarjeta como="section" aria-labelledby="titulo-cliente" className={estilos.seccion}>
            <h2 id="titulo-cliente" className={estilos.subtitulo}>1. Cliente</h2>
            <ClienteElegido cliente={cliente} alCambiar={() => setCliente(null)} />
          </Tarjeta>
        ) : (
          <>
            {idClienteInicial && clienteInicial.cargando && <Esqueleto lineas={2} />}
            {puedeCrear && (
              <Tarjeta como="section" aria-labelledby="titulo-cliente-nuevo" className={estilos.seccion}>
                <h2 id="titulo-cliente-nuevo" className={estilos.subtitulo}>1. Cliente nuevo</h2>
                <ClienteNuevo alCrear={elegir} />
              </Tarjeta>
            )}
            <Tarjeta como="section" aria-labelledby="titulo-cliente-buscar" className={estilos.seccion}>
              <h2 id="titulo-cliente-buscar" className={estilos.subtitulo}>1. Buscar cliente existente</h2>
              <BuscarClienteExistente alElegir={elegir} />
            </Tarjeta>
          </>
        )}

        <Tarjeta como="section" aria-labelledby="titulo-solicitud" className={estilos.seccion} ref={refSeccionSolicitud}>
          <h2 id="titulo-solicitud" className={estilos.subtitulo}>2. Letreros y descripción</h2>
          {!cliente ? (
            <p className={estilos.explicacion}>Elige o crea al cliente para describir lo que necesita.</p>
          ) : (
            <form ref={refFormulario} className={estilosPanel.formulario} onSubmit={registrar} noValidate>
              <EditorItems items={items} productos={productos.datos} cargandoProductos={productos.cargando}
                errores={visibles} alCambiar={cambiarItem} alTocar={tocar}
                alAgregar={agregarItem} alQuitar={quitarItem} deshabilitado={estado.enviando} />
              <Campo etiqueta="Descripción" como="textarea" requerido rows={4} maxLength={LIMITES_SOLICITUD.descripcionMaxima}
                ayuda="Requerimiento del cliente: textos, colores, instalación y plazos." disabled={estado.enviando}
                {...propiedades('descripcionGeneral')} />
              <p className={estilos.nota}>Los archivos que trajo el cliente se adjuntan en la ficha, después de registrar.</p>
              <div ref={refError} tabIndex={-1} className={estilos.foco}>
                {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
              </div>
              <div className={estilosPanel.pieFormulario}>
                <Boton type="submit" iconoInicio={Save} cargando={estado.enviando} textoCargando="Registrando…">Registrar solicitud</Boton>
              </div>
            </form>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}
