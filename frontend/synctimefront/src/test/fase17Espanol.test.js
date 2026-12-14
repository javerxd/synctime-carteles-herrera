import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Fase 17 (RNFO07): todas las pantallas y mensajes en español. Recorre el código de las pantallas (sin las pruebas) y busca, en el
// texto visible de JSX y en los atributos que se leen o se anuncian (aria-label, placeholder, title, alt, label), palabras de
// interfaz en inglés. Una pantalla nueva con «Loading…» o un botón «Cancel» hace fallar esta prueba.
const INGLES = /\b(Loading|Submit|Cancel|Save|Delete|Edit|Close|Search|Next|Previous|Back|Error|Success|Required|Invalid|Please|Login|Logout|Sign in|Sign up|Password|Email address|Username|Not found|Something went wrong|Try again|Confirm|Settings|Profile|Home|Dashboard|Welcome|Click here|Read more|Show more|Yes|No results|Upload|Download|Retry|Continue|Menu|Open|Send|Name|Phone|Address|Date|Status|Pending|Approved|Rejected)\b/;

// Fase 20: «Dashboard» es el nombre que la revisión de la profesora Morelia da a la primera vista de la gestión (Fase 4 del
// prompt maestro); se acepta solo como título exacto de esa vista. En cualquier otro texto sigue siendo inglés.
const PERMITIDOS = new Set(['Dashboard']);

function archivosDePantallas(carpeta) {
  const archivos = [];
  for (const nombre of readdirSync(carpeta)) {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) {
      if (nombre !== 'test') archivos.push(...archivosDePantallas(ruta));
    } else if (/\.jsx?$/.test(nombre) && !/\.test\./.test(nombre)) {
      archivos.push(ruta);
    }
  }
  return archivos;
}

function textosVisibles(codigo) {
  const textos = [];
  for (const m of codigo.matchAll(/>([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g)) textos.push(m[1].trim());
  for (const m of codigo.matchAll(/\b(?:aria-label|placeholder|title|alt|label)=["']([^"']+)["']/g)) textos.push(m[1].trim());
  return textos;
}

describe('RNFO07: la interfaz está en español', () => {
  it('reconoce un texto en inglés en una pantalla de juguete', () => {
    const juguete = '<button aria-label="Close dialog">x</button><p>Loading…</p><span>Guardar</span>';
    expect(textosVisibles(juguete).filter((t) => INGLES.test(t))).toEqual(['Loading…', 'Close dialog']);
  });

  it('ninguna pantalla muestra palabras de interfaz en inglés', () => {
    const archivos = archivosDePantallas(join(process.cwd(), 'src'));
    expect(archivos.length).toBeGreaterThan(100);
    const hallazgos = archivos.flatMap((archivo) =>
      textosVisibles(readFileSync(archivo, 'utf8'))
        .filter((texto) => INGLES.test(texto) && !PERMITIDOS.has(texto))
        .map((texto) => `${archivo}: ${texto}`));
    expect(hallazgos).toEqual([]);
  });
});
