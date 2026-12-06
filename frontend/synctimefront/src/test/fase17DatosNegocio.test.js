// Fase 17 (antes del PR 2): los datos reales del negocio reemplazan a los de prueba. El teléfono del desarrollador
// sale de todo el frontend y los documentos legales identifican al responsable con su razón social y su RUT.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TALLER, enlaceTelefono, enlaceWhatsapp } from '../configuracion/taller';
import { PRIVACIDAD, TERMINOS } from '../paginas/publicas/legales/textos';

const RAIZ = path.resolve(__dirname, '..', '..');

function archivos(carpeta) {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = path.join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) return nombre === 'node_modules' || nombre === 'dist' ? [] : archivos(ruta);
    return /\.(jsx?|css|html|json|md|txt|webmanifest)$/.test(nombre) ? [ruta] : [];
  });
}

const parrafos = (documento, id) => documento.secciones.find((s) => s.id === id).parrafos.join(' ');

describe('datos del negocio', () => {
  it('el teléfono y el WhatsApp son los del taller', () => {
    expect(TALLER.telefono).toBe('+56 9 7272 9370');
    expect(TALLER.whatsapp).toBe('56972729370');
    expect(enlaceTelefono()).toBe('tel:+56972729370');
    expect(enlaceWhatsapp()).toMatch(/^https:\/\/wa\.me\/56972729370\?text=/);
  });

  it('el número del desarrollador no queda en ningún archivo del frontend', () => {
    const conElNumero = ['src', 'public', 'e2e', 'index.html']
      .map((r) => path.join(RAIZ, r))
      .flatMap((r) => (statSync(r).isDirectory() ? archivos(r) : [r]))
      .filter((r) => !r.endsWith('fase17DatosNegocio.test.js'))
      .filter((r) => /3066\D?7967/.test(readFileSync(r, 'utf8')));
    expect(conElNumero).toEqual([]);
  });

  it.each([
    ['la política de privacidad', PRIVACIDAD, 'responsable'],
    ['los términos', TERMINOS, 'quien-presta-el-servicio'],
  ])('%s identifican al responsable con su razón social y su RUT', (_, documento, id) => {
    const texto = parrafos(documento, id);
    expect(texto).toContain('Razón social: LETREROS HERRERA SPA.');
    expect(texto).toContain('RUT: 77.066.218-4');
    expect(texto).not.toContain('Pendiente de completar');
  });

  it('completar la razón social y el RUT no cambia la versión ni pide aceptar de nuevo', () => {
    // Deben coincidir con Negocio/Consentimientos/DocumentosLegales.cs; subirlas exigiría desplegar la API.
    expect(PRIVACIDAD.version).toBe('1.1');
    expect(TERMINOS.version).toBe('1.0');
  });
});
