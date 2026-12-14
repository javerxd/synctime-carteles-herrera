// Rutas a las que se puede volver tras ingresar: solo internas del sitio (empiezan con una barra que
// no va seguida de otra barra ni de una barra invertida, que el navegador leería como otro dominio) y
// nunca las propias pantallas de ingreso, registro o recuperación.
const EXCLUIDAS = ['/ingresar', '/ingresar/cliente', '/personal/ingresar', '/cuenta/registro', '/cuenta/recuperar'];

/** El destino si es una ruta interna permitida; si no, `porDefecto`. */
export function rutaInterna(destino, porDefecto) {
  if (typeof destino !== 'string' || !/^\/(?![/\\])/.test(destino)) return porDefecto;
  const ruta = destino.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return EXCLUIDAS.includes(ruta) ? porDefecto : destino;
}

/**
 * Fase 18 (I): adónde volver tras el ingreso único, según el tipo de cuenta con la que se entró. Lo que pidió la guarda, si es
 * de ese lado del sitio (el panel para el personal; lo demás para el cliente) y no viene de una salida, que es otra persona;
 * si no, el inicio de ese tipo. Fase 20: el cliente llega a «Mis solicitudes»; el personal, a /panel (el Dashboard para
 * dueño y administrador, el inicio de su panel para el operario).
 */
export function destinoTrasIngresar(estado, tipo) {
  const desde = estado?.motivo !== 'salida' ? estado?.desde : null;
  const ruta = desde?.pathname ? `${desde.pathname}${desde.search ?? ''}` : null;
  const delPanel = typeof ruta === 'string' && /^\/panel(?:[/?#]|$)/.test(ruta);
  if (tipo === 'empleado') return rutaInterna(delPanel ? ruta : null, '/panel');
  return rutaInterna(delPanel ? null : ruta, '/cuenta/solicitudes');
}
