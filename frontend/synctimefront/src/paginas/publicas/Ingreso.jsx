import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ScanFace, UserPlus } from 'lucide-react';
import { Aviso, Boton, Campo, Enlace, Tarjeta } from '../../componentes/ui';
import authService from '../../api/authService';
import { useAvisos } from '../../avisos/Avisos';
import { googleDisponible } from '../../google/configuracion';
import { IngresoGoogle } from '../../google/IngresoGoogle';
import FlujoFacial from '../../rostro/FlujoFacial';
import { pasosDelDesafio } from '../../rostro/desafio';
import { mensajeDeError } from '../../rostro/motorFacial';
import { useDevolverFoco } from '../../rostro/useDevolverFoco';
import { destinoTrasIngresar } from '../../sesion/rutas';
import { useSesion } from '../../sesion/sesion';
import estilos from './Ingreso.module.css';

// El mismo mensaje para todo rechazo del servidor: no revela si el correo existe, su rol, si tiene rostro,
// si el equipo está autorizado ni qué comprobación de la prueba de vida falló.
const ROSTRO_NO_VERIFICADO = 'No pudimos confirmar que eres tú. Inténtalo de nuevo o entra con tu contraseña.';
const DEMASIADOS_CON_ROSTRO = 'Demasiados intentos con rostro. Espera un momento o entra con tu contraseña.';
// Tras estos rechazos seguidos, la pantalla lleva a la contraseña.
const RECHAZOS_PARA_CONTRASENA = 3;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * /ingresar (fase 18, I): un solo ingreso para los clientes y el personal del taller. Con el correo y la contraseña la API
 * encuentra la cuenta; si el correo tiene las dos, pregunta con cuál entrar. El dueño y la administración también pueden entrar
 * con su rostro (prueba de vida); tras 3 rechazos seguidos del rostro, el foco va a la contraseña.
 */
