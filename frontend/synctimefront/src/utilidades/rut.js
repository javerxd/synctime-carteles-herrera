// RUT chileno con dígito verificador (RNFO06). La misma regla que valida el backend (Negocio/Validacion.cs).
function limpiar(rut) {
  return String(rut ?? '').replace(/[.\s-]/g, '').toUpperCase();
}

function digitoVerificador(cuerpo) {
  let suma = 0;
  let multiplicador = 2;
  for (let i = cuerpo.length - 1; i >= 0; i -= 1) {
    suma += Number(cuerpo[i]) * multiplicador;
    multiplicador = multiplicador === 7 ? 2 : multiplicador + 1;
  }
  const resto = 11 - (suma % 11);
  return resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
}

export function validarRut(rut) {
  const limpio = limpiar(rut);
  if (!/^\d{7,8}[\dK]$/.test(limpio)) return false;
  return digitoVerificador(limpio.slice(0, -1)) === limpio.slice(-1);
}

/** 12345678-5 -> 12345678-5: la forma que cabe en los 10 caracteres del campo (fase 19). */
export function rutCorto(rut) {
  const limpio = limpiar(rut);
  return limpio.length > 1 ? `${limpio.slice(0, -1)}-${limpio.slice(-1)}` : limpio;
}

/** 123456785 -> 12345678-5. Si no tiene forma de RUT, se devuelve tal cual. */
export function formatearRut(rut) {
  const limpio = limpiar(rut);
  if (!/^\d{1,8}[\dK]$/.test(limpio)) return String(rut ?? '');
  const cuerpo = limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${cuerpo}-${limpio.slice(-1)}`;
}

/**
 * Fase 20 (Personal): el RUN o RUT se formatea mientras se escribe, xx.xxx.xxx-x. Solo quedan dígitos y la K
 * (hasta 9: 8 del número y el verificador); el último es el verificador.
 */
export function formatearRutMientrasEscribe(valor) {
  const limpio = limpiar(valor).replace(/[^\dK]/g, '').replace(/K(?=.)/g, '').slice(0, 9);
  if (limpio.length < 2) return limpio;
  const cuerpo = limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${cuerpo}-${limpio.slice(-1)}`;
}

/** RUN de una persona o RUT de una empresa: las empresas tienen número desde 50.000.000. */
export function tipoDeRut(rut) {
  const cuerpo = Number(limpiar(rut).slice(0, -1));
  return Number.isFinite(cuerpo) && cuerpo >= 50_000_000 ? 'RUT' : 'RUN';
}
