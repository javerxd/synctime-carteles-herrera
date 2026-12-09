import { Check, Circle } from 'lucide-react';
import { requisitosPassword } from './reglasCuenta';
import estilos from './RequisitosPassword.module.css';

/**
 * Fase 18: debajo del campo de la contraseña nueva, lo que pide la regla y si ya se cumple (la misma de la API).
 * No es una región viva: cambiaría con cada tecla. El estado se lee junto a cada requisito («cumplido» o «falta»).
 */
export function RequisitosPassword({ password = '', id }) {
  return (
    <ul id={id} className={estilos.lista} aria-label="Requisitos de la contraseña">
      {requisitosPassword(password).map((r) => (
        <li key={r.clave} className={r.cumple ? estilos.cumple : estilos.falta}>
          {r.cumple ? <Check aria-hidden="true" size={14} /> : <Circle aria-hidden="true" size={14} />}
          <span>{r.texto}</span>
          <span className={estilos.oculto}>{r.cumple ? ': cumplido' : ': falta'}</span>
        </li>
      ))}
    </ul>
  );
}
