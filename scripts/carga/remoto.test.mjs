// Pruebas del modo --remoto de la prueba de carga (fase 16C-3, D31). Nada sale a la red: un servidor local hace de sitio y anota todo lo
// que le piden. Lo que importa es que contra produccion solo viajen lecturas publicas: ni ingresos, ni envios, ni sesiones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { cargaRemota, despertar, esperar, medirRemoto, usuariosRemotos } from './remoto.mjs';

// La lista cerrada, escrita aqui a mano (no se importa del guion): si el guion agrega una ruta, esta prueba obliga a mirarla.
const PUBLICAS = [
  /^\/api\/v1\/local\/estado$/,
  /^\/api\/v1\/catalogo$/,
  /^\/api\/v1\/catalogo\/\d+$/,
  /^\/api\/v1\/categorias$/,
  /^\/api\/v1\/productos$/,
  /^\/api\/v1\/documentos-legales$/,
];

function sitioFalso({ fallosAlDespertar = 0, estado = 200 } = {}) {
  const pedidos = [];
  let fallos = fallosAlDespertar;
  const servidor = http.createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (t) => { cuerpo += t; });
    req.on('end', () => {
      const ruta = req.url.split('?')[0];
      pedidos.push({ metodo: req.method, ruta, cabeceras: req.headers, cuerpo });
      if (ruta === '/api/v1/local/estado' && fallos > 0) {
        fallos -= 1;
        res.writeHead(503).end();
        return;
      }
      const datos = ruta === '/api/v1/catalogo' ? { elementos: [{ idCatalogo: 7 }, { idCatalogo: 8 }] }
        : ruta === '/api/v1/categorias' ? { elementos: [{ idCategoria: 3 }] }
          : [];
      res.writeHead(ruta === '/api/v1/local/estado' && pedidos.length === 1 ? 200 : estado, { 'Content-Type': 'application/json' }).end(JSON.stringify(datos));
    });
  });
  return new Promise((resolver) => servidor.listen(0, '127.0.0.1', () => {
    const destino = { protocolo: 'http', host: '127.0.0.1', puerto: servidor.address().port, origen: 'http://127.0.0.1' };
    resolver({ destino, pedidos, cerrar: () => new Promise((r) => { servidor.closeAllConnections(); servidor.close(r); }) });
  }));
}

test('contra el sitio solo viajan GET a rutas publicas, sin sesion ni cuerpo, y con su propio User-Agent', async () => {
  const sitio = await sitioFalso();
  try {
    const r = await medirRemoto({ destino: sitio.destino, usuarios: 6, semilla: 15, duracionS: 1.5, calentamientoS: 0, pensarMs: [5, 20], esperaDespertarMs: 5000 });
    assert.ok(sitio.pedidos.length > 20, `hubo pocas peticiones (${sitio.pedidos.length})`);
    assert.ok(r.muestras.length > 0);
    for (const p of sitio.pedidos) {
      assert.equal(p.metodo, 'GET', `${p.metodo} ${p.ruta}`);
      assert.ok(PUBLICAS.some((x) => x.test(p.ruta)), `ruta no publica: ${p.ruta}`);
      assert.equal(p.cabeceras.authorization, undefined);
      assert.equal(p.cabeceras.cookie, undefined);
      assert.equal(p.cuerpo, '');
      assert.equal(p.cabeceras['user-agent'], 'synctime-carga/1.0');
    }
    // Las 5 pantallas del visitante aparecen: portada, vitrina, filtro, detalle y formulario (sin enviarlo).
    const rutas = new Set(sitio.pedidos.map((p) => p.ruta.replace(/\d+$/, '{id}')));
    for (const esperada of ['/api/v1/local/estado', '/api/v1/catalogo', '/api/v1/catalogo/{id}', '/api/v1/categorias', '/api/v1/productos']) {
      assert.ok(rutas.has(esperada), `no se pidio ${esperada}`);
    }
    assert.ok(r.inicioUtc < r.finUtc);
  } finally {
    await sitio.cerrar();
  }
});

test('esperar termina al cancelar, tambien si la senal ya venia cancelada (no queda colgada)', async () => {
  const tope = (ms) => new Promise((resolver) => setTimeout(() => resolver('colgada'), ms).unref());
  const yaCancelada = AbortSignal.abort();
  assert.equal(await Promise.race([esperar(60_000, yaCancelada).then(() => 'termino'), tope(500)]), 'termino');
  const control = new AbortController();
  const espera = esperar(60_000, control.signal).then(() => 'termino');
  control.abort();
  assert.equal(await Promise.race([espera, tope(500)]), 'termino');
});

