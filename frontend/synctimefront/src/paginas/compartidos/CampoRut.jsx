import { useId, useState } from 'react';
import { Campo } from '../../componentes/ui';
import { formatearRutMientrasEscribe, tipoDeRut } from '../../utilidades/rut';
import estilos from './CampoRut.module.css';

/**
 * Fase 20 (Personal): RUN (persona) o RUT (empresa), con un selector, y con el formato xx.xxx.xxx-x mientras se
 * escribe. El selector solo cambia el nombre del campo: la API guarda el número igual en los dos casos.
 * Recibe las mismas propiedades que un Campo (value, onChange, error, name, disabled…).
 */
export function CampoRut({ value = '', onChange, requerido = false, opcional = false, ayuda, ...resto }) {
  const idTipo = useId();
  const [tipo, setTipo] = useState(() => tipoDeRut(value));
  const etiqueta = `${tipo}${opcional ? ' (opcional)' : ''}`;
  // Fase 20 (cierre): el selector va en el renglón de la etiqueta, no encima del campo: encima, el cuadro del RUN quedaba más
  // abajo que los de los campos vecinos.
  const selector = (
    <span className={estilos.tipo}>
      <label htmlFor={idTipo} className="solo-lectores">Tipo de documento</label>
      <select id={idTipo} value={tipo} onChange={(e) => setTipo(e.target.value)} disabled={resto.disabled}>
        <option value="RUN">RUN (persona)</option>
        <option value="RUT">RUT (empresa)</option>
      </select>
    </span>
  );
  return (
    <div className={estilos.rut}>
      {selector}
      <Campo {...resto} etiqueta={etiqueta} requerido={requerido} inputMode="text" maxLength={12} autoComplete="off"
        ayuda={ayuda ?? 'Con dígito verificador, por ejemplo 12.345.678-5.'} value={formatearRutMientrasEscribe(value)}
        onChange={(e) => onChange?.({ target: { name: resto.name, value: formatearRutMientrasEscribe(e.target.value) } })} />
    </div>
  );
}
