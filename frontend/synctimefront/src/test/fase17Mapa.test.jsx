import { render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { MapaUbicacion } from '../paginas/publicas/mapa/MapaUbicacion';

// Fase 17: la portada no publica imágenes hechas con teselas descargadas. Fase 20 (Fase 10): el mapa es el oficial de Google
// Maps, en un marco con carga diferida; ya no hay recuadro previo ni Leaflet.
describe('mapa de la portada', () => {
  it('muestra el marco de Google Maps y «Ver la fachada», sin imágenes propias', () => {
    const { container } = render(<MapaUbicacion />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTitle(/en Google Maps$/)).toHaveAttribute('loading', 'lazy');
    expect(screen.getByRole('button', { name: 'Ver la fachada' })).toBeInTheDocument();
  });

  it('el sitio ya no publica la imagen, el script que la generaba ni el mapa de Leaflet', () => {
    expect(existsSync(join(process.cwd(), 'public', 'mapa', 'ubicacion-taller.webp'))).toBe(false);
    expect(existsSync(join(process.cwd(), 'scripts', 'mapa-estatico.py'))).toBe(false);
    expect(existsSync(join(process.cwd(), 'src', 'paginas', 'publicas', 'mapa', 'MapaInteractivo.jsx'))).toBe(false);
  });
});
