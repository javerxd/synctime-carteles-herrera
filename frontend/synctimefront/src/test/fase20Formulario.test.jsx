import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { EditorItems } from '../paginas/solicitudes/EditorItems';
import { detallesParaApi, itemVacio, modoMedidas, validarSolicitud } from '../paginas/solicitudes/reglasSolicitud';

// Fase 20, fase 2 (revisión de la profesora Morelia): el formulario de letreros decide sus campos con los datos del producto.
const DISENO = [{ grupo: 'Diseño', valor: 'Personalizado' }, { grupo: 'Diseño', valor: 'Tipografía del cliente' }];
const LETRAS = { idProducto: 10, nombre: 'Letras corpóreas', anchoMinMm: 10, anchoMaxMm: 2000, altoMinMm: 10, altoMaxMm: 2000, medidasFijas: [], opciones: [{ grupo: 'Material', valor: 'Acrílico' }, ...DISENO] };
const CABALLETE = { idProducto: 12, nombre: 'Caballete publicitario / Paloma', anchoMinMm: null, anchoMaxMm: null, medidasFijas: [{ anchoMm: 1000, altoMm: 500 }, { anchoMm: 1200, altoMm: 600 }], opciones: [{ grupo: 'Diseño', valor: 'Del cliente' }] };
const SENALIZACION = { idProducto: 11, nombre: 'Señalizaciones', anchoMinMm: null, anchoMaxMm: null, medidasFijas: [], opciones: [{ grupo: 'Tipo', valor: 'Vial' }] };
const PRODUCTOS = [LETRAS, CABALLETE, SENALIZACION];

const item = (cambios) => ({ ...itemVacio(), cantidad: '1', ...cambios });
const errores = (items, opciones) => validarSolicitud({ items, descripcionGeneral: 'Letrero para la fachada' }, { productos: PRODUCTOS, ...opciones });

describe('reglas del formulario según el tipo de letrero', () => {
  it('el modo de medidas sale de los datos del producto', () => {
    expect(modoMedidas(LETRAS)).toBe('variable');
    expect(modoMedidas(CABALLETE)).toBe('fija');
    expect(modoMedidas(SENALIZACION)).toBe('ninguna');
    expect(modoMedidas(undefined)).toBeNull();
  });

  it('«Diseño» es obligatorio solo donde se exige y solo si el producto lo ofrece', () => {
    expect(errores([item({ idProducto: '10' })], { exigirDiseno: true })).toEqual({ 'detalles.0.diseno': 'Elige el diseño.' });
    expect(errores([item({ idProducto: '10' })], { exigirDiseno: false })).toEqual({});
    expect(errores([item({ idProducto: '10', opciones: { Diseño: 'Personalizado' } })], { exigirDiseno: true })).toEqual({});
    expect(errores([item({ idProducto: '11' })], { exigirDiseno: true })).toEqual({});
  });

  it('las medidas variables respetan el rango del tipo (Letras corpóreas, de 1 a 200 cm)', () => {
    expect(errores([item({ idProducto: '10', ancho: '250', alto: '50' })])).toEqual({ 'detalles.0.ancho': 'El ancho de «Letras corpóreas» va de 1 a 200 cm.' });
    expect(errores([item({ idProducto: '10', ancho: '120', alto: '60' })])).toEqual({});
  });

  it('un tipo de medidas fijas pide elegir una de la lista', () => {
    expect(errores([item({ idProducto: '12' })])).toEqual({ 'detalles.0.medida': 'Elige una de las medidas disponibles.' });
    expect(errores([item({ idProducto: '12', ancho: '120', alto: '60' })])).toEqual({});
  });

  it('un tipo sin medidas no las valida ni las envía, aunque quedaran escritas', () => {
    expect(errores([item({ idProducto: '11', ancho: 'xx', alto: '' })])).toEqual({});
    expect(detallesParaApi([item({ idProducto: '11', ancho: '100', alto: '50' })], PRODUCTOS)[0]).toMatchObject({ anchoMm: null, altoMm: null });
  });
});

