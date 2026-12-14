import { useEffect, useId, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Aviso, BarraFiltros, Boton, Campo, EstadoVacio, Paginacion, TablaAdaptable,
} from '../../componentes/ui';
import { vitrina } from '../../api/mantenedores';
import { useAvisos } from '../../avisos/Avisos';
import { avisoExito, confirmarEliminar, mostrarError } from '../compartidos/alertas';
import { useListadoEnDireccion } from '../../utilidades/useListadoEnDireccion';
import {
  MENSAJE_LOGO, parametrosMantenedor, puedeSerVisible, TEXTOS_ACTIVO, TEXTOS_VISIBLE, textoConflicto,
} from './reglasMantenedores';
import { baseDe, TIPOS } from './tipos';
import { conTexto } from './conTexto';
import estilosPanel from '../panel/Panel.module.css';
import estilos from './Mantenedores.module.css';

/**
 * El listado de un mantenedor: búsqueda, filtro de activos (o, en la vitrina, de visibles) y páginas en la
 * dirección, como los listados de la fase 8. Cada fila abre su formulario.
 */
export default function ListaMantenedor() {
  const { tipo: claveTipo } = useParams();
  const tipo = TIPOS[claveTipo];
  return <Listado key={claveTipo} tipo={tipo} />;
}

/**
 * El listado de un tipo. `h1`: la pantalla propia (Empleados, fase 12D) lo usa como título de la página; dentro del
 * mantenedor genérico es un h2 bajo el título «Catálogo y mantenedores».
 */
