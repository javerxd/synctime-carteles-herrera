// Fase 18 (H1): la tarjeta «% de cotizaciones rechazadas». El porcentaje va grande; debajo, SIEMPRE, cuántas se
// respondieron («3 de 8»), porque con pocas cotizaciones el porcentaje engaña; al lado, la variación en puntos. Sin gráfico.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const resumen = vi.fn();
vi.mock('../api/indicadores', () => ({ indicadores: { resumen: (...a) => resumen(...a) } }));

const { MetricasInicio } = await import('../paginas/indicadores/MetricasInicio');
const { TarjetasResumen } = await import('../paginas/indicadores/TarjetasResumen');

const PERIODO = { tipo: 'mes', desde: '2026-12-01', hasta: '2026-12-31', etiqueta: 'diciembre de 2026' };
const COMPARACION = { desde: '2026-11-01', hasta: '2026-11-30', etiqueta: 'noviembre de 2026' };

function datos(rechazo, comparacion = COMPARACION) {
  return {
    periodo: PERIODO,
    comparacion,
    saldo: { alcance: 'vigente', valor: 0, cantidad: 0 },
    tarjetas: [{ clave: 'rechazo', unidad: 'porcentaje', tipoVariacion: 'puntos', ...rechazo }],
  };
}

const TRES_DE_OCHO = { valor: 37.5, anterior: 25.5, variacion: 12, detalle: { rechazadas: 3, respondidas: 8 } };

describe('tarjeta de cotizaciones rechazadas', () => {
  it('en el inicio: el porcentaje, el «3 de 8» del mes y los puntos frente al mes anterior', async () => {
    resumen.mockResolvedValue(datos(TRES_DE_OCHO));
    render(<MemoryRouter><MetricasInicio /></MemoryRouter>);

    const tarjeta = (await screen.findByText('Cotizaciones rechazadas')).closest('li');
    expect(tarjeta).toHaveTextContent('37,5 %');
    expect(tarjeta).toHaveTextContent('3 de 8 cotizaciones respondidas en diciembre de 2026');
    expect(tarjeta).toHaveTextContent('+12 pp');
    expect(tarjeta).toHaveTextContent('noviembre de 2026');
    // Subir el rechazo es malo: no se pinta como favorable.
    expect(tarjeta.querySelector('[class*="desfavorable"]')).not.toBeNull();
    // Sin gráfico.
    expect(tarjeta.querySelector('svg[role="img"], canvas')).toBeNull();
  });

  it('en el dashboard: la misma tarjeta, con el «3 de 8» visible aunque no haya comparación', () => {
    render(<TarjetasResumen datos={datos(TRES_DE_OCHO, null)} alCambiarAlcance={() => {}} />);
    const tarjeta = screen.getByText('Cotizaciones rechazadas').closest('li');
    expect(tarjeta).toHaveTextContent('37,5 %');
    expect(tarjeta).toHaveTextContent('3 de 8 cotizaciones respondidas en diciembre de 2026');
  });

  it('una sola cotización respondida se escribe en singular', () => {
    render(<TarjetasResumen datos={datos({ valor: 100, anterior: null, variacion: null, detalle: { rechazadas: 1, respondidas: 1 } }, null)} alCambiarAlcance={() => {}} />);
    expect(screen.getByText('Cotizaciones rechazadas').closest('li')).toHaveTextContent('1 de 1 cotización respondida en diciembre de 2026');
  });

  it('sin cotizaciones respondidas no inventa un porcentaje', () => {
    render(<TarjetasResumen datos={datos({ valor: null, anterior: null, variacion: null, detalle: { rechazadas: 0, respondidas: 0 } }, null)} alCambiarAlcance={() => {}} />);
    const tarjeta = screen.getByText('Cotizaciones rechazadas').closest('li');
    expect(tarjeta).toHaveTextContent('Ninguna cotización respondida en diciembre de 2026');
    expect(tarjeta).not.toHaveTextContent('%');
  });
});