describe('editor de letreros', () => {
  function Editor({ disenoObligatorio = false, errores: visibles = {} }) {
    const [items, setItems] = useState([itemVacio()]);
    return (
      <EditorItems items={items} productos={PRODUCTOS} errores={visibles} alTocar={() => {}} alAgregar={() => {}} alQuitar={() => {}}
        disenoObligatorio={disenoObligatorio}
        alCambiar={(i, campo, valor) => setItems((lista) => lista.map((it, k) => (k === i ? { ...it, [campo]: valor } : it)))} />
    );
  }

  it('ancho y alto solo aparecen en los tipos de medida variable', () => {
    render(<Editor />);
    expect(screen.queryByLabelText('Ancho (cm)')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '10' } });
    expect(screen.getByLabelText('Ancho (cm)')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '11' } });
    expect(screen.queryByLabelText('Ancho (cm)')).toBeNull();
    expect(screen.queryByText(/Área estimada/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '12' } });
    expect(screen.queryByLabelText('Ancho (cm)')).toBeNull();
    expect(screen.getByLabelText(/^Medida/)).toBeRequired();
  });

  it('con una sola medida la lista igual aparece, ya elegida, para mostrar su error si la guardada no calza', () => {
    const UNICA = { idProducto: 6, nombre: 'X Banner', anchoMinMm: null, medidasFijas: [{ anchoMm: 800, altoMm: 2000 }], opciones: [] };
    function Guardado() {
      const [items, setItems] = useState([{ ...itemVacio(), idProducto: '6', ancho: '85', alto: '200' }]);
      return (
        <EditorItems items={items} productos={[UNICA]} errores={{ 'detalles.0.medida': 'Elige una de las medidas disponibles.' }}
          alTocar={() => {}} alAgregar={() => {}} alQuitar={() => {}}
          alCambiar={(i, campo, valor) => setItems((lista) => lista.map((it, k) => (k === i ? { ...it, [campo]: valor } : it)))} />
      );
    }
    render(<Guardado />);
    const medida = screen.getByLabelText(/^Medida/);
    expect(medida).toHaveAttribute('name', 'detalles.0.medida');
    expect(medida).toHaveAccessibleDescription(/Elige una de las medidas/);
    fireEvent.change(medida, { target: { value: '0' } });
    expect(medida).toHaveValue('0');
  });

  it('elegir de nuevo el mismo tipo no borra lo escrito', () => {
    render(<Editor />);
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '10' } });
    expect(screen.getByLabelText(/^Cantidad/)).toHaveValue('3');
  });

  it('el campo «Detalles» reemplaza a «Detalle de este letrero»', () => {
    render(<Editor />);
    expect(screen.getByLabelText(/^Detalles/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Detalle de este letrero/)).toBeNull();
  });

  it('al cambiar el tipo se limpia lo que ya se había llenado', () => {
    render(<Editor />);
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Ancho (cm)'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('Alto (cm)'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Material'), { target: { value: 'Acrílico' } });
    fireEvent.change(screen.getByLabelText(/^Detalles/), { target: { value: 'Letras rojas' } });

    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '11' } });
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '10' } });

    expect(screen.getByLabelText('Ancho (cm)')).toHaveValue('');
    expect(screen.getByLabelText('Alto (cm)')).toHaveValue('');
    expect(screen.getByLabelText(/^Cantidad/)).toHaveValue('');   // Fase 20, fase 7: sin valores predeterminados
    expect(screen.getByLabelText('Material')).toHaveValue('');
    expect(screen.getByLabelText(/^Detalles/)).toHaveValue('');
  });

  it('con «Diseño» obligatorio el campo se marca como obligatorio y muestra su error', () => {
    render(<Editor disenoObligatorio errores={{ 'detalles.0.diseno': 'Elige el diseño.' }} />);
    fireEvent.change(screen.getByLabelText(/Tipo de letrero/), { target: { value: '10' } });
    const diseno = screen.getByLabelText(/^Diseño/);
    expect(diseno).toBeRequired();
    expect(diseno).toHaveAttribute('name', 'detalles.0.diseno');
    expect(diseno).toHaveAccessibleDescription(/Elige el diseño/);
  });
});
