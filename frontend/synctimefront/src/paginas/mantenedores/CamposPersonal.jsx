import { useId } from 'react';
import { Campo } from '../../componentes/ui';
import { LIMITES as LIMITES_CUENTA } from '../cuenta/reglasCuenta';
import { ETIQUETA_PASSWORD } from '../compartidos/reautenticacion';
import { useSesion } from '../../sesion/sesion';
import { LIMITES, ROLES, rolesAsignables } from './reglasMantenedores';
import estilos from './Mantenedores.module.css';
import { RequisitosPassword } from '../cuenta/RequisitosPassword';
import { CampoRut } from '../compartidos/CampoRut';

/**
 * Formulario de una persona del taller (E15, RNFO08). En el alta, la contraseña inicial la escribe quien da el
 * alta (no el sistema) y confirma con su propia contraseña. Nadie se cambia el rol a sí mismo.
 *
 * Fase 20 (Personal): el rol se elige entre los que puede asignar quien edita (el dueño, administrador u operario;
 * el administrador, solo operario). Para que el navegador no rellene el correo de la persona nueva con el de quien
 * da el alta, la contraseña de confirmación va precedida de su propio usuario, oculto (autocomplete="username").
 */
export function CamposPersonal({ campo, nuevo, esUnoMismo, pidePassword, registro }) {
  const idMotivoRol = useId();
  const { usuario } = useSesion();
  const propsRol = campo('rol');
  const asignables = rolesAsignables(usuario?.rol);
  const rolActual = registro?.rol;
  const opciones = rolActual && !asignables.includes(rolActual) ? [rolActual, ...asignables] : asignables;
  const valorPassword = nuevo ? campo('password').value ?? '' : '';
  return (
    <>
      <div className={estilos.dosColumnas}>
        <Campo etiqueta="Nombre" soloLetras requerido maxLength={LIMITES.nombrePersona} autoComplete="off" {...campo('nombre')} />
        <Campo etiqueta="Apellido" soloLetras requerido maxLength={LIMITES.nombrePersona} autoComplete="off" {...campo('apellido')} />
        <CampoRut requerido {...campo('rut')} />
        <Campo etiqueta="Teléfono" requerido type="tel" inputMode="tel" autoComplete="off" ayuda="9 dígitos." {...campo('telefono')} />
      </div>
      <Campo etiqueta="Correo" requerido type="email" inputMode="email" autoComplete="off" maxLength={LIMITES.correo}
        data-lpignore="true" data-1p-ignore="true" ayuda="Con este correo ingresa al panel." {...campo('email')} />
      <Campo etiqueta="Rol" como="select" requerido {...propsRol} disabled={propsRol.disabled || esUnoMismo}
        aria-describedby={esUnoMismo ? idMotivoRol : undefined}
        ayuda="El administrador ve la gestión; el operario atiende solicitudes y pedidos. El dueño es uno solo.">
        <option value="">Elige un rol</option>
        {opciones.map((valor) => <option key={valor} value={valor}>{ROLES[valor] ?? valor}</option>)}
      </Campo>
      {esUnoMismo && <p id={idMotivoRol} className={estilos.motivo}>No puedes cambiarte el rol a ti mismo. Pídeselo a otra persona de gestión.</p>}

      {pidePassword && (
        <fieldset className={estilos.grupo}>
          <legend>Confirma el cambio</legend>
          <p className={estilos.motivo}>Al cambiar el correo o el rol se cerrarán las sesiones abiertas de esta persona.</p>
          <MiUsuarioOculto correo={usuario?.email} />
          <Campo etiqueta={ETIQUETA_PASSWORD} requerido type="password" autoComplete="current-password" maxLength={LIMITES_CUENTA.passwordMaxima}
            {...campo('passwordActual')} />
        </fieldset>
      )}

      {nuevo && (
        <fieldset className={estilos.grupo}>
          <legend>Contraseña de la persona nueva</legend>
          <Campo etiqueta="Contraseña inicial" requerido type="password" autoComplete="new-password" maxLength={LIMITES_CUENTA.passwordMaxima}
            ayuda="Escríbela tú y entrégasela en persona; podrá cambiarla después. Debe cumplir lo de la lista."
            {...campo('password')} />
          <RequisitosPassword password={valorPassword} />
          <Campo etiqueta="Repite la contraseña inicial" requerido type="password" autoComplete="new-password" maxLength={LIMITES_CUENTA.passwordMaxima}
            {...campo('passwordRepetida')} />
        </fieldset>
      )}

      {nuevo && (
        <fieldset className={estilos.grupo}>
          <legend>Autoriza el alta</legend>
          <MiUsuarioOculto correo={usuario?.email} />
          <Campo etiqueta="Tu contraseña (la de tu cuenta)" requerido type="password" autoComplete="current-password" maxLength={LIMITES_CUENTA.passwordMaxima}
            ayuda="No es la de la persona nueva: es la tuya, para confirmar que eres tú quien da el alta." {...campo('passwordActual')} />
        </fieldset>
      )}
    </>
  );
}

/**
 * Fase 20: el usuario de quien confirma, oculto, justo antes de su contraseña. El navegador asocia la contraseña guardada
 * a este campo y no al «Correo» de la persona nueva. No se envía (sin name) ni se enfoca.
 */
function MiUsuarioOculto({ correo }) {
  return (
    <input type="text" autoComplete="username" value={correo ?? ''} readOnly tabIndex={-1} aria-hidden="true"
      className="solo-lectores" data-usuario-oculto="" />
  );
}
