import { limpiarAlSalir, limpiarNombre, limpiarTexto } from '../utilidades/limpiarTexto';

describe('regla común de los textos (fase 18, J)', () => {
  it('quita los espacios de los extremos y deja vacío un texto de solo espacios', () => {
    expect(limpiarTexto('  Av. Prat 123  ')).toBe('Av. Prat 123');
    expect(limpiarTexto('   ')).toBe('');
    expect(limpiarTexto(undefined)).toBeUndefined();
  });

  it('en los nombres junta los espacios repetidos, también tabuladores', () => {
    expect(limpiarNombre('  Ana \t  María  ')).toBe('Ana María');
    expect(limpiarNombre('Ana  María')).toBe('Ana María');
  });

  it('se aplica por campo: nombres y apellidos se juntan, el resto solo se recorta y las contraseñas no se tocan', () => {
    expect(limpiarAlSalir('nombre', ' José   Luis ')).toBe('José Luis');
    expect(limpiarAlSalir('apellido', 'de  la  Fuente')).toBe('de la Fuente');
    expect(limpiarAlSalir('direccion', ' Calle  1 ')).toBe('Calle  1');
    expect(limpiarAlSalir('password', ' secreta ')).toBe(' secreta ');
    expect(limpiarAlSalir('passwordNueva', ' secreta ')).toBe(' secreta ');
    expect(limpiarAlSalir('repetida', ' secreta ')).toBe(' secreta ');
    expect(limpiarAlSalir('requiereInstalacion', true)).toBe(true);
  });
});
