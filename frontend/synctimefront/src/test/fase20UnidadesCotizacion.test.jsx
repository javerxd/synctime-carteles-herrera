import { fireEvent, render, screen, within } from '@testing-library/react';
import { EditorMateriales } from '../paginas/cotizaciones/EditorMateriales';
import {
  calcularTotales, cantidadPorMedidas, cotizacionParaApi, esPorMedidas, formularioDesdeCotizacion, lineaVacia, subtotalLinea, textoMedidas,
  tipoDeMaterial, validarCotizacion,
} from '../paginas/cotizaciones/reglasCotizacion';
import { useCotizacionEditable } from '../paginas/cotizaciones/useCotizacionEditable';
import { OPCIONES_UNIDAD, validarMaterial } from '../paginas/mantenedores/reglasMantenedores';

// Fase 20 (Fase 5 del prompt maestro): unidades cerradas, cantidades con 4 decimales y cada línea en pesos enteros, como la API
// (UnidadesYRedondeoFase20Tests).
const MATERIALES = [
  { idMaterial: 2, nombre: 'Pintura', unidadMedida: 'L', costoUnitarioAprox: 8901, activo: true },
  { idMaterial: 3, nombre: 'Lienzo PVC', unidadMedida: 'm²', costoUnitarioAprox: 6500, activo: true },
  { idMaterial: 6, nombre: 'Foco LED', unidadMedida: 'unidad', costoUnitarioAprox: 3500, activo: true },
  { idMaterial: 7, nombre: 'Pegamento', unidadMedida: 'g', costoUnitarioAprox: 15, activo: true },
];
const linea = (extra) => ({ ...lineaVacia(), idMaterial: '3', costoUnitario: '6500', ...extra });
const area = (extra) => linea({ tipo: 'm2', ancho: '223', alto: '650', unidadMedidas: 'cm', piezas: '1', ...extra });

describe('unidades y cálculo', () => {
  it('cada unidad de la lista decide su cálculo', () => {
    expect(['m²', 'm', 'L', 'g', 'unidad'].map(tipoDeMaterial)).toEqual(['m2', 'ml', 'L', 'g', 'unidad']);
    expect(tipoDeMaterial('litro')).toBe('L'); // los nombres de antes de la lista siguen entendiéndose
  });

  it('el área lleva hasta 4 decimales y lo que no cabe sube a la diez milésima', () => {
    expect(cantidadPorMedidas(area())).toBe(14.495);
    expect(cantidadPorMedidas(area({ ancho: '5', alto: '8' }))).toBe(0.004);
    expect(cantidadPorMedidas(area({ ancho: '0,5', alto: '0,5' }))).toBe(0.0001);
    expect(textoMedidas(area())).toBe('223 × 650 cm × 1 = 14,495 m²');
  });

  it('cada línea vale pesos enteros, con la mitad hacia arriba, y el total suma esas líneas', () => {
    expect(subtotalLinea(area())).toBe(94218); // 94.217,50
    const pintura = linea({ idMaterial: '2', tipo: 'L', cantidad: '2,55', costoUnitario: '8901' });
    expect(subtotalLinea(pintura)).toBe(22698); // 22.697,55
    expect(subtotalLinea(linea({ tipo: 'L', cantidad: '4464,04', costoUnitario: '10' }))).toBe(44640);
    expect(calcularTotales({ lineas: [area(), pintura], costoManoObra: '1000' })).toMatchObject({ materiales: 116916, total: 117916, totalRedondeado: 117916 });
  });

  it('la cantidad admite los decimales de su unidad', () => {
    const errorDe = (tipo, cantidad) => validarCotizacion({ lineas: [linea({ tipo, cantidad })], costoManoObra: '1000' })['materiales.0.cantidad'];
    expect(errorDe('L', '2,55')).toBeUndefined();
    expect(errorDe('L', '2,555')).toMatch(/2 decimales/);
    expect(errorDe('g', '250,25')).toBeUndefined();
    expect(errorDe('unidad', '3')).toBeUndefined();
    expect(errorDe('unidad', '1,5')).toMatch(/entero/);
  });

  it('una cantidad fuera de rango no rompe el total, y una medida que pasa de 100.000 se marca en el ancho', () => {
    expect(subtotalLinea(linea({ tipo: 'L', cantidad: '9'.repeat(320) }))).toBeNull();
    expect(subtotalLinea(linea({ tipo: 'L', cantidad: '100001' }))).toBeNull();
    expect(calcularTotales({ lineas: [linea({ tipo: 'L', cantidad: '9'.repeat(320) })], costoManoObra: '1000' }).total).toBe(1000);
    const enorme = area({ ancho: '1000', alto: '1000', unidadMedidas: 'm' });
    expect(subtotalLinea(enorme)).toBeNull();
    expect(validarCotizacion({ lineas: [enorme], costoManoObra: '' })['materiales.0.ancho']).toMatch(/100\.000 m²/);
  });

  it('la medida aplicada ya no se escribe: la arma la API', () => {
    const cuerpo = cotizacionParaApi({ lineas: [linea({ idMaterial: '2', tipo: 'L', cantidad: '2,5', medidaAplicada: 'algo viejo' })], costoManoObra: '', otrosCostos: '', observaciones: '' });
    expect(cuerpo.materiales[0]).toEqual({ idMaterial: 2, medidaAplicada: null, cantidad: 2.5, costoUnitario: 6500 });
  });

  it('una línea antigua de m² escrita a mano conserva su cantidad y su medida', () => {
    const { lineas } = formularioDesdeCotizacion({
      materiales: [
        { idMaterial: 3, tipo: 'm2', medidaAplicada: '120 × 60 cm', cantidad: 1.2345, costoUnitario: 6500, piezas: null },
        { idMaterial: 2, tipo: 'L', medidaAplicada: '2,5 L', cantidad: 2.5, costoUnitario: 8901, piezas: null },
      ],
    });
    expect(lineas[0]).toMatchObject({ tipo: 'm2', legado: true, cantidad: '1,2345', medidaAplicada: '120 × 60 cm' });
    expect(esPorMedidas(lineas[0])).toBe(false);
    expect(validarCotizacion({ lineas, costoManoObra: '' })['materiales.0.cantidad']).toBeUndefined();
    expect(cotizacionParaApi({ lineas, costoManoObra: '', otrosCostos: '', observaciones: '' }).materiales[0].medidaAplicada).toBe('120 × 60 cm');
    expect(lineas[1]).toMatchObject({ tipo: 'L', legado: false, cantidad: '2,5' });
  });
});

