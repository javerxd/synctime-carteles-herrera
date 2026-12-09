import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { errorPassword, errorRepeticion, MENSAJES_PASSWORD, requisitosPassword } from '../paginas/cuenta/reglasCuenta';
import { RequisitosPassword } from '../paginas/cuenta/RequisitosPassword';

// Fase 18: la misma regla que AuthService.ProblemaPassword, con el mismo mensaje de lo que falta.
describe('regla de contraseña (fase 18)', () => {
  it('acepta las que cumplen, con espacios en el medio', () => {
    expect(errorPassword('Letreros2026')).toBeNull();
    expect(errorPassword('mi clave 2026')).toBeNull();
    expect(errorPassword('ñandú-azul-7')).toBeNull();
  });

  it('rechaza la de solo espacios y la que empieza o termina con uno', () => {
    expect(errorPassword('        ')).toBe(MENSAJES_PASSWORD.soloEspacios);
    expect(errorPassword(' Letreros2026')).toBe(MENSAJES_PASSWORD.espacioEnBorde);
    expect(errorPassword('Letreros2026 ')).toBe(MENSAJES_PASSWORD.espacioEnBorde);
  });

  it('dice qué falta: letra, número o las dos', () => {
    expect(errorPassword('solo-letras')).toBe(MENSAJES_PASSWORD.faltaNumero);
    expect(errorPassword('12345678-90')).toBe(MENSAJES_PASSWORD.faltaLetra);
    expect(errorPassword('-.-.-.-.-')).toBe(MENSAJES_PASSWORD.faltanAmbas);
  });

  it('rechaza las comunes sin importar mayúsculas', () => {
    expect(errorPassword('admin123')).toBe(MENSAJES_PASSWORD.comun);
    expect(errorPassword('ADMIN123')).toBe(MENSAJES_PASSWORD.comun);
  });

  it('la repetición tiene que ser idéntica, sin recortar', () => {
    expect(errorRepeticion('Letreros2026', 'Letreros2026')).toBeNull();
    expect(errorRepeticion('Letreros2026', 'Letreros2026 ')).toBe(MENSAJES_PASSWORD.distintas);
    expect(errorRepeticion('Letreros2026', '')).toBe('Repite la contraseña.');
  });

  it('la lista en vivo marca lo cumplido y lo que falta, y se lee con lector de pantalla', () => {
    expect(requisitosPassword('abc').map((r) => r.cumple)).toEqual([false, true, false, true]);
    render(<RequisitosPassword password="abcdefg1" />);
    const lista = screen.getByRole('list', { name: 'Requisitos de la contraseña' });
    expect(lista).toHaveTextContent('Al menos un número: cumplido');
    expect(lista).toHaveTextContent('Entre 8 y 72 caracteres: cumplido');
  });
});

// Fase 18 (D1): el token de cada equipo trae su vencimiento.
import { venceTokenEquipo } from '../rostro/tokenEquipo';
describe('token de equipo firmado (fase 18)', () => {
  it('lee el vencimiento del token nuevo y no inventa uno para el antiguo', () => {
    expect(venceTokenEquipo('e2.7.3.1767225600.firma')).toEqual(new Date(1767225600 * 1000));
    expect(venceTokenEquipo('token-antiguo-sin-puntos')).toBeNull();
    expect(venceTokenEquipo('e2.7.3.no-es-numero.firma')).toBeNull();
    expect(venceTokenEquipo(null)).toBeNull();
  });
});
