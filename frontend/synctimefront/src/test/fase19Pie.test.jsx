import { render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { PieDesarrollo } from '../estructuras/PieDesarrollo';

describe('fase 19 G: logo institucional y equipo en el pie', () => {
  it('muestra el logo, «Desarrollado por:» y los LinkedIn del equipo en pestaña nueva', () => {
    render(<PieDesarrollo />);
    expect(screen.getByRole('img', { name: /Instituto Profesional Virginio Gómez/ })).toHaveAttribute('src', '/imagenes/virginio-gomez.webp');
    expect(screen.getByText('Desarrollado por:')).toHaveClass(/footer-fine|fino/);
    const equipo = screen.getByRole('list', { name: 'Equipo de desarrollo' });
    const enlaces = within(equipo).getAllByRole('link');
    expect(enlaces.map((a) => a.getAttribute('aria-label'))).toEqual([
      'LinkedIn de Javier Morales (se abre en una pestaña nueva)',
      'LinkedIn de Luis García (se abre en una pestaña nueva)',
      'LinkedIn de Benjamín León (se abre en una pestaña nueva)',
    ]);
    expect(enlaces[0]).toHaveAttribute('href', 'https://www.linkedin.com/in/javier-morales-387038254/');
    expect(enlaces[1]).toHaveAttribute('href', 'https://www.linkedin.com/in/luis-felipe-garc%C3%ADa-torres-2404a9455/');
    expect(enlaces[2]).toHaveAttribute('href', 'https://www.linkedin.com/in/benjam%C3%ADn-le%C3%B3n-rivera-5bb85434a/');
    for (const a of enlaces) {
      expect(a).toHaveAttribute('target', '_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
    }
  });

  it('el pie público lo incluye en «Contacto directo»', () => {
    expect(readFileSync('src/estructuras/PiePublico.jsx', 'utf8')).toMatch(/<PieDesarrollo \/>/);
  });
});
