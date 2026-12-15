import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { correos } from '../api/correos';
import { ProveedorAvisos } from '../avisos/Avisos';
import { TALLER } from '../configuracion/taller';
import { AvisoCorreosEnPausa } from '../paginas/correos/AvisoCorreosEnPausa';
import { CostosCotizacion } from '../paginas/cotizaciones/EditorMateriales';
import {
  calcularTotales, cotizacionParaApi, formularioDesdeCotizacion, validarCotizacion,
} from '../paginas/cotizaciones/reglasCotizacion';
import { DialogoAbono, DialogoEntrega } from '../paginas/pedidos/DialogosPedido';
import { faltaPagoParaEntregar, lineaAbono, montoBaseBloqueado } from '../paginas/pedidos/reglasPedido';
import { PedidoCliente } from '../paginas/solicitudes/Seguimiento';

vi.mock('../api/authService', () => ({ COOKIE_CSRF: 'synctime_csrf', default: { renovar: vi.fn(), salir: vi.fn() } }));
vi.mock('../api/correos', () => ({
  correos: { noEnviados: vi.fn(), resumen: vi.fn(), reenviar: vi.fn(), marcarRevisado: vi.fn(), estadoCola: vi.fn(), reintentarAhora: vi.fn() },
  bajaCorreos: { consultar: vi.fn(), confirmar: vi.fn() },
}));

const conProveedores = (elemento) => render(<ProveedorAvisos><MemoryRouter>{elemento}</MemoryRouter></ProveedorAvisos>);

// Fase 20, Fase 8 (taller y correos).
describe('Cotización: descuento en porcentaje o en monto', () => {
  const base = { lineas: [], costoManoObra: '100.001', otrosCostos: '', costoInstalacion: '', costoTraslado: '', observaciones: '', requiereInstalacion: false };

  it('en porcentaje se calcula sobre la suma y se redondea al peso', () => {
    const totales = calcularTotales({ ...base, tipoDescuento: 'porcentaje', descuento: '12,5' });
    expect(totales.descuento).toBe(12_500);
    expect(totales.total).toBe(87_501);
  });

  it('en monto se resta tal cual', () => {
    expect(calcularTotales({ ...base, tipoDescuento: 'monto', descuento: '1.000' }).total).toBe(99_001);
  });

  it.each(['100', '0', '10,555', '120'])('un porcentaje de %s es un error del descuento', (valor) => {
    expect(validarCotizacion({ ...base, tipoDescuento: 'porcentaje', descuento: valor }).descuento).toBeTruthy();
  });

  it('la API recibe el porcentaje o el monto, y la instalación solo si se marca', () => {
    const porcentaje = cotizacionParaApi({ ...base, tipoDescuento: 'porcentaje', descuento: '12,5', costoInstalacion: '20.000' });
    expect(porcentaje).toMatchObject({ descuentoPorcentaje: 12.5, descuento: 0, requiereInstalacion: false, costoInstalacion: 0 });
    const monto = cotizacionParaApi({ ...base, tipoDescuento: 'monto', descuento: '5.000', requiereInstalacion: true, costoInstalacion: '20.000' });
    expect(monto).toMatchObject({ descuentoPorcentaje: null, descuento: 5000, requiereInstalacion: true, costoInstalacion: 20_000 });
  });

  it('al editar, recupera el porcentaje y la instalación', () => {
    const formulario = formularioDesdeCotizacion({ materiales: [], descuento: 10_000, descuentoPorcentaje: 10, requiereInstalacion: true, costoInstalacion: 0 });
    expect(formulario).toMatchObject({ tipoDescuento: 'porcentaje', descuento: '10', requiereInstalacion: true });
    expect(formularioDesdeCotizacion({ materiales: [], descuento: 3000 })).toMatchObject({ tipoDescuento: 'monto', descuento: '3000', requiereInstalacion: false });
  });
});

describe('Costos de la cotización', () => {
  function editorFalso(datos = {}) {
    return {
      datos: { tipoDescuento: 'monto', requiereInstalacion: false, ...datos },
      cambiarMonto: vi.fn(),
      propiedadesMonto: (campo) => ({ name: campo, value: '', onChange: () => {}, onBlur: () => {} }),
    };
  }

  it('la mano de obra explica qué incluye, sin hablar de horas', () => {
    render(<CostosCotizacion editor={editorFalso()} />);
    const campo = screen.getByRole('textbox', { name: /Mano de obra/ });
    expect(campo).toHaveAccessibleDescription(/Diseño, fabricación y armado/);
    expect(screen.queryByText('Las horas de trabajo del taller.')).not.toBeInTheDocument();
  });

  it('«Requiere instalación» está en la cotización y el costo aparece solo al marcarla', () => {
    const editor = editorFalso();
    const { rerender } = render(<CostosCotizacion editor={editor} />);
    expect(screen.queryByRole('textbox', { name: /^Instalación/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Requiere instalación/ }));
    expect(editor.cambiarMonto).toHaveBeenCalledWith('requiereInstalacion', true);
    rerender(<CostosCotizacion editor={editorFalso({ requiereInstalacion: true })} />);
    expect(screen.getByRole('textbox', { name: /^Instalación/ })).toBeInTheDocument();
  });

  it('el descuento se elige en pesos o en porcentaje', () => {
    const editor = editorFalso();
    render(<CostosCotizacion editor={editor} />);
    fireEvent.click(screen.getByRole('radio', { name: '%' }));
    expect(editor.cambiarMonto).toHaveBeenCalledWith('tipoDescuento', 'porcentaje');
  });
});

