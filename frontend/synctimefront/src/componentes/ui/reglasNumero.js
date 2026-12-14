// Fase 20 (revisión): la regla de los campos numéricos, compartida por CampoNumerico y sus pruebas.

/**
 * Deja solo lo que el campo acepta.
 * - Enteros (pesos, piezas, cantidades enteras): solo dígitos. Un pegado como «$12.500» queda en «12500».
 * - Decimales controlados (medidas, litros, gramos): dígitos y una coma, con a lo más `decimales` cifras tras ella.
 */
export function limpiarNumero(texto, opciones = {}) {
  const limpio = limpiarSinTope(texto, opciones);
  // Fase 20: `enteros` corta la parte entera a ese máximo de cifras (ancho y alto: 4).
  const { enteros } = opciones;
  if (!enteros) return limpio;
  const [entera, ...resto] = limpio.split(',');
  return [entera.slice(0, enteros), ...resto].join(',');
}

function limpiarSinTope(texto, { decimales = 0 } = {}) {
  const valor = String(texto ?? '');
  // Entero: lo que viene tras una coma decimal no es parte del número («12,5» → «12»); los puntos son de miles.
  if (decimales <= 0) return valor.split(',')[0].replace(/\D/g, '');
  // Sin coma, el punto es decimal solo si lo siguen a lo más `decimales` cifras («12.5» → «12,5»); si no, es de miles
  // («1.500» → «1500»). Con coma, los puntos son de miles.
  const puntoDecimal = !valor.includes(',') && /^[^.]*\.\d+$/.test(valor.trim()) && valor.trim().split('.')[1].length <= decimales;
  const conComa = puntoDecimal ? valor.replace('.', ',') : valor.replace(/\./g, '');
  const soloValidos = conComa.replace(/[^\d,]/g, '');
  const posicion = soloValidos.indexOf(',');
  if (posicion < 0) return soloValidos;
  const entera = soloValidos.slice(0, posicion);
  const fraccion = soloValidos.slice(posicion + 1).replace(/,/g, '').slice(0, decimales);
  return `${entera},${fraccion}`;
}
