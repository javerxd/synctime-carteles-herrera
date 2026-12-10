import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { Campo } from '../componentes/ui/Campo';
import { rutCorto } from '../utilidades/rut';

describe('fase 19 A: límites de largo y error sin saltos', () => {
  it('el teléfono admite 9 caracteres y la búsqueda 20, salvo que se indique otro', () => {
    render(<>
      <Campo etiqueta="Teléfono" type="tel" />
      <Campo etiqueta="Buscar" type="search" />
      <Campo etiqueta="N.º" type="search" maxLength={40} />
    </>);
    expect(screen.getByLabelText('Teléfono')).toHaveAttribute('maxLength', '9');
    expect(screen.getByLabelText('Buscar')).toHaveAttribute('maxLength', '20');
    expect(screen.getByLabelText('N.º')).toHaveAttribute('maxLength', '40');
  });

  it('el RUT se muestra sin puntos para caber en 10 caracteres', () => {
    expect(rutCorto('12.345.678-5')).toBe('12345678-5');
    expect(rutCorto('7.654.321-k')).toBe('7654321-K');
    expect(rutCorto('')).toBe('');
  });

  it('la región del error reserva su línea aunque esté vacía (el cuadro no se mueve)', () => {
    const css = readFileSync('src/componentes/ui/Campo.module.css', 'utf8');
    expect(css).not.toMatch(/\.error:empty\s*\{\s*display:\s*none/);
    expect(css).toMatch(/\.error\s*\{[^}]*min-height/);
  });

  it('ningún campo de RUT admite más de 10 caracteres ni muestra el ejemplo con puntos', () => {
    const archivos = ['paginas/cuenta/Registro.jsx', 'paginas/cuenta/MiCuenta.jsx', 'paginas/cuenta/CompletarGoogle.jsx',
      'paginas/mantenedores/CamposPersonal.jsx', 'paginas/solicitudes/panel/Clientes.jsx', 'paginas/solicitudes/panel/RegistroPresencial.jsx'];
    for (const a of archivos) {
      const t = readFileSync(`src/${a}`, 'utf8');
      expect(t, a).not.toContain('12.345.678-5');
      for (const m of t.matchAll(/<Campo etiqueta="RUT[^>]*/g)) expect(m[0], a).toContain('maxLength={10}');
    }
  });
});
