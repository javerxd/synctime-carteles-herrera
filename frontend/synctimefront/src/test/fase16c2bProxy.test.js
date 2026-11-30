// @vitest-environment node
import { afterEach, beforeEach, vi } from 'vitest'
import { onRequest } from '../../functions/api/[[path]].js'

// Fase 16C-2b (D25): la Pages Function que reenvía /api/* a la API. Se prueba con las clases Request y Response de Node (las mismas del
// estándar que usa Cloudflare) y un fetch simulado: nunca sale nada a la red.
const ORIGEN = 'https://synctime-api.onrender.com'
const CLAVE = 'clave-de-prueba-del-proxy-0123456789ab'
const IP = '203.0.113.7'

let fetchSimulado

beforeEach(() => {
  fetchSimulado = vi.fn(async () => new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchSimulado)
})

afterEach(() => vi.unstubAllGlobals())

function pedir(ruta, { metodo = 'GET', cabeceras = {}, cuerpo, env = { API_ORIGEN: ORIGEN, PROXY_CLAVE: CLAVE } } = {}) {
  const request = new Request(`https://synctime.pages.dev${ruta}`, {
    method: metodo,
    headers: { 'CF-Connecting-IP': IP, ...cabeceras },
    body: cuerpo,
    ...(cuerpo === undefined ? {} : { duplex: 'half' }),
  })
  return onRequest({ request, env })
}

function enviado() {
  expect(fetchSimulado).toHaveBeenCalledTimes(1)
  const [destino, opciones] = fetchSimulado.mock.calls[0]
  return { destino: new URL(destino), opciones, cabeceras: new Headers(opciones.headers) }
}

describe('reenvío de /api a la API', () => {
  it('conserva la ruta y la consulta, y apunta al origen de API_ORIGEN', async () => {
    await pedir('/api/v1/catalogo?pagina=2&texto=a%20b')
    expect(enviado().destino.href).toBe(`${ORIGEN}/api/v1/catalogo?pagina=2&texto=a%20b`)
  })

  it('una ruta con // no cambia de servidor', async () => {
    await pedir('/api//otro-servidor.example/x')
    expect(enviado().destino.origin).toBe(ORIGEN)
  })

  it.each(['GET', 'HEAD'])('%s viaja sin cuerpo', async (metodo) => {
    await pedir('/api/v1/local/estado', { metodo })
    expect(enviado().opciones.method).toBe(metodo)
    expect(enviado().opciones.body).toBeUndefined()
  })

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s conserva el método y el cuerpo', async (metodo) => {
    await pedir('/api/v1/x', { metodo, cuerpo: 'hola', cabeceras: { 'Content-Type': 'text/plain' } })
    const { opciones } = enviado()
    expect(opciones.method).toBe(metodo)
    expect(await new Response(opciones.body).text()).toBe('hola')
  })

  it('conserva las cookies y las cabeceras de la sesión', async () => {
    await pedir('/api/v1/auth/renovar', {
      cabeceras: { Cookie: 'synctime_renovacion=abc; synctime_csrf=def', 'X-CSRF-Token': 'def', Authorization: 'Bearer x.y.z', 'If-Match': '"v1"' },
    })
    const { cabeceras } = enviado()
    expect(cabeceras.get('Cookie')).toBe('synctime_renovacion=abc; synctime_csrf=def')
    expect(cabeceras.get('X-CSRF-Token')).toBe('def')
    expect(cabeceras.get('Authorization')).toBe('Bearer x.y.z')
    expect(cabeceras.get('If-Match')).toBe('"v1"')
  })

  it('no sigue redirecciones ni guarda en caché', async () => {
    await pedir('/api/v1/x')
    const { opciones } = enviado()
    expect(opciones.redirect).toBe('manual')
    expect(opciones.cache).toBe('no-store')
  })

  it('devuelve la respuesta de la API tal cual: estado, cuerpo y todas las cookies', async () => {
    const cabeceras = new Headers({ 'Content-Type': 'application/json' })
    cabeceras.append('Set-Cookie', 'a=1; HttpOnly; Secure')
    cabeceras.append('Set-Cookie', 'b=2; Secure')
    fetchSimulado.mockResolvedValueOnce(new Response('{"x":1}', { status: 201, headers: cabeceras }))
    const respuesta = await pedir('/api/v1/x', { metodo: 'POST', cuerpo: '{}' })
    expect(respuesta.status).toBe(201)
    expect(respuesta.headers.getSetCookie()).toEqual(['a=1; HttpOnly; Secure', 'b=2; Secure'])
    expect(await respuesta.json()).toEqual({ x: 1 })
  })
})

