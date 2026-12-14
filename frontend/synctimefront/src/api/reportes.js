import { api } from './cliente';

// Exportación del dashboard (fase 13; fase 20, Fase 11: ya no hay reportes aparte): POST /api/v1/reportes/dashboard/exportaciones
// en segundo plano, en Excel o PDF. Contrato en docs/api/openapi.json. Solo la gestión (dueño y administrador) tiene el
// dashboard, y la API exige su rol al pedir el archivo.

export const reportes = {
  /** Pide un archivo: responde 202 con el trabajo ({ id, estado: 'pendiente', … }), sin esperarlo. `filtros` es el período del dashboard. */
  pedirExportacion: (reporte, formato, filtros) => api.post(`/reportes/${reporte}/exportaciones`, { formato, filtros }),

  /** El estado de un trabajo: pendiente, procesando, listo (con nombreArchivo) o fallido (con su motivo en `error`). */
  estado: (id, { senal } = {}) => api.get(`/reportes/exportaciones/${encodeURIComponent(id)}`, { senal }),

  /** El archivo de un trabajo listo, como Blob. 409 si todavía se prepara o falló; 410 si venció (24 horas). */
  descargar: (id, { senal } = {}) => api.archivo(`/reportes/exportaciones/${encodeURIComponent(id)}/archivo`, { senal }),
};
