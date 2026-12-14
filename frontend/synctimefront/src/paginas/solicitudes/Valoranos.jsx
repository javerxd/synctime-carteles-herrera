import { Star } from 'lucide-react';
import { Boton } from '../../componentes/ui';
import { TALLER } from '../../configuracion/taller';
import estilos from './Solicitudes.module.css';

/**
 * Fase 20 (Fase 10): «¿Estás satisfecho con tu compra? ¡Valóranos!» en la fila del pedido entregado. Ya no hay reseñas internas:
 * el botón abre el perfil del taller en Google, donde el cliente deja su reseña. El taller copia las de Google en el panel.
 */
export function Valoranos({ pedido }) {
  if (!pedido || pedido.eliminado || pedido.estadoPedido !== 'entregado') return null;
  return (
    <div className={estilos.valorar}>
      <p className={estilos.gracias}>
        <Star size={16} aria-hidden="true" className={estilos.estrellaLlena} />
        ¿Estás satisfecho con tu compra? ¡Valóranos!
      </p>
      <Boton como="a" href={TALLER.resenaGoogle} target="_blank" rel="noopener noreferrer" variante="secundario" tamano="compacto"
        className={estilos.accionValorar}>
        Valóranos en Google<span className="solo-lectores"> (se abre en otra pestaña)</span>
      </Boton>
    </div>
  );
}
