/**
 * Fase 20 (Personal): el QR de la puerta lleva su código: `${portal}/qr/${codigo}`. Al regenerarlo el código cambia y
 * el impreso antes deja de servir (la página /qr/:codigo lo dice).
 */
export function urlDelQr(urlPortal, codigo) {
  return `${String(urlPortal ?? '').replace(/\/+$/, '')}/qr/${encodeURIComponent(codigo)}`;
}
