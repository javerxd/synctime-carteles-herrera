import { TALLER } from '../../configuracion/taller';

/**
 * Fase 20: la página de Facebook del dueño («Letreros Herrera»), con su logo. `soloIcono` la deja como el botón
 * redondo de las redes del pie; si no, va el logo seguido del nombre.
 */
export function EnlaceFacebook({ soloIcono = false, className, tamano = 20 }) {
  if (!TALLER.facebook) return null;
  return (
    <a href={TALLER.facebook} target="_blank" rel="noopener noreferrer" className={className}
      aria-label={soloIcono ? 'Facebook (se abre en otra pestaña)' : undefined}>
      <img src="/imagenes/icono-facebook.webp" alt="" width={tamano} height={tamano} style={{ flex: 'none' }} />
      {!soloIcono && <>Facebook: Letreros Herrera<span className="solo-lectores"> (se abre en otra pestaña)</span></>}
    </a>
  );
}
