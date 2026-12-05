# Informe de la fase 16C-3 — Despliegue en la nube y cierre de la 16C

Fecha: 2 al 5-12-2026 · Estado: **APROBADA por el usuario el 5-12-2026** (cierre fusionado en el PR 18, `852059f`, con la CI en verde) · Plan: `docs/plan/fase-16c-3-plan.md` (aprobado el 2-12, D28 a D31; D32 y D33 se agregaron en el camino) · Evidencia: `docs/evidencias/16c3-despliegue-2026-12-02.md` y `docs/evidencias/carga-16c3.md` · Cada cambio en la nube se hizo después de tu «sí» a esa acción concreta; los clics del portal y los secretos los hiciste tú. Informe global de la 16C: `fase-16c.md`.

**SyncTime está en producción en <https://letrerosherrera.cl>.**

Requisitos tocados: **RNFP01** (carga en la nube), **RNFP04** (despertador), **RNFP07** y **RNFE01** (IP real del visitante), **RNFP09** y **RNFP20** (respaldo programado en la cuenta nueva), **RNFP21**, **RFU33** y **RFS12** (aviso de cookies), **RNFP25** (caché del sitio), **RNFP29** (CORS con dos orígenes), **RNFE03** (HTTPS con certificado vigente), **RNFO15** (pipeline), **RNFO17** (licencias).

## 1. Qué se hizo

| Paso del plan | Qué | Resultado |
|---|---|---|
| 0 | Primer respaldo **programado** en la cuenta nueva | Verde el 2-12 (cierra la 16C-2b) |
| 1 (Parada 1) | `synctime-db` a **Basic**; presupuesto de 7 USD; borrar el de 1 USD | Hecho el 2-12; respaldo a mano en verde (167 s de exportación) |
| 2a | Región `ohio` en `render.yaml` (D28) | PR 10 |
| 2c (Parada 2) | Blueprint de Render | Primer intento rechazado por `maxShutdownDelaySeconds` (**D32**, PR 11); el segundo, *Live* en 2 min 19 s |
| 2d (Parada 3) | Cortafuegos de Azure SQL para las IP de salida de Render | Dos reglas; primer administrador creado |
| 3 (Parada 4) | Cloudflare Pages `letrerosherrera` | `API_ORIGEN` y `PROXY_CLAVE` solo en Production, *fail closed*; `/api` llega a Render |
| 4 (Parada 5) | Origen del sitio en el cliente de Google | Personal y cliente nuevo entran con Google |
| 5 (Paradas 6, 6b y 6c) | Despertador | cron-job.org **no** despierta a Render; se reemplazó por el Worker `synctime-despertar` de Cloudflare (**D33**, PR 13), probado en frío: despierta a Render en 36 s. El job de cron-job.org se borró |
| 6 | Humo, IP real, carga, Lighthouse | Todo por el sitio; ver la sección 2 |
| 7 (Parada 7) | `empleados` en `TABLAS_CON_DATOS` (PR 12) y quitar `Bootstrap__Admin__*` de Render | Hecho el 3-12 |
| — (Parada 9) | Registros limpios en producción (PR 14): EF Core en *Warning*, `/salud` sano en *Debug*, `carga.mjs --remoto` | De unas 70 líneas cada 3 minutos a solo las peticiones reales |
| — (Parada 8, pasos A a G) | Dominio `letrerosherrera.cl` (comprado por ti en NIC Chile) | Zona en Cloudflare, `www` → raíz (301), CORS y `Sitio__UrlPublica`, correo autenticado con Brevo y Email Routing, PR 16 (aviso de cookies con dos botones, `robots.txt`, `sitemap.xml`, `noindex` en `pages.dev`) y PR 17 (evidencia) |
| — | Después de la Parada 8 (5-12) | Variables `SITIO_ORIGEN` y `SITIO_URL_PUBLICA` del entorno `azure-sql-produccion` en `https://letrerosherrera.cl`; app de Google **publicada** (sale de pruebas) |
| 8 | Cierre | `despliegue.md` (secciones 10 y 11: inventario y operación), `licencias.md` completo, este informe, el global de la 16C, tablero, trazabilidad, desviaciones, evidencia y revisiones de ECC |

PR fusionados en la 16C-3: del 10 al 17, cada uno con las 7 comprobaciones en verde.