test('los usuarios remotos son todos visitantes, sin cuenta ni direccion de origen propia', () => {
  const usuarios = usuariosRemotos({ usuarios: 20, semilla: 15, protocolo: 'https' });
  assert.equal(usuarios.length, 20);
  for (const u of usuarios) {
    assert.equal(u.perfil, 'visitante');
    assert.equal(u.ip, undefined);
    assert.equal(u.correo, undefined);
    assert.equal(u.agente.protocol, 'https:');
    u.agente.destroy();
  }
});

test('antes de medir despierta al sitio y esa espera no se cuenta', async () => {
  const sitio = await sitioFalso({ fallosAlDespertar: 2 });
  try {
    const contexto = { ...sitio.destino, muestras: [], midiendo: false };
    await despertar(contexto, { esperaMs: 5000, entreIntentosMs: 10 });
    assert.equal(sitio.pedidos.filter((p) => p.ruta === '/api/v1/local/estado').length, 3);
    assert.equal(contexto.muestras.length, 0);
  } finally {
    await sitio.cerrar();
  }
});

test('si el sitio no despierta a tiempo, la prueba no empieza', async () => {
  const sitio = await sitioFalso({ fallosAlDespertar: 1000 });
  try {
    await assert.rejects(despertar({ ...sitio.destino, muestras: [], midiendo: false }, { esperaMs: 300, entreIntentosMs: 20 }), /no respondió/);
  } finally {
    await sitio.cerrar();
  }
});

test('el modo remoto no carga el entorno local (base temporal, sqlcmd, construir la API)', () => {
  const importaciones = fs.readFileSync(new URL('./remoto.mjs', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => /^\s*import\b|\bimport\(/.test(l));
  assert.ok(importaciones.length > 0);
  for (const l of importaciones) assert.doesNotMatch(l, /entorno\.mjs|child_process/, l);
});

test('si el sitio responde 429 o 5xx sin parar, la medicion se corta antes y lo dice', async () => {
  const sitio = await sitioFalso({ estado: 503 });
  try {
    const inicio = Date.now();
    const r = await medirRemoto({ destino: sitio.destino, usuarios: 4, semilla: 15, duracionS: 20, calentamientoS: 0, pensarMs: [5, 10], esperaDespertarMs: 5000, revisarCadaMs: 100 });
    assert.ok(Date.now() - inicio < 10_000, 'no se corto');
    assert.match(r.cortada, /429, 5xx o sin respuesta/);
  } finally {
    await sitio.cerrar();
  }
});

test('cargaRemota escribe el informe y sale con 0 si cumple; con 1 si el sitio no responde', async () => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'synctime-remoto-'));
  const sitio = await sitioFalso();
  try {
    const base = { visitantes: 3, semilla: 15, duracionS: 1, calentamientoS: 0, pensarMs: [5, 10], json: null, esperaDespertarMs: 2000 };
    const salida = path.join(carpeta, 'informe.md');
    assert.equal(await cargaRemota({ ...base, remoto: sitio.destino, salida }, { registrar: () => {} }), 0);
    assert.match(fs.readFileSync(salida, 'utf8'), /\*\*CUMPLE\*\*/);

    const cerrado = { ...sitio.destino, puerto: 1 };
    const original = console.error;
    console.error = () => {};
    try {
      assert.equal(await cargaRemota({ ...base, remoto: cerrado, salida: path.join(carpeta, 'otro.md'), esperaDespertarMs: 300 }, { registrar: () => {} }), 1);
    } finally {
      console.error = original;
    }
    assert.equal(fs.existsSync(path.join(carpeta, 'otro.md')), false);
  } finally {
    await sitio.cerrar();
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
});

test('carga.mjs decide --remoto antes de crear la carpeta temporal o elegir el nombre de una base', () => {
  const fuente = fs.readFileSync(new URL('./carga.mjs', import.meta.url), 'utf8');
  const rama = fuente.indexOf('if (o.remoto)');
  assert.ok(rama > 0);
  for (const local of ['nombreDeBaseNueva()', 'mkdtempSync(', "process.on(senal"]) {
    assert.ok(fuente.indexOf(local) > rama, `${local} aparece antes de la rama remota`);
  }
});
