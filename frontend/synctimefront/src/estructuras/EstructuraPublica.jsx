import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { LayoutDashboard, Mail, Menu, Phone, UserRound, X } from 'lucide-react';
import { Boton, Enlace, IconoWhatsapp } from '../componentes/ui';
import { CartelMini } from '../paginas/publicas/cartel/CartelLocal';
import { ProveedorEstadoLocal } from '../paginas/publicas/useEstadoLocal';
import { unirClases } from '../componentes/ui/clases';
import { enlaceTelefono, enlaceWhatsapp, TALLER } from '../configuracion/taller';
import { abrirPreferenciasCookies } from '../utilidades/cookies';
import { BannerCookies } from './BannerCookies';
import ErrorBoundary from '../componentes/ErrorBoundary';
import { useSesion } from '../sesion/sesion';
import { Marca } from './Marca';
import { BotonSolicitar } from './Solicitud';
import { PieDesarrollo } from './PieDesarrollo';
import estilos from './EstructuraPublica.module.css';

const ANIO_ACTUAL = new Date().getFullYear();

/** «Ingresar», o el acceso a la cuenta (cliente) o al panel (personal) cuando ya hay sesión. */
function AccesoCuenta() {
  const { esCliente, esPersonal } = useSesion();
  const etiqueta = (texto) => <span className={estilos.etiquetaAcceso}>{texto}</span>;
  if (esCliente) return <Boton como={Link} to="/cuenta" variante="secundario" tamano="compacto" iconoInicio={UserRound}>{etiqueta('Mi cuenta')}</Boton>;
  if (esPersonal) return <Boton como={Link} to="/panel" variante="secundario" tamano="compacto" iconoInicio={LayoutDashboard}>{etiqueta('Ir al panel')}</Boton>;
  // El estilo que tenía «Solicitar cotización» (borde y fondo claro) más el icono de usuario; en el teléfono
  // queda el icono y el nombre accesible, siempre visible junto al menú.
  return <Boton como={Link} to="/ingresar" variante="secundario" tamano="compacto" iconoInicio={UserRound}>{etiqueta('Iniciar sesión')}</Boton>;
}

const SECCIONES = [
  ['/#servicios', 'Servicios'],
  ['/#vitrina', 'Catálogo'],
  ['/#horario', 'Horario'],
  ['/consultas', 'Consultas'],
];

