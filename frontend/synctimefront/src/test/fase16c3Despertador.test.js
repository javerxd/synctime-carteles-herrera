// @vitest-environment node
import { afterEach, beforeEach, vi } from 'vitest'
import despertador from '../../despertador/index.js'

// Fase 16C-3 (D33): el Worker de Cloudflare que despierta a Render cada 10 minutos (cron-job.org no lo despertaba). Se prueba su
// handler «scheduled» con un fetch simulado: nunca sale nada a la red. Las horas se dan en UTC; Chile es UTC-3 en verano y UTC-4 en
// invierno, y el Worker decide con la hora de America/Santiago, así que el cambio de horario no mueve la pausa de 2 a 4.
const SALUD = 'https://synctime-api.onrender.com/salud'

let fetchSimulado

beforeEach(() => {
  fetchSimulado = vi.fn(async () => new Response('{"estado":"ok"}', { status: 200 }))
  vi.stubGlobal('fetch', fetchSimulado)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const ejecutar = (utc) => despertador.scheduled({ scheduledTime: Date.parse(utc), cron: '*/10 * * * *' }, {}, { waitUntil() {} })

describe('a quién llama y cómo', () => {
  it('pide GET /salud directo a Render, con su propio User-Agent, sin seguir redirecciones ni guardar en caché', async () => {
    await ejecutar('2026-12-03T13:00:00Z') // 10:00 en Chile
    expect(fetchSimulado).toHaveBeenCalledTimes(1)
    const [destino, opciones] = fetchSimulado.mock.calls[0]
    expect(destino).toBe(SALUD)
    expect(opciones.method ?? 'GET').toBe('GET')
    const cabeceras = new Headers(opciones.headers)
    expect(cabeceras.get('User-Agent')).toBe('synctime-despertar/1.0')
    expect(cabeceras.get('Accept')).toBe('application/json')
    expect(opciones.redirect).toBe('manual')
    expect(opciones.cache).toBe('no-store')
  })

  it('espera hasta 90 s: Render dormido tarda unos 36 s en responder', async () => {
    const tiempo = vi.spyOn(AbortSignal, 'timeout')
    await ejecutar('2026-12-03T13:00:00Z')
    expect(tiempo).toHaveBeenCalledWith(90_000)
    expect(fetchSimulado.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
})

describe('la pausa de 02:00 a 04:59 en Chile', () => {
  it.each([
    ['verano, 02:00', '2026-12-03T05:00:00Z'],
    ['verano, 03:30', '2026-12-03T06:30:00Z'],
    ['verano, 04:50', '2026-12-03T07:50:00Z'],
    ['invierno, 02:00', '2027-07-15T06:00:00Z'],
    ['invierno, 04:50', '2027-07-15T08:50:00Z'],
  ])('no llama en %s', async (_, utc) => {
    await ejecutar(utc)
    expect(fetchSimulado).not.toHaveBeenCalled()
  })

  it.each([
    ['verano, 01:50', '2026-12-03T04:50:00Z'],
    ['verano, 05:00', '2026-12-03T08:00:00Z'],
    ['verano, 23:50', '2026-12-04T02:50:00Z'],
    ['invierno, 01:50', '2027-07-15T05:50:00Z'],
    ['invierno, 05:00', '2027-07-15T09:00:00Z'],
  ])('llama en %s', async (_, utc) => {
    await ejecutar(utc)
    expect(fetchSimulado).toHaveBeenCalledTimes(1)
  })

  it('el cambio de horario de abril no corre la pausa: la misma hora UTC cae a las 02:30 antes del cambio y a la 01:30 después', async () => {
    await ejecutar('2027-04-03T05:30:00Z') // sábado, aún UTC-3: 02:30 en Chile
    expect(fetchSimulado).not.toHaveBeenCalled()
    await ejecutar('2027-04-04T05:30:00Z') // domingo, ya UTC-4: 01:30 en Chile
    expect(fetchSimulado).toHaveBeenCalledTimes(1)
  })

  it('el cambio de septiembre tampoco: el domingo del cambio la pausa empieza a las 02:00 de la nueva hora', async () => {
    await ejecutar('2026-09-06T04:50:00Z') // ya UTC-3: 01:50 en Chile
    expect(fetchSimulado).toHaveBeenCalledTimes(1)
    fetchSimulado.mockClear() // cada ejecución se comprueba sola (la cuenta no se arrastra de una a otra)
    await ejecutar('2026-09-06T05:00:00Z') // 02:00 en Chile
    expect(fetchSimulado).not.toHaveBeenCalled()
  })
})

describe('los fallos quedan a la vista en Cloudflare', () => {
  it.each([503, 502, 404, 302])('una respuesta %i es un error del cron', async (estado) => {
    fetchSimulado.mockResolvedValueOnce(new Response(null, { status: estado }))
    await expect(ejecutar('2026-12-03T13:00:00Z')).rejects.toThrow(String(estado))
  })

  it('si Render no responde a tiempo, el error sube', async () => {
    fetchSimulado.mockRejectedValueOnce(new DOMException('tiempo agotado', 'TimeoutError'))
    await expect(ejecutar('2026-12-03T13:00:00Z')).rejects.toThrow()
  })

  it('con 200 no lanza y deja el tiempo en el registro, sin guardar la respuesta', async () => {
    await expect(ejecutar('2026-12-03T13:00:00Z')).resolves.toBeUndefined()
    expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/200 en \d+ ms/))
  })
})
