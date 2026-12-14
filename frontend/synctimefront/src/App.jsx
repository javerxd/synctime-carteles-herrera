import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ProveedorAvisos } from './avisos/Avisos';
import AvisoDespertando from './componentes/AvisoDespertando';
import ErrorBoundary from './componentes/ErrorBoundary';
import { Esqueleto } from './componentes/ui';
import { EstructuraCuenta } from './estructuras/EstructuraCuenta';
import { EstructuraPanel } from './estructuras/EstructuraPanel';
import { EstructuraPublica } from './estructuras/EstructuraPublica';
import { GESTION } from './estructuras/navegacion';
import { Pagina404 } from './paginas/errores/PaginasDeError';
import { RequiereCliente, RequierePersonal } from './sesion/Guardas';

// Cada pantalla se descarga al visitarla: la portada no carga el panel ni el reconocimiento facial.
const Portada = lazy(() => import('./paginas/publicas/Portada'));
const Consultas = lazy(() => import('./paginas/publicas/Consultas'));
const Ingreso = lazy(() => import('./paginas/publicas/Ingreso'));
const Cotizar = lazy(() => import('./paginas/publicas/Cotizar'));
const QrPuerta = lazy(() => import('./paginas/publicas/QrPuerta'));
const DocumentoLegal = lazy(() => import('./paginas/publicas/legales/DocumentoLegal'));
const Registro = lazy(() => import('./paginas/cuenta/Registro'));
const CompletarGoogle = lazy(() => import('./paginas/cuenta/CompletarGoogle'));
const Recuperar = lazy(() => import('./paginas/cuenta/Recuperar'));
const Verificar = lazy(() => import('./paginas/cuenta/Verificar'));
const MiCuenta = lazy(() => import('./paginas/cuenta/MiCuenta'));
const NuevaSolicitud = lazy(() => import('./paginas/solicitudes/NuevaSolicitud'));
const MisSolicitudes = lazy(() => import('./paginas/solicitudes/MisSolicitudes'));
const MiSolicitud = lazy(() => import('./paginas/solicitudes/MisSolicitudes').then((m) => ({ default: m.MiSolicitud })));
const BandejaSolicitudes = lazy(() => import('./paginas/solicitudes/panel/BandejaSolicitudes'));
const FichaSolicitud = lazy(() => import('./paginas/solicitudes/panel/FichaSolicitud'));
const RegistroPresencial = lazy(() => import('./paginas/solicitudes/panel/RegistroPresencial'));
const Clientes = lazy(() => import('./paginas/solicitudes/panel/Clientes'));
const NuevoCliente = lazy(() => import('./paginas/solicitudes/panel/Clientes').then((m) => ({ default: m.NuevoCliente })));
const FichaCliente = lazy(() => import('./paginas/solicitudes/panel/Clientes').then((m) => ({ default: m.FichaCliente })));
const InicioPanel = lazy(() => import('./paginas/panel/InicioPanel'));
const ListaPedidos = lazy(() => import('./paginas/pedidos/ListaPedidos'));
const FichaPedido = lazy(() => import('./paginas/pedidos/FichaPedido'));
const PedidoDirecto = lazy(() => import('./paginas/pedidos/PedidoDirecto'));
const CrearPedido = lazy(() => import('./paginas/pedidos/CrearPedido'));
const CalendarioEntregas = lazy(() => import('./paginas/pedidos/CalendarioEntregas'));
const ListaCotizaciones = lazy(() => import('./paginas/cotizaciones/ListaCotizaciones'));
const FichaCotizacion = lazy(() => import('./paginas/cotizaciones/FichaCotizacion'));
const EditorCotizacion = lazy(() => import('./paginas/cotizaciones/EditorCotizacion'));
const EstadoLocal = lazy(() => import('./paginas/panel/EstadoLocal'));
const Perfil = lazy(() => import('./paginas/panel/Perfil'));
const ConfirmarDestino = lazy(() => import('./paginas/avisosTaller/ConfirmarDestino'));
const Mantenedores = lazy(() => import('./paginas/mantenedores/Mantenedores'));
const InicioMantenedores = lazy(() => import('./paginas/mantenedores/Mantenedores').then((m) => ({ default: m.InicioMantenedores })));
const ListaMantenedor = lazy(() => import('./paginas/mantenedores/ListaMantenedor'));
// Fase 20: el contenido de la portada («Sobre nosotros» con su trayectoria, y las reseñas de Google).
const PortadaNosotros = lazy(() => import('./paginas/mantenedores/PortadaNosotros').then((m) => ({ default: m.PortadaNosotros })));
const PanelResenasGoogle = lazy(() => import('./paginas/mantenedores/PortadaNosotros').then((m) => ({ default: m.PanelResenasGoogle })));
const EditorMantenedor = lazy(() => import('./paginas/mantenedores/EditorMantenedor'));
const Empleados = lazy(() => import('./paginas/empleados/Empleados'));
const FichaEmpleado = lazy(() => import('./paginas/empleados/Empleados').then((m) => ({ default: m.FichaEmpleado })));
const RostrosRegistrados = lazy(() => import('./paginas/rostros/RostrosRegistrados'));
const CalibrarRostro = lazy(() => import('./paginas/rostros/CalibrarRostro'));
const BajaCorreos = lazy(() => import('./paginas/correos/BajaCorreos'));
const CorreosNoEnviados = lazy(() => import('./paginas/correos/CorreosNoEnviados'));
const Auditoria = lazy(() => import('./paginas/auditoria/Auditoria'));
const ConsentimientosAuditoria = lazy(() => import('./paginas/auditoria/Auditoria').then((m) => ({ default: m.ConsentimientosAuditoria })));

