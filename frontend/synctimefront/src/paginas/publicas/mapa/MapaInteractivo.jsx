import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TALLER } from '../../../configuracion/taller';
import { crearCapaTeselas } from './teselas';
import estilos from './MapaUbicacion.module.css';

/**
 * Mapa de OpenStreetMap con Leaflet (BSD-2-Clause), cargado aparte. Desde la fase 19 el marcador es un pin
 * dibujado con CSS (sin imágenes externas) y abre una ventanita con el nombre y la dirección del taller,
 * armada con nodos y textContent (nunca HTML).
 */
export default function MapaInteractivo({ descripcion }) {
  const refContenedor = useRef(null);

  useEffect(() => {
    const { latitud, longitud } = TALLER.coordenadas;
    // En pantallas táctiles no se arrastra con un dedo: ese gesto sigue desplazando la página.
    const mapa = L.map(refContenedor.current, { scrollWheelZoom: false, dragging: !L.Browser.mobile })
      .setView([latitud, longitud], 17);
    crearCapaTeselas().addTo(mapa);

    const pin = L.divIcon({
      className: estilos.pinMapa,
      html: '<span></span>',
      iconSize: [36, 36],
      iconAnchor: [18, 36],
      popupAnchor: [0, -34],
    });
    const ventana = document.createElement('div');
    ventana.className = estilos.ventanaMapa;
    const nombre = document.createElement('strong');
    nombre.textContent = TALLER.nombre;
    const direccion = document.createElement('span');
    direccion.textContent = `${TALLER.direccion}, ${TALLER.codigoPostal}`;
    const ciudad = document.createElement('span');
    ciudad.textContent = TALLER.ciudad;
    ventana.append(nombre, direccion, ciudad);

    L.marker([latitud, longitud], { icon: pin, title: TALLER.nombre, alt: `Ubicación de ${TALLER.nombre}`, keyboard: true })
      .addTo(mapa)
      .bindPopup(ventana, { closeButton: true, autoPan: false })
      .openPopup();
    return () => mapa.remove();
  }, []);

  return <div ref={refContenedor} className={estilos.interactivo} role="region" aria-label={descripcion} />;
}
