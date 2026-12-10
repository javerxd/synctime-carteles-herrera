import { ErrorApi } from '../../api/cliente';
import { mensajeFallaGestion } from '../compartidos/reautenticacion';
import { textoConflicto } from './reglasMantenedores';

/** Un 409 con el texto que corresponde (propio, ultimo_dueno, logo_sin_autorizacion), para el diálogo o el aviso. */
export function conTexto(falla) {
  if (falla?.estado === 403 || falla?.estado === 429) return new ErrorApi({ estado: falla.estado, codigo: falla.codigo, mensaje: mensajeFallaGestion(falla) });
  if (falla?.estado !== 409 || falla.codigo === 'version_obsoleta') return falla;
  return new ErrorApi({ estado: 409, codigo: falla.codigo, mensaje: textoConflicto(falla) });
}
