import { api } from './cliente';

// Dashboard de gestión. Fase 20 (revisión de la profesora Morelia, Fase 4): una sola consulta, GET /api/v1/indicadores/tablero
// (solo dueño y administrador), con todos los bloques calculados en el servidor sobre los pedidos del período. Contrato en
// docs/api/openapi.json. Las seis consultas de la fase 12 ya no existen.

export const indicadores = {
  /** El dashboard de un período: { periodo: 'semana' | 'mes' | 'anio', anio?, mes?, semana? } (reglasDashboard.parametrosTablero). */
  tablero(parametros, { senal } = {}) {
    return api.get('/indicadores/tablero', { parametros, senal });
  },

  /** El catálogo de categorías, que fija el color de cada una en el dashboard. Los clientes se buscan en el servidor al escribir (clientesFiltro, RFU27). */
  async catalogos({ senal } = {}) {
    const categorias = await api.get('/categorias', { parametros: { tamano: 100 }, senal });
    const filas = Array.isArray(categorias) ? categorias : categorias?.elementos ?? [];
    return { categorias: filas.map(({ idCategoria, nombre }) => ({ idCategoria, nombre })) };
  },
};
