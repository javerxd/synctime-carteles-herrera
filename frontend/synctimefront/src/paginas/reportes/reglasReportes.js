// Fase 13B (RFU26, RNFP18, E20; fase 20, Fase 11): reglas puras de la exportación. Ya no hay un apartado de reportes ni
// reportes aparte (operativo, gerencial, por cobrar): lo único que se exporta es el dashboard, con lo mismo que muestra y su
// mismo período, en Excel o PDF. También la máquina de estados de una descarga. Sin red ni DOM: el contrato está en
// docs/api/openapi.json.

/** Lo único que se exporta: el dashboard (la API exige gestión). */
export const REPORTES = {
  dashboard: { titulo: 'Dashboard' },
};

export const FORMATOS = [
  { id: 'xlsx', etiqueta: 'Excel' },
  { id: 'pdf', etiqueta: 'PDF' },
];

export const nombreDelReporte = (reporte) => REPORTES[reporte]?.titulo ?? REPORTES.dashboard.titulo;

// ── Filtros ──

// Los del dashboard: su período (reglasDashboard.parametrosTablero ya manda solo lo de cada período). Cualquier otro filtro
// daría 400 en la API, así que nunca viaja.
const POR_REPORTE = {
  dashboard: ['periodo', 'anio', 'mes', 'semana'],
};

/** Los filtros que viajan a un reporte (los vacíos no viajan; lo que ese reporte no admite, tampoco). */
export function parametrosReporte(reporte, filtros) {
  const parametros = {};
  for (const campo of POR_REPORTE[reporte] ?? []) {
    const valor = filtros[campo];
    if (valor !== '' && valor !== undefined && valor !== null) parametros[campo] = valor;
  }
  return parametros;
}

// ── La descarga (RNFP18) ──
// inactiva → pidiendo → preparando → lista | fallida. Mientras hay una ocupada, nada se pide: un trabajo por persona.

export const EXPORTACION_INICIAL = { fase: 'inactiva' };

export const estaOcupada = (estado) => estado.fase === 'pidiendo' || estado.fase === 'preparando';

export function reducirExportacion(estado, accion) {
  switch (accion.tipo) {
    case 'pedir':
      return estaOcupada(estado) ? estado : { fase: 'pidiendo', formato: accion.formato, reporte: accion.reporte };
    case 'aceptada':
      return estado.fase === 'pidiendo' ? { fase: 'preparando', formato: estado.formato, reporte: estado.reporte, id: accion.id } : estado;
    case 'lista':
      return estaOcupada(estado) ? { fase: 'lista', formato: estado.formato, reporte: estado.reporte, id: estado.id, nombreArchivo: accion.nombreArchivo } : estado;
    case 'fallida':
      // También desde «lista»: volver a bajar un archivo que ya venció falla sin que se haya pedido nada nuevo.
      return estaOcupada(estado) || estado.fase === 'lista' ? { fase: 'fallida', formato: estado.formato, reporte: estado.reporte, mensaje: accion.mensaje, reintentable: accion.reintentable !== false } : estado;
    case 'cerrar':
      return estaOcupada(estado) ? estado : EXPORTACION_INICIAL;
    default:
      return estado;
  }
}

/** Lo que anuncia el lector de pantalla (región `status`); un fallo no se anuncia aquí: va en su propio aviso de error. */
export function anuncioExportacion(estado) {
  if (estaOcupada(estado)) return 'Preparando tu archivo';
  if (estado.fase === 'lista') return 'Tu archivo está listo';
  return '';
}