export function Listado({ tipo, h1 = false }) {
  const Titulo = h1 ? 'h1' : 'h2';
  const refTitulo = useRef(null);
  const {
    filtros, consulta, cambiar, limpiar, texto, escribir, hayFiltros, errorVisible, actualizando,
  } = useListadoEnDireccion(tipo.filtros, {
    clave: `mantenedor-${tipo.clave}`,
    consultar: (f, senal) => tipo.api.listar(parametrosMantenedor(f, tipo.filtros), { senal }),
  });
  const datos = consulta.datos;
  const filas = datos?.elementos ?? [];
  const total = datos?.total ?? 0;
  const esVitrina = tipo.clave === 'vitrina';
  const columnas = [
    ...tipo.columnas,
    ...(esVitrina ? [{ clave: 'visible', encabezado: 'En la vitrina', render: (r) => <InterruptorVisible publicacion={r} alCambiar={consulta.recargar} /> }] : []),
    // Fase 18: editar y eliminar desde la fila (el personal no se elimina: solo se desactiva en su ficha).
    { clave: 'acciones', encabezado: 'Acciones', render: (r) => <AccionesFila tipo={tipo} registro={r} alEliminar={trasEliminar} /> },
  ];

  /** Tras borrar una fila, el foco vuelve al título (la fila ya no existe) y, si era la última de su página, se va a la anterior. */
  function trasEliminar() {
    if (filas.length === 1 && filtros.pagina > 1) cambiar({ pagina: filtros.pagina - 1 });
    else consulta.recargar();
    refTitulo.current?.focus();
  }

  return (
    <section aria-labelledby="titulo-mantenedor" className={estilos.listado}>
      <div className={estilosPanel.cabecera}>
        <div>
          <Titulo ref={refTitulo} tabIndex={-1} id="titulo-mantenedor" className={h1 ? estilosPanel.titulo : estilos.tituloSeccion}>{tipo.titulo}</Titulo>
          <p className={estilosPanel.bajada}>{tipo.bajada}</p>
        </div>
        <Boton variante="crear" como={Link} to={`${baseDe(tipo.clave)}/nuevo`} iconoInicio={Plus}>{tipo.nuevo}</Boton>
      </div>

      <BarraFiltros titulo={`Filtros de ${tipo.titulo.toLowerCase()}`} hayFiltros={hayFiltros} alLimpiar={limpiar}
        resumen={datos ? `${total} ${total === 1 ? 'registro' : 'registros'}` : ''}>
        <Campo etiqueta="Buscar" type="search" ayuda={tipo.buscar} value={texto} onChange={(e) => escribir(e.target.value)} />
        {esVitrina ? (
          <Campo etiqueta="Estado" como="select" value={filtros.visible} onChange={(e) => cambiar({ visible: e.target.value })}>
            {Object.entries(TEXTOS_VISIBLE).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
          </Campo>
        ) : (
          <Campo etiqueta="Estado" como="select" value={filtros.activo} onChange={(e) => cambiar({ activo: e.target.value })}>
            {Object.entries(TEXTOS_ACTIVO).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
          </Campo>
        )}
      </BarraFiltros>

      {errorVisible ? (
        <Aviso tono="peligro" titulo={`No pudimos cargar ${tipo.titulo.toLowerCase()}`}
          accion={<Boton variante="secundario" tamano="compacto" onClick={consulta.recargar}>Reintentar</Boton>}>
          {errorVisible.message}
        </Aviso>
      ) : (
        <TablaAdaptable titulo={tipo.titulo} columnas={columnas} filas={filas} claveFila={tipo.idCampo} cargando={consulta.cargando}
          actualizando={actualizando}
          vacio={(
            <EstadoVacio nivelTitulo={3}
              titulo={hayFiltros ? 'Nada coincide con estos filtros' : `Aún no hay ${tipo.titulo.toLowerCase()}`}
              descripcion={hayFiltros ? 'Prueba con otra búsqueda o cambia el estado.' : `Usa «${tipo.nuevo}» para registrar el primero.`}
              accion={hayFiltros ? <Boton variante="secundario" onClick={limpiar}>Limpiar filtros</Boton> : null} />
          )} />
      )}
      <Paginacion pagina={filtros.pagina} totalPaginas={consulta.cargando ? 0 : datos?.totalPaginas ?? 0} etiqueta={`Paginación de ${tipo.titulo.toLowerCase()}`}
        alCambiar={(numero) => { cambiar({ pagina: numero }); refTitulo.current?.focus(); }} />
    </section>
  );
}

/**
 * Fase 18: «Editar» abre la ficha y «Eliminar» borra lo que no tiene nada asociado, con la misma confirmación de
 * SweetAlert2 que la ficha. Si la fila no trae la versión, se lee antes de borrar; 409 en_uso se explica.
 */
function AccionesFila({ tipo, registro, alEliminar }) {
  const [enviando, setEnviando] = useState(false);
  // Se marca al instante (antes de abrir la confirmación) para que dos clics seguidos no abran dos diálogos.
  const ocupado = useRef(false);
  const montado = useRef(true);
  useEffect(() => () => { montado.current = false; }, []);
  const id = registro[tipo.idCampo];
  const nombre = tipo.nombreDe(registro);
  const sePuedeEliminar = Boolean(tipo.api.eliminar && tipo.ayudaEliminar);

  async function eliminar() {
    if (ocupado.current) return;
    ocupado.current = true;
    let eliminado = false;
    try {
      if (!(await confirmarEliminar(nombre))) return;
      setEnviando(true);
      const version = registro.rowVersion ?? (await tipo.api.obtener(id))?.rowVersion;
      await tipo.api.eliminar(id, version);
      eliminado = true;
    } catch (falla) {
      if (falla?.codigo === 'en_uso') {
        await mostrarError('No se puede eliminar', falla.message || tipo.ayudaEliminar);
      } else if (falla?.estado === 404) {
        await mostrarError('Ya no existe', `Otra persona ya eliminó «${nombre}». El listado se actualiza.`);
        alEliminar();
      } else if (falla?.codigo === 'version_obsoleta') {
        await mostrarError('No se pudo eliminar', 'Otra persona lo modificó. El listado se actualiza; revísalo y vuelve a intentarlo.');
        alEliminar();
      } else {
        await mostrarError('No pudimos eliminarlo', conTexto(falla)?.message || 'Inténtalo de nuevo.');
      }
    } finally {
      ocupado.current = false;
      if (montado.current) setEnviando(false);
    }
    if (eliminado) {
      avisoExito(`«${nombre}» quedó eliminado`);
      alEliminar();
    }
  }

  return (
    <div className={estilos.accionesFila}>
      <Boton como={Link} to={`${baseDe(tipo.clave)}/${id}`} variante="secundario" tamano="compacto" iconoInicio={Pencil}
        aria-label={`Editar «${nombre}»`}>
        Editar
      </Boton>
      {sePuedeEliminar && (
        // Fase 20 (Personal): rojo, como toda acción de eliminar; la confirmación previa evita errores.
        <Boton variante="peligro" tamano="compacto" iconoInicio={Trash2} cargando={enviando} textoCargando="Eliminando…"
          onClick={eliminar} aria-label={enviando ? `Eliminando «${nombre}»` : `Eliminar «${nombre}»`}>
          Eliminar
        </Boton>
      )}
    </div>
  );
}

/**
 * Interruptor «visible» de una fila de la vitrina. Con logo y sin autorización queda bloqueado y lo explica
 * (aria-disabled, sigue enfocable para leer el motivo); la API respondería 409 logo_sin_autorizacion.
 */
function InterruptorVisible({ publicacion, alCambiar }) {
  const { anunciar } = useAvisos();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);
  const idMotivo = useId();
  const visible = Boolean(publicacion.visible);
  const bloqueado = !visible && !puedeSerVisible(publicacion);

  async function alternar() {
    if (bloqueado || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const version = publicacion.rowVersion ?? (await vitrina.obtener(publicacion.idCatalogo))?.rowVersion;
      await vitrina.cambiarVisible(publicacion.idCatalogo, !visible, version);
      anunciar({ tono: 'exito', titulo: visible ? `«${publicacion.titulo}» quedó oculta` : `«${publicacion.titulo}» ya se ve en la vitrina` });
      alCambiar();
    } catch (falla) {
      setError(falla?.codigo === 'version_obsoleta' ? 'Otra persona la cambió. Recargamos el listado.' : textoConflicto(falla));
      if (falla?.estado === 409) alCambiar();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <span className={estilos.celdaInterruptor}>
      {/* El nombre empieza con el texto visible («Mostrar», WCAG 2.5.3); el estado lo dicen aria-checked y el texto de al lado. */}
      <span className={estilos.filaInterruptor}>
        <button type="button" role="switch" aria-checked={visible} aria-label={`Mostrar «${publicacion.titulo}» en la vitrina`}
          aria-disabled={bloqueado || enviando ? 'true' : undefined} aria-describedby={bloqueado ? idMotivo : undefined}
          onClick={alternar} className={estilos.interruptor}>
          <span className={estilos.riel} aria-hidden="true"><span className={estilos.perilla} /></span>
          <span className={estilos.textoInterruptor}>Mostrar</span>
        </button>
        <span className={estilos.estadoInterruptor} aria-hidden="true">{visible ? 'Visible' : 'Oculta'}</span>
      </span>
      {bloqueado && <span id={idMotivo} className={estilos.motivoFila}>{MENSAJE_LOGO}</span>}
      {error && <span role="alert" className={estilos.errorFila}>{error}</span>}
    </span>
  );
}
