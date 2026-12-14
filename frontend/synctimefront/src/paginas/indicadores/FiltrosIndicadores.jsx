import { useEffect, useId, useRef, useState } from 'react';
import { CalendarSearch } from 'lucide-react';
import { Boton, Campo } from '../../componentes/ui';
import { clientesFiltro } from '../../api/clientesFiltro';
import { esFecha } from '../../utilidades/fechas';
import { useDebounce } from '../../utilidades/useDebounce';
import estilos from './Indicadores.module.css';

const SIN_FECHAS = { desde: '', hasta: '', anio: '', mes: '' };

/** Letras mínimas para pedir sugerencias al servidor (con una sola, casi todos los clientes coinciden). */
const MIN_LETRAS = 2;
const ESPERA_BUSQUEDA_MS = 300;
const MENSAJE_ERROR_BUSQUEDA = 'No pudimos buscar clientes. Inténtalo de nuevo.';

/** Las sugerencias con el texto que muestra la lista: dos clientes con el mismo nombre se distinguen por su número. */
function conTexto(resultados) {
  const repetidos = new Set(resultados.map((c) => c.nombre).filter((n, i, todos) => todos.indexOf(n) !== i));
  return resultados.map((c) => ({ ...c, texto: repetidos.has(c.nombre) ? `${c.nombre} · N.º ${c.idCliente}` : c.nombre }));
}

/**
 * Cliente buscable (RFU27): un solo campo que busca en el servidor mientras se escribe (300 ms después de la última tecla y
 * desde la segunda letra), no una lista de 100 traída de antemano. El filtro se aplica al ELEGIR de la lista (o al pulsar
 * Enter con un nombre exacto), no en cada tecla, y el foco se queda en el campo. Con un cliente aplicado, el campo muestra su
 * nombre y el botón «Quitar» lo borra. El nombre del cliente que viene de la dirección se pide una vez; si no se puede saber,
 * se muestra igual («Cliente N.º 9») para que siempre se pueda quitar.
 */
