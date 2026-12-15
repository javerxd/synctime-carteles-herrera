import { useEffect, useRef, useState } from 'react';
import { Layers, Plus, Trash2 } from 'lucide-react';
import { Boton, Campo, CampoNumerico, Casilla, Opciones } from '../../componentes/ui';
import { formatearPesos } from '../../utilidades/formato';
import { useDebounce } from '../../utilidades/useDebounce';
import {
  calcularTotales, campoLinea, cantidadPorMedidas, decimalesDeTipo, esPorMedidas, formatearCantidad, LIMITES_COTIZACION, subtotalLinea, TEXTOS_TIPO,
  UNIDAD_CANTIDAD,
} from './reglasCotizacion';
import estilos from './Cotizaciones.module.css';

const porNombre = (a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es');

/**
 * Líneas de material de la cotización: material del catálogo (sugiere su costo unitario), cantidad y costo unitario en
 * pesos, con el subtotal en vivo. Fase 19 (E): si el material se cobra por m² o por metro lineal, la línea pide ancho
 * (y alto), la unidad (cm o m) y las piezas, y calcula la cantidad. Fase 20 (Fase 5): sin «Medida (opcional)» (la arma
 * la API); la cantidad admite los decimales de su unidad (2 en L y g, enteros en piezas) y el subtotal va en pesos
 * enteros. Agregar una línea lleva el foco a su material; quitarla, a «Agregar material», y ambas cosas se anuncian.
 */
export function EditorMateriales({
  editor, materiales = [], cargandoMateriales = false, deshabilitado = false, nivel = 3, titulo = 'Materiales',
}) {
  const { lineas, visibles, cambiarLinea, elegirMaterial, agregarLinea, quitarLinea, tocar } = editor;
  const Titulo = `h${nivel}`;
  const refAgregar = useRef(null);
  const refRaiz = useRef(null);
  const enfocar = useRef(null);
  const [anuncio, setAnuncio] = useState('');
  const lleno = lineas.length >= LIMITES_COTIZACION.lineas;
  const activos = materiales.filter((m) => m.activo !== false).sort(porNombre);

  useEffect(() => {
    if (enfocar.current === null) return;
    const destino = enfocar.current;
    enfocar.current = null;
    if (destino === 'agregar') refAgregar.current?.focus();
    else refRaiz.current?.querySelector(`[name="${destino}"]`)?.focus();
  }, [lineas.length]);

  function agregar() {
    if (lleno || deshabilitado) return;
    enfocar.current = campoLinea(lineas.length, 'idMaterial');
    agregarLinea();
    setAnuncio(`Agregaste el material ${lineas.length + 1}.`);
  }

  return (
    <section ref={refRaiz} aria-labelledby="titulo-materiales" className={estilos.bloqueEditor}>
      <div className={estilos.cabeceraBloque}>
        <Titulo id="titulo-materiales" className={estilos.subtituloEditor}>{titulo}</Titulo>
        <p className={estilos.nota}>Del catálogo del taller. El costo unitario se sugiere y puedes cambiarlo.</p>
      </div>

      {lineas.length === 0 && (
        <div className={estilos.sinLineas}>
          <Layers size={20} strokeWidth={1.5} aria-hidden="true" />
          <p>Sin materiales todavía. Agrega los que usa el trabajo, o cotiza solo con mano de obra y otros costos.</p>
        </div>
      )}

      {lineas.length > 0 && (
        <ol className={estilos.lineas}>
          {lineas.map((linea, i) => {
            const nombre = (campo) => campoLinea(i, campo);
            const propiedades = (campo) => ({
              name: nombre(campo),
              value: linea[campo],
              error: visibles[nombre(campo)],
              disabled: deshabilitado,
              onChange: (e) => cambiarLinea(i, campo, e.target.value),
              onBlur: () => tocar(nombre(campo)),
            });
            const material = materiales.find((m) => String(m.idMaterial) === String(linea.idMaterial));
            const unidad = material?.unidadMedida;
            const subtotal = subtotalLinea(linea);
            const inactivo = material && material.activo === false;
            const porMedidas = esPorMedidas(linea);
            const calculada = porMedidas ? cantidadPorMedidas(linea) : null;
            return (
              <li key={linea.clave}>
                <fieldset className={estilos.linea}>
                  <legend className={estilos.leyendaLinea}>Material {i + 1}</legend>
                  <Boton variante="fantasma" tamano="compacto" iconoInicio={Trash2} className={estilos.quitarLinea} disabled={deshabilitado}
                    onClick={() => {
                      enfocar.current = 'agregar';
                      quitarLinea(i);
                      setAnuncio(`Quitaste el material ${i + 1}. Quedan ${lineas.length - 1}.`);
                    }}>
                    Quitar <span className="solo-lectores">el material {i + 1}</span>
                  </Boton>
                  <div className={porMedidas ? estilos.camposLinea : `${estilos.camposLinea} ${estilos.camposSimples}`}>
                    <Campo etiqueta="Material" como="select" requerido className={estilos.campoMaterial} {...propiedades('idMaterial')}
                      disabled={deshabilitado || cargandoMateriales}
                      onChange={(e) => elegirMaterial(i, e.target.value)}>
                      <option value="">{cargandoMateriales ? 'Cargando…' : 'Elige uno'}</option>
                      {inactivo && <option value={material.idMaterial}>{material.nombre} (inactivo)</option>}
                      {activos.map((m) => <option key={m.idMaterial} value={m.idMaterial}>{m.nombre}</option>)}
                    </Campo>
                    {porMedidas ? (
                      <>
                        <CampoNumerico decimales={2} enteros={linea.unidadMedidas === 'm' ? 2 : 4} maxLength={4}
                          etiqueta={linea.tipo === 'm2' ? 'Ancho' : 'Largo'} required placeholder="0" {...propiedades('ancho')} />
                        {linea.tipo === 'm2' && (
                          <CampoNumerico decimales={2} enteros={linea.unidadMedidas === 'm' ? 2 : 4} maxLength={4}
                            etiqueta="Alto" required placeholder="0" {...propiedades('alto')} />
                        )}
                        <Campo etiqueta="Unidad" como="select" {...propiedades('unidadMedidas')}>
                          <option value="cm">cm</option>
                          <option value="m">m</option>
                        </Campo>
                        <CampoNumerico etiqueta="Cantidad (piezas)" enteros={3} maxLength={3} required {...propiedades('piezas')} />
                        <CampoNumerico etiqueta={`Precio ${TEXTOS_TIPO[linea.tipo]} ($)`} enteros={9} maxLength={9} required
                          {...propiedades('costoUnitario')} />
                      </>
                    ) : (
                      <>
                        {/* Etiquetas cortas para que la cantidad y el costo queden alineados en la misma fila. */}
                        <CampoNumerico decimales={decimalesDeTipo(linea.tipo)} required
                          etiqueta={material ? `Cantidad (${UNIDAD_CANTIDAD[linea.tipo] ?? unidad})` : 'Cantidad'}
                          aria-describedby={linea.legado && linea.medidaAplicada ? `${linea.clave}-legado` : undefined}
                          {...propiedades('cantidad')} />
                        <CampoNumerico etiqueta="Costo unitario ($)" enteros={9} maxLength={9} required {...propiedades('costoUnitario')} />
                      </>
                    )}
                  </div>
                  <div className={estilos.pieLinea}>
                    {linea.legado && linea.medidaAplicada && (
                      <p id={`${linea.clave}-legado`} className={estilos.nota}>Línea anterior al cálculo por medidas ({linea.medidaAplicada}): se cobra con la cantidad escrita.</p>
                    )}
                    {porMedidas && (
                      <p className={estilos.nota}>
                        {linea.tipo === 'm2' ? 'Área' : 'Largo total'}: <strong className="cifras">
                          {calculada === null ? '—' : `${formatearCantidad(calculada)} ${linea.tipo === 'm2' ? 'm²' : 'm'}`}
                        </strong>
                      </p>
                    )}
                    <p className={estilos.nota}>
                      {material ? <>Catálogo: <span className="cifras">{formatearPesos(material.costoUnitarioAprox)}</span>{unidad ? ` por ${unidad}` : ''}</> : 'Elige el material para ver su costo de referencia.'}
                    </p>
                    <p className={estilos.subtotalLinea}>
                      Subtotal <strong className="cifras">{subtotal === null ? '—' : formatearPesos(subtotal)}</strong>
                    </p>
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>
      )}

      <div className={estilos.pieLineas}>
        <Boton ref={refAgregar} variante="secundario" iconoInicio={Plus} aria-disabled={lleno || deshabilitado ? 'true' : undefined} onClick={agregar}>
          Agregar material
        </Boton>
        {lleno && <p className={estilos.nota}>Llegaste al máximo de 30 materiales por cotización.</p>}
      </div>
      <p role="status" className="solo-lectores">{anuncio}</p>
    </section>
  );
}

/**
 * Mano de obra, otros costos, instalación y traslado, y las observaciones (estas las ve el cliente). Fase 18 (G):
 * la instalación y el traslado son partidas propias que el cliente ve siempre; vacías van como $0 («Sin costo»).
 * El pedido directo no las muestra: ahí la instalación es un dato del pedido.
 */
const OPCIONES_DESCUENTO = [{ valor: 'monto', etiqueta: '$' }, { valor: 'porcentaje', etiqueta: '%' }];

export function CostosCotizacion({ editor, deshabilitado = false, nivel = 3, titulo = 'Mano de obra y otros costos', conInstalacionYTraslado = true }) {
  const Titulo = `h${nivel}`;
  const { propiedadesMonto, cambiarMonto, datos = {} } = editor;
  const enPorcentaje = datos.tipoDescuento === 'porcentaje';
  // Fase 20 (Fase 8): al cambiar entre $ y %, el número escrito ya no significa lo mismo: se borra.
  function elegirTipoDescuento(valor) {
    if (valor === datos.tipoDescuento) return;
    cambiarMonto('tipoDescuento', valor);
    cambiarMonto('descuento', '');
  }
  return (
    <section aria-labelledby="titulo-costos" className={estilos.bloqueEditor}>
      <Titulo id="titulo-costos" className={estilos.subtituloEditor}>{titulo}</Titulo>
      <div className={conInstalacionYTraslado ? estilos.cuatroMontos : estilos.dosMontos}>
        <CampoNumerico etiqueta="Mano de obra ($)" enteros={9} maxLength={9} placeholder="0" ayuda="Diseño, fabricación y armado del trabajo en el taller."
          disabled={deshabilitado} {...propiedadesMonto('costoManoObra')} />
        <CampoNumerico etiqueta="Otros costos ($)" enteros={9} maxLength={9} placeholder="0"
          ayuda={conInstalacionYTraslado ? 'Diseño, permisos…' : 'Traslados, diseño, permisos…'}
          disabled={deshabilitado} {...propiedadesMonto('otrosCostos')} />
        {conInstalacionYTraslado && (
          <>
            {datos.requiereInstalacion && (
              <CampoNumerico etiqueta="Instalación ($)" enteros={9} maxLength={9} placeholder="0" ayuda="En blanco, el cliente ve «Sin costo»."
                disabled={deshabilitado} {...propiedadesMonto('costoInstalacion')} />
            )}
            <CampoNumerico etiqueta="Traslado ($)" enteros={9} maxLength={9} placeholder="0" ayuda="En blanco, el cliente ve «Sin costo»."
              disabled={deshabilitado} {...propiedadesMonto('costoTraslado')} />
            <div className={estilos.descuento}>
              <Opciones leyenda="Descuento en" nombre="tipoDescuento" opciones={OPCIONES_DESCUENTO} valor={datos.tipoDescuento ?? 'monto'} enLinea
                alCambiar={elegirTipoDescuento} deshabilitado={deshabilitado} />
              <CampoNumerico etiqueta={enPorcentaje ? 'Descuento (%)' : 'Descuento ($)'} placeholder="0" decimales={enPorcentaje ? 2 : 0}
                enteros={enPorcentaje ? 3 : 9} maxLength={enPorcentaje ? 3 : 9}
                ayuda={enPorcentaje ? 'Opcional. Porcentaje de la suma, por ejemplo 10 o 12,5.' : 'Opcional. Se resta del total.'}
                disabled={deshabilitado} {...propiedadesMonto('descuento')} />
            </div>
          </>
        )}
      </div>
      {conInstalacionYTraslado && (
        <Casilla name="requiereInstalacion" etiqueta="Requiere instalación" checked={Boolean(datos.requiereInstalacion)} disabled={deshabilitado}
          descripcion="El pedido que nazca de esta cotización la llevará marcada."
          onChange={(e) => cambiarMonto('requiereInstalacion', e.target.checked)} />
      )}
      <Campo etiqueta="Observaciones para el cliente" como="textarea" rows={3} maxLength={LIMITES_COTIZACION.observaciones}
        ayuda="Opcional. Las ve el cliente en su cotización y en el correo que se la avisa: plazos, condiciones o lo que incluye." disabled={deshabilitado}
        {...propiedadesMonto('observaciones')} />
    </section>
  );
}

/**
 * El total en vivo para el pie del formulario. El lector de pantalla oye un solo mensaje con contexto
 * («Total de la cotización: $45.000») cuando se deja de escribir, no cada número.
 */
export function TotalEnVivo({ datos, etiqueta = 'Total de la cotización', extra = 0 }) {
  const { totalRedondeado } = calcularTotales(datos);
  const total = totalRedondeado + extra;
  const estable = useDebounce(total, 900);
  return (
    <div className={estilos.totalEnVivo}>
      <span className={estilos.totalEtiqueta}>{etiqueta}</span>
      <strong className={`cifras ${estilos.totalMonto}`}>{formatearPesos(total)}</strong>
      <span role="status" aria-atomic="true" className="solo-lectores">{`${etiqueta}: ${formatearPesos(estable)}`}</span>
    </div>
  );
}
