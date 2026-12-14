import { useId, useState } from 'react';
import { ChevronDown, CircleAlert, Eye, EyeOff } from 'lucide-react';
import { unirClases } from './clases';
import estilos from './Campo.module.css';

const QUITAR_NO_DIGITOS = /\D/g;
const QUITAR_NO_LETRAS = /[^\p{L}\p{M} '’´-]/gu;

/**
 * Campo de formulario con etiqueta vinculada, ayuda y error. `como` elige el control: `input`
 * (por defecto), `select` (las opciones van como hijos) o `textarea`.
 * El error se asocia al control (aria-invalid y aria-describedby) y vive en una región que el
 * lector de pantalla anuncia cuando aparece o cambia.
 * Fase 20: `verClave` en un campo de contraseña agrega el botón del ojo, dentro del campo a la derecha, para mostrarla u
 * ocultarla (aria-pressed dice si se está mostrando).
 */
export function Campo({
  etiqueta,
  ayuda,
  error,
  requerido = false,
  como: Control = 'input',
  id,
  className,
  children,
  'aria-describedby': describeExterno,
  soloLetras = false,
  verClave = false,
  ...resto
}) {
  const generado = useId();
  const [claveVisible, setClaveVisible] = useState(false);
  const conOjo = verClave && resto.type === 'password';
  const idCampo = id ?? `campo${generado}`;
  const idAyuda = `${idCampo}-ayuda`;
  const idError = `${idCampo}-error`;
  const describe = [ayuda && idAyuda, error && idError, describeExterno].filter(Boolean).join(' ') || undefined;
  const esLista = Control === 'select';
  // Fase 19: largo máximo por omisión (teléfono 9, búsqueda 20); un campo puede pedir otro con maxLength.
  const largoPorOmision = resto.type === 'tel' ? 9 : resto.type === 'search' ? 20 : undefined;
  // Fase 19: el teléfono solo acepta dígitos y los nombres solo letras (con ' ´ ’ y -): lo demás no se escribe.
  const filtro = resto.type === 'tel' ? QUITAR_NO_DIGITOS : soloLetras ? QUITAR_NO_LETRAS : null;
  const alCambiar = filtro && resto.onChange
    ? (evento) => {
      const limpio = evento.target.value.replace(filtro, '');
      if (limpio !== evento.target.value) evento.target.value = limpio;
      resto.onChange(evento);
    }
    : resto.onChange;

  return (
    <div className={unirClases(estilos.campo, className)}>
      <label htmlFor={idCampo} className={estilos.etiqueta}>
        {etiqueta}
        {requerido && (
          <span className={estilos.obligatorio} aria-hidden="true">
            Obligatorio
          </span>
        )}
      </label>
      <div className={unirClases(estilos.marco, esLista && estilos.marcoLista, conOjo && estilos.marcoConOjo)}>
        <Control
          maxLength={largoPorOmision}
          {...resto}
          {...(resto.type === 'tel' ? { inputMode: 'numeric' } : null)}
          {...(conOjo && claveVisible ? { type: 'text' } : null)}
          onChange={alCambiar}
          id={idCampo}
          required={requerido || resto.required || undefined}
          aria-invalid={error ? 'true' : resto['aria-invalid']}
          aria-describedby={describe}
          className={unirClases(estilos.control, Control === 'textarea' && estilos.area)}
        >
          {children}
        </Control>
        {esLista && <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" className={estilos.flecha} />}
        {conOjo && (
          <button
            type="button"
            className={estilos.ojo}
            aria-label="Mostrar contraseña"
            aria-pressed={claveVisible}
            aria-controls={idCampo}
            disabled={resto.disabled}
            onClick={() => setClaveVisible((v) => !v)}
          >
            {claveVisible
              ? <EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
              : <Eye size={18} strokeWidth={1.75} aria-hidden="true" />}
          </button>
        )}
      </div>
      {/* Fase 20 (Fase 10): la ayuda va bajo el control, para que en una fila los controles queden a la misma altura, tengan o no ayuda. */}
      {ayuda && (
        <p id={idAyuda} className={estilos.ayuda}>
          {ayuda}
        </p>
      )}
      <p id={idError} className={estilos.error} aria-live="polite">
        {error && (
          <>
            <CircleAlert size={16} strokeWidth={2} aria-hidden="true" className={estilos.iconoError} />
            <span>{error}</span>
          </>
        )}
      </p>
    </div>
  );
}
