// Fase 16C-2b (D2 → Cloudflare Pages, D25): reenvía /api/* a la API en el mismo origen del sitio, para que la cookie de sesión viaje sin
// CORS. Hace falta una Function porque _redirects de Cloudflare no reenvía a otro dominio.
//
// Variables del proyecto de Cloudflare Pages (se cargan en su panel; nunca en el repositorio):
//   API_ORIGEN    origen de la API, solo https y sin ruta: https://<servicio>.onrender.com
//   PROXY_CLAVE   SECRETA, la misma que Proxy__Clave en Render (32 caracteres o más, al azar)
//
// _headers NO se aplica a lo que responde una Function: las cabeceras de seguridad de /api las pone la API.
const CABECERA_IP = 'X-SyncTime-IP-Visitante'
const CABECERA_CLAVE = 'X-SyncTime-Clave-Proxy'
// La misma regla que la API (ProxyDelSitio): 32 caracteres o más, ASCII visible, sin espacios.
const CLAVE_VALIDA = /^[!-~]{32,}$/

// Lo que el navegador no puede decidir: se descarta siempre, y la IP y la clave se vuelven a escribir aquí.
const NO_REENVIAR = [
  CABECERA_IP, CABECERA_CLAVE, 'Host', 'Forwarded', 'X-Forwarded-For', 'X-Forwarded-Host', 'X-Forwarded-Proto', 'X-Real-IP',
]

export async function onRequest({ request, env }) {
  const origen = origenDeLaApi(env.API_ORIGEN)
  const clave = env.PROXY_CLAVE?.trim()
  // Falla a la vista: sin la clave, todos los visitantes compartirían el límite de intentos sin que nadie lo notara.
  if (!origen || !clave || !CLAVE_VALIDA.test(clave)) return sinConfigurar()

  const entrada = new URL(request.url)
  // Se cambian solo la ruta y la consulta del origen configurado: nada de la petición puede elegir otro servidor.
  const destino = new URL(origen)
  destino.pathname = entrada.pathname
  destino.search = entrada.search

  const cabeceras = new Headers(request.headers)
  for (const nombre of NO_REENVIAR) cabeceras.delete(nombre)
  cabeceras.set(CABECERA_CLAVE, clave)
  const ip = request.headers.get('CF-Connecting-IP')
  if (ip) cabeceras.set(CABECERA_IP, ip)

  const conCuerpo = request.method !== 'GET' && request.method !== 'HEAD' && request.body !== null
  try {
    return await fetch(destino.href, {
      method: request.method,
      headers: cabeceras,
      body: conCuerpo ? request.body : undefined,
      ...(conCuerpo ? { duplex: 'half' } : {}),
      redirect: 'manual',
      cache: 'no-store',
    })
  } catch (error) {
    // La causa queda en el registro de Cloudflare (nunca las cabeceras ni la clave): sin ella, un fallo permanente parecería un despertar.
    console.error('No se pudo llamar a la API:', error?.name, error?.message)
    // Sin el formato de error de la API: el sitio lo trata como un servidor que está despertando y repite las lecturas.
    return new Response('La API no responde.', {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  }
}

// Solo un origen https (http únicamente para probar en el propio equipo), sin ruta, consulta ni usuario.
function origenDeLaApi(valor) {
  let url
  try {
    url = new URL(valor?.trim())
  } catch {
    return null
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) return null
  return url.origin
}

// Con «codigo», como los errores de la API: el sitio no lo confunde con un servidor dormido. No repite ningún valor configurado.
function sinConfigurar() {
  const mensaje = 'El sitio no está configurado para hablar con el servidor.'
  return new Response(JSON.stringify({ title: mensaje, status: 503, error: mensaje, codigo: 'proxy_sin_configurar', nivel: 'api' }), {
    status: 503,
    headers: { 'Content-Type': 'application/problem+json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}
