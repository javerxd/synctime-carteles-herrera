import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Boton, Campo, CampoNumerico } from '../../componentes/ui';
import {
  areaItem, areaTotal, campoItem, disenoPorDefecto, etiquetaDiseno, formatearArea, GRUPO_DISENO, gruposDeOpciones, LIMITES_SOLICITUD,
  modoMedidas, textoMedidas,
} from './reglasSolicitud';
import estilos from './Solicitudes.module.css';

const cm = (mm) => String(mm / 10).replace('.', ',');

/**
 * Letreros repetibles de una solicitud: tipo, medidas, cantidad, opciones y detalles, con el área estimada en vivo. Lo
 * usan el cliente, el formulario público, el registro presencial y la edición del personal.
 * `errores` son los visibles ({ 'detalles.0.ancho': '…' }); `alCambiar(indice, campo, valor)`.
 *
 * Fase 20 (revisión): las medidas dependen de los datos del tipo elegido (modoMedidas): ancho y alto solo en los de
 * medida variable, una lista en los de medidas fijas y nada en los que no llevan medidas. Al cambiar el tipo se limpia
 * lo que ya se había llenado. `disenoObligatorio` (cliente y público) marca «Diseño» como obligatorio.
 *
 * Fase 20, fase 7 (revisión de usuarios): en el formulario del cliente (`disenoObligatorio`) el diseño parte en «Diseño del
 * cliente»; «Duplicar» agrega una copia editable del letrero; `adjuntosDe(item, indice)` pone sus archivos dentro del letrero.
 */
