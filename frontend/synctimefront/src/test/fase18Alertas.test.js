import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Fase 18 (bloque C): las cinco funciones de alertas.js, con SweetAlert2 simulado.
const { fire, mixin } = vi.hoisted(() => {
  const fire = vi.fn();
  return { fire, mixin: vi.fn(() => ({ fire })) };
});
vi.mock('sweetalert2', () => ({ default: { fire: (...a) => fire(...a), mixin: (...a) => mixin(...a) } }));

import * as alertas from '../paginas/compartidos/alertas';


beforeEach(() => fire.mockReset());

describe('alertas.js (fase 18)', () => {
  it('la base usa los colores, los botones invertidos, devuelve el foco y Esc cancela', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: false });
    await alertas.confirmarGuardar();
    const configBase = mixin.mock.calls[0][0];
    expect(configBase).toMatchObject({
      confirmButtonColor: '#416ade', cancelButtonColor: '#6b7280', reverseButtons: true, returnFocus: true, allowEscapeKey: true, cancelButtonText: 'Cancelar',
    });
    const popup = { style: {} };
    configBase.didOpen(popup);
    expect(popup.style.borderRadius).toBe('10px');
  });

  it('confirmarEliminar: rojo, foco en Cancelar, el nombre como texto y devuelve si se confirmó', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: true });
    expect(await alertas.confirmarEliminar('CATEGORIA1')).toBe(true);
    const opciones = fire.mock.calls[0][0];
    expect(opciones).toMatchObject({ titleText: '¿Eliminar «CATEGORIA1»?', confirmButtonColor: '#b91c1c', focusCancel: true, confirmButtonText: 'Sí, eliminar' });
    expect(opciones.html).toBeUndefined();

    fire.mockResolvedValueOnce({ isConfirmed: false, isDismissed: true });
    expect(await alertas.confirmarEliminar('<img src=x onerror=alert(1)>')).toBe(false);
    expect(fire.mock.calls[1][0].html).toBeUndefined();
  });

  it('pedirMotivo: valida vacío, solo espacios y largo; devuelve el motivo recortado o null', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: true, value: '  Ya no se ofrece  ' });
    expect(await alertas.pedirMotivo('Desactivar')).toBe('Ya no se ofrece');
    const { inputValidator, input, inputLabel } = fire.mock.calls[0][0];
    expect(input).toBe('textarea');
    expect(inputLabel).toBe('Motivo *');
    expect(inputValidator('')).toBeTruthy();
    expect(inputValidator('     ')).toBeTruthy();
    expect(inputValidator('ab')).toBeTruthy();
    expect(inputValidator('a'.repeat(201))).toBeTruthy();
    expect(inputValidator('Sin stock')).toBeNull();

    fire.mockResolvedValueOnce({ isConfirmed: false });
    expect(await alertas.pedirMotivo('Desactivar')).toBeNull();
  });

  it('confirmarGuardar, avisoExito y mostrarError', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: true });
    expect(await alertas.confirmarGuardar()).toBe(true);
    expect(fire.mock.calls[0][0]).toMatchObject({ titleText: '¿Guardar los cambios?', confirmButtonText: 'Sí, guardar' });

    fire.mockResolvedValueOnce({});
    await alertas.avisoExito('Guardado');
    const aviso = fire.mock.calls[1][0];
    expect(aviso).toMatchObject({ toast: true, position: 'top-end', timer: 2000, showConfirmButton: false, titleText: 'Guardado' });
    const popup = { setAttribute: vi.fn() };
    aviso.didOpen(popup);
    expect(popup.setAttribute).toHaveBeenCalledWith('role', 'status');

    fire.mockResolvedValueOnce({});
    await alertas.mostrarError('No se puede eliminar', 'Tiene registros asociados.');
    expect(fire.mock.calls[2][0]).toMatchObject({ icon: 'error', titleText: 'No se puede eliminar', text: 'Tiene registros asociados.', confirmButtonText: 'Entendido' });
  });

  it('ninguna pantalla importa sweetalert2: solo alertas.js', () => {
    const raiz = join(process.cwd(), 'src');
    const archivos = [];
    const recorrer = (dir) => readdirSync(dir).forEach((n) => {
      const ruta = join(dir, n);
      if (statSync(ruta).isDirectory()) { if (n !== 'test') recorrer(ruta); } else if (/\.(jsx?|tsx?)$/.test(n)) archivos.push(ruta);
    });
    recorrer(raiz);
    const conSwal = archivos.filter((f) => /from ['"]sweetalert2['"]|import\(['"]sweetalert2['"]\)/.test(readFileSync(f, 'utf8'))).map((f) => relative(raiz, f).split(sep).join('/'));
    expect(conSwal).toEqual(['paginas/compartidos/alertas.js']);
  });
});
