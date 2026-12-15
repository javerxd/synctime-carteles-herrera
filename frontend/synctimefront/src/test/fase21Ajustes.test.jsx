import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formularioDesdeSolicitud } from '../paginas/cotizaciones/reglasCotizacion';
import { LIMITES } from '../paginas/mantenedores/reglasMantenedores';
import { LIMITES_NOSOTROS } from '../paginas/mantenedores/reglasNosotros';
import { EditorItems } from '../paginas/solicitudes/EditorItems';
import { areaItem, detallesParaApi, enCm, itemVacio } from '../paginas/solicitudes/reglasSolicitud';

const PRODUCTOS = [
  { idProducto: 1, nombre: 'Letras corpóreas', activo: true, anchoMinMm: 200, anchoMaxMm: 5000, altoMinMm: 200, altoMaxMm: 3000 },
];

const MATERIALES = [
  { idMaterial: 1, nombre: 'Acrílico 3 mm', unidadMedida: 'm2', costoUnitarioAprox: 15000, activo: true },
  { idMaterial: 2, nombre: 'Vinilo impreso', unidadMedida: 'm2', costoUnitarioAprox: 9900, activo: true },
];

describe('Fase 21: unidad cm/m en solicitud, límites y herencia en cotización', () => {
  it('convierte medidas en metros a centímetros y las envía en mm a la API', () => {
    const item = { ...itemVacio(), idProducto: '1', ancho: '1,5', alto: '0,8', unidadMedida: 'm', cantidad: '2' };
    expect(enCm(item.ancho, item.unidadMedida)).toBe(150);
    expect(enCm(item.alto, item.unidadMedida)).toBe(80);
    expect(areaItem(item)).toBeCloseTo(2.4, 2);
    expect(detallesParaApi([item], PRODUCTOS)).toEqual([
      expect.objectContaining({ idProducto: 1, anchoMm: 1500, altoMm: 800, cantidad: 2 }),
    ]);
  });

  it('EditorItems ofrece unidad cm/m y respeta topes de 4 dígitos en medidas y 3 en cantidad', () => {
    const alCambiar = vi.fn();
    render(
      <EditorItems
        items={[{ ...itemVacio(), idProducto: '1', unidadMedida: 'm', ancho: '1,5', alto: '1', cantidad: '2' }]}
        productos={PRODUCTOS}
        errores={{}}
        alCambiar={alCambiar}
        alTocar={() => {}}
        alAgregar={() => {}}
        alQuitar={() => {}}
      />,
    );

    const unidad = screen.getByRole('combobox', { name: /Unidad/i });
    expect(unidad).toHaveValue('m');
    expect(screen.getByRole('textbox', { name: /Ancho \(m\)/i })).toHaveAttribute('maxlength', '4');
    expect(screen.getByRole('textbox', { name: /Alto \(m\)/i })).toHaveAttribute('maxlength', '4');
    expect(screen.getByRole('textbox', { name: /Cantidad/i })).toHaveAttribute('maxlength', '3');

    fireEvent.change(unidad, { target: { value: 'cm' } });
    expect(alCambiar).toHaveBeenCalledWith(0, 'unidadMedida', 'cm');
    expect(alCambiar).toHaveBeenCalledWith(0, 'ancho', '150');
    expect(alCambiar).toHaveBeenCalledWith(0, 'alto', '100');
  });

  it('formularioDesdeSolicitud hereda medidas y material coincidente desde la solicitud', () => {
    const solicitud = {
      detalles: [
        {
          idProducto: 1,
          producto: 'Letras corpóreas',
          material: 'Vinilo impreso',
          anchoMm: 1200,
          altoMm: 600,
          cantidad: 3,
        },
      ],
    };

    const form = formularioDesdeSolicitud(solicitud, MATERIALES);
    expect(form.lineas).toHaveLength(1);
    expect(form.lineas[0]).toMatchObject({
      idMaterial: '2',
      costoUnitario: '9900',
      ancho: '120',
      alto: '60',
      unidadMedidas: 'cm',
      piezas: '3',
    });
  });

  it('mantiene los topes de caracteres acordados para mantenedores y portada', () => {
    expect(LIMITES).toMatchObject({
      nombreCategoria: 40,
      nombreProducto: 40,
      nombreMaterial: 50,
      titulo: 60,
      correo: 50,
    });
    expect(LIMITES_NOSOTROS).toMatchObject({
      tituloHito: 40,
      autor: 40,
    });
  });

  it('Mis solicitudes corta palabras largas sin expandir la tarjeta ni generar desborde horizontal', () => {
    const css = readFileSync(resolve(__dirname, '../paginas/solicitudes/Solicitudes.module.css'), 'utf8');
    expect(css).toMatch(/\.listaTarjetas[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.tarjetaSolicitud\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)[\s\S]*?min-width:\s*0/);
    expect(css).toMatch(/\.textoTarjeta\s*\{[\s\S]*?min-width:\s*0[\s\S]*?overflow-wrap:\s*anywhere/);
  });
});
