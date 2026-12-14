/**
 * Icono de WhatsApp entregado por el taller (WebP liviano). Es decorativo: el botón que lo lleva dice
 * «Escribir por WhatsApp» con texto, así que no depende del color ni de la imagen. Acepta `size` para
 * usarse como `iconoInicio` de Boton.
 */
export function IconoWhatsapp({ size = 18 }) {
  return <img src="/imagenes/icono-whatsapp.webp" alt="" width={size} height={size} aria-hidden="true" draggable="false" />;
}

/** El logo de WhatsApp a color (globo verde) para el botón «Escribir por WhatsApp», sobre su fondo #008d5f. */
export function IconoWhatsappBoton({ size = 20 }) {
  return <img src="/imagenes/icono-whatsapp-boton.webp" alt="" width={size} height={size} aria-hidden="true" draggable="false" />;
}
