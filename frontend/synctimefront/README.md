# SyncTime · sitio web

Sitio de SyncTime para el taller Letreros Herrera: portada pública, portal del cliente y panel del personal. React 19, Vite y React Router.

Lo general del proyecto está en el [README de la raíz](../../README.md) y en el [informe técnico](../../docs/informe-tecnico.md).

## Ejecutarlo

Hace falta Node 20 o superior y la API corriendo en `https://localhost:7112` (ver el [README del backend](../../backend/Proyecto-Carteles-herrera-synctime-main/README.md)).

```powershell
npm install
```

```powershell
npm run dev
```

El sitio queda en <http://localhost:3000>. Vite reenvía `/api` a la API en el mismo origen, así viaja la cookie de renovación de la sesión.

Variables (en `.env.local`, que git ignora; la plantilla es `.env.example`):

- `VITE_API_URL`: vacía en desarrollo y en producción, porque la API se sirve en el mismo sitio.
- `VITE_URL_PORTAL`: la dirección que codifica el código QR del panel. Sin ella, la del sitio que se está viendo.
- `VITE_GOOGLE_CLIENT_ID`: el identificador público de Google para «Continuar con Google». Sin él, el botón no aparece.

Ninguna variable `VITE_*` lleva secretos: todas terminan dentro del sitio publicado.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas de Vitest y Testing Library |
| `npm run test:e2e` | Pruebas de Playwright, con axe para la accesibilidad |
| `npm run lint` | oxlint |
| `npm run build` | Compila en `dist/` |
| `npm run preview` | Sirve lo compilado |

## Organización

- `src/paginas/`: las pantallas, por módulo (públicas, cuenta, solicitudes, cotizaciones, pedidos, mantenedores, local, reportes…), con sus reglas en archivos `reglas*.js` sin React.
- `src/api/`: las llamadas a la API, una por módulo.
- `src/sesion/`: la sesión. El token de acceso vive solo en memoria; la cookie `httpOnly` de renovación la maneja la API.
- `src/componentes/`: piezas compartidas de la interfaz.
- `src/configuracion/taller.js`: datos de contacto del taller.
- `src/test/` y `e2e/`: las pruebas.
- `public/_headers`: cabeceras de seguridad de Cloudflare Pages, entre ellas la política de contenido (CSP).
- `functions/`: la función de Cloudflare Pages que reenvía `/api` a la API en Render.
- `despertador/`: el Worker que mantiene despierta la API (ver `docs/despliegue.md`).

## Seguridad y accesibilidad

- Sin `dangerouslySetInnerHTML`: todo dato se muestra como texto.
- Cada pantalla se revisa con axe en Playwright, y una prueba falla si aparece texto de interfaz en inglés (`src/test/fase17Espanol.test.js`).
- El detalle de la seguridad está en `OWASP.md` del backend.
