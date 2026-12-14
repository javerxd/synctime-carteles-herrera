import { useEffect, useRef } from 'react';
import { BotonesExportar } from '../reportes/BotonesExportar';
import { useExportacion } from '../reportes/useExportacion';

/**
 * «Exportar a Excel» y «Exportar a PDF» del dashboard (fase 20, Fase 11: ya no hay reportes aparte). El archivo lleva lo mismo
 * que muestra el dashboard: `pedido` es el mismo período que viaja a GET /indicadores/tablero (reglasDashboard.parametrosTablero).
 */
export function ExportarDashboard({ pedido }) {
  const exportacion = useExportacion({ reporte: 'dashboard', filtros: pedido });

  // Al cambiar el período, el aviso de un archivo anterior (listo o fallido) se cierra: ya no corresponde a lo que se ve. Uno
  // que aún se prepara sigue (cerrar no lo descarta).
  const clave = JSON.stringify(pedido);
  const vista = useRef(clave);
  const { cerrar } = exportacion;
  useEffect(() => {
    if (vista.current === clave) return;
    vista.current = clave;
    cerrar();
  }, [clave, cerrar]);

  return (
    <BotonesExportar estado={exportacion.estado} alPedir={exportacion.pedir} alReintentar={exportacion.reintentar}
      alDescargar={exportacion.descargarDeNuevo} alCerrar={exportacion.cerrar} />
  );
}
