import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Map as IconoMapa, MapPin, Store } from 'lucide-react';
import { Boton, Enlace } from '../../../componentes/ui';
import { TALLER } from '../../../configuracion/taller';
import estilos from './MapaUbicacion.module.css';

const MapaInteractivo = lazy(() => import('./MapaInteractivo'));

// Si el mapa no carga (sin conexión, o falló su archivo), se vuelve al recuadro de la dirección en lugar de
// que el error tumbe toda la portada.
class SiFallaElMapa extends Component {
  state = { fallo: false };

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  render() {
    return this.state.fallo ? this.props.respaldo : this.props.children;
  }
}

/** true cuando el bloque está por entrar en pantalla: recién ahí se piden el mapa y sus teselas. */
function useCercaDePantalla(ref) {
  const [cerca, setCerca] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const observador = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) {
        setCerca(true);
        observador.disconnect();
      }
    }, { rootMargin: '200px' });
    observador.observe(ref.current);
    return () => observador.disconnect();
  }, [ref]);
  return cerca;
}

/**
 * Mapa de la ubicación del taller (S01). Fase 19 (pedido del usuario): el mapa de OpenStreetMap se muestra
 * solo, sin botón, cuando el bloque llega a la pantalla; antes de eso (o si falla) se ve un recuadro propio
 * con la dirección. Las teselas no se descargan por adelantado. «Ver la fachada» cambia a Google Street View.
 */
export function MapaUbicacion() {
  const refMarco = useRef(null);
  const cerca = useCercaDePantalla(refMarco);
  const [vista, setVista] = useState('mapa');
  const [intento, setIntento] = useState(0);
  const descripcion = `Mapa de ${TALLER.direccion}, ${TALLER.ciudad}, con la ubicación de ${TALLER.nombre}`;

  const recuadro = (acciones) => (
    <div className={estilos.recuadro}>
      <MapPin aria-hidden="true" className={estilos.pin} />
      <span className={estilos.direccion}>{TALLER.direccion}</span>
      <span>{TALLER.ciudad}</span>
      {acciones && <div className={estilos.acciones}>{acciones}</div>}
    </div>
  );

  return (
    <figure className={estilos.mapa}>
      <div ref={refMarco} className={estilos.marco}>
        {vista === 'mapa' && (cerca ? (
          <SiFallaElMapa key={intento} respaldo={recuadro(
            <Boton variante="secundario" tamano="compacto" iconoInicio={IconoMapa} onClick={() => setIntento((i) => i + 1)}>
              No cargó el mapa. Reintentar
            </Boton>,
          )}>
            <Suspense fallback={recuadro()}>
              <MapaInteractivo descripcion={descripcion} />
            </Suspense>
          </SiFallaElMapa>
        ) : recuadro())}
        {vista === 'fachada' && (
          <iframe
            src={TALLER.fachada}
            title={`Fachada de ${TALLER.nombre} en Google Street View`}
            className={estilos.interactivo}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        )}
        {TALLER.fachada && (
          <div className={estilos.activar}>
            {vista === 'mapa'
              ? <Boton variante="secundario" tamano="compacto" iconoInicio={Store} onClick={() => setVista('fachada')}>Ver la fachada</Boton>
              : <Boton variante="secundario" tamano="compacto" iconoInicio={IconoMapa} onClick={() => setVista('mapa')}>Volver al mapa</Boton>}
          </div>
        )}
      </div>
      <p className="solo-lectores" role="status">{vista === 'fachada' ? 'Vista de la fachada activada, desde Google Street View.' : ''}</p>
      <figcaption className={estilos.nota}>
        {vista === 'mapa'
          ? 'El mapa carga imágenes desde OpenStreetMap. '
          : 'La vista de la fachada la entrega Google Street View, bajo las condiciones de Google. '}
        Datos del mapa ©{' '}
        <Enlace href="https://www.openstreetmap.org/copyright" externo>colaboradores de OpenStreetMap</Enlace>.
      </figcaption>
    </figure>
  );
}
