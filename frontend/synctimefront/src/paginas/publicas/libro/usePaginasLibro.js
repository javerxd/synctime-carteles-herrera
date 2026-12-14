import { useMemo } from 'react';
import { publico } from '../../../api/publico';
import { useConsulta } from '../../../utilidades/useConsulta';

/** Medidas de un trabajo en centímetros («120 × 60 cm»), o null si no las tiene. */
export function medidasTrabajo(anchoMm, altoMm) {
  if (!anchoMm || !altoMm) return null;
  const cm = (mm) => (mm / 10).toLocaleString('es-CL', { maximumFractionDigits: 1 });
  return `${cm(anchoMm)} × ${cm(altoMm)} cm`;
}

/** Una página del libro a partir de un trabajo publicado en la vitrina (sin precios: la API pública ya no los manda). */
export function paginaDesdeTrabajo(t) {
  return {
    id: t.idCatalogo,
    titulo: t.titulo,
    descripcion: t.descripcion || '',
    categoria: t.categoria?.nombre ?? null,
    tipo: t.tipoLetrero ?? null,
    medidas: medidasTrabajo(t.anchoMm, t.altoMm),
    imagen: t.imagen?.urlGrande || t.imagen?.urlMiniatura ? t.imagen : null,
  };
}

/**
 * Fase 20: las páginas del libro «Trabajos realizados»: los trabajos visibles de la vitrina (Catálogo y mantenedores →
 * Vitrina: foto, título y descripción). Devuelve { paginas, cargando, error, recargar }.
 */
export function usePaginasLibro() {
  const consulta = useConsulta('libro-trabajos', publico.catalogoCompleto);
  const paginas = useMemo(() => (consulta.datos ?? []).map(paginaDesdeTrabajo), [consulta.datos]);
  return { paginas, cargando: consulta.cargando, error: consulta.error, recargar: consulta.recargar };
}
