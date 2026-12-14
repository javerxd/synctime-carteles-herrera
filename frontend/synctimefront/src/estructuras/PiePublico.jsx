import { Link } from 'react-router-dom';
import { Mail, MapPin, Phone } from 'lucide-react';
import { Enlace, EnlaceFacebook, IconoWhatsapp } from '../componentes/ui';
import { enlaceTelefono, enlaceWhatsapp, TALLER } from '../configuracion/taller';
import { abrirPreferenciasCookies } from '../utilidades/cookies';
import { Marca } from './Marca';
import { PieDesarrollo } from './PieDesarrollo';
import estilos from './PiePublico.module.css';

const ANIO_ACTUAL = new Date().getFullYear();

const NAVEGACION = [
  ['/', 'Inicio'],
  ['/#servicios', 'Servicios'],
  ['/#trabajos', 'Trabajos'],
  ['/#horario', 'Horario'],
  ['/consultas', 'Consultas'],
  ['/ingresar', 'Acceso del personal'],
];

/**
 * Fase 20 (Fase 10): un solo pie, con la estructura del de Protea. Tres columnas: la marca con una frase y los accesos
 * directos; «Navegación»; y «Contacto directo» con el correo, el teléfono y la dirección, y debajo el logo del IP Virginio
 * Gómez con el equipo que desarrolló SyncTime. Al final, los derechos a la izquierda y lo legal a la derecha.
 */
export function PiePublico() {
  const telefono = enlaceTelefono();
  const whatsapp = enlaceWhatsapp();
  return (
    <footer className={estilos.pie}>
      <div className={estilos.interior}>
        <div className={estilos.marca}>
          <Marca />
          <p className={estilos.texto}>Letreros, rotulación de vehículos y gráfica, diseñados y fabricados en el taller.</p>
          <ul className={estilos.redes} aria-label="Accesos directos">
            {whatsapp && (
              <li>
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={estilos.red} aria-label="WhatsApp (se abre en otra pestaña)">
                  <IconoWhatsapp size={20} />
                </a>
              </li>
            )}
            <li>
              <a href={TALLER.mapa} target="_blank" rel="noopener noreferrer" className={estilos.red} aria-label="Google Maps (se abre en otra pestaña)">
                <MapPin size={20} aria-hidden="true" />
              </a>
            </li>
            {TALLER.facebook && (
              <li><EnlaceFacebook soloIcono className={estilos.red} /></li>
            )}
            {TALLER.correo && (
              <li>
                <a href={`mailto:${TALLER.correo}`} className={estilos.red} aria-label="Correo">
                  <Mail size={20} aria-hidden="true" />
                </a>
              </li>
            )}
          </ul>
        </div>

        <nav aria-labelledby="pie-navegacion">
          <h2 id="pie-navegacion" className={estilos.titulo}>Navegación</h2>
          <ul className={estilos.lista}>
            {NAVEGACION.map(([destino, nombre]) => (
              <li key={destino}><Link to={destino} className={estilos.enlace}>{nombre}</Link></li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className={estilos.titulo}>Contacto directo</h2>
          <ul className={estilos.lista}>
            {TALLER.correo && (
              <li><Enlace href={`mailto:${TALLER.correo}`} className={estilos.contacto}><Mail size={16} aria-hidden="true" />{TALLER.correo}</Enlace></li>
            )}
            {telefono && (
              <li><Enlace href={telefono} className={estilos.contacto}><Phone size={16} aria-hidden="true" />{TALLER.telefono}</Enlace></li>
            )}
            <li>
              <Enlace href={TALLER.mapa} externo className={estilos.contacto}>
                <MapPin size={16} aria-hidden="true" />{TALLER.direccion}, {TALLER.ciudad}
              </Enlace>
            </li>
          </ul>
          <hr className={estilos.separador} />
          <PieDesarrollo />
        </div>
      </div>

      <div className={estilos.final}>
        <p>© {ANIO_ACTUAL} {TALLER.nombre}. Todos los derechos reservados.</p>
        <ul className={estilos.legales} aria-label="Información legal">
          <li><Link to="/terminos" className={estilos.enlace}>Términos</Link></li>
          <li><Link to="/privacidad" className={estilos.enlace}>Privacidad</Link></li>
          <li><button type="button" className={estilos.boton} onClick={abrirPreferenciasCookies}>Cookies</button></li>
        </ul>
      </div>
    </footer>
  );
}
