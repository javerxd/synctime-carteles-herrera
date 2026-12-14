import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { CampoNumerico, limpiarNumero } from '../componentes/ui';

// Fase 20, fase 2 (revisión de la profesora Morelia): un solo campo numérico para todo el sistema.
describe('regla de los campos numéricos', () => {
  it('un entero deja solo dígitos (también al pegar montos con símbolos)', () => {
    expect(limpiarNumero('12e5')).toBe('125');
    expect(limpiarNumero('-3+4')).toBe('34');
    expect(limpiarNumero('$ 12.500')).toBe('12500');
    expect(limpiarNumero('12,5')).toBe('12');
    expect(limpiarNumero('abc')).toBe('');
  });

  it('un decimal acepta una sola coma y el máximo de decimales', () => {
    expect(limpiarNumero('12,345', { decimales: 2 })).toBe('12,34');
    expect(limpiarNumero('1,2,3', { decimales: 2 })).toBe('1,23');
    expect(limpiarNumero('1.5', { decimales: 1 })).toBe('1,5');
    expect(limpiarNumero('1.234,5', { decimales: 1 })).toBe('1234,5');
    // Un punto seguido de más cifras que los decimales es de miles (copiado de una planilla).
    expect(limpiarNumero('1.500', { decimales: 1 })).toBe('1500');
    expect(limpiarNumero('12.5', { decimales: 2 })).toBe('12,5');
    expect(limpiarNumero('2e-3', { decimales: 2 })).toBe('23');
  });
});

describe('<CampoNumerico>', () => {
  function Prueba({ decimales }) {
    const [valor, setValor] = useState('');
    return <CampoNumerico etiqueta="Monto ($)" decimales={decimales} value={valor} onChange={(e) => setValor(e.target.value)} />;
  }

  it('entero: no escribe letras, e, E, +, - ni símbolos', () => {
    render(<Prueba />);
    const campo = screen.getByLabelText('Monto ($)');
    expect(campo).toHaveAttribute('inputmode', 'numeric');
    expect(campo).toHaveAttribute('type', 'text');
    for (const tecla of ['e', 'E', '+', '-', ',']) {
      expect(fireEvent.keyDown(campo, { key: tecla })).toBe(false);
    }
    fireEvent.change(campo, { target: { value: '1a2e3-4' } });
    expect(campo).toHaveValue('1234');
    // Con Ctrl o Cmd los atajos del navegador (zoom) no se bloquean.
    expect(fireEvent.keyDown(campo, { key: '-', ctrlKey: true })).toBe(true);
  });

  it('decimal: una coma y hasta los decimales pedidos', () => {
    render(<Prueba decimales={1} />);
    const campo = screen.getByLabelText('Monto ($)');
    expect(campo).toHaveAttribute('inputmode', 'decimal');
    fireEvent.change(campo, { target: { value: '12,75' } });
    expect(campo).toHaveValue('12,7');
    expect(fireEvent.keyDown(campo, { key: ',' })).toBe(false);
  });
});
