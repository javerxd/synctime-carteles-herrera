// Pruebas del informe de la prueba de carga (fase 15A). Se ejecutan con: node --test "scripts/carga/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactarInforme, redactarInformeRemoto } from './informe.mjs';

const muestra = (ms, extra = {}) => ({ ruta: 'GET /api/v1/x', estado: 200, ms, esperado: true, perfil: 'visitante', ...extra });

const base = (muestras, extra = {}) => ({
  fecha: '2026-11-21', configuracion: { usuarios: 20, duracionS: 60, calentamientoS: 10, pensarMs: [1000, 3000], limites: 'reales', visitantes: 6, clientes: 6, personal: 8 },
  volumen: { clientes: 2000, solicitudes: 6000, auditoria: 40000, publicaciones: 60 },
  equipo: { sistema: 'Windows_NT 10', procesador: 'CPU de prueba', nucleos: 8, ramTotalMb: 8000, ramLibreMb: 1500 },
  muestras, recursos: null, consultasLentas: [], ...extra,
});

test('el informe dice CUMPLE cuando el 95 % responde en 2 s o menos', () => {
  const texto = redactarInforme(base(Array.from({ length: 100 }, () => muestra(120))));
  assert.match(texto, /\*\*CUMPLE\*\*/);
  assert.doesNotMatch(texto, /NO CUMPLE/);
});

test('el informe dice NO CUMPLE y nombra la ruta que fallo', () => {
  const muestras = [...Array.from({ length: 80 }, () => muestra(100)), ...Array.from({ length: 20 }, () => muestra(4000, { ruta: 'GET /api/v1/lenta' }))];
  const texto = redactarInforme(base(muestras));
  assert.match(texto, /NO CUMPLE/);
  assert.match(texto, /GET \/api\/v1\/lenta/);
});

test('el informe cuenta los 429 y los 500 aparte', () => {
  const muestras = [muestra(5), muestra(5, { estado: 429, esperado: false }), muestra(5, { estado: 500, esperado: false })];
  const texto = redactarInforme(base(muestras));
  assert.match(texto, /429/);
  assert.match(texto, /Límite de tasa \(429\): 1/);
  assert.match(texto, /Errores del servidor \(5xx\): 1/);
});

test('el informe no incluye contrasenas ni correos de las cuentas de prueba', () => {
  const texto = redactarInforme(base([muestra(10)]));
  assert.doesNotMatch(texto, /@carga\.test/);
  assert.doesNotMatch(texto, /password|contraseña:/i);
});

// ── Fase 16C-3 (D31): el informe de la prueba contra el sitio publicado ──
const remoto = (muestras, extra = {}) => ({
  fecha: '03-12-2026', destino: 'https://letrerosherrera.pages.dev', inicioUtc: '2026-12-04T01:00:30Z', finUtc: '2026-12-04T01:10:30Z',
  configuracion: { usuarios: 20, duracionS: 600, calentamientoS: 30, pensarMs: [30000, 40000], tasaPrevista: 72 }, muestras, ...extra,
});

test('el informe remoto dice a donde se apunto, la ventana en UTC y que fue solo lectura', () => {
  const texto = redactarInformeRemoto(remoto(Array.from({ length: 100 }, () => muestra(300))));
  assert.match(texto, /\*\*CUMPLE\*\*/);
  assert.match(texto, /https:\/\/letrerosherrera\.pages\.dev/);
  assert.match(texto, /2026-12-04T01:00:30Z/);
  assert.match(texto, /2026-12-04T01:10:30Z/);
  assert.match(texto, /20 visitantes/);
  assert.match(texto, /solo lecturas públicas/i);
  assert.match(texto, /misma IP/);
  // Nada de lo que es propio de la prueba local (base temporal, datos sinteticos, equipo, tipos de usuario).
  assert.doesNotMatch(texto, /base temporal|sintéticos|Por tipo de usuario|SQL Server Express/);
});

test('el informe remoto atribuye los 429 a la IP compartida y no los esconde', () => {
  // Un 429 rapido no es una respuesta buena: con 10 de 100, la meta del 95 % no se cumple.
  const muestras = [...Array.from({ length: 90 }, () => muestra(300)), ...Array.from({ length: 10 }, () => muestra(20, { estado: 429, esperado: false }))];
  const texto = redactarInformeRemoto(remoto(muestras));
  assert.match(texto, /Límite de tasa \(429\): 10/);
  assert.match(texto, /10 respuestas 429/);
  assert.match(texto, /probablemente/);
  assert.match(texto, /72 por minuto/);
  assert.match(texto, /NO CUMPLE/);
});

test('el informe remoto dice si la medicion se corto antes por errores', () => {
  const texto = redactarInformeRemoto(remoto([muestra(20, { estado: 503, esperado: false })], { cortada: 'el 100 % de las últimas 1 respuestas fueron 429, 5xx o sin respuesta' }));
  assert.match(texto, /se cortó antes/);
  assert.match(texto, /5xx/);
  // La ventana dice lo que de verdad duro (01:00:30 a 01:02:00), no los 600 s previstos.
  const corta = redactarInformeRemoto(remoto([muestra(20)], { finUtc: '2026-12-04T01:02:00Z', cortada: 'motivo de prueba' }));
  assert.match(corta, /\(90 s; estaban previstos 600 s/);
});

test('el informe remoto con una ruta lenta la nombra, igual que el local', () => {
  const muestras = [...Array.from({ length: 80 }, () => muestra(300)), ...Array.from({ length: 20 }, () => muestra(4000, { ruta: 'GET /api/v1/catalogo (vitrina completa)' }))];
  const texto = redactarInformeRemoto(remoto(muestras));
  assert.match(texto, /Rutas con p95 sobre 2 s:\*\* `GET \/api\/v1\/catalogo \(vitrina completa\)`/);
});