// Fase 15B (RNFP27): el esqueleto ocupa al menos el alto de la ventana. Con menos, el pie de página quedaba a la vista debajo de él y,
// al llegar la pantalla, saltaba hacia abajo de golpe (un desplazamiento de diseño de 0,3 a 0,8 en red lenta).
function Cargando() {
  return (
    <div style={{ padding: 'var(--espacio-8) var(--margen-pagina)', minHeight: '100svh' }}>
      <p role="status" className="solo-lectores">Cargando…</p>
      <Esqueleto lineas={4} />
    </div>
  );
}

const enCarga = (elemento) => <Suspense fallback={<Cargando />}>{elemento}</Suspense>;

/** Las direcciones antiguas del ingreso (/ingresar/cliente, /personal/ingresar, /login) llevan al ingreso único, con lo que traían. */
export function AlIngreso() {
  const { state, search } = useLocation();
  return <Navigate to={{ pathname: '/ingresar', search }} replace state={state} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ProveedorAvisos>
        {/* Fase 16C-1: «el sistema está despertando» mientras Render y la base de datos gratuitos salen del reposo. */}
        <AvisoDespertando />
        <ErrorBoundary recargar>
          <Routes>
            <Route element={<EstructuraPublica />}>
              <Route index element={enCarga(<Portada />)} />
              <Route path="consultas" element={enCarga(<Consultas />)} />
              {/* Fase 20: solicitar una cotización sin cuenta (con sesión de cliente, el formulario de su cuenta). */}
              <Route path="cotizar" element={enCarga(<Cotizar />)} />
              {/* Fase 20 (Personal): el QR de la puerta con su código; uno regenerado deja de servir. */}
              <Route path="qr/:codigo" element={enCarga(<QrPuerta />)} />
              {/* Fase 18 (I): un solo ingreso para clientes y personal. Las direcciones antiguas llevan a él con su estado. */}
              <Route path="ingresar" element={enCarga(<Ingreso />)} />
              <Route path="ingresar/cliente" element={<AlIngreso />} />
              <Route path="cuenta/registro" element={enCarga(<Registro />)} />
              {/* Fase 14B: «Completa tu registro» tras ingresar con Google con un correo nuevo (el pase vive en memoria). */}
              <Route path="cuenta/google/completar" element={enCarga(<CompletarGoogle />)} />
              <Route path="cuenta/recuperar" element={enCarga(<Recuperar />)} />
              <Route path="cuenta/verificar" element={enCarga(<Verificar />)} />
              <Route path="personal/ingresar" element={<AlIngreso />} />
              <Route path="privacidad" element={enCarga(<DocumentoLegal tipo="privacidad" />)} />
              <Route path="terminos" element={enCarga(<DocumentoLegal tipo="terminos" />)} />
              {/* Enlace del correo que confirma el destino de los avisos del taller (fase 9): público, sin sesión. */}
              <Route path="avisos/confirmar" element={enCarga(<ConfirmarDestino />)} />
              {/* Enlace de baja de los correos opcionales (fase 11): público; no actúa al abrirse. */}
              <Route path="baja" element={enCarga(<BajaCorreos />)} />
              {/* Direcciones antiguas del panel */}
              <Route path="login" element={<AlIngreso />} />
              <Route path="dashboard" element={<Navigate to="/panel" replace />} />
              <Route path="*" element={<Pagina404 />} />
            </Route>

            {/* Fase 12D: la cuenta del cliente con sesión tiene su propio menú lateral (Mis solicitudes, Solicitar cotización, Mi cuenta).
                Registro, recuperación y verificación siguen en la estructura pública: aún no hay sesión. */}
            <Route path="cuenta" element={<RequiereCliente><EstructuraCuenta /></RequiereCliente>}>
              <Route index element={enCarga(<MiCuenta />)} />
              <Route path="solicitud" element={enCarga(<NuevaSolicitud />)} />
              <Route path="solicitudes" element={enCarga(<MisSolicitudes />)} />
              <Route path="solicitudes/:id" element={enCarga(<MiSolicitud />)} />
            </Route>

            <Route path="panel" element={<RequierePersonal><EstructuraPanel /></RequierePersonal>}>
              <Route index element={enCarga(<InicioPanel />)} />
              <Route path="pedidos" element={enCarga(<ListaPedidos />)} />
              <Route path="pedidos/directo" element={enCarga(<PedidoDirecto />)} />
              <Route path="pedidos/:id" element={enCarga(<FichaPedido />)} />
              <Route path="local" element={enCarga(<EstadoLocal />)} />
              <Route path="perfil" element={enCarga(<Perfil />)} />
              <Route path="solicitudes" element={enCarga(<BandejaSolicitudes />)} />
              <Route path="solicitudes/nueva" element={enCarga(<RegistroPresencial />)} />
              <Route path="solicitudes/:id" element={enCarga(<FichaSolicitud />)} />
              <Route path="solicitudes/:id/cotizar" element={enCarga(<EditorCotizacion modo="cotizar" />)} />
              <Route path="cotizaciones" element={enCarga(<ListaCotizaciones />)} />
              <Route path="cotizaciones/:id" element={enCarga(<FichaCotizacion />)} />
              <Route path="cotizaciones/:id/editar" element={enCarga(<EditorCotizacion modo="editar" />)} />
              <Route path="cotizaciones/:id/pedido" element={enCarga(<CrearPedido />)} />
              <Route path="calendario" element={enCarga(<CalendarioEntregas />)} />
              <Route path="clientes" element={enCarga(<Clientes />)} />
              <Route path="clientes/nuevo" element={enCarga(<NuevoCliente />)} />
              <Route path="clientes/:id" element={enCarga(<FichaCliente />)} />
              {/* Fase 20 (Fase 11): ya no hay un apartado de reportes; se exportan desde el dashboard. La dirección antigua
                  lleva al panel. */}
              <Route path="reportes" element={<Navigate to="/panel" replace />} />
              {/* Fase 20: los indicadores viven ahora en el dashboard, la primera vista de la gestión. La dirección antigua lleva
                  a cada uno a su inicio (el dashboard o el resumen del día), sin la página 403 de antes. */}
              <Route path="indicadores" element={<Navigate to="/panel" replace />} />
              <Route element={<RequierePersonal roles={GESTION} />}>
                <Route path="mantenedores" element={enCarga(<Mantenedores />)}>
                  <Route index element={enCarga(<InicioMantenedores />)} />
                  <Route path="sobre-nosotros" element={enCarga(<PortadaNosotros />)} />
                  <Route path="testimonios" element={enCarga(<PanelResenasGoogle />)} />
                  <Route path=":tipo" element={enCarga(<ListaMantenedor />)} />
                </Route>
                <Route path="mantenedores/:tipo/nuevo" element={enCarga(<EditorMantenedor />)} />
                <Route path="mantenedores/:tipo/:id" element={enCarga(<EditorMantenedor />)} />
                <Route path="empleados" element={enCarga(<Empleados />)} />
                <Route path="empleados/nuevo" element={enCarga(<FichaEmpleado />)} />
                <Route path="empleados/:id" element={enCarga(<FichaEmpleado />)} />
                <Route path="rostros" element={enCarga(<RostrosRegistrados />)} />
                <Route path="rostros/calibrar" element={enCarga(<CalibrarRostro />)} />
                <Route path="correos-no-enviados" element={enCarga(<CorreosNoEnviados />)} />
                <Route path="auditoria" element={enCarga(<Auditoria />)} />
                <Route path="auditoria/consentimientos" element={enCarga(<ConsentimientosAuditoria />)} />
              </Route>
              <Route path="*" element={<Pagina404 />} />
            </Route>
          </Routes>
        </ErrorBoundary>
      </ProveedorAvisos>
    </BrowserRouter>
  );
}