describe('Pedido: monto bloqueado, entrega pagada y abonos', () => {
  it('el monto del trabajo se bloquea en todo pedido existente (de cotización o presencial)', () => {
    expect(montoBaseBloqueado({ origen: 'cotizacion' })).toBe(true);
    expect(montoBaseBloqueado({ origen: 'directo' })).toBe(true);
  });

  it('no se entrega con saldo', () => {
    expect(faltaPagoParaEntregar({ estadoPedido: 'terminado', saldoPendiente: 1000 })).toBe(true);
    expect(faltaPagoParaEntregar({ estadoPedido: 'terminado', saldoPendiente: 0 })).toBe(false);
  });

  it('cada abono dice fecha, hora y medio arriba, y quién lo registró abajo', () => {
    const linea = lineaAbono({ fechaPago: '2026-12-13', fechaRegistroChile: '2026-12-13T10:30:00', medioPago: 'efectivo', registradoPor: 'Ana Rojas' });
    expect(linea.principal).toBe('13-12-2026 · 10:30 · Efectivo');
    expect(linea.registradoPor).toBe('Registrado por Ana Rojas');
  });

  it('«Registrar abono» no pide factura y muestra el saldo en negrita', () => {
    conProveedores(<DialogoAbono pedido={{ idPedido: 7, saldoPendiente: 30_000, estadoPedido: 'terminado' }} hoy="2026-12-13" abierto alCerrar={() => {}}
      alRegistrar={vi.fn()} alRevisar={vi.fn()} />);
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).queryByRole('textbox', { name: /factura/i })).not.toBeInTheDocument();
    expect(within(dialogo).getByText('$30.000').tagName).toBe('STRONG');
  });

  it('con saldo, la entrega se explica y no se puede registrar', () => {
    conProveedores(<DialogoEntrega pedido={{ idPedido: 7, saldoPendiente: 30_000, estadoPedido: 'terminado', fechaPedido: '2026-12-01' }} hoy="2026-12-13"
      abierto alCerrar={() => {}} alEntregar={vi.fn()} />);
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByText(/Falta pagar \$30\.000/)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Registrar entrega' })).toBeDisabled();
  });
});

describe('Cliente: pedido entregado', () => {
  it('ofrece valorar al taller en Google', () => {
    render(<PedidoCliente pedido={{ estadoPedido: 'entregado', estadoPago: 'pagado_total', saldoPendiente: 0, cicloCerrado: true }} />);
    const enlace = screen.getByRole('link', { name: /¿Estás satisfecho\? ¡Valóranos!/ });
    expect(enlace).toHaveAttribute('href', TALLER.resenaGoogle);
    expect(enlace).toHaveAttribute('target', '_blank');
  });

  it('antes de entregarse, no', () => {
    render(<PedidoCliente pedido={{ estadoPedido: 'terminado', estadoPago: 'abonado', saldoPendiente: 0 }} />);
    expect(screen.queryByRole('link', { name: /Valóranos/ })).not.toBeInTheDocument();
  });
});

describe('Panel: correos en pausa', () => {
  beforeEach(() => vi.clearAllMocks());

  it('avisa en rojo con el motivo y reintenta al pulsar', async () => {
    correos.estadoCola.mockResolvedValue({ enPausa: true, motivo: 'El proveedor de correo rechazó la clave de la cuenta.', pendientes: 3 });
    correos.reintentarAhora.mockResolvedValue({ reprogramados: 3 });
    conProveedores(<AvisoCorreosEnPausa />);

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Correos en pausa');
    expect(aviso).toHaveTextContent('rechazó la clave');
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar ahora' }));
    await waitFor(() => expect(correos.reintentarAhora).toHaveBeenCalledTimes(1));
  });

  it('sin pausa, no muestra nada', async () => {
    correos.estadoCola.mockResolvedValue({ enPausa: false, motivo: null, pendientes: 0 });
    conProveedores(<AvisoCorreosEnPausa />);
    await waitFor(() => expect(correos.estadoCola).toHaveBeenCalled());
    expect(screen.queryByText('Correos en pausa')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reintentar ahora' })).not.toBeInTheDocument();
  });
});
