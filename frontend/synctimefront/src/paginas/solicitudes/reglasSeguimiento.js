// Pasos del seguimiento del cliente (S04, fase 8; numerados y con el pago desde la fase 18).
import { formatearFecha, formatearPesos } from '../../utilidades/formato';

/** Fase 18 (H2): cada paso lleva su número (1, 2, 3…), además del ícono y del texto. */
const numerar = (pasos) => pasos.map((p, i) => ({ ...p, numero: i + 1 }));

/**
 * El paso del pago (fase 18, H2). Sin abono el taller no empieza la fabricación (H3), así que «sin abono» es el paso en curso;
 * con el abono queda listo y dice el saldo, salvo cuando el trabajo ya está terminado y lo que falta es pagar el saldo.
 */
function pasoPago(pedido) {
  if (!pedido) return { estado: 'despues', detalle: null };
  const saldo = Number(pedido.saldoPendiente ?? 0);
  if (pedido.estadoPago === 'pagado_total') return { estado: 'hecho', detalle: 'Pagado' };
  if (pedido.estadoPago === 'abonado') {
    return ['terminado', 'entregado'].includes(pedido.estadoPedido)
      ? { estado: 'ahora', detalle: `Falta pagar ${formatearPesos(saldo)}` }
      : { estado: 'hecho', detalle: `Abono recibido · saldo ${formatearPesos(saldo)}` };
  }
  return { estado: 'ahora', detalle: 'Falta el abono para empezar la fabricación' };
}

/**
 * Los pasos del seguimiento (S04): solicitud enviada → cotización → pago → fabricación → entrega. Cada paso dice su
 * número y su estado con texto e ícono, no solo con color.
 */
export function pasosSeguimiento(solicitud) {
  return numerar(pasosSinNumero(solicitud));
}

function pasosSinNumero(solicitud) {
  const cotizacion = solicitud.cotizacion ?? null;
  const pedido = solicitud.pedido ?? null;
  const ep = pedido?.estadoPedido;
  if (solicitud.estado === 'rechazado') {
    return [
      { id: 'solicitud', titulo: 'Solicitud enviada', estado: 'hecho' },
      { id: 'cotizacion', titulo: 'Solicitud rechazada por el taller', estado: 'detenido', detalle: solicitud.motivoRechazo || null },
    ];
  }
  const cot = (() => {
    if (cotizacion?.estado === 'aprobada' || pedido) return { estado: 'hecho', detalle: 'Aprobada' };
    if (cotizacion?.estado === 'pendiente') return { estado: 'ahora', detalle: 'Lista para que la revises' };
    if (cotizacion?.estado === 'rechazada') return { estado: 'ahora', detalle: 'La rechazaste. El taller puede enviarte otra.' };
    return { estado: 'ahora', detalle: 'El taller la está preparando' };
  })();
  const eliminado = Boolean(pedido?.eliminado || (!pedido && cotizacion?.pedidoEliminado));
  if (ep === 'anulado' || eliminado) {
    return [
      { id: 'solicitud', titulo: 'Solicitud enviada', estado: 'hecho' },
      { id: 'cotizacion', titulo: 'Cotización', ...cot },
      { id: 'fabricacion', titulo: eliminado ? 'Pedido eliminado por el taller' : 'Pedido anulado', estado: 'detenido' },
    ];
  }
  const fabricacion = !pedido ? { estado: 'despues' }
    : ['terminado', 'entregado'].includes(ep) ? { estado: 'hecho', detalle: 'Terminado' }
      : { estado: 'ahora', detalle: ep === 'en_proceso' ? 'En fabricación' : 'Pedido aceptado, por comenzar' };
  const entrega = ep === 'entregado' ? { estado: 'hecho', detalle: 'Entregado' }
    : ep === 'terminado' ? { estado: 'ahora', detalle: 'Listo para entregar' }
      : { estado: 'despues', detalle: pedido?.fechaEntregaEstimada ? `Estimada para el ${formatearFecha(pedido.fechaEntregaEstimada)}` : null };
  return [
    { id: 'solicitud', titulo: 'Solicitud enviada', estado: 'hecho' },
    { id: 'cotizacion', titulo: 'Cotización', ...cot },
    { id: 'pago', titulo: 'Pago', ...pasoPago(pedido) },
    { id: 'fabricacion', titulo: 'Fabricación', ...fabricacion },
    { id: 'entrega', titulo: 'Entrega', ...entrega },
  ];
}
