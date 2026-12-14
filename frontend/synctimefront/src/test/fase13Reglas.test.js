import { describe, expect, it } from 'vitest';
import {
  anuncioExportacion, EXPORTACION_INICIAL, estaOcupada, FORMATOS, nombreDelReporte, parametrosReporte, reducirExportacion,
} from '../paginas/reportes/reglasReportes';

// Fase 13B (RFU26, RNFP18, E20): reglas puras de la exportación de reportes. Sin red ni DOM. Fase 20 (Fase 11): ya no hay un
// apartado de reportes ni reportes aparte: solo se exporta el dashboard, en Excel y PDF.

describe('lo que viaja a la API: solo el período del dashboard (nada se ignora en silencio)', () => {
  it('el dashboard lleva su período y nada más', () => {
    expect(parametrosReporte('dashboard', { periodo: 'mes', anio: '2026', mes: '11', semana: '2026-11-30', estadoPago: 'por_cobrar', pagina: 1 }))
      .toEqual({ periodo: 'mes', anio: '2026', mes: '11', semana: '2026-11-30' });
  });

  it('los vacíos no viajan', () => {
    expect(parametrosReporte('dashboard', { periodo: 'anio', anio: '2025', mes: '', semana: undefined })).toEqual({ periodo: 'anio', anio: '2025' });
  });

  it('un reporte que ya no existe no manda nada', () => {
    expect(parametrosReporte('operativo', { periodo: 'mes', anio: '2026' })).toEqual({});
  });
});

describe('los formatos y los nombres', () => {
  it('solo Excel y PDF, con el nombre que ve la persona', () => {
    expect(FORMATOS.map((f) => [f.id, f.etiqueta])).toEqual([['xlsx', 'Excel'], ['pdf', 'PDF']]);
  });

  it('el único reporte es el dashboard', () => {
    expect(nombreDelReporte('dashboard')).toBe('Dashboard');
    expect(nombreDelReporte('desconocido')).toBe('Dashboard');
  });
});

describe('máquina de estados de una descarga (RNFP18)', () => {
  const pedir = (formato = 'xlsx') => reducirExportacion(EXPORTACION_INICIAL, { tipo: 'pedir', formato });

  it('parte inactiva, sin nada que anunciar', () => {
    expect(EXPORTACION_INICIAL.fase).toBe('inactiva');
    expect(estaOcupada(EXPORTACION_INICIAL)).toBe(false);
    expect(anuncioExportacion(EXPORTACION_INICIAL)).toBe('');
  });

  it('pedir → preparando: ocupada, y lo anuncia', () => {
    const pidiendo = pedir('pdf');
    expect(pidiendo).toMatchObject({ fase: 'pidiendo', formato: 'pdf' });
    expect(estaOcupada(pidiendo)).toBe(true);
    const preparando = reducirExportacion(pidiendo, { tipo: 'aceptada', id: 'abc' });
    expect(preparando).toMatchObject({ fase: 'preparando', formato: 'pdf', id: 'abc' });
    expect(estaOcupada(preparando)).toBe(true);
    expect(anuncioExportacion(preparando)).toBe('Preparando tu archivo');
  });

  it('preparando → lista: ya no está ocupada, y lo anuncia con el nombre del archivo', () => {
    const lista = reducirExportacion(reducirExportacion(pedir(), { tipo: 'aceptada', id: 'abc' }), { tipo: 'lista', nombreArchivo: 'dashboard-2026-11-20.xlsx' });
    expect(lista).toMatchObject({ fase: 'lista', id: 'abc', nombreArchivo: 'dashboard-2026-11-20.xlsx' });
    expect(estaOcupada(lista)).toBe(false);
    expect(anuncioExportacion(lista)).toBe('Tu archivo está listo');
  });

  it('un fallo guarda su motivo y si se puede reintentar; ya no está ocupada', () => {
    const fallida = reducirExportacion(pedir(), { tipo: 'fallida', mensaje: 'El archivo no se pudo preparar.', reintentable: true });
    expect(fallida).toMatchObject({ fase: 'fallida', formato: 'xlsx', mensaje: 'El archivo no se pudo preparar.', reintentable: true });
    expect(estaOcupada(fallida)).toBe(false);
    expect(anuncioExportacion(fallida)).toBe('');
  });

  it('se puede pedir otro formato después de un fallo o de uno listo (reintento)', () => {
    const fallida = reducirExportacion(pedir('csv'), { tipo: 'fallida', mensaje: 'x', reintentable: true });
    expect(reducirExportacion(fallida, { tipo: 'pedir', formato: 'csv' })).toMatchObject({ fase: 'pidiendo', formato: 'csv' });
  });

  it('mientras hay una ocupada, pedir otra no cambia nada (un trabajo por persona)', () => {
    const ocupada = pedir('xlsx');
    expect(reducirExportacion(ocupada, { tipo: 'pedir', formato: 'pdf' })).toBe(ocupada);
  });

  it('«cerrar» descarta el aviso, salvo que siga ocupada', () => {
    const lista = reducirExportacion(reducirExportacion(pedir(), { tipo: 'aceptada', id: 'a' }), { tipo: 'lista', nombreArchivo: 'x.xlsx' });
    expect(reducirExportacion(lista, { tipo: 'cerrar' })).toEqual(EXPORTACION_INICIAL);
    const ocupada = pedir();
    expect(reducirExportacion(ocupada, { tipo: 'cerrar' })).toBe(ocupada);
  });
});
