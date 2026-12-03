// Fase 16C-3 (D33): Worker de Cloudflare que despierta a la API de Render (plan gratuito, se duerme tras 15 minutos sin visitas).
// Reemplaza a cron-job.org: Render le respondía una página grande y no despertaba (evidencia 16c3, sección 9); desde la red de
// Cloudflare, en cambio, sí despierta (sección 8). Lo dispara el «cron trigger» de wrangler.toml cada 10 minutos.
//
// Los cron triggers van en UTC y Chile cambia de horario en abril y septiembre: la pausa de 02:00 a 04:59 se decide aquí con la hora de
// America/Santiago, así no hay que tocar el cron dos veces al año. En esa pausa Render se duerme y ahorra horas gratuitas (750 al mes).
//
// No usa variables ni secretos: la dirección es pública. No es parte del sitio: Cloudflare Pages no lee esta carpeta.
const SALUD = 'https://synctime-api.onrender.com/salud'
const ZONA = 'America/Santiago'
const HORAS_DE_PAUSA = [2, 3, 4]
// Render dormido tarda unos 36 s en responder; esperar a la respuesta no gasta tiempo de CPU del plan gratuito.
const ESPERA_MAXIMA_MS = 90_000

const reloj = new Intl.DateTimeFormat('en-US', { timeZone: ZONA, hour: 'numeric', hourCycle: 'h23' })

export default {
  async scheduled(evento) {
    const hora = Number(reloj.format(new Date(evento.scheduledTime)))
    if (HORAS_DE_PAUSA.includes(hora)) return

    const inicio = Date.now()
    const respuesta = await fetch(SALUD, {
      method: 'GET',
      headers: { 'User-Agent': 'synctime-despertar/1.0', Accept: 'application/json' },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
    })
    const ms = Date.now() - inicio
    // La respuesta no se lee ni se guarda: solo importan el código y el tiempo.
    await respuesta.body?.cancel()
    // Un error lanzado deja la ejecución como fallida en «Cron events» y en los registros del Worker.
    if (respuesta.status !== 200) throw new Error(`/salud respondió ${respuesta.status} en ${ms} ms`)
    console.log(`/salud respondió 200 en ${ms} ms`)
  },
}