export function EditorItems({
  items, productos, cargandoProductos, errores, alCambiar, alTocar, alAgregar, alQuitar, deshabilitado, disenoObligatorio = false,
  adjuntosDe = null,
}) {
  const refAgregar = useRef(null);
  const enfocarNuevo = useRef(null);
  const refRaiz = useRef(null);
  const [anuncio, setAnuncio] = useState('');
  // Fase 20: la categoría elegida en cada letrero (solo filtra la lista de tipos; no se envía).
  const [categoriaDe, setCategoriaDe] = useState({});

  // Al agregar un letrero, el foco va a su tipo; al quitarlo, a «Agregar otro letrero».
  useEffect(() => {
    if (enfocarNuevo.current === null) return;
    const destino = enfocarNuevo.current;
    enfocarNuevo.current = null;
    if (destino === 'agregar') refAgregar.current?.focus();
    else refRaiz.current?.querySelector(`[name="${destino}"]`)?.focus();
  }, [items.length]);

  // Un tipo con una sola medida la completa solo, también si llegó elegido de antes («Cotizar este servicio» o un borrador).
  // Solo con ancho y alto en blanco: una medida guardada distinta no se cambia en silencio (la lista «Medida» la marca).
  // alCambiar va por referencia: los padres no lo memorizan y el efecto no debe correr por eso.
  const refAlCambiar = useRef(alCambiar);
  useEffect(() => {
    refAlCambiar.current = alCambiar;
  });
  // El diseño del cliente queda elegido una sola vez por letrero (si después lo deja en blanco, se respeta).
  const refConDiseno = useRef(new Set());
  useEffect(() => {
    items.forEach((item, i) => {
      const producto = (productos ?? []).find((p) => String(p.idProducto) === String(item.idProducto));
      const unica = producto?.medidasFijas;
      if (unica?.length === 1 && !item.ancho && !item.alto) {
        refAlCambiar.current(i, 'ancho', cm(unica[0].anchoMm));
        refAlCambiar.current(i, 'alto', cm(unica[0].altoMm));
      }
      const clave = `${item.clave}:${item.idProducto}`;
      if (disenoObligatorio && producto && !refConDiseno.current.has(clave)) {
        refConDiseno.current.add(clave);
        const diseno = disenoPorDefecto(producto);
        // Solo si el diseño nunca se tocó: uno dejado en blanco (también en una copia o un borrador) se respeta.
        if (diseno && !(GRUPO_DISENO in (item.opciones ?? {}))) refAlCambiar.current(i, 'opciones', { ...item.opciones, [GRUPO_DISENO]: diseno });
      }
    });
  }, [items, productos, disenoObligatorio]);

  const total = areaTotal(items);
  const opciones = [...(productos ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const categorias = [...new Map(opciones.filter((p) => p.categoria).map((p) => [p.categoria.idCategoria, p.categoria])).values()]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const lleno = items.length >= LIMITES_SOLICITUD.items;

  return (
    <div ref={refRaiz} className={estilos.items}>
      {items.map((item, i) => {
        const nombre = (campo) => campoItem(i, campo);
        const propiedades = (campo) => ({
          name: nombre(campo),
          value: item[campo],
          error: errores[nombre(campo)],
          disabled: deshabilitado,
          onChange: (e) => alCambiar(i, campo, e.target.value),
          onBlur: () => alTocar(nombre(campo)),
        });
        const area = areaItem(item);
        const producto = (productos ?? []).find((p) => String(p.idProducto) === String(item.idProducto));
        const medidas = textoMedidas(producto);
        const modo = modoMedidas(producto);
        const fijas = producto?.medidasFijas ?? [];
        const grupos = gruposDeOpciones(producto);
        const medidaActual = fijas.findIndex((m) => cm(m.anchoMm) === item.ancho && cm(m.altoMm) === item.alto);
        // El error de la API sobre «opciones» va al primer grupo que no es «Diseño» (o al diseño si es el único).
        const primerGrupo = grupos.find((g) => g.grupo !== GRUPO_DISENO)?.grupo ?? grupos[0]?.grupo;
        function elegirProducto(e) {
          // Elegir de nuevo el mismo tipo no borra nada.
          if (e.target.value === String(item.idProducto ?? '')) return;
          const nuevo = (productos ?? []).find((p) => String(p.idProducto) === e.target.value);
          alCambiar(i, 'idProducto', e.target.value);
          // Fase 20: lo ya llenado era del tipo anterior y se limpia; una medida única se completa sola.
          alCambiar(i, 'opciones', {});
          alCambiar(i, 'descripcion', '');
          alCambiar(i, 'cantidad', '');
          const unica = nuevo?.medidasFijas?.length === 1 ? nuevo.medidasFijas[0] : null;
          alCambiar(i, 'ancho', unica ? cm(unica.anchoMm) : '');
          alCambiar(i, 'alto', unica ? cm(unica.altoMm) : '');
          alCambiar(i, 'unidadMedida', 'cm');
        }
        const unidad = item.unidadMedida === 'm' ? 'm' : 'cm';
        function cambiarUnidad(e) {
          const nueva = e.target.value === 'm' ? 'm' : 'cm';
          if (nueva === unidad) return;
          const convertir = (texto) => {
            const limpio = String(texto ?? '').trim().replace(',', '.');
            if (!limpio || !/^\d+(\.\d+)?$/.test(limpio)) return '';
            const num = Number(limpio);
            const res = nueva === 'm' ? num / 100 : num * 100;
            return String(Number(res.toFixed(nueva === 'm' ? 2 : 1))).replace('.', ',').slice(0, 4);
          };
          alCambiar(i, 'unidadMedida', nueva);
          alCambiar(i, 'ancho', convertir(item.ancho));
          alCambiar(i, 'alto', convertir(item.alto));
        }
        return (
          <fieldset key={item.clave} className={estilos.item}>
            <legend className={estilos.leyendaItem}>Letrero {i + 1}</legend>
            {items.length > 1 && (
              <Boton variante="fantasma" tamano="compacto" iconoInicio={Trash2} className={estilos.quitarItem} disabled={deshabilitado}
                onClick={() => {
                  enfocarNuevo.current = 'agregar';
                  alQuitar(i);
                  setAnuncio(`Quitaste el letrero ${i + 1}. Quedan ${items.length - 1}.`);
                }}>
                Quitar <span className="solo-lectores">el letrero {i + 1}</span>
              </Boton>
            )}
            {categorias.length > 1 && (
              <Campo etiqueta="Categoría" como="select" value={categoriaDe[item.clave] ?? ''} disabled={deshabilitado || cargandoProductos}
                onChange={(e) => setCategoriaDe((actual) => ({ ...actual, [item.clave]: e.target.value }))}>
                <option value="">Todas</option>
                {categorias.map((c) => <option key={c.idCategoria} value={c.idCategoria}>{c.nombre}</option>)}
              </Campo>
            )}
            <Campo etiqueta="Tipo de letrero" como="select" requerido {...propiedades('idProducto')} onChange={elegirProducto}
              disabled={deshabilitado || cargandoProductos}>
              <option value="">{cargandoProductos ? 'Cargando…' : 'Elige uno'}</option>
              <OpcionesTipo opciones={opciones} categorias={categorias} categoria={categoriaDe[item.clave]} elegido={item.idProducto} />
            </Campo>
            {/* También con una sola medida: así su error (una medida guardada que ya no calza) se ve y se puede corregir. */}
            {modo === 'fija' && (
              <Campo etiqueta="Medida" como="select" requerido name={nombre('medida')} error={errores[nombre('medida')]}
                value={medidaActual >= 0 ? String(medidaActual) : ''} disabled={deshabilitado} onBlur={() => alTocar(nombre('medida'))}
                onChange={(e) => {
                  const m = fijas[Number(e.target.value)];
                  alCambiar(i, 'ancho', m ? cm(m.anchoMm) : '');
                  alCambiar(i, 'alto', m ? cm(m.altoMm) : '');
                }}>
                <option value="">Elige una</option>
                {fijas.map((m, k) => <option key={`${m.anchoMm}x${m.altoMm}`} value={k}>{cm(m.anchoMm)} × {cm(m.altoMm)} cm</option>)}
              </Campo>
            )}
            {medidas && <p className={estilos.ayudaMedidas}>{medidas}</p>}
            <div className={estilos.medidas}>
              {modo === 'variable' && (
                <>
                  <Campo etiqueta="Unidad" como="select" name={nombre('unidadMedida')} value={unidad} disabled={deshabilitado}
                    onChange={cambiarUnidad}>
                    <option value="cm">Centímetros (cm)</option>
                    <option value="m">Metros (m)</option>
                  </Campo>
                  <CampoNumerico decimales={unidad === 'm' ? 2 : 1} enteros={unidad === 'm' ? 2 : 4} maxLength={4}
                    etiqueta={`Ancho (${unidad})`} {...propiedades('ancho')} />
                  <CampoNumerico decimales={unidad === 'm' ? 2 : 1} enteros={unidad === 'm' ? 2 : 4} maxLength={4}
                    etiqueta={`Alto (${unidad})`} {...propiedades('alto')} />
                </>
              )}
              <CampoNumerico etiqueta="Cantidad" enteros={3} maxLength={3} requerido {...propiedades('cantidad')} />
            </div>
            {grupos.map(({ grupo, valores }) => {
              const esDiseno = grupo === GRUPO_DISENO;
              const nombreCampo = esDiseno ? nombre('diseno') : grupo === primerGrupo ? nombre('opciones') : undefined;
              const error = esDiseno ? errores[nombre('diseno')] ?? (grupo === primerGrupo ? errores[nombre('opciones')] : undefined)
                : grupo === primerGrupo ? errores[nombre('opciones')] : undefined;
              return (
                <Campo key={grupo} etiqueta={grupo} como="select" disabled={deshabilitado} value={item.opciones?.[grupo] ?? ''}
                  requerido={esDiseno && disenoObligatorio} name={nombreCampo} error={error}
                  onBlur={esDiseno ? () => alTocar(nombre('diseno')) : undefined}
                  onChange={(e) => alCambiar(i, 'opciones', { ...item.opciones, [grupo]: e.target.value })}>
                  <option value="">{esDiseno && disenoObligatorio ? 'Elige uno' : 'Sin elegir'}</option>
                  {valores.map((v) => <option key={v} value={v}>{esDiseno ? etiquetaDiseno(v) : v}</option>)}
                </Campo>
              );
            })}
            <Campo etiqueta="Detalles" como="textarea" rows={2} maxLength={LIMITES_SOLICITUD.descripcionItem}
              ayuda="Opcional. Textos, colores o materiales de este letrero." {...propiedades('descripcion')} />
            {adjuntosDe?.(item, i)}
            {modo !== 'ninguna' && (
              <p className={estilos.area}>
                Área estimada: <strong className="cifras">{area === null ? (modo === 'fija' ? 'elige una medida' : 'escribe ancho y alto') : formatearArea(area)}</strong>
              </p>
            )}
            {disenoObligatorio && (
              <Boton variante="fantasma" tamano="compacto" iconoInicio={Plus} className={estilos.duplicarItem}
                aria-disabled={lleno || deshabilitado ? 'true' : undefined}
                onClick={() => {
                  if (lleno || deshabilitado) return;
                  enfocarNuevo.current = campoItem(items.length, 'idProducto');
                  alAgregar(i);
                  setAnuncio(`Agregaste el letrero ${items.length + 1}, una copia del letrero ${i + 1} que puedes cambiar.`);
                }}>
                Duplicar <span className="solo-lectores">el letrero {i + 1}</span>
              </Boton>
            )}
          </fieldset>
        );
      })}

      <div className={estilos.pieItems}>
        <Boton ref={refAgregar} variante="secundario" iconoInicio={Plus} aria-disabled={lleno || deshabilitado ? 'true' : undefined}
          onClick={() => {
            if (lleno || deshabilitado) return;
            enfocarNuevo.current = campoItem(items.length, 'idProducto');
            alAgregar(null);
            setAnuncio(`Agregaste el letrero ${items.length + 1}.`);
          }}>
          Agregar otro letrero
        </Boton>
        <p className={estilos.total}>
          {lleno ? 'Llegaste al máximo de 10 letreros por solicitud. ' : ''}
          Área total estimada: <strong className="cifras">{formatearArea(total)}</strong>
        </p>
      </div>
      <p role="status" className="solo-lectores">{anuncio}</p>
    </div>
  );
}

/**
 * Fase 20: los tipos de letrero de la categoría elegida; con «Todas», agrupados por categoría. El tipo ya elegido
 * siempre queda en la lista, aunque sea de otra categoría, para no perderlo al filtrar.
 */
function OpcionesTipo({ opciones, categorias, categoria, elegido }) {
  const opcion = (p) => <option key={p.idProducto} value={p.idProducto}>{p.nombre}</option>;
  if (categoria) {
    return opciones.filter((p) => String(p.categoria?.idCategoria) === String(categoria) || String(p.idProducto) === String(elegido)).map(opcion);
  }
  if (categorias.length < 2) return opciones.map(opcion);
  const sinCategoria = opciones.filter((p) => !p.categoria);
  return (
    <>
      {categorias.map((c) => (
        <optgroup key={c.idCategoria} label={c.nombre}>
          {opciones.filter((p) => p.categoria?.idCategoria === c.idCategoria).map(opcion)}
        </optgroup>
      ))}
      {sinCategoria.map(opcion)}
    </>
  );
}
