// Datos del taller que muestra el portal. Los que todavía no entrega el usuario quedan en null y la
// interfaz no los muestra: no se inventan.
export const TALLER = {
  nombre: 'Letreros Herrera',
  direccion: 'Villagrán 810',
  ciudad: 'Los Ángeles, Región del Biobío',
  codigoPostal: '4440000',
  // Fase 20 (Fase 10): el perfil del taller en Google Maps («Cómo llegar», «Google Maps» y las reseñas).
  mapa: 'https://maps.app.goo.gl/qRvKiXbEUMYFhKiy5',
  resenaGoogle: 'https://maps.app.goo.gl/qRvKiXbEUMYFhKiy5',
  // La pestaña «Reseñas» del mismo perfil («Ver todas en Google»).
  resenasGoogle: 'https://www.google.com/maps/place/LETREROS+HERRERA/@-37.4638538,-72.3484597,20z/data=!4m18!1m9!3m8!1s0x966bddf8746eb7a5:0x441bc03c1f1bb99c!2sLETREROS+HERRERA!8m2!3d-37.4638036!4d-72.3483864!9m1!1b1!16s%2Fg%2F11h02k_492!3m7!1s0x966bddf8746eb7a5:0x441bc03c1f1bb99c!8m2!3d-37.4638036!4d-72.3483864!9m1!1b1!16s%2Fg%2F11h02k_492',
  // Rutas en Waze y Apple Maps, entregadas por el taller.
  waze: 'https://ul.waze.com/ul?place=ChIJpbdudPjda5YRnLkbHzzAG0Q&ll=-37.46380360%2C-72.34838640&navigate=yes',
  appleMaps: 'https://maps.apple/p/kJpzAP7z0hXW5N',
  // Página de Facebook del dueño, «Letreros Herrera».
  facebook: 'https://www.facebook.com/letreros.herrera.58',
  // El mapa oficial de Google Maps con la ficha «LETREROS HERRERA», incrustado en la portada (carga diferida).
  mapaIncrustado: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d279.91457069623885!2d-72.34854819439458!3d-37.46374736146936!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x966bddf8746eb7a5%3A0x441bc03c1f1bb99c!2sLETREROS%20HERRERA!5e0!3m2!1ses!2scl!4v1796580817447!5m2!1ses!2scl',
  // Punto exacto del taller (13-11-2026), para abrir la ruta en Waze y Apple Maps.
  coordenadas: { latitud: -37.46377531272541, longitud: -72.34832848822964 },
  // Vista de la fachada en Google Street View (inserción entregada por el taller). Se carga solo si el
  // visitante pulsa «Ver la fachada».
  fachada: 'https://www.google.com/maps/embed?pb=!3m2!1ses!2scl!4v1794591098723!5m2!1ses!2scl!6m8!1m7!1swMmqLZzETI8WB-cDKNUSzA!2m2!1d-37.46377903842519!2d-72.34823461084247!3f242.78394900186683!4f4.498664960572668!5f0.7820865974627469',
  // Teléfono y WhatsApp del taller (entregados el 6-12-2026; reemplazan al número de prueba).
  whatsapp: '56972729370',
  telefono: '+56 9 7272 9370',
  // Correo para que la gente escriba al taller. Los avisos automaticos usan otra cuenta
  // (letrerosherrera.avisos@gmail.com), que no se publica.
  correo: 'contacto.letrerosherrera@gmail.com',
  // Dirección pública del portal, para el código QR del cartel. Se fija al publicar (VITE_URL_PORTAL);
  // mientras tanto, la del sitio que se está viendo.
  urlPortal: import.meta.env.VITE_URL_PORTAL || `${window.location.origin}/`,
};

/** Enlace para llamar al taller (tel:+569...), o null. */
export function enlaceTelefono() {
  return TALLER.telefono ? `tel:${TALLER.telefono.replace(/[^+\d]/g, '')}` : null;
}

/** Enlace de WhatsApp con un mensaje inicial, o null si el número aún no está configurado. */
export function enlaceWhatsapp(mensaje = 'Hola, quiero cotizar un trabajo.') {
  return TALLER.whatsapp ? `https://wa.me/${TALLER.whatsapp}?text=${encodeURIComponent(mensaje)}` : null;
}
