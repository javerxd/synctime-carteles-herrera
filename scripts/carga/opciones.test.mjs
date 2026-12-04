// Pruebas de las opciones de linea de comandos de la prueba de carga (fase 15A).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearOpciones } from './opciones.mjs';

test('por omision: 20 usuarios (8 visitantes, 6 clientes y 6 del personal), limites reales y 2 minutos', () => {
  const o = crearOpciones([]);
  assert.equal(o.visitantes + o.clientes + o.personal, 20);
  assert.deepEqual([o.visitantes, o.clientes, o.personal], [8, 6, 6]);
  assert.equal(o.limites, 'reales');
  assert.equal(o.duracionS, 120);
  assert.deepEqual(o.pensarMs, [1000, 3000]);
});

test('la suma de usuarios siempre da lo pedido', () => {
  for (const n of [1, 2, 3, 7, 10, 20, 33, 50]) {
    const o = crearOpciones(['--usuarios', String(n)]);
    assert.equal(o.visitantes + o.clientes + o.personal, n, `para ${n}`);
    assert.ok(o.personal >= 1 || n < 3);
  }
});

test('--pensar acepta «min,max» en milisegundos y rechaza lo ilogico', () => {
  assert.deepEqual(crearOpciones(['--pensar', '100,400']).pensarMs, [100, 400]);
  assert.throws(() => crearOpciones(['--pensar', '500,100']), /pensar/);
  assert.throws(() => crearOpciones(['--pensar', 'rapido']), /pensar/);
});

test('--limites solo admite reales u holgados', () => {
  assert.equal(crearOpciones(['--limites', 'holgados']).limites, 'holgados');
  assert.throws(() => crearOpciones(['--limites', 'ninguno']), /limites/);
});

test('rechaza opciones desconocidas y numeros absurdos', () => {
  assert.throws(() => crearOpciones(['--no-existe']), /no-existe/);
  assert.throws(() => crearOpciones(['--usuarios', '0']), /usuarios/);
  assert.throws(() => crearOpciones(['--usuarios', '500']), /usuarios/);
  assert.throws(() => crearOpciones(['--duracion', '-3']), /duracion/);
});

test('el volumen de datos sinteticos tiene tope: es una base temporal, no un estres de disco', () => {
  assert.throws(() => crearOpciones(['--datos-clientes', '10000000']), /datos-clientes/);
  const o = crearOpciones(['--datos-clientes', '1500', '--datos-solicitudes', '4000']);
  assert.equal(o.volumen.clientes, 1500);
  assert.equal(o.volumen.solicitudes, 4000);
});

test('la salida por omision es docs/evidencias/carga-15a.md', () => {
  assert.equal(crearOpciones([]).salida, 'docs/evidencias/carga-15a.md');
  assert.equal(crearOpciones(['--salida', 'otra/ruta.md']).salida, 'otra/ruta.md');
});

// ── Fase 16C-3 (D31): --remoto mide el sitio publicado con solo lecturas publicas ──
const SITIO = 'https://letrerosherrera.pages.dev';

test('--remoto: 20 visitantes (nadie con cuenta), pausa de lectura real, 10 minutos e informe propio', () => {
  const o = crearOpciones(['--remoto', SITIO]);
  assert.deepEqual(o.remoto, { protocolo: 'https', host: 'letrerosherrera.pages.dev', puerto: 443, origen: SITIO });
  assert.deepEqual([o.visitantes, o.clientes, o.personal], [20, 0, 0]);
  assert.deepEqual(o.pensarMs, [30000, 40000]);
  assert.ok(o.tasaPrevista <= 80, `tasa prevista ${o.tasaPrevista}`);
  assert.equal(o.duracionS, 600);
  assert.equal(o.calentamientoS, 30);
  assert.equal(o.salida, 'docs/evidencias/carga-16c3.md');
});

test('--remoto respeta lo que se pide dentro de sus topes, en cualquier orden', () => {
  const o = crearOpciones(['--usuarios', '10', '--pensar', '15000,20000', '--remoto', `${SITIO}/`, '--duracion', '300', '--salida', 'otra.md']);
  assert.deepEqual([o.visitantes, o.clientes, o.personal], [10, 0, 0]);
  assert.deepEqual(o.pensarMs, [15000, 20000]);
  assert.equal(o.duracionS, 300);
  assert.equal(o.salida, 'otra.md');
  assert.equal(crearOpciones(['--remoto', 'https://ejemplo.test:8443']).remoto.puerto, 8443);
});

test('--remoto solo acepta el origen https de un sitio: sin ruta, consulta, usuario ni ancla', () => {
  for (const malo of ['http://letrerosherrera.pages.dev', `${SITIO}/api`, `${SITIO}/?a=1`, 'https://yo:clave@letrerosherrera.pages.dev', `${SITIO}/#x`, 'letrerosherrera.pages.dev', 'no es una url']) {
    assert.throws(() => crearOpciones(['--remoto', malo]), /--remoto/, malo);
  }
  assert.throws(() => crearOpciones(['--remoto']), /Falta el valor de --remoto/);
});

test('--remoto no estresa produccion: tope de 20 usuarios, pausa minima de 10 s y 15 minutos', () => {
  assert.throws(() => crearOpciones(['--remoto', SITIO, '--usuarios', '21']), /20 usuarios/);
  assert.throws(() => crearOpciones(['--remoto', SITIO, '--usuarios', '2', '--pensar', '5000,8000']), /10 s/);
  assert.throws(() => crearOpciones(['--remoto', SITIO, '--duracion', '901']), /15 minutos/);
});

test('--remoto rechaza una mezcla que pasaria el limite de 100 por minuto de la IP compartida', () => {
  // Cada pantalla de visitante pide unas 2,1 cosas: 20 visitantes con 10 s de pausa serian ~250 por minuto.
  assert.throws(() => crearOpciones(['--remoto', SITIO, '--pensar', '10000,10000']), /por minuto/);
  assert.throws(() => crearOpciones(['--remoto', SITIO, '--pensar', '25000,35000']), /por minuto/);
  const pocos = crearOpciones(['--remoto', SITIO, '--usuarios', '5', '--pensar', '10000,12000']);
  assert.ok(pocos.tasaPrevista <= 80);
});

test('--remoto rechaza lo que solo tiene sentido con la base temporal, venga antes o despues', () => {
  for (const extra of [['--limites', 'reales'], ['--datos-clientes', '10'], ['--datos-solicitudes', '10'], ['--datos-auditoria', '0'], ['--datos-publicaciones', '0'], ['--diagnostico'], ['--conservar']]) {
    assert.throws(() => crearOpciones(['--remoto', SITIO, ...extra]), new RegExp(extra[0]), extra[0]);
    assert.throws(() => crearOpciones([...extra, '--remoto', SITIO]), new RegExp(extra[0]), extra[0]);
  }
});

test('sin --remoto no cambia nada de la prueba local', () => {
  const o = crearOpciones([]);
  assert.equal(o.remoto, null);
  assert.equal(o.salida, 'docs/evidencias/carga-15a.md');
});
