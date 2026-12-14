import { useState } from 'react';
import { Map as IconoMapa, Store } from 'lucide-react';
import { Boton, Enlace } from '../../../componentes/ui';
import { TALLER } from '../../../configuracion/taller';
import estilos from './MapaUbicacion.module.css';

/**
 * Mapa de la ubicación del taller (S01). Fase 20 (Fase 10): el mapa oficial de Google Maps con la ficha «LETREROS HERRERA»,
 * visible directamente (sin «Ver mapa») y con carga diferida: el navegador lo pide cuando el bloque se acerca a la pantalla.
 * «Ver la fachada» cambia a Google Street View.
 */
export function MapaUbicacion() {
  const [vista, setVista] = useState('mapa');

  return (
    <figure className={estilos.mapa}>
      <div className={estilos.marco}>
        {vista === 'mapa'
          ? (
            <iframe
              src={TALLER.mapaIncrustado}
              title={`Mapa de ${TALLER.nombre} en Google Maps`}
              className={estilos.interactivo}
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          )
          : (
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
        El mapa y la fachada los entrega Google, bajo sus condiciones.{' '}
        <Enlace href={TALLER.mapa} externo>Abrir en Google Maps</Enlace>
      </figcaption>
    </figure>
  );
}
