import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cspDeProduccion } from '../../vite.config.js'

// Fase 16A (RNFP25, RNFE03) y 16C-2b: lo que sirve el sitio en la nube (Cloudflare Pages, public/_headers) y en compose (nginx) debe ser lo mismo que ya probó el
// build de producción. La política de contenido NO se escribe dos veces a mano: se compara con la que el build deja en index.html.
// Un cambio en una de las tres sin las otras rompe esta prueba, en vez de romper el sitio en el navegador de un cliente.
const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ_FRONT = join(AQUI, '..', '..')
const leer = (relativo) => readFileSync(join(RAIZ_FRONT, relativo), 'utf8')

const cabecerasNginx = leer('nginx/cabeceras-seguridad.conf')
const plantillaNginx = leer('nginx/default.conf.template')

// La política que el build de producción deja en <meta http-equiv="Content-Security-Policy"> (sin API en otro origen: /api es del mismo sitio).
function cspDelBuild() {
  const html = cspDeProduccion('').transformIndexHtml(leer('index.html'))
  const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)
  if (!meta) throw new Error('index.html no tiene la política de contenido')
  return meta[1]
}

// El formato de _headers de Cloudflare Pages: una línea sin sangría es la ruta; las sangradas, «Nombre: valor».
function reglasDeCloudflare(texto) {
  const reglas = new Map()
  let actual = null
  for (const linea of texto.split(/\r?\n/)) {
    if (!linea.trim() || linea.trim().startsWith('#')) continue
    if (!/^\s/.test(linea)) {
      actual = linea.trim()
      reglas.set(actual, new Map())
    } else {
      const separador = linea.indexOf(':')
      reglas.get(actual).set(linea.slice(0, separador).trim().toLowerCase(), linea.slice(separador + 1).trim())
    }
  }
  return reglas
}

const cloudflare = reglasDeCloudflare(leer('public/_headers'))
const cabeceraDeCloudflare = (clave, ruta = '/*') => cloudflare.get(ruta)?.get(clave.toLowerCase())

describe('política de contenido de producción', () => {
  it('el build de producción solo admite el propio sitio y los orígenes de Google, sin localhost', () => {
    const csp = cspDelBuild()
    expect(csp).toContain("connect-src 'self' https://accounts.google.com/gsi/")
    expect(csp).not.toMatch(/localhost/)
    expect(csp).not.toMatch(/ws:/)
  })

  it('_headers lleva la misma política del build, más frame-ancestors (que solo vale como cabecera)', () => {
    expect(cabeceraDeCloudflare('Content-Security-Policy')).toBe(`${cspDelBuild()}; frame-ancestors 'none'`)
  })

  it('nginx (compose) lleva la misma política que _headers', () => {
    const csp = cabecerasNginx.match(/add_header Content-Security-Policy "([^"]*)"/)?.[1]
    expect(csp).toBe(cabeceraDeCloudflare('Content-Security-Policy'))
  })
})

describe('cabeceras que no deben estar', () => {
  it('ni Cloudflare ni nginx envían Cross-Origin-Opener-Policy (bloquearía la ventana de «Continuar con Google»)', () => {
    expect([...cloudflare.values()].flatMap((r) => [...r.keys()])).not.toContain('cross-origin-opener-policy')
    expect(cabecerasNginx + plantillaNginx).not.toMatch(/add_header\s+Cross-Origin-Opener-Policy/i)
  })
})

