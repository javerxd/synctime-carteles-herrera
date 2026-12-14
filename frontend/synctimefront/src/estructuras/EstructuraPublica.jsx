import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { LayoutDashboard, Menu, UserPlus, UserRound, X } from 'lucide-react';
import { Boton, IconoWhatsapp } from '../componentes/ui';
import { ProveedorEstadoLocal } from '../paginas/publicas/useEstadoLocal';
import { unirClases } from '../componentes/ui/clases';
import { enlaceWhatsapp } from '../configuracion/taller';
import { BannerCookies } from './BannerCookies';
import ErrorBoundary from '../componentes/ErrorBoundary';
import { useSesion } from '../sesion/sesion';
import { Marca } from './Marca';
import { BotonSolicitar } from './Solicitud';
import { PiePublico } from './PiePublico';
import estilos from './EstructuraPublica.module.css';

/** «Ingresar», o el acceso a la cuenta (cliente) o al panel (personal) cuando ya hay sesión. */
function AccesoCuenta() {
  const { esCliente, esPersonal } = useSesion();
  const etiqueta = (texto) => <span className={estilos.etiquetaAcceso}>{texto}</span>;
  if (esCliente) return <Boton como={Link} to="/cuenta" variante="secundario" tamano="compacto" iconoInicio={UserRound}>{etiqueta('Mi cuenta')}</Boton>;
  if (esPersonal) return <Boton como={Link} to="/panel" variante="secundario" tamano="compacto" iconoInicio={LayoutDashboard}>{etiqueta('Ir al panel')}</Boton>;
  // El estilo que tenía «Solicitar cotización» (borde y fondo claro) más el icono de usuario; en el teléfono
  // queda el icono y el nombre accesible, siempre visible junto al menú. Fase 20: «Crear cuenta» a la izquierda, igual.
  return (
    <>
      <Boton como={Link} to="/cuenta/registro" variante="crear" tamano="compacto" iconoInicio={UserPlus} aria-label="Crear cuenta" className={estilos.crearCuentaBarra}>
        {etiqueta('Crear cuenta')}
      </Boton>
      <Boton como={Link} to="/ingresar" variante="secundario" tamano="compacto" iconoInicio={UserRound} aria-label="Iniciar sesión">
        {etiqueta('Iniciar sesión')}
      </Boton>
    </>
  );
}

/** Bajo 360 px «Crear cuenta» no cabe en la barra: pasa al menú desplegable (solo sin sesión). */
function CrearCuentaMenu({ alElegir }) {
  const { esCliente, esPersonal } = useSesion();
  if (esCliente || esPersonal) return null;
  return (
    <Boton como={Link} to="/cuenta/registro" variante="crear" tamano="compacto" iconoInicio={UserPlus} className={estilos.crearCuentaMenu} onClick={alElegir}>
      Crear cuenta
    </Boton>
  );
}

const SECCIONES = [
  ['/#servicios', 'Servicios'],
  ['/#trabajos', 'Trabajos'],
  ['/#horario', 'Horario'],
  ['/consultas', 'Consultas'],
];

/** Estructura del portal público: barra flotante de cristal, contenido y pie con enlaces legales. */
export function EstructuraPublica() {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const refBotonMenu = useRef(null);
  const ubicacion = useLocation();

  // Tocar «Letreros Herrera», «Consultas» o «Ingresar» lleva siempre arriba: en otra página, o en la misma
  // (cada clic trae otra key, también si el destino es la dirección actual). No toca los anclas (/#trabajos,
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
              <CrearCuentaMenu alElegir={() => setMenuAbierto(false)} />
            </div>
          </nav>
          <div className={estilos.derecha}>
            <div className={estilos.cuenta}>
              <AccesoCuenta />
            </div>
          </div>
        </div>
      </header>

      <main id="contenido" tabIndex={-1} className={estilos.principal}>
        <ErrorBoundary resetKey={ubicacion.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <PiePublico />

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
