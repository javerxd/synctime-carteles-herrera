import { useLocation, useNavigate } from 'react-router-dom';
import { useSesion } from '../sesion/sesion';
import { BotonGoogle, SeparadorGoogle } from './BotonGoogle';
import { googleDisponible } from './configuracion';

export const RUTA_COMPLETAR_GOOGLE = '/cuenta/google/completar';

/**
 * El ingreso y el registro con Google de /ingresar y /cuenta/registro (RFS03, RFU05): el botón de dos clics ARRIBA del formulario
 * y, debajo, el separador «o con tu correo». Sin ID de cliente configurado no dibuja nada.
 *
 * Los caminos de POST /auth/google: la identidad ya vinculada abre la sesión (la de cliente va a `destino`; la de personal, a
 * `destinoPersonal`). Fase 18 (I): el correo de un empleado activo también abre su sesión (la API vincula ese Google). Un correo nuevo
 * guarda el pase en memoria y sigue en «Completa tu registro» como cliente; un correo de cliente con contraseña (409 cuenta_existente)
 * o de un empleado que desvinculó su Google (409 cuenta_personal_existente) se explica.
 */
export function IngresoGoogle({ destino = '/cuenta', destinoPersonal = '/panel', alEmpezar, textoGoogle }) {
  const { ingresarConGoogle } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();

  if (!googleDisponible()) return null;

  async function alCredencial({ idToken, nonce }) {
    const resultado = await ingresarConGoogle(idToken, nonce);
    // El pase NO viaja por la ruta ni por el estado de navegación (el navegador los guarda): queda en memoria.
    if (resultado.estado === 'registro_pendiente') navegar(RUTA_COMPLETAR_GOOGLE, { state: ubicacion.state ?? undefined });
    else if (resultado.tipo === 'empleado') navegar(destinoPersonal, { replace: true });
    else navegar(destino, { replace: true });
  }

  // Los dos avisos de «ya tienes una cuenta» dicen cómo seguir: con la contraseña, aquí mismo, y vinculando Google desde la cuenta.
  function alFallo(error) {
    if (error?.codigo === 'cuenta_personal_existente') {
      return {
        tono: 'aviso',
        titulo: 'Este correo es de una cuenta del personal.',
        texto: 'Ingresa con tu contraseña y vuelve a vincular Google desde Mi perfil.',
      };
    }
    if (error?.codigo === 'cuenta_existente') {
      return {
        tono: 'aviso',
        titulo: 'Ya tienes una cuenta de cliente con este correo.',
        texto: 'Ingresa con tu contraseña y vincula Google desde Mi cuenta.',
      };
    }
    return undefined;
  }

  return (
    <>
      <BotonGoogle automatico textoGoogle={textoGoogle} etiqueta="Reintentar con Google" alCredencial={alCredencial} alFallo={alFallo} antesDeActivar={() => { alEmpezar?.(); return true; }} />
      <SeparadorGoogle />
    </>
  );
}