## 2. Verificación en producción

| Qué | Resultado |
|---|---|
| Carga (D31): 20 visitantes, solo lecturas públicas, 10 minutos | **727 respuestas, todas 200; 100 % en 2 s o menos** (p95 303 ms, máximo 585 ms). Render: CPU máx. 32 %, memoria 166 de 512 MB. Base: 2 % de los DTU. **RNFP01 cumple en la nube** |
| Despertar de Render | 36 s desde cero; el sitio lo cubre («El sistema está despertando»). El Worker lo mantiene despierto salvo de 02:00 a 04:59 |
| IP real | Por el sitio, Auditoría guarda la IP del visitante; directo a Render, una IP inventada se ignora |
| Humo | Rutas del sitio y API pública en 200; rutas con sesión en 401; 404 con el formato de la API; `/assets/` que falta: 404 sin caché de un año |
| Dominio | Certificado vigente (renovación automática), un solo 301 desde `www` y `http`, mismas cabeceras de seguridad, CORS con los dos orígenes y rechazo de orígenes ajenos |
| Correo | SPF, DKIM y DMARC en *pass* desde `avisos@letrerosherrera.cl`; el correo de entrada llega a la casilla del taller |
| Google | Ingreso con Google en el dominio (cuenta de cliente); app publicada, sin verificación de acceso a datos requerida (solo pide nombre, correo y foto) |
| Lighthouse en el dominio | Accesibilidad, buenas prácticas y SEO **100** en las 5 mediciones (el SEO estaba en 83); LCP 1,99 s y CLS 0 en móvil con red y CPU castigadas |
| CI de `main` (`62bdeaf`) | Las 7 comprobaciones en verde: 885 unitarias, 829 de integración, 1059 de Vitest y los validadores (74, 99 y 21 pruebas) |

## 3. Qué cambió respecto del plan

- **D32:** `render.yaml` sin `maxShutdownDelaySeconds` (el plan gratuito de Render no lo admite).
- **D33:** el despertador es un Worker de Cloudflare y no cron-job.org. Sigue costando 0.
- **Dominio propio** (no estaba en el plan aprobado; lo anunciaste el 2-12): se hizo en 7 pasos, cada uno con su parada. Resuelve el riesgo de D8 (remitente `@gmail.com` sin autenticar).
- **Aviso de cookies** (pedido tuyo el 5-12): dos botones iguales, «Solo las necesarias» primero y «Aceptar todas», sin casilla.

## 4. Revisiones de ECC

Sobre el código de la 16C-3 (`cf06000..main`, 33 archivos) y la documentación de este cierre.

**`security-reviewer`: sin hallazgos críticos ni altos.** Confirmó que los documentos no tienen identificadores de Azure ni de Google, claves, cadenas de conexión, la dirección de healthchecks.io ni IP reales; que la Function del sitio descarta las cabeceras de IP que manda el navegador; que la API compara la clave del proxy en tiempo constante (`CryptographicOperations.FixedTimeEquals`, `ProxyDelSitio.cs`); que los registros no perdieron nada de seguridad; y que el Worker no tiene dirección pública ni secretos.

Medios (decididos por ti el 5-12):

1. **La casilla automática `@gmail.com` del taller aparece escrita** en `desviaciones.md` (fases 4 y 5) desde antes de la 16C, ya en `main` y en el historial. Ya no es la remitente (lo es `avisos@letrerosherrera.cl`), pero sigue recibiendo los avisos y es el correo de asistencia de Google. **Corregido:** en `desviaciones.md` ahora dice «la casilla automática» (que no se publica) y que desde el 4-12 los correos salen de `avisos@letrerosherrera.cl`. El historial de git la conserva igual. El correo público de contacto del taller sigue escrito: es el que publica el sitio.
2. **El inventario de `despliegue.md` publica los nombres de los recursos** (servidor, base, cuentas de almacenamiento, usuarios de la base, servicio de Render). No son secretos y la seguridad no depende de ocultarlos (clave, TLS, `DENY` y cortafuegos), pero ayudan a quien quiera probar. **Se dejan** (decisión tuya): sin ellos el inventario no sirve para borrar nada.