describe('IP del visitante y clave del proxy (D25)', () => {
  it('envía la IP que ve Cloudflare y la clave', async () => {
    await pedir('/api/v1/x')
    const { cabeceras } = enviado()
    expect(cabeceras.get('X-SyncTime-IP-Visitante')).toBe(IP)
    expect(cabeceras.get('X-SyncTime-Clave-Proxy')).toBe(CLAVE)
  })

  it('descarta las que mande el navegador, y las cabeceras de reenvío que podría inventar', async () => {
    await pedir('/api/v1/x', {
      cabeceras: {
        'x-synctime-ip-visitante': '198.51.100.1',
        'X-SYNCTIME-CLAVE-PROXY': 'inventada',
        'X-Forwarded-For': '198.51.100.2',
        'X-Forwarded-Host': 'otro.example',
        'X-Forwarded-Proto': 'http',
        'X-Real-IP': '198.51.100.3',
        Forwarded: 'for=198.51.100.4',
      },
    })
    const { cabeceras } = enviado()
    expect(cabeceras.get('X-SyncTime-IP-Visitante')).toBe(IP)
    expect(cabeceras.get('X-SyncTime-Clave-Proxy')).toBe(CLAVE)
    for (const nombre of ['X-Forwarded-For', 'X-Forwarded-Host', 'X-Forwarded-Proto', 'X-Real-IP', 'Forwarded', 'Host'])
      expect(cabeceras.get(nombre), nombre).toBeNull()
  })

  it('sin CF-Connecting-IP no se inventa una IP (y la del navegador tampoco pasa)', async () => {
    const request = new Request('https://synctime.pages.dev/api/v1/x', { headers: { 'X-SyncTime-IP-Visitante': '198.51.100.1' } })
    await onRequest({ request, env: { API_ORIGEN: ORIGEN, PROXY_CLAVE: CLAVE } })
    expect(enviado().cabeceras.get('X-SyncTime-IP-Visitante')).toBeNull()
  })
})

describe('configuración incompleta: falla a la vista', () => {
  it.each([
    ['sin API_ORIGEN', { PROXY_CLAVE: CLAVE }],
    ['con API_ORIGEN sin https', { API_ORIGEN: 'http://synctime-api.onrender.com', PROXY_CLAVE: CLAVE }],
    ['con API_ORIGEN que trae una ruta', { API_ORIGEN: `${ORIGEN}/api`, PROXY_CLAVE: CLAVE }],
    ['con API_ORIGEN que no es una dirección', { API_ORIGEN: 'synctime-api', PROXY_CLAVE: CLAVE }],
    ['sin PROXY_CLAVE', { API_ORIGEN: ORIGEN }],
    ['con PROXY_CLAVE corta', { API_ORIGEN: ORIGEN, PROXY_CLAVE: 'corta' }],
    // La misma regla que la API: un carácter así haría fallar la cabecera y Cloudflare mostraría su propia página de error.
    ['con PROXY_CLAVE que no puede viajar en una cabecera', { API_ORIGEN: ORIGEN, PROXY_CLAVE: 'corta-pero-larga-con-un-signo-€-0123456789' }],
    ['con PROXY_CLAVE con espacios', { API_ORIGEN: ORIGEN, PROXY_CLAVE: 'corta con espacios 0123456789 0123456789' }],
  ])('%s: 503 con el formato de error de la API, sin llamar a nadie y sin repetir valores', async (_, env) => {
    const respuesta = await pedir('/api/v1/x', { env })
    expect(respuesta.status).toBe(503)
    expect(respuesta.headers.get('Content-Type')).toContain('application/problem+json')
    expect(respuesta.headers.get('Cache-Control')).toBe('no-store')
    const cuerpo = await respuesta.text()
    // Con «codigo», el sitio no lo confunde con un servidor dormido y no reintenta en vano.
    expect(JSON.parse(cuerpo).codigo).toBe('proxy_sin_configurar')
    expect(cuerpo).not.toContain('onrender')
    expect(cuerpo).not.toContain('corta')
    expect(fetchSimulado).not.toHaveBeenCalled()
  })

  it('admite http solo para una API en el propio equipo (prueba local)', async () => {
    await pedir('/api/v1/x', { env: { API_ORIGEN: 'http://localhost:7112', PROXY_CLAVE: CLAVE } })
    expect(enviado().destino.origin).toBe('http://localhost:7112')
  })

  it('si la API no responde, 502 SIN el formato de la API: el sitio lo trata como «despertando»', async () => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchSimulado.mockRejectedValueOnce(new TypeError('red'))
    const respuesta = await pedir('/api/v1/x')
    expect(respuesta.status).toBe(502)
    expect(respuesta.headers.get('Content-Type')).not.toContain('json')
    expect(respuesta.headers.get('Cache-Control')).toBe('no-store')
    // La causa queda en el registro de Cloudflare (sin ella, un fallo permanente parecería un servidor que despierta), pero nunca la clave.
    expect(registro).toHaveBeenCalledTimes(1)
    expect(registro.mock.calls[0].join(' ')).toContain('TypeError')
    expect(registro.mock.calls[0].join(' ')).not.toContain(CLAVE)
    registro.mockRestore()
  })
})
