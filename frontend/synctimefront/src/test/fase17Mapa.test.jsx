import { render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { MapaUbicacion } from '../paginas/publicas/mapa/MapaUbicacion';

// Fase 17 (RFU30, RNFO17, RNFE09; decisión del usuario en la parada A, 6-12-2026): la política de teselas de
// OpenStreetMap no permite descargarlas por adelantado, así que la portada ya no muestra una imagen hecha con
// ellas. Antes de activar el mapa se ve un recuadro propio con la dirección; nada del mapa viene de terceros.
describe('mapa de la portada sin imagen de teselas descargadas', () => {
  it('antes de llegar a la pantalla muestra la dirección, sin ninguna imagen ni botón para activar el mapa', () => {
    const { container } = render(<MapaUbicacion />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(/Villagrán 810/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mapa interactivo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ver la fachada' })).toBeInTheDocument();
  });

  it('el sitio ya no publica la imagen ni el script que la generaba', () => {
    expect(existsSync(join(process.cwd(), 'public', 'mapa', 'ubicacion-taller.webp'))).toBe(false);
    expect(existsSync(join(process.cwd(), 'scripts', 'mapa-estatico.py'))).toBe(false);
  });
});