Bajos (sin acción): `robots.txt` nombra rutas que igual exigen sesión o un enlace firmado; la CSP admite estilos en línea (`'unsafe-inline'` en `style-src`, conocido desde la fase 15).

`code-reviewer`: también sin críticos ni altos (sección 6).

## 5. Lo que queda abierto (anotado, sin bloquear)

| Qué | Por qué queda | Cuándo |
|---|---|---|
| Verificar la marca en Google (Search Console con un TXT en Cloudflare) | Sin ella, la ventana de Google muestra el dominio en vez del nombre y el logotipo | **Decidido por ti el 5-12:** después de terminar todo el plan de construcción, junto con las mejoras de diseño y posicionamiento |
| DMARC de `p=none` a `p=quarantine` | Primero unas semanas de informes sin fallas | Con parada |
| Restaurar un respaldo **en Azure** | Probado solo en local | Si hace falta, con el procedimiento de `despliegue.md`, sección 8 |
| Una migración **con cambios** con el `migrar.yml` nuevo | No ha habido migraciones nuevas | En la próxima |
| Rotación a los 30 días y ciclo de vida de 90 | No hay copias tan antiguas | Se ve sola con el tiempo |
| RNFP04 (99 % de disponibilidad) | Render Free no ofrece garantía; el Worker lo mantiene despierto, pero no hay un mes medido | Medir con el uso real |
| Cuenta de cron-job.org vacía | Decisión tuya: queda sin uso | Cerrarla cuando quieras |

## 6. Revisión de código (`code-reviewer`)

**Sin hallazgos críticos ni altos.** Corrió en local, en verde, las pruebas de lo revisado: 46 de Vitest (despertador, dominio y portada), 40 del guion de carga y 173 de los validadores. Confirmó la hora de Chile del Worker en los dos cambios de horario, que un `/salud` distinto de 200 deja la ejecución en rojo, los topes de `--remoto`, que `/salud` baja a *Debug* solo si responde 200 sin error, y los dos botones iguales del aviso.

| Hallazgo | Nivel | Qué hice |
|---|---|---|
| EF Core *Infrastructure* en *Information* dejaría una línea por petición («context initialized») | Medio | **Descartado con los registros reales de Render** (5-12, 07:46 a 08:10): cada petición deja solo su línea de `RequestLoggingMiddleware`; no aparece ninguna de EF Core. El revisor lo había marcado como recuerdo no comprobado |
| `validar-contenedores.py` (regla `despertador`) busca textos en `index.js`; no prueba el comportamiento | Medio | Sin cambio: el comportamiento lo prueba `fase16c3Despertador.test.js` (20 pruebas) y el despertar real quedó medido en producción (evidencia, sección 10). La regla solo cuida la forma del archivo |
| La regla `https://*.letrerosherrera.pages.dev/*` de `_headers` no se comprobó en Cloudflare | Medio | Sin cambio: la que importa (`letrerosherrera.pages.dev`) sí se comprobó con `curl`; las vistas previas de ramas están apagadas y Cloudflare ya marca solas con `noindex` las direcciones de cada despliegue. Queda como respaldo |
| La prueba del cambio de horario de septiembre suma las llamadas de dos ejecuciones (`toHaveBeenCalledTimes(1)` acumulado) | Bajo | **Corregido:** `mockClear()` entre las dos ejecuciones y la segunda exige que no se llame a Render (20 pruebas en verde) |
| `esperar()` de `remoto.mjs` no termina si la señal ya venía cancelada | Bajo | **Corregido con la prueba primero:** la prueba nueva falló («colgada») y pasó con el arreglo (una señal ya cancelada termina enseguida); 41 pruebas del guion en verde |
| Variable `fallo` sobrante en `RequestLoggingMiddleware` | Bajo | Sin cambio (solo estilo) |

## 7. Lo que necesito de ti

1. Revisar este informe, el global de la 16C (`fase-16c.md`) y el inventario de `docs/despliegue.md` (sección 10).
2. ~~Decidir los puntos de las secciones 4 y 6~~ Decidido el 5-12: corregidos la casilla de Gmail y los dos bajos; los nombres de los recursos se dejan.
3. Hacer el commit, subir la rama `fase-16c-3-cierre`, abrir el PR y fusionarlo.
4. Tu visto bueno para dar por cerrada la 16C y pasar a la fase 17.
