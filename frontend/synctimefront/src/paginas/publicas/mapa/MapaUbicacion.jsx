import { Component, lazy, Suspense, useState } from 'react';
import { Map as IconoMapa, MapPin, Store } from 'lucide-react';
import { Boton, Enlace } from '../../../componentes/ui';
import { TALLER } from '../../../configuracion/taller';
import estilos from './MapaUbicacion.module.css';

const MapaInteractivo = lazy(() => import('./MapaInteractivo'));

// Si el mapa interactivo no carga (sin conexión, o falló su archivo), se vuelve al recuadro de la dirección en
// lugar de que el error tumbe toda la portada.
class SiFallaElMapa extends Component {
  state = { fallo: false };

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  render() {
    return this.state.fallo ? this.props.respaldo : this.props.children;
  }
}

const ANUNCIOS = {
  imagen: '',
  mapa: 'Mapa interactivo activado. Usa las flechas para moverlo y las teclas más y menos para acercar o alejar.',
  fachada: 'Vista de la fachada activada, desde Google Street View.',
};

/**
 * Ubicación del taller (S01). Primero muestra un recuadro propio con la dirección: el navegador no pide nada
 * a terceros hasta que el visitante elige el mapa interactivo (OpenStreetMap) o la vista de la fachada
 * (Google Street View). Desde la fase 17 no hay imagen hecha con teselas de OpenStreetMap, porque su política
 * no permite descargarlas por adelantado (decisión del usuario, 6-12-2026).
 */
export function MapaUbicacion() {
  const [vista, setVista] = useState('imagen');
  const [intento, setIntento] = useState(0);
  const descripcion = `Mapa de ${TALLER.direccion}, ${TALLER.ciudad}, con la ubicación de ${TALLER.nombre}`;
  // Los botones van dentro del recuadro, en su propio flujo: en un teléfono angosto ya no tapan la dirección (fase 17, bloque B).
  const imagen = (acciones) => (
    <div className={estilos.recuadro}>
      <MapPin aria-hidden="true" className={estilos.pin} />
      <span className={estilos.direccion}>{TALLER.direccion}</span>
      <span>{TALLER.ciudad}</span>
      {acciones && <div className={estilos.acciones}>{acciones}</div>}
    </div>
  );

  const botonMapa = (
    <Boton variante="secundario" tamano="compacto" iconoInicio={IconoMapa} onClick={() => setVista('mapa')}>
      Mapa interactivo
    </Boton>
  );
  const botonFachada = TALLER.fachada && (
    <Boton variante="secundario" tamano="compacto" iconoInicio={Store} onClick={() => setVista('fachada')}>
      Ver la fachada
    </Boton>
  );

  return (
    <figure className={estilos.mapa}>
      <div className={estilos.marco}>
        {vista === 'imagen' && imagen(<>{botonMapa}{botonFachada}</>)}
        {vista === 'mapa' && (
          <>
            {/* Mientras carga o si falla, «Ver la fachada» va dentro del recuadro; flotando encima solo cuando ya está el mapa. */}
            <SiFallaElMapa key={intento} respaldo={(
              imagen(
                <>
                  <Boton variante="secundario" tamano="compacto" iconoInicio={IconoMapa} onClick={() => setIntento((i) => i + 1)}>
                    No cargó el mapa. Reintentar
                  </Boton>
                  {botonFachada}
                </>,
              )
            )}>
              <Suspense fallback={imagen(botonFachada)}>
                <MapaInteractivo descripcion={descripcion} />
                {botonFachada && <div className={estilos.activar}>{botonFachada}</div>}
              </Suspense>
            </SiFallaElMapa>
          </>
        )}
        {vista === 'fachada' && (
          <>
            <iframe
              src={TALLER.fachada}
              title={`Fachada de ${TALLER.nombre} en Google Street View`}
              className={estilos.interactivo}
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
            <div className={estilos.activar}>{botonMapa}</div>
          </>
        )}
      </div>
      <p className="solo-lectores" role="status">{ANUNCIOS[vista]}</p>
      <figcaption className={estilos.nota}>
        {vista === 'imagen' && 'El mapa interactivo se conecta con OpenStreetMap y la vista de la fachada con Google, solo si los usas. '}
        {vista === 'mapa' && 'El mapa interactivo carga imágenes desde OpenStreetMap. '}
        {vista === 'fachada' && 'La vista de la fachada la entrega Google Street View, bajo las condiciones de Google. '}
        Datos del mapa ©{' '}
        <Enlace href="https://www.openstreetmap.org/copyright" externo>colaboradores de OpenStreetMap</Enlace>.
      </figcaption>
    </figure>
  );
}
