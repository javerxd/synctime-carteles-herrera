import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Campo } from '../componentes/ui';
import { tonoPedido } from '../paginas/pedidos/ListaPedidos';
import { revisarNombre } from '../utilidades/reglaNombre';

function Controlado(props) {
  const [valor, setValor] = useState('');
  return <Campo etiqueta="Prueba" value={valor} onChange={(e) => setValor(e.target.value)} {...props} />;
}

describe('fase 19, ajustes', () => {
  it('el teléfono solo deja escribir dígitos y abre el teclado numérico', () => {
    render(<Controlado type="tel" />);
    const campo = screen.getByLabelText('Prueba');
    fireEvent.change(campo, { target: { value: '9a12-34 56' } });
    expect(campo).toHaveValue('9123456');
    expect(campo).toHaveAttribute('inputmode', 'numeric');
  });

  it('un nombre solo deja escribir letras, espacios, apóstrofos y guion', () => {
    render(<Controlado soloLetras />);
    const campo = screen.getByLabelText('Prueba');
    fireEvent.change(campo, { target: { value: "O'Hig9gins Pé@rez-Gil" } });
    expect(campo).toHaveValue("O'Higgins Pérez-Gil");
  });

  it('la regla de nombres acepta apóstrofo y guion entre letras', () => {
    expect(revisarNombre("O'Higgins")).toBeNull();
    expect(revisarNombre('D´Angelo')).toBeNull();
    expect(revisarNombre('Pérez-Gil')).toBeNull();
    expect(revisarNombre('Pérez-')).toBe('caracteres');
    expect(revisarNombre('Ana2')).toBe('caracteres');
  });

  it('pedido verde solo entregado y pagado total; rojo si está anulado', () => {
    expect(tonoPedido({ estadoPedido: 'entregado', estadoPago: 'pagado_total' })).toBe('exito');
    expect(tonoPedido({ estadoPedido: 'entregado', estadoPago: 'abonado' })).toBeUndefined();
    expect(tonoPedido({ estadoPedido: 'en_produccion', estadoPago: 'pagado_total' })).toBeUndefined();
    expect(tonoPedido({ estadoPedido: 'anulado', estadoPago: 'sin_pago' })).toBe('peligro');
  });
});