function Editor() {
  const editor = useCotizacionEditable({ materiales: MATERIALES });
  return <EditorMateriales editor={editor} materiales={MATERIALES} />;
}

describe('editor de materiales', () => {
  it('sin «Medida (opcional)»; la cantidad se pide según la unidad y el área se muestra calculada', () => {
    render(<Editor />);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar material' }));
    const material = () => screen.getByRole('group', { name: 'Material 1' });
    expect(within(material()).queryByRole('textbox', { name: /Medida/ })).not.toBeInTheDocument();

    fireEvent.change(within(material()).getByRole('combobox', { name: /Material/ }), { target: { value: '2' } });
    expect(within(material()).getByRole('textbox', { name: /Cantidad \(L\)/ })).toBeInTheDocument();

    fireEvent.change(within(material()).getByRole('textbox', { name: /Cantidad \(L\)/ }), { target: { value: '2,55' } });
    fireEvent.change(within(material()).getByRole('combobox', { name: /Material/ }), { target: { value: '6' } });
    // Al pasar a piezas, la cantidad pierde los decimales que esa unidad no admite.
    expect(within(material()).getByRole('textbox', { name: /Cantidad \(piezas\)/ })).toHaveValue('2');

    fireEvent.change(within(material()).getByRole('combobox', { name: /Material/ }), { target: { value: '3' } });
    fireEvent.change(within(material()).getByRole('textbox', { name: /Ancho/ }), { target: { value: '223' } });
    fireEvent.change(within(material()).getByRole('textbox', { name: /Alto/ }), { target: { value: '650' } });
    // La cantidad calculada es solo texto (no un campo).
    expect(within(material()).queryByRole('textbox', { name: /^Cantidad \(m²\)/ })).not.toBeInTheDocument();
    expect(within(material()).getByText('14,495 m²')).toBeInTheDocument();
    expect(within(material()).getByText('$94.218')).toBeInTheDocument();
  });
});

describe('mantenedor de materiales', () => {
  it('la unidad es una lista cerrada de cinco', () => {
    expect(OPCIONES_UNIDAD.map((o) => o.valor)).toEqual(['m', 'm²', 'L', 'g', 'unidad']);
    expect(validarMaterial({ nombre: 'Lienzo', unidadMedida: 'm2', costoUnitarioAprox: '6500' }).unidadMedida).toMatch(/Elige la unidad/);
    expect(validarMaterial({ nombre: 'Lienzo', unidadMedida: 'm²', costoUnitarioAprox: '6500' }).unidadMedida).toBeUndefined();
  });
});
