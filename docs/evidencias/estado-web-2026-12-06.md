# Estado de la web (fase 17, bloque B, 6-12-2026)

**Qué se revisó.** El sitio publicado (`https://letrerosherrera.cl`) y la aplicación local sobre la base de demostración (`LetreriaLosHerreraDB_Demo`), en modo de solo lectura: no se envió ningún formulario en producción ni se cambió ningún dato.

**Resultado.** Sin hallazgos críticos. Un hallazgo alto, en el equipo de desarrollo y no en el sitio, quedó corregido con su prueba. De los tres medios, uno quedó corregido (el recuadro del mapa), uno a medias (los datos legales: faltan el abono y el saldo) y uno depende del usuario (las categorías de prueba). Los bajos quedan anotados.

## Hallazgos

| # | Severidad | Dónde | Hallazgo | Qué se hace |
|---|---|---|---|---|
| 1 | **Alta** | Equipo de desarrollo | Los user-secrets de la API apuntan `ConnectionStrings:DefaultConnection` a la base real (`LetreriaLosHerreraDB`). Pesan más que `appsettings.Development.json`, así que las configuraciones `api-demo*` de `.claude/launch.json` arrancaban la API **sobre la base real** y, con el `Correo:Modo` de los secretos, podían enviar correos de verdad | **Corregido** (prueba primero): las tres configuraciones pasan la base `_Demo` y `Correo:Modo=Bandeja` por la línea de comandos, que pesa más que los secretos. La regla `lanzador-local` de `scripts/validar-workflows.py` exige las dos cosas en la CI: toma el último valor, porque en .NET gana el último, y solo los argumentos después de `--`. También falla si no queda ninguna configuración de la API (6 pruebas nuevas). Al arrancar, la API registra «Base de datos en uso: LetreriaLosHerreraDB_Demo (demostracion)» |
| 2 | Media | Producción, portada | Hay dos categorías de prueba activas («CATEGORIA 1» y «Categoría 1», con descripciones de relleno) y aparecen como opciones en el filtro de la vitrina | El dueño o el administrador las desactiva en Panel → Catálogo y mantenedores → Categorías. Es un cambio de datos en producción y lo hace el usuario |
| 3 | Media | Producción, `/privacidad` y `/terminos` | Quedaban campos «[Pendiente de completar]»: 2 en la política de privacidad (versión 1.1) y 4 en los términos (versión 1.0) | **Razón social y RUT completados** el 6-12 con los datos que entregó el usuario (prueba `fase17DatosNegocio.test.js`). No cambia la versión: identificar al responsable no cambia cómo se tratan los datos, y la propia política pide aceptar de nuevo solo ante un cambio importante. Quedan 2 en los términos, el monto del abono y la forma de pagar el saldo (D38) |
| 4 | Media | Producción, portada | En 360 y 768 px, los botones «Mapa interactivo» y «Ver la fachada» tapaban la ciudad en el recuadro de la dirección (vino con el recuadro del bloque A) | **Corregido** en la rama (prueba primero): los botones quedan dentro del recuadro, debajo de la dirección, también mientras carga el mapa y si su archivo falla («Reintentar» y «Ver la fachada»), y el marco crece con el recuadro. Pruebas e2e a 360, 768 y 1440 px: el recuadro inicial y el recuadro tras un fallo forzado del mapa |
| 5 | Baja | Producción | Las rutas que no existen responden HTTP 200 con la página «No encontramos esta página» (un «soft 404») y sin `noindex` | Posicionamiento: queda para después del plan (Search Console) |
| 6 | Baja | Panel, «Rostros registrados» | Con la calibración apagada, la página consulta `/api/v1/rostros/calibracion` y la API responde 404 a propósito (decisión 3: ese grupo no existe mientras está apagado). El navegador lo anota como error en la consola. La página funciona bien | Se deja así. Si molesta, la lista de rostros podría informar si la calibración está activa |

### Notas

- **Render** registra «Failed to determine the https port» y `HEAD /` 404, que vienen de sus sondas. Ya ocurría antes y no afecta al sitio.
- En la base de demostración, el correo del dueño ya no es `@letreria.test`: se cambió en una prueba anterior. El barrido lo leyó de la base sin mostrarlo. La contraseña de demostración se leyó de los user-secrets dentro del script, sin imprimirla.
- El teléfono y el WhatsApp del sitio pasan a ser los del taller (antes, el número de prueba del desarrollador). El correo de contacto es el del taller.
- En el SQL Server local quedaban 4 bases `SyncTime_Pruebas_<guid>` de ejecuciones interrumpidas de las pruebas. Se borraron el 6-12 con el visto bueno del usuario. Queda `SyncTime_Pruebas_Script` hasta la captura en SSMS.

## 1. Producción (`letrerosherrera.cl`)