export function FiltroCliente({ valor, alCambiar }) {
  const id = useId();
  const refCampo = useRef(null);
  const [escrito, setEscrito] = useState('');
  const consulta = useDebounce(escrito.trim(), ESPERA_BUSQUEDA_MS);
  const [resultado, setResultado] = useState({ consulta: '', sugerencias: [], fallo: false });
  const [conocidos, setConocidos] = useState({});
  // Lo que se anuncia al aplicar o quitar el filtro (se borra al volver a escribir).
  const [aviso, setAviso] = useState('');

  // Las sugerencias del texto escrito. Cada búsqueda nueva cancela la anterior; una respuesta tardía no pisa a la vigente.
  useEffect(() => {
    if (consulta.length < MIN_LETRAS) return undefined;
    const control = new AbortController();
    clientesFiltro.buscar(consulta, { senal: control.signal }).then(
      (clientes) => setResultado({ consulta, sugerencias: conTexto(clientes), fallo: false }),
      (error) => { if (error?.name !== 'AbortError') setResultado({ consulta, sugerencias: [], fallo: true }); },
    );
    return () => {
      control.abort();
      // Al cambiar de búsqueda se olvida el resultado de esta: si el texto vuelve a ser el mismo no se muestra uno viejo mientras llega el nuevo.
      setResultado((antes) => (antes.consulta === consulta ? { consulta: '', sugerencias: [], fallo: false } : antes));
    };
  }, [consulta]);

  // El nombre del cliente aplicado (el que se eligió, o el que viene de la dirección).
  const sinNombre = Boolean(valor) && conocidos[valor] === undefined;
  useEffect(() => {
    if (!sinNombre) return undefined;
    const control = new AbortController();
    clientesFiltro.nombre(valor, { senal: control.signal }).then(
      (nombre) => setConocidos((antes) => ({ ...antes, [valor]: nombre })),
      () => {},
    );
    return () => control.abort();
  }, [sinNombre, valor]);

  const vigente = resultado.consulta === consulta && consulta.length >= MIN_LETRAS;
  const sugerencias = vigente ? resultado.sugerencias : [];
  const fallo = vigente && resultado.fallo;
  const cantidad = sugerencias.length;
  // Se anuncia con un texto de estado: el datalist por sí solo no dice cuántas coincidencias hay.
  const anuncio = aviso || (vigente && !fallo ? (cantidad === 0 ? 'Sin coincidencias.' : `${cantidad} ${cantidad === 1 ? 'cliente encontrado' : 'clientes encontrados'}.`) : '');

  const nombreElegido = valor ? conocidos[valor] || `Cliente N.º ${valor}` : '';
  const [texto, setTexto] = useState(nombreElegido);
  const [visto, setVisto] = useState(nombreElegido);
  if (nombreElegido !== visto) {
    setVisto(nombreElegido);
    setTexto(nombreElegido);
  }

  const aplicar = (nombre) => {
    const encontrado = sugerencias.find((c) => c.texto.toLowerCase() === nombre.trim().toLowerCase());
    if (!encontrado || String(encontrado.idCliente) === valor) return;
    setConocidos((antes) => ({ ...antes, [encontrado.idCliente]: encontrado.nombre }));
    setEscrito('');
    setTexto(encontrado.nombre);
    setAviso(`Filtro por cliente: ${encontrado.nombre}`);
    alCambiar(String(encontrado.idCliente));
  };
  return (
    <div className={estilos.filtroCliente}>
      <Campo ref={refCampo} etiqueta="Cliente" type="search" list={`${id}-clientes`} value={texto} autoComplete="off"
        ayuda="Escribe parte del nombre, el teléfono o el RUT y elígelo de la lista."
        error={fallo ? MENSAJE_ERROR_BUSQUEDA : undefined}
        onChange={(e) => {
          setTexto(e.target.value);
          setEscrito(e.target.value);
          setAviso('');
          // Elegir una opción del datalist llega como «insertReplacementText» (o sin tipo, según el navegador).
          const tipo = e.nativeEvent?.inputType;
          if (tipo === 'insertReplacementText' || tipo === undefined) aplicar(e.target.value);
          if (!e.target.value && valor) {
            setAviso('Se quitó el filtro por cliente');
            alCambiar('');
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            aplicar(texto);
          }
        }} />
      <datalist id={`${id}-clientes`}>
        {sugerencias.map((c) => <option key={c.idCliente} value={c.texto} label={c.detalle || undefined} />)}
      </datalist>
      <p role="status" className="solo-lectores">{anuncio}</p>
      {valor && (
        <Boton variante="fantasma" tamano="compacto" onClick={() => { setEscrito(''); setAviso('Se quitó el filtro por cliente'); alCambiar(''); refCampo.current?.focus(); }} aria-label={`Quitar el filtro por cliente: ${nombreElegido}`}>
          Quitar
        </Boton>
      )}
    </div>
  );
}

/** Rango propio: se aplica con el botón, cuando las dos fechas son válidas y están en orden. */
export function RangoPropio({ filtros, alAplicar }) {
  const [desde, setDesde] = useState(filtros.desde);
  const [hasta, setHasta] = useState(filtros.hasta);
  const [visto, setVisto] = useState(`${filtros.desde}|${filtros.hasta}`);
  if (`${filtros.desde}|${filtros.hasta}` !== visto) {
    setVisto(`${filtros.desde}|${filtros.hasta}`);
    setDesde(filtros.desde);
    setHasta(filtros.hasta);
  }
  const valido = esFecha(desde) && esFecha(hasta) && desde <= hasta;
  const error = esFecha(desde) && esFecha(hasta) && desde > hasta ? '«Hasta» debe ser igual o posterior a «Desde».' : undefined;
  const idAyuda = useId();
  return (
    <fieldset className={estilos.rango}>
      <legend className={estilos.etiquetaFiltro}>Rango propio</legend>
      <p id={idAyuda} className={estilos.ayudaRango}>Completa «Desde» y «Hasta» y pulsa «Aplicar rango».</p>
      <div className={estilos.camposRango}>
        <Campo etiqueta="Desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        <Campo etiqueta="Hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} error={error} />
        <Boton variante="secundario" iconoInicio={CalendarSearch} disabled={!valido} aria-describedby={idAyuda} onClick={() => alAplicar({ ...SIN_FECHAS, desde, hasta })}
          className={estilos.botonRango}>
          Aplicar rango
        </Boton>
      </div>
    </fieldset>
  );
}
