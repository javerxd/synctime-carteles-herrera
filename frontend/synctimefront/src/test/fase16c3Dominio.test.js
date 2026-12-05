import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Fase 16C-3, Parada 8 (dominio letrerosherrera.cl). Lighthouse marcó «robots.txt no es válido»: sin el archivo, Cloudflare Pages
// devolvía la portada (index.html) en /robots.txt. Aquí se fija lo que publican robots.txt, sitemap.xml y la regla que saca
// el subdominio de Pages de los buscadores (el mismo sitio en dos direcciones sería contenido duplicado).
const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ_FRONT = join(AQUI, '..', '..')
const leer = (relativo) => readFileSync(join(RAIZ_FRONT, relativo), 'utf8')

const DOMINIO = 'https://letrerosherrera.cl'
// Las páginas que sirven a quien busca un letrero. El ingreso, el registro y los enlaces de los correos no van al índice.
const PUBLICAS = ['/', '/consultas', '/privacidad', '/terminos']

const robots = leer('public/robots.txt')
const sitemap = leer('public/sitemap.xml')
const direcciones = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1])

describe('robots.txt', () => {
  it('es texto plano de reglas, no la portada', () => {
    expect(robots).not.toMatch(/<html|<!doctype/i)
    expect(robots).toMatch(/^User-agent: \*$/m)
  })

  it('anuncia el sitemap con el dominio propio', () => {
    expect(robots).toMatch(new RegExp(`^Sitemap: ${DOMINIO}/sitemap\\.xml$`, 'm'))
  })

  it('pide no rastrear el panel, la cuenta del cliente, la API ni los enlaces de los correos', () => {
    for (const ruta of ['/panel', '/cuenta', '/api/', '/personal', '/avisos/', '/baja']) {
      expect(robots).toMatch(new RegExp(`^Disallow: ${ruta.replace(/\//g, '\\/')}$`, 'm'))
    }
  })

  it('no bloquea las páginas públicas', () => {
    expect(robots).not.toMatch(/^Disallow: \/$/m)
    for (const ruta of PUBLICAS.filter((r) => r !== '/')) expect(robots).not.toMatch(new RegExp(`^Disallow: ${ruta}`, 'm'))
  })
})

describe('sitemap.xml', () => {
  it('es un urlset válido del protocolo sitemaps.org', () => {
    expect(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    expect(sitemap.trim().endsWith('</urlset>')).toBe(true)
  })

  it('lista exactamente las páginas públicas, todas en el dominio propio con https', () => {
    expect(direcciones.map((d) => new URL(d).origin)).toEqual(PUBLICAS.map(() => DOMINIO))
    expect(direcciones.map((d) => new URL(d).pathname)).toEqual(PUBLICAS)
    expect(sitemap).not.toMatch(/pages\.dev/)
  })

  it('cada página del sitemap es una ruta pública que existe en la aplicación', () => {
    const app = leer('src/App.jsx')
    const publica = app.slice(app.indexOf('<Route element={<EstructuraPublica />}>'), app.indexOf('<Route path="cuenta" element='))
    for (const ruta of PUBLICAS.filter((r) => r !== '/')) expect(publica).toContain(`<Route path="${ruta.slice(1)}"`)
    expect(publica).toContain('<Route index element=')
  })
})

describe('_headers: un solo sitio en los buscadores', () => {
  const headers = leer('public/_headers')

  it('el subdominio de Pages y sus vistas previas se sirven con noindex', () => {
    expect(headers).toMatch(/^https:\/\/letrerosherrera\.pages\.dev\/\*\r?\n\s+X-Robots-Tag: noindex$/m)
    expect(headers).toMatch(/^https:\/\/\*\.letrerosherrera\.pages\.dev\/\*\r?\n\s+X-Robots-Tag: noindex$/m)
  })

  it('el dominio propio no lleva noindex', () => {
    const reglaGeneral = headers.slice(headers.indexOf('\n/*'), headers.indexOf('/assets/*'))
    // Si _headers se reordena, el recorte no puede quedar vacío y pasar sin probar nada.
    expect(reglaGeneral).toContain('Content-Security-Policy')
    expect(reglaGeneral).not.toMatch(/X-Robots-Tag/i)
    expect(headers).not.toMatch(/^https:\/\/letrerosherrera\.cl/m)
  })
})
