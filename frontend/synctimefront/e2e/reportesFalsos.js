// Respuestas simuladas de la exportación para Playwright (fase 13B). Fase 20 (Fase 11): lo único que se exporta es el dashboard,
// así que solo queda su trabajo de exportación, con el formato del contrato de docs/api/openapi.json. Las cifras y los archivos
// reales se prueban en el backend (ReportesFase13aTests, DocumentoDelDashboardTests, ArchivosDeReportesTests).

/** Un trabajo de exportación, como lo devuelve la API. */
export const trabajo = (estado, extra = {}) => ({
  id: '3f2b6c1e-0000-4000-8000-000000000001', reporte: 'dashboard', formato: 'xlsx', estado, fechaPedido: '2026-11-20T14:35:00-03:00', fechaTermino: null,
  fechaVencimiento: null, filas: null, tamanoBytes: null, nombreArchivo: null, error: null, vencido: false, ...extra,
});
