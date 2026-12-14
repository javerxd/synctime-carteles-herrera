import { describe, expect, it } from 'vitest';
import {
  calcularTotales, cantidadPorMedidas, cotizacionParaApi, desgloseIva, lineaVacia, textoMedidas, tipoDeMaterial, validarCotizacion,
} from '../paginas/cotizaciones/reglasCotizacion';

// Fase 19 (E): el mismo cálculo que la API (CalculoMedidasTests).
const linea = (extra) => ({ ...lineaVacia(), idMaterial: '1', costoUnitario: '12500', ...extra });

describe('cálculo por medidas', () => {
  it('saca el tipo de la unidad del material', () => {
    expect(tipoDeMaterial('m2')).toBe('m2');
    expect(tipoDeMaterial(' M² ')).toBe('m2');
    expect(tipoDeMaterial('metro lineal')).toBe('ml');
    expect(tipoDeMaterial('litro')).toBe('L');
    expect(tipoDeMaterial('rollo')).toBe('unidad');
  });

  it('pasa cm a m² y redondea hacia arriba a 4 decimales (fase 20, Fase 5)', () => {
    expect(cantidadPorMedidas(linea({ tipo: 'm2', ancho: '40', alto: '20', unidadMedidas: 'cm', piezas: '3' }))).toBe(0.24);
    expect(cantidadPorMedidas(linea({ tipo: 'm2', ancho: '5', alto: '5', unidadMedidas: 'cm', piezas: '1' }))).toBe(0.0025);
    expect(cantidadPorMedidas(linea({ tipo: 'm2', ancho: '1,5', alto: '2', unidadMedidas: 'm', piezas: '1' }))).toBe(3);
    expect(cantidadPorMedidas(linea({ tipo: 'ml', ancho: '125', unidadMedidas: 'cm', piezas: '2' }))).toBe(2.5);
  });

  it('el subtotal y el total usan la cantidad calculada, y el descuento se resta', () => {
    const datos = { lineas: [linea({ tipo: 'm2', ancho: '40', alto: '20', piezas: '3' })], costoManoObra: '1000', descuento: '500' };
    expect(calcularTotales(datos).totalRedondeado).toBe(3500);
  });

  it('arma la medida como la API y manda las medidas, no la medida escrita', () => {
    const l = linea({ tipo: 'm2', ancho: '40', alto: '20', piezas: '3' });
    expect(textoMedidas(l)).toBe('40 × 20 cm × 3 = 0,24 m²');
    const cuerpo = cotizacionParaApi({ lineas: [l], costoManoObra: '', otrosCostos: '', descuento: '500', observaciones: '' });
    expect(cuerpo.materiales[0]).toMatchObject({ ancho: 40, alto: 20, unidadMedidas: 'cm', piezas: 3, cantidad: 0.24 });
    expect(cuerpo.descuento).toBe(500);
  });

  it('marca el alto que falta y un descuento que deja el total en cero', () => {
    const errores = validarCotizacion({ lineas: [linea({ tipo: 'm2', ancho: '40', alto: '', piezas: '1' })] });
    expect(errores['materiales.0.alto']).toMatch(/alto/);
    const conDescuento = validarCotizacion({ lineas: [], costoManoObra: '1000', descuento: '1000' });
    expect(conDescuento.descuento).toMatch(/descuento/);
  });

  it('desglosa el IVA incluido', () => {
    expect(desgloseIva(119000)).toEqual({ neto: 100000, iva: 19000, total: 119000 });
  });
});
