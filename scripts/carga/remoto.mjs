// Prueba de carga contra el sitio PUBLICADO (fase 16C-3, D31): `node scripts/carga/carga.mjs --remoto https://letrerosherrera.cl`.
//
// Es produccion, asi que hace mucho menos que la prueba local: solo visitantes y solo las lecturas publicas de sus cinco pantallas
// (portada, vitrina, filtro, detalle y el formulario de solicitud, que nunca se envia). No crea cuentas ni datos, no construye la API
// ni usa sqlcmd: este modulo no carga entorno.mjs a proposito. Todos los usuarios salen de la misma IP, asi que la pausa entre
// pantallas es de lectura real (30 a 40 s) para quedar bajo el limite general de la API (100 por minuto por IP). Si aun asi llegan
// 429 o 5xx sin parar, la medicion se corta: seguir pidiendo solo cargaria a produccion sin medir nada nuevo.
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { correrUsuario, pedir, planificarUsuarios } from './escenario.mjs';
import { evaluarMeta } from './metricas.mjs';
import { redactarInformeRemoto } from './informe.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..', '..');
const ESTADO = '/api/v1/local/estado';
// El corte: de las ultimas 50 respuestas medidas (al menos 10), una de cada cinco con 429, 5xx o sin respuesta.
const CORTE = { ventana: 50, minimo: 10, fraccion: 0.2 };
const mala = (m) => m.estado === 0 || m.estado === 429 || m.estado >= 500;

export function motivoDeCorte(muestras) {
  const ventana = muestras.slice(-CORTE.ventana);
  if (ventana.length < CORTE.minimo) return null;
  const malas = ventana.filter(mala).length;
  return malas / ventana.length >= CORTE.fraccion
    ? `el ${Math.round((malas / ventana.length) * 100)} % de las últimas ${ventana.length} respuestas fueron 429, 5xx o sin respuesta`
    : null;
}

// Esperas que se pueden cancelar: un temporizador colgado no debe mantener vivo el proceso al terminar.
// Exportada para su prueba. Una señal que ya viene cancelada termina enseguida: el evento 'abort' no se repite y la espera quedaría colgada.
export function esperar(ms, señal) {
  if (señal?.aborted) return Promise.resolve();
  return new Promise((resolver) => {
    const t = setTimeout(resolver, ms);
    señal?.addEventListener('abort', () => { clearTimeout(t); resolver(); }, { once: true });
  });
}

// Solo visitantes y sin direccion de origen propia. Cada uno conserva su conexion (keep-alive), como un navegador.
export function usuariosRemotos({ usuarios, semilla, protocolo }) {
  const Agente = protocolo === 'https' ? https.Agent : http.Agent;
  return planificarUsuarios({ visitantes: usuarios, clientes: 0, personal: 0, semilla }).map((u) => {
    u.agente.destroy();
    const { ip, ...resto } = u;
    return { ...resto, agente: new Agente({ keepAlive: true, maxSockets: 8 }) };
  });
}

// Render gratuito se duerme y tarda unos 36 s en despertar: antes de medir se pide el estado del local hasta que responda 200.
// Estas peticiones no se cuentan (contexto.midiendo sigue en false).
export async function despertar(contexto, { esperaMs = 90_000, entreIntentosMs = 3000 } = {}) {
  const limite = Date.now() + esperaMs;
  const vu = { perfil: 'despertar', agente: new (contexto.protocolo === 'https' ? https.Agent : http.Agent)({ keepAlive: false }) };
  try {
    let ultimo = 0;
    while (Date.now() < limite) {
      const r = await pedir(contexto, vu, { ruta: ESTADO, limiteMs: Math.max(1000, limite - Date.now()) });
      if (r.estado === 200) return;
      ultimo = r.estado;
      await esperar(entreIntentosMs);
    }
    throw new Error(`El sitio no respondió 200 en ${ESTADO} en ${Math.round(esperaMs / 1000)} s (último código: ${ultimo || 'sin respuesta'}).`);
  } finally {
    vu.agente.destroy();
  }
}