| Qué | Resultado |
|---|---|
| HTTPS | Certificado de Google Trust Services, válido hasta el 4-3-2027. `http://` y `www.` redirigen con 301 al dominio sin `www` |
| Cabeceras del sitio | HSTS de 2 años con `includeSubDomains`, CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (confirmado: el sitio no se deja abrir dentro de un iframe), `Referrer-Policy` y `Permissions-Policy` |
| Cabeceras de la API | CSP `default-src 'none'` y `Referrer-Policy: no-referrer` |
| `robots.txt` y `sitemap.xml` | Correctos; el sitemap tiene 4 direcciones |
| Archivos estáticos | Con caché `immutable` |
| API (solo lectura) | `/salud` 200, `/api/v1/local/estado` 200, catálogo 200 (11 tipos), categorías 200, productos 200, `/api/v1/auth/me` sin sesión 401 |
| Terceros | Ninguna petición a terceros al cargar. El mapa interactivo pide los mosaicos de OpenStreetMap solo después del clic, y muestra la atribución |
| Pantallas a 360 px | `/`, `/vitrina`, `/ingresar`, `/ingresar/cliente` (con el botón de Google), `/cuenta/registro`, `/cuenta/recuperar`, `/personal/ingresar`, `/privacidad`, `/terminos` y una ruta inexistente: sin desborde horizontal, sin imágenes rotas, sin campos sin etiqueta y sin errores de consola del sitio |

**Lighthouse (6-12, solo lectura).** Con el MCP chrome-devtools, en un contexto aislado sin sesión ni cookies.

| Página | Móvil (Accesibilidad / Buenas prácticas / SEO) | Escritorio |
|---|---|---|
| `/` | 100 / 100 / 100 | 100 / 100 / 100 |
| `/consultas` | 100 / 100 / 100 | 100 / 100 / 100 |
| `/ingresar/cliente` | 100 / 100 / 100 | 100 / 100 / 100 |
| `/privacidad` | 100 / 100 / 100 | 100 / 100 / 100 |

La única auditoría sin pasar es `llms.txt`, de la categoría experimental «Agentic Browsing» (67). Es opcional y no se agrega, como el 5-12. Lighthouse no mide aquí el rendimiento. La traza del 5-12 dio LCP de 1.991 ms y CLS 0,00 en móvil con «Slow 4G» ([16c3-despliegue-2026-12-02.md](16c3-despliegue-2026-12-02.md), sección 16b).

## 2. Aplicación local sobre la base de demostración

La API arrancó con la base `LetreriaLosHerreraDB_Demo`, según su propio registro, y el sitio corrió con Vite. Un script de Playwright, que queda fuera del repositorio, entró con cada rol por el formulario real y recorrió sus pantallas a 360, 768 y 1440 px. También abrió una ficha de detalle con datos de la demo (solicitud, cotización o pedido) para cada rol que tiene una. En cada pantalla se midieron los errores de consola, el desborde horizontal y todas las reglas de axe (WCAG 2.0, 2.1 y 2.2, niveles A y AA), no solo las graves.

| Rol | Pantallas por ancho | Sin observaciones (3 anchos) |
|---|---:|---:|
| Visitante | 11 | 33 de 33 |
| Cliente | 4 | 12 de 12 |
| Operario | 7 | 21 de 21 |
| Diseñador | 7 | 21 de 21 |
| Administrador | 18 | 54 de 54 |
| Dueño | 22 | 63 de 66 (hallazgo 6) |
| **Total** | | **204 de 207** |

Ninguna pantalla tiene desborde horizontal ni violaciones de axe de ningún nivel. Los únicos errores de consola son los del hallazgo 6.

Además sigue vigente el recorrido de la CI con la API simulada: las 55 pantallas de `e2e/rutas.js` a 360, 768 y 1440 px, con axe y sin errores de consola.

## Cambios de este bloque

| Archivo | Cambio |
|---|---|
| `frontend/synctimefront/src/paginas/publicas/mapa/MapaUbicacion.jsx` y `.module.css` | Los botones del mapa, dentro del recuadro de la dirección (hallazgo 4) |
| `frontend/synctimefront/e2e/pantallas.spec.js` | Pruebas del recuadro, al inicio y tras un fallo del mapa, a 3 anchos |
| `.claude/launch.json` | Base `_Demo` y correo en bandeja fijados en las configuraciones de la API (hallazgo 1) |
| `scripts/validar-workflows.py` y `scripts/test_validar_workflows.py` | Regla `lanzador-local` y sus 6 pruebas |
| `frontend/synctimefront/src/configuracion/taller.js` y `src/paginas/publicas/legales/textos.js` | Teléfono y WhatsApp del taller; razón social y RUT en privacidad y términos (prueba `src/test/fase17DatosNegocio.test.js`) |
