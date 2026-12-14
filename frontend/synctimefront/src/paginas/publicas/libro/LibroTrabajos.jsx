import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import ErrorBoundary from '../../../componentes/ErrorBoundary';
import { Aviso, Boton, Esqueleto } from '../../../componentes/ui';
import { usePaginasLibro } from './usePaginasLibro';
import estilos from './LibroTrabajos.module.css';

// El libro (y framer-motion) se descargan aparte, cuando la sección está por verse: no pesan en la carga inicial.
const FolioFlow = lazy(() => import('./FolioFlow'));

/** true cuando el elemento está cerca de la vista (o el navegador no sabe decirlo). */
function useCercaDeLaVista(ref, margen = '400px') {
  const [cerca, setCerca] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (cerca || !ref.current) return undefined;
    const observador = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) setCerca(true);
    }, { rootMargin: margen });
    observador.observe(ref.current);
    return () => observador.disconnect();
  }, [cerca, ref, margen]);
  return cerca;
}

/**
 * Fase 20: «Trabajos realizados»: los trabajos de la vitrina como un libro que se hojea (una página en pantallas
 * angostas, dos en anchas). Reemplaza la búsqueda, el filtro por categoría y las tarjetas de antes. Sin precios.
 */
export function LibroTrabajos() {
  const { paginas, cargando, error, recargar } = usePaginasLibro();
  // Se observa la sección, que siempre está montada: el marco aparece y desaparece con la carga (y con «Reintentar»).
  const refSeccion = useRef(null);
  const cerca = useCercaDeLaVista(refSeccion);
  const reserva = <Esqueleto className={estilos.reserva} alto="100%" />;

  return (
    <section ref={refSeccion} id="trabajos" className={estilos.seccion} aria-labelledby="titulo-trabajos">
      <div className={estilos.contenedor}>
        <header className={estilos.cabecera}>
          <h2 id="titulo-trabajos" className={estilos.titulo}>Trabajos <strong>realizados</strong></h2>
          <p className={estilos.bajada}>
            Algunos letreros que hicimos en el taller. Pasa las páginas con las flechas, arrastrando o con el teclado.
          </p>
        </header>
        {error && !paginas.length && (
          <Aviso tono="aviso" titulo="No pudimos cargar los trabajos"
            accion={<Boton variante="secundario" tamano="compacto" onClick={recargar}>Reintentar</Boton>} />
        )}
        {!cargando && !error && paginas.length === 0 && (
          <p className={estilos.vacio}>Pronto vas a ver aquí los trabajos del taller.</p>
        )}
        {(cargando || paginas.length > 0) && (
          <div className={estilos.marco}>
            {cargando && <p role="status" className="solo-lectores">Cargando los trabajos…</p>}
            {paginas.length > 0 && cerca
              ? (
                // Si el libro no se descarga (sin red, o una versión nueva del sitio) o falla al dibujarse, la portada sigue en pie.
                <ErrorBoundary>
                  <Suspense fallback={reserva}>
                    <FolioFlow paginas={paginas} renderPagina={(p, i, total) => <PaginaTrabajo pagina={p} numero={i + 1} total={total} />}
                      etiqueta="Libro de trabajos realizados" diseno="auto" />
                  </Suspense>
                </ErrorBoundary>
              )
              : reserva}
          </div>
        )}
      </div>
    </section>
  );
}

/** Una página del libro, dibujada a 420 × 560 (el libro la escala). */
export function PaginaTrabajo({ pagina, numero, total }) {
  const rubro = [pagina.categoria, pagina.tipo !== pagina.categoria ? pagina.tipo : null].filter(Boolean).join(' · ');
  return (
    <article className={estilos.pagina} aria-label={`Página ${numero} de ${total}: ${pagina.titulo}`}>
      <div className={estilos.foto}>
        {pagina.imagen
          ? <img src={pagina.imagen.urlGrande || pagina.imagen.urlMiniatura} alt={`Trabajo del taller: ${pagina.titulo}`} loading="lazy"
            decoding="async" draggable={false} />
          : <span className={estilos.sinFoto} aria-hidden="true">Letreros Herrera</span>}
      </div>
      <div className={estilos.textos}>
        {rubro && <p className={estilos.rubro}>{rubro}</p>}
        <h3 className={estilos.tituloPagina}>{pagina.titulo}</h3>
        {pagina.descripcion && <p className={estilos.descripcion}>{pagina.descripcion}</p>}
        {pagina.medidas && <p className={estilos.medidas}>{pagina.medidas}</p>}
      </div>
      <span className={estilos.numero} aria-hidden="true">{numero} / {total}</span>
    </article>
  );
}