// Mide y devuelve las muestras con la ventana en UTC (para cruzarla con las metricas de Render y de Azure).
export async function medirRemoto({ destino, usuarios, semilla, duracionS, calentamientoS, pensarMs, esperaDespertarMs = 90_000, revisarCadaMs = 5000, registrar = () => {} }) {
  const contexto = { ...destino, muestras: [], midiendo: false, detener: false };
  registrar(`Despertando ${destino.origen} (hasta ${Math.round(esperaDespertarMs / 1000)} s)…`);
  await despertar(contexto, { esperaMs: esperaDespertarMs });

  const vus = usuariosRemotos({ usuarios, semilla, protocolo: destino.protocolo });
  registrar(`Lanzando ${vus.length} visitantes (solo lecturas públicas)…`);
  // Cada visitante llega en un momento distinto de la primera pausa, como personas reales: no veinte pantallas en el mismo segundo.
  const trabajos = vus.map((vu) => esperar(vu.rnd() * pensarMs[0])
    .then(() => (contexto.detener ? null : correrUsuario(contexto, vu, { clave: null, pensarMs })))
    .catch((e) => registrar(`Visitante ${vu.id} se detuvo: ${e.message}`)));
  await esperar(calentamientoS * 1000);
  registrar(`Calentamiento listo. Midiendo ${duracionS} s…`);
  contexto.midiendo = true;
  const inicioUtc = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const medicion = new AbortController();
  let cortada = null;
  const vigia = setInterval(() => {
    if (cortada) return;
    cortada = motivoDeCorte(contexto.muestras);
    if (cortada) {
      registrar(`Se corta la medición: ${cortada}.`);
      medicion.abort();
    }
  }, revisarCadaMs);
  await esperar(duracionS * 1000, medicion.signal);
  clearInterval(vigia);
  contexto.midiendo = false;
  const finUtc = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  contexto.detener = true;
  // Cada visitante termina la pantalla en curso; el que esta en su pausa de lectura no se espera mas de lo que dura una pausa.
  const corte = new AbortController();
  await Promise.race([Promise.all(trabajos), esperar(pensarMs[1] + 30_000, corte.signal)]);
  corte.abort();
  for (const vu of vus) vu.agente.destroy();
  return { muestras: contexto.muestras, inicioUtc, finUtc, usuarios: vus.length, cortada };
}

// Lo que corre carga.mjs con --remoto. Devuelve el codigo de salida: 0 cumple, 2 no cumple, 1 no pudo correr.
export async function cargaRemota(o, { registrar }) {
  try {
    const r = await medirRemoto({
      destino: o.remoto, usuarios: o.visitantes, semilla: o.semilla, duracionS: o.duracionS, calentamientoS: o.calentamientoS, pensarMs: o.pensarMs,
      esperaDespertarMs: o.esperaDespertarMs, registrar,
    });
    const meta = evaluarMeta(r.muestras, { umbralMs: 2000, fraccion: 0.95 });
    registrar(`Medidas ${meta.total} respuestas; buenas ${(meta.fraccionBuena * 100).toFixed(1)} % → ${meta.cumple ? 'CUMPLE' : 'NO CUMPLE'}.`);
    const texto = redactarInformeRemoto({
      fecha: new Date().toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' }).replaceAll('/', '-'),
      destino: o.remoto.origen, inicioUtc: r.inicioUtc, finUtc: r.finUtc,
      configuracion: { usuarios: r.usuarios, duracionS: o.duracionS, calentamientoS: o.calentamientoS, pensarMs: o.pensarMs, tasaPrevista: o.tasaPrevista },
      equipo: `${os.type()} ${os.release()}`, muestras: r.muestras, cortada: r.cortada,
    });
    const salida = path.resolve(RAIZ, o.salida);
    fs.mkdirSync(path.dirname(salida), { recursive: true });
    fs.writeFileSync(salida, texto, 'utf8');
    registrar(`Informe escrito en ${path.relative(RAIZ, salida)}. Ventana medida (UTC): ${r.inicioUtc} a ${r.finUtc}.`);
    if (o.json) fs.writeFileSync(path.resolve(RAIZ, o.json), JSON.stringify(r.muestras), 'utf8');
    return meta.cumple && !r.cortada ? 0 : 2;
  } catch (e) {
    console.error(`\nLa prueba de carga remota fallo: ${e.message}`);
    return 1;
  }
}
