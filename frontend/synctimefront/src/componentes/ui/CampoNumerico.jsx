import { Campo } from './Campo';
import { limpiarNumero } from './reglasNumero';

/** Teclas que nunca forman parte de un número del formulario (notación científica y signos). */
const TECLAS_PROHIBIDAS = new Set(['e', 'E', '+', '-']);

/**
 * Fase 20 (revisión): el campo numérico común de todo el sistema (cotizaciones, solicitudes, pedidos, pagos y
 * mantenedores). No deja escribir ni pegar letras, «e», «E», «+», «-» ni símbolos. `decimales` = 0 (por omisión) es un
 * entero; con 1 o más acepta una coma y ese máximo de cifras decimales. Lo demás va a `Campo` (etiqueta, error, ayuda…).
 */
export function CampoNumerico({ decimales = 0, enteros, onChange, onKeyDown, ...resto }) {
  function alCambiar(evento) {
    const campo = evento.target;
    const limpio = limpiarNumero(campo.value, { decimales, enteros });
    if (limpio !== campo.value) {
      // El cursor queda donde estaba, descontando lo que se quitó antes de él.
      const cursor = campo.selectionStart == null ? null : Math.min(limpio.length, limpiarNumero(campo.value.slice(0, campo.selectionStart), { decimales, enteros }).length);
      campo.value = limpio;
      if (cursor !== null) campo.setSelectionRange?.(cursor, cursor);
    }
    onChange?.(evento);
  }

  function alTeclear(evento) {
    // Los atajos (Ctrl/Cmd/Alt con «+», «-», «e»: zoom, buscar…) siguen funcionando.
    if (evento.ctrlKey || evento.metaKey || evento.altKey) {
      onKeyDown?.(evento);
      return;
    }
    const { value, selectionStart, selectionEnd } = evento.currentTarget;
    const seleccion = selectionStart == null ? '' : String(value).slice(selectionStart, selectionEnd);
    const separadorDeMas = evento.key === ',' && (decimales <= 0 || (String(value).includes(',') && !seleccion.includes(',')));
    if (TECLAS_PROHIBIDAS.has(evento.key) || separadorDeMas) evento.preventDefault();
    onKeyDown?.(evento);
  }

  return (
    <Campo inputMode={decimales > 0 ? 'decimal' : 'numeric'} autoComplete="off" {...resto} type="text"
      onChange={alCambiar} onKeyDown={alTeclear} />
  );
}