/** Estructura del portal público: barra flotante de cristal, contenido y pie con enlaces legales. */
export function EstructuraPublica() {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const refBotonMenu = useRef(null);
  const ubicacion = useLocation();

  // Tocar «Letreros Herrera», «Consultas» o «Ingresar» lleva siempre arriba: en otra página, o en la misma
  // (cada clic trae otra key, también si el destino es la dirección actual). No toca los anclas (/#vitrina,
  // que baja la portada), ni «atrás/adelante» (el navegador devuelve la posición), ni la primera carga.
  const tipoNavegacion = useNavigationType();
  const keyVista = useRef(ubicacion.key);
  useEffect(() => {
    if (keyVista.current === ubicacion.key) return; // primera carga (o el doble montaje de desarrollo)
    keyVista.current = ubicacion.key;
    if (tipoNavegacion === 'POP' || ubicacion.hash) return;
    window.scrollTo?.({ top: 0, left: 0, behavior: 'auto' });
  }, [ubicacion.key, ubicacion.hash, tipoNavegacion]);

  // Al cambiar de página o de sección, el menú del teléfono se cierra.
  const [rutaAnterior, setRutaAnterior] = useState(ubicacion.key);
  if (rutaAnterior !== ubicacion.key) {
    setRutaAnterior(ubicacion.key);
    setMenuAbierto(false);
  }

  // Esc cierra el menú y devuelve el foco a su botón.
  useEffect(() => {
    if (!menuAbierto) return undefined;
    function alTeclear(evento) {
      if (evento.key === 'Escape') {
        setMenuAbierto(false);
        refBotonMenu.current?.focus();
      }
    }
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [menuAbierto]);

  return (
    <ProveedorEstadoLocal>
      {/* data-animar: zona con botones animados y fondo de imagen. El panel del taller no la tiene (fase 12C). */}
      <div data-animar className={estilos.zona}>
      <a href="#contenido" className="enlace-salto">Saltar al contenido</a>
      {/* Al principio del documento: quien navega con teclado o lector lo encuentra antes que el resto. */}
      <BannerCookies />
      <header className={estilos.barra}>
        <div className={estilos.interior}>
          <Marca className={estilos.marcaBarra} />
          <button
            ref={refBotonMenu}
            type="button"
            className={estilos.botonMenu}
            aria-expanded={menuAbierto}
            aria-controls="menu-publico"
            onClick={() => setMenuAbierto((abierto) => !abierto)}
          >
            {menuAbierto ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
            <span className={estilos.textoMenu}>Menú</span>
          </button>
          <nav id="menu-publico" aria-label="Principal" className={unirClases(estilos.navegacion, menuAbierto && estilos.abierta)}>
            <ul className={estilos.enlaces}>
              {SECCIONES.map(([destino, nombre]) => (
                <li key={destino}>
                  <Link to={destino} onClick={() => setMenuAbierto(false)}>{nombre}</Link>
                </li>
              ))}
            </ul>
            <div className={estilos.acciones}>
              <BotonSolicitar tamano="compacto" />
            </div>
          </nav>
          <div className={estilos.derecha}>
            <div className={estilos.cuenta}>
              <AccesoCuenta />
            </div>
            <CartelMini className={estilos.cartelBarra} />
          </div>
        </div>
      </header>

      <main id="contenido" tabIndex={-1} className={estilos.principal}>
        <ErrorBoundary resetKey={ubicacion.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <footer className={estilos.pie}>
        <div className={estilos.pieInterior}>
          <div className={estilos.pieMarca}>
            <Marca />
            <p className={estilos.pieTexto}>Letreros, rotulación de vehículos y gráfica, diseñados y fabricados en el taller.</p>
          </div>
          <div>
            <h2 className={estilos.pieTitulo}>Visítanos</h2>
            <address className={estilos.pieTexto}>
              {TALLER.direccion}<br />{TALLER.ciudad}
            </address>
            <Enlace href={TALLER.mapa} externo className={estilos.pieEnlace}>Abrir en Google Maps</Enlace>
          </div>
          <div>
            <h2 className={estilos.pieTitulo}>Contacto</h2>
            <ul className={estilos.pieLista}>
              {enlaceTelefono() && (
                <li><Enlace href={enlaceTelefono()} className={estilos.pieContacto}><Phone size={16} aria-hidden="true" />{TALLER.telefono}</Enlace></li>
              )}
              {TALLER.correo && (
                <li><Enlace href={`mailto:${TALLER.correo}`} className={estilos.pieContacto}><Mail size={16} aria-hidden="true" />{TALLER.correo}</Enlace></li>
              )}
              {enlaceWhatsapp() && (
                <li>
                  <Enlace href={enlaceWhatsapp()} externo className={estilos.pieContacto}>
                    <IconoWhatsapp size={16} />Escribir por WhatsApp
                  </Enlace>
                </li>
              )}
            </ul>
          </div>
          <nav aria-label="Información legal">
            <h2 className={estilos.pieTitulo}>Información</h2>
            <ul className={estilos.pieLista}>
              <li><Enlace como={Link} to="/privacidad">Política de privacidad</Enlace></li>
              <li><Enlace como={Link} to="/terminos">Términos y condiciones</Enlace></li>
              <li><button type="button" className={estilos.pieBoton} onClick={abrirPreferenciasCookies}>Preferencias de cookies</button></li>
              <li><Enlace como={Link} to="/ingresar">Acceso del personal</Enlace></li>
            </ul>
          </nav>
        </div>
        <div className={estilos.derechos}>
          <p>© {ANIO_ACTUAL} {TALLER.nombre} · SyncTime</p>
          <PieDesarrollo />
        </div>
      </footer>

      {enlaceWhatsapp() && (
        <a href={enlaceWhatsapp()} target="_blank" rel="noopener noreferrer" className={estilos.whatsapp}>
          <IconoWhatsapp size={56} />
          <span className="solo-lectores">Escribir por WhatsApp (se abre en otra pestaña)</span>
        </a>
      )}
      </div>
    </ProveedorEstadoLocal>
  );
}