export default function Ingreso() {
  const { ingresar, ingresarPersonalConRostro, usuario, comprobando } = useSesion();
  const { anunciar } = useAvisos();
  const navegar = useNavigate();
  const ubicacion = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [cargando, setCargando] = useState(false);
  const [errores, setErrores] = useState({});
  const [elegir, setElegir] = useState(false);
  const [capturando, setCapturando] = useState(false);
  const [verificando, setVerificando] = useState(false);
  const [rechazos, setRechazos] = useState(0);
  const [llevarAContrasena, setLlevarAContrasena] = useState(0);
  // Cuenta los rechazos con la contraseña: tras cada uno, con los campos ya habilitados, el foco vuelve a ella para corregirla.
  const [fallosContrasena, setFallosContrasena] = useState(0);
  const refDesafio = useRef(null);
  const refPassword = useRef(null);
  const refEmail = useRef(null);
  const refEleccion = useRef(null);
  const botonRostro = useDevolverFoco(capturando);
  const sugerirContrasena = rechazos >= RECHAZOS_PARA_CONTRASENA;

  // Va después de useDevolverFoco: si ambos actúan en el mismo cambio, gana la contraseña.
  useEffect(() => {
    if (llevarAContrasena > 0) refPassword.current?.focus();
  }, [llevarAContrasena]);

  useEffect(() => {
    if (fallosContrasena > 0) refPassword.current?.focus();
  }, [fallosContrasena]);

  // La pregunta «¿con cuál cuenta?» recibe el foco: el lector la anuncia y los botones quedan a mano.
  useEffect(() => {
    if (elegir) refEleccion.current?.focus();
  }, [elegir]);

  const estado = ubicacion.state;
  const sesionVencida = estado?.motivo === 'vencida';
  const avisoRecibido = estado?.aviso;

  const validarCorreo = useCallback(() => {
    const valor = email.trim();
    if (!valor) return 'El correo es obligatorio.';
    if (!CORREO.test(valor)) return 'Escribe un correo válido, por ejemplo nombre@correo.cl.';
    if (valor.length > 100) return 'El correo no puede superar los 100 caracteres.';
    return null;
  }, [email]);

  // Con la sesión ya abierta (por ejemplo, al volver atrás), no tiene sentido pedir los datos otra vez.
  if (usuario && !comprobando && !cargando) return <Navigate to={destinoTrasIngresar(estado, usuario.tipo)} replace />;

  function validar() {
    const encontrados = {};
    const errorCorreo = validarCorreo();
    if (errorCorreo) encontrados.email = errorCorreo;
    if (!password) encontrados.password = 'La contraseña es obligatoria.';
    else if (password.length > 200) encontrados.password = 'La contraseña no puede superar los 200 caracteres.';
    return encontrados;
  }

  function mensajeDeFallo(error) {
    if (error?.estado === 401) return 'Correo o contraseña incorrectos. Revisa los dos y vuelve a intentarlo.';
    if (error?.estado === 429) return error?.message || 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.';
    return error?.message || 'No pudimos conectar con el servidor. Inténtalo de nuevo.';
  }

  async function entrar(tipo) {
    setCargando(true);
    try {
      const tipoCuenta = await ingresar(email.trim(), password, tipo);
      navegar(destinoTrasIngresar(estado, tipoCuenta), { replace: true });
    } catch (error) {
      setCargando(false);
      if (error?.codigo === 'elegir_cuenta') {
        setErrores({});
        setElegir(true);
        return;
      }
      setElegir(false);
      setRechazos(0);
      setErrores({ formulario: mensajeDeFallo(error) });
      // Fase 20: la cuenta deshabilitada no es un fallo de contraseña (no sugiere el rostro).
      if (error?.codigo !== 'cuenta_deshabilitada') setFallosContrasena((n) => n + 1);
    }
  }

  function alEnviar(evento) {
    evento.preventDefault();
    const encontrados = validar();
    setErrores(encontrados);
    setElegir(false);
    if (Object.keys(encontrados).length > 0) {
      (encontrados.email ? refEmail : refPassword).current?.focus();
      return;
    }
    entrar();
  }

  function alEntrarConRostro() {
    const errorCorreo = validarCorreo();
    setErrores(errorCorreo ? { email: errorCorreo } : {});
    setElegir(false);
    if (errorCorreo) refEmail.current?.focus();
    else setCapturando(true);
  }

  // Se pide con la cámara ya encendida, para que el desafío (unos 30 s) no se gaste esperando el permiso.
  // Con la señal, la respuesta tardía de un intento cancelado no pisa el desafío del intento nuevo.
  async function prepararPasos(senal) {
    refDesafio.current = null;
    const respuesta = await authService.desafioFacial(email.trim(), senal);
    const pasos = pasosDelDesafio(respuesta);
    if (!senal?.aborted) refDesafio.current = respuesta.desafio;
    return pasos;
  }

  async function alTerminarFlujo(capturas) {
    setVerificando(true);
    setCargando(true);
    try {
      const respuesta = await ingresarPersonalConRostro(email.trim(), { desafio: refDesafio.current, capturas });
      const nombre = respuesta?.nombre ?? respuesta?.usuario?.nombre;
      const rol = respuesta?.rol ?? respuesta?.usuario?.rol;
      anunciar({ tono: 'exito', titulo: nombre && rol ? `Entraste como ${nombre} (${rol})` : 'Entraste con tu rostro' });
      navegar(destinoTrasIngresar(estado, 'empleado'), { replace: true });
    } catch (error) {
      if (error?.estado === 401) {
        const siguientes = rechazos + 1;
        setRechazos(siguientes);
        setErrores({ formulario: ROSTRO_NO_VERIFICADO });
        if (siguientes >= RECHAZOS_PARA_CONTRASENA) setLlevarAContrasena((n) => n + 1);
      } else if (error?.estado === 429) {
        setRechazos((n) => Math.max(n, RECHAZOS_PARA_CONTRASENA));
        setErrores({ formulario: DEMASIADOS_CON_ROSTRO });
        setLlevarAContrasena((n) => n + 1);
      } else {
        // Un error de red no es un rechazo: no suma ni reinicia los rechazos seguidos.
        setErrores({ formulario: mensajeDeError(error) });
      }
      setCapturando(false);
    } finally {
      refDesafio.current = null;
      setCargando(false);
      setVerificando(false);
    }
  }

  function alFallarFlujo(error) {
    refDesafio.current = null;
    setCapturando(false);
    setErrores({ formulario: mensajeDeError(error) });
  }

  function alCancelarFlujo() {
    refDesafio.current = null;
    setCapturando(false);
  }

  const bloqueado = cargando || capturando;

  return (
    <div className={estilos.pagina}>
      <Tarjeta como="section" aria-labelledby="titulo-ingreso" className={estilos.tarjeta}>
        <img src="/marca/logo-lh-256.webp" alt="" width="56" height="56" className={estilos.logo} />
        <h1 id="titulo-ingreso" className={estilos.titulo}>Iniciar sesión</h1>
        <p className={estilos.bajada}>Inicia sesión con Google o con tu correo y contraseña.</p>
        {/* Fase 20: «Crear cuenta» arriba, visible sin bajar. */}
        <div className={estilos.crearCuenta}>
          <span>¿Aún no tienes cuenta?</span>
          <Boton como={Link} to="/cuenta/registro" state={estado} variante="crear" tamano="compacto" iconoInicio={UserPlus}>
            Crear cuenta
          </Boton>
        </div>

        {estado?.errorSalida && <Aviso tono="peligro" titulo={estado.errorSalida} />}
        {/* `avisoTono` lo usa quien trae a la persona de vuelta (por ejemplo, un registro con Google que venció). */}
        {avisoRecibido && !errores.formulario && <Aviso role={estado?.avisoTono ? 'alert' : undefined} tono={estado?.avisoTono ?? 'exito'} titulo={avisoRecibido} />}
        {sesionVencida && !avisoRecibido && !errores.formulario && (
          <Aviso tono="info" titulo="Tu sesión venció">Vuelve a ingresar para seguir donde estabas.</Aviso>
        )}
        {errores.formulario && <Aviso tono="peligro" titulo={errores.formulario} />}

        {elegir && (
          <div ref={refEleccion} tabIndex={-1} className={estilos.eleccion} role="group" aria-label="Este correo tiene dos cuentas">
            <Aviso tono="info" titulo="Este correo tiene dos cuentas">
              Una del personal del taller y una de cliente. Elige con cuál quieres entrar.
            </Aviso>
            <Boton anchoCompleto onClick={() => entrar('personal')} disabled={cargando}>Entrar como personal del taller</Boton>
            <Boton variante="secundario" anchoCompleto onClick={() => entrar('cliente')} disabled={cargando}>Entrar como cliente</Boton>
          </div>
        )}

        {/* «Continuar con Google» arriba del correo, con su separador (solo si hay ID de cliente de Google). */}
        {!capturando && (
          <IngresoGoogle
            textoGoogle="signin_with"
            destino={destinoTrasIngresar(estado, 'cliente')}
            destinoPersonal={destinoTrasIngresar(estado, 'empleado')}
            alEmpezar={() => { setErrores({}); setElegir(false); }}
          />
        )}

        <form className={estilos.formulario} onSubmit={alEnviar} noValidate>
          <Campo
            ref={refEmail}
            etiqueta="Correo electrónico"
            name="correo"
            type="email"
            inputMode="email"
            maxLength={100}
            value={email}
            onChange={(e) => { setEmail(e.target.value); setElegir(false); }}
            autoComplete="email"
            autoFocus={!googleDisponible()}
            disabled={bloqueado}
            error={errores.email}
          />
          <Campo
            ref={refPassword}
            etiqueta="Contraseña"
            name="password"
            type="password"
            maxLength={200}
            value={password}
            onChange={(e) => { setPassword(e.target.value); setElegir(false); }}
            autoComplete="current-password"
            disabled={bloqueado}
            error={errores.password}
            ayuda={sugerirContrasena ? 'Entra con tu contraseña: siempre funciona, aunque el rostro no se confirme.' : undefined}
            className={sugerirContrasena ? estilos.resaltado : undefined}
          />
          <p className={estilos.olvido}>
            <Enlace como={Link} to="/cuenta/recuperar">¿Olvidaste tu contraseña?</Enlace>
          </p>
          <Boton type="submit" anchoCompleto cargando={cargando && !verificando && !elegir} textoCargando="Iniciando sesión…" disabled={capturando || (cargando && elegir)}>
            Iniciar sesión
          </Boton>
          {!capturando && (
            <Boton ref={botonRostro} variante="secundario" anchoCompleto iconoInicio={ScanFace}
              onClick={alEntrarConRostro} disabled={cargando}>
              Entrar con rostro
            </Boton>
          )}
        </form>

        {capturando && (
          <FlujoFacial
            prepararPasos={prepararPasos}
            alTerminar={alTerminarFlujo}
            alError={alFallarFlujo}
            alCancelar={alCancelarFlujo}
          />
        )}
      </Tarjeta>
    </div>
  );
}