describe('permisos del navegador y herencia de cabeceras', () => {
  it.each(['Content-Security-Policy', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy'])(
    '%s es la misma en Cloudflare y en nginx',
    (nombre) => {
      const nginx = cabecerasNginx.match(new RegExp(`add_header ${nombre} "([^"]*)"`))?.[1]
      expect(nginx).toBeTruthy()
      expect(cabeceraDeCloudflare(nombre)).toBe(nginx)
    },
  )

  it('la cámara queda para el propio sitio (ingreso con rostro) y el sitio en la nube pide solo HTTPS', () => {
    expect(cabeceraDeCloudflare('Permissions-Policy')).toContain('camera=(self)')
    expect(cabeceraDeCloudflare('Strict-Transport-Security')).toBe('max-age=63072000; includeSubDomains')
  })

  it('ninguna línea de _headers pasa del límite de Cloudflare (2.000 caracteres)', () => {
    for (const linea of leer('public/_headers').split('\n')) expect(linea.length).toBeLessThanOrEqual(2000)
  })

  it('la política de contenido no necesita eval ni WebAssembly (el reconocimiento facial usa WebGL o CPU)', () => {
    expect(cabeceraDeCloudflare('Content-Security-Policy')).not.toMatch(/unsafe-eval|wasm-unsafe-eval/)
  })

  it('en nginx, cada location que escribe cabeceras propias vuelve a incluir las de seguridad (add_header no se hereda)', () => {
    const bloques = [...plantillaNginx.matchAll(/location [^{]*{([^}]*)}/g)].map((m) => m[1])
    const conCabeceras = bloques.filter((b) => /add_header/.test(b))
    expect(conCabeceras.length).toBeGreaterThanOrEqual(4)
    for (const b of conCabeceras) expect(b).toContain('include /etc/nginx/snippets/cabeceras-seguridad.conf;')
  })
})

describe('caché (RNFP25)', () => {
  const ANO_INMUTABLE = 'public, max-age=31536000, immutable'

  it('/assets/ (con huella en el nombre) se guarda un año en Cloudflare y en nginx', () => {
    expect(cabeceraDeCloudflare('Cache-Control', '/assets/*')).toBe(ANO_INMUTABLE)
    expect(plantillaNginx).toMatch(/location \^~ \/assets\/ \{[^}]*max-age=31536000, immutable/)
  })

  it('la caché larga se limita a /assets/: ninguna otra regla la usa', () => {
    for (const [ruta, cabeceras] of cloudflare)
      if (ruta !== '/assets/*') expect(cabeceras.get('cache-control') ?? '').not.toMatch(/max-age=31536000|immutable/)
    const sinAssets = plantillaNginx.replace(/location \^~ \/assets\/ \{[^}]*\}/, '')
    expect(sinAssets).not.toMatch(/immutable|max-age=31536000/)
  })

  it('index.html se revisa en cada visita (no-cache) en Cloudflare y en nginx', () => {
    expect(cabeceraDeCloudflare('Cache-Control', '/index.html')).toBe('no-cache')
    expect(cabeceraDeCloudflare('Cache-Control', '/')).toBe('no-cache')
    expect(plantillaNginx).toMatch(/location = \/index\.html \{[^}]*no-cache/)
  })

  it('los archivos que Vite emite en /assets/ llevan huella, así que la caché larga es segura', () => {
    // Si el build dejara de poner un hash en el nombre, un año de caché serviría versiones viejas. Se mira dist/assets cuando existe
    // (la prueba del presupuesto de peso construye la aplicación; sin build previo no hay nada que mirar).
    const carpeta = join(RAIZ_FRONT, 'dist', 'assets')
    if (!existsSync(carpeta)) return
    const archivos = readdirSync(carpeta).filter((f) => /.(js|css)$/.test(f))
    expect(archivos.length).toBeGreaterThan(0)
    for (const f of archivos) expect(f).toMatch(/-[A-Za-z0-9_-]{6,}.(js|css)$/)
  })
})

describe('reenvío de /api y rutas de la aplicación', () => {
  it('/api lo atiende una Pages Function en el mismo origen del sitio (la cookie de sesión viaja sin CORS)', () => {
    // _redirects de Cloudflare no reenvía a otro dominio. El comportamiento de la Function se prueba en fase16c2bProxy.test.js.
    expect(existsSync(join(RAIZ_FRONT, 'functions', 'api', '[[path]].js'))).toBe(true)
    expect(existsSync(join(RAIZ_FRONT, 'public', '_redirects'))).toBe(false)
    expect(existsSync(join(RAIZ_FRONT, 'vercel.json'))).toBe(false)
  })

  it('las rutas de la aplicación vuelven a index.html, pero un archivo de /assets que falta es 404 (no puede ser HTML)', () => {
    // Cloudflare Pages sirve index.html en cualquier ruta SOLO si no hay un 404.html en la raíz; el de /assets/ manda en esa carpeta.
    expect(existsSync(join(RAIZ_FRONT, 'public', '404.html'))).toBe(false)
    expect(existsSync(join(RAIZ_FRONT, 'public', 'assets', '404.html'))).toBe(true)
    expect(plantillaNginx).toContain('try_files $uri /index.html;')
    expect(plantillaNginx).toMatch(/location \^~ \/assets\/ \{\s*try_files \$uri =404;/)
  })

  it('nginx comprime y reenvía /api con la IP del visitante sobrescrita (nadie la elige)', () => {
    expect(plantillaNginx).toContain('gzip on;')
    expect(plantillaNginx).toMatch(/proxy_set_header X-Forwarded-For \$remote_addr;/)
    expect(plantillaNginx).not.toMatch(/\$proxy_add_x_forwarded_for/)
  })
})
