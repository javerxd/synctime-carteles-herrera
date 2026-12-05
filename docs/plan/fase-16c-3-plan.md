# Plan de la fase 16C-3 — Despliegue y cierre de la 16C

Fecha: 2-12-2026 · Estado: **APROBADO por el usuario el 2-12-2026** (D28 a D31 como se recomiendan; en D29, `letrerosherrera`) · **Construido y desplegado del 2 al 5-12-2026** (PR 10 a 17; D32, D33 y el dominio propio se agregaron en el camino; informe `informes/fase-16c-3.md`; **16C-3 y 16C APROBADAS el 5-12-2026**) · Rama `fase-16c-3-despliegue`. Reemplaza al prompt 3 de `fase-16c-prompt.md` (quedó viejo: habla de Vercel) y desarrolla la sección 5 de `fase-16c-2b-plan.md`.

Rumbo decidido el 30-11 (no se reabre): Azure SQL **Basic**, sitio en **Cloudflare Pages**, API en **Render Free** despierta con **cron-job.org** (cada 10 minutos contra `/salud`, zona America/Santiago, salvo de 02:00 a 05:00). Unos 5 USD al mes. Los planes B del plan 16C-2b (S0, Render Starter, VPS) solo si la medición lo exige, y preguntando antes.

Reglas: pruebas primero; sin commit ni push sin pedido del usuario; **parada antes de cada creación, cambio o borrado en la nube**, diciendo qué cambia, cuánto cuesta y cómo se deshace; los clics del portal, las cuentas y los secretos los hace el usuario; el repositorio es público (ni correos, ni IP, ni identificadores de suscripción o inquilino, ni la dirección de healthchecks); `main` protegido (rama, PR y 7 comprobaciones); `LetreriaLosHerreraDB` no se toca.

## 0. Antes de empezar

El primer respaldo **programado** en la cuenta nueva corrió en verde el 2-12 a las 01:39 de Chile (ejecución 46811483120, 32.282 bytes, verificación de datos y aviso a healthchecks.io). Cierra el único punto abierto de la 16C-2b.

## 1. Decisiones (aprobadas el 2-12)

| # | Decisión | Aprobado |
|---|---|---|
| **D28** | Región de Render (reemplaza a D5) | **`ohio`**, la más cercana a Azure SQL (Central US). Cada página hace varias idas y vueltas a la base; la región no se cambia después de crear |
| **D29** | Nombre del proyecto de Pages, fijado antes de Render (CORS y `Sitio__UrlPublica` lo necesitan al crear) | **`letrerosherrera`** → `https://letrerosherrera.pages.dev`, si está libre (el 2-12 no existía en DNS). Si Cloudflare agrega un sufijo, se usa la dirección real que asigne |
| **D30** | Cargar la clave de `synctimestore2026` en Render antes del 8-12 (fin del borrado temporal del contenedor antiguo) | No esperar: esas copias solo traían las tablas de las migraciones |
| **D31** | Prueba de carga contra la base de producción | Solo **lecturas públicas** (portada, catálogo, estado del local, vitrina) con `scripts/carga/carga.mjs`; sin datos de prueba. Las pantallas con sesión se miden una vez, a mano. Límite: todo sale de una IP, así que el límite por IP trata a los 20 usuarios como uno |

**Dominio propio:** el usuario comprará `letrerosherrera.cl` (NIC Chile) para conectarlo más adelante a Pages y autenticar el remitente en Brevo. No frena las pruebas en `.pages.dev`; cuando llegue, cambian CORS (se pueden tener los dos orígenes a la vez), `Sitio__UrlPublica` y el origen de Google, cada uno con su parada.

## 2. Pasos y paradas

| Paso | Qué | Tipo | Costo | Cómo se deshace |
|---|---|---|---|---|
| 1 | **Parada 1:** `synctime-db` a Basic; presupuesto `synctime-presupuesto-mensual` de 7 USD; borrar `synctime-presupuesto-1usd`; respaldo a mano después | Nube (usuario) | ≈ 4,90 USD/mes | La base no vuelve a la oferta gratuita: hay que borrarla (con copia) |
| 2a | PR: región `ohio` en `render.yaml` (regla `render-region` en el validador) | Código | $0 | Revertir el PR |
| 2b | Brevo: cuenta gratuita, remitente verificado, clave de la API | Cuenta (usuario) | $0 | Borrar la cuenta |
| 2c | **Parada 2:** Blueprint de Render desde `render.yaml`; el usuario escribe las variables `sync: false` | Nube (usuario) | $0 | Borrar el servicio y el Blueprint |
| 2d | **Parada 3:** cortafuegos de Azure SQL con las IP de salida de Render (panel del servicio → *Outbound*). Las comparten todos los clientes de Render en la región: la protección es la clave, TLS y los `DENY`. Los workflows solo borran su propia regla | Nube (usuario) | $0 | Borrar las reglas |
| 3 | **Parada 4:** proyecto de Pages (raíz `frontend/synctimefront`, salida `dist`, ajustes de `despliegue.md` sección 3; `API_ORIGEN` y `PROXY_CLAVE` solo en Production; *fail closed*; fecha de compatibilidad del día) | Nube (usuario) | $0 | Borrar el proyecto y el acceso de la app de GitHub |
| 4 | **Parada 5:** origen `https://letrerosherrera.pages.dev` en el cliente OAuth de Google | Nube (usuario) | $0 | Quitar el origen |
| 5 | Medir el despertar (Render dormido) **antes** del cron; luego **parada 6:** cron-job.org, `GET /salud` directo a Render, cada 10 minutos, todas las horas menos 2, 3 y 4 | Nube (usuario) | $0 | Borrar el trabajo |
| 6 | Humo; `curl -I /assets/no-existe.js` (404 sin `max-age=31536000`); carga (D31) con memoria de Render y DTU de la base; Lighthouse; **IP real** (por el sitio queda la del visitante; directo a Render con la cabecera falsa y sin clave, no); ajustar `ForwardedHeaders` por PR si hace falta | Medición | $0 | — |
| 7 | Con el primer administrador: `empleados` en `TABLAS_CON_DATOS` (pruebas primero); **parada 7:** quitar `Bootstrap__Admin__*` de Render | Código y nube | $0 | Revertir; volver a poner las variables |
| 8 | Guía completa en `despliegue.md`, `licencias.md`, informe `fase-16c-3.md` y global de la 16C, tablero, trazabilidad, desviaciones, evidencia; revisiones de ECC; lista de todo lo que existe en la nube con su costo y cómo se borra. **PARADA** para el visto bueno | Docs | $0 | — |

Fuera de este plan: traspasar datos de `LetreriaLosHerreraDB`.

## 3. Costo mensual esperado

| Pieza | Al mes |
|---|---|
| Azure SQL Basic | ≈ 4,90 USD |
| Almacenamiento (dos cuentas) | centavos |
| Render Free, Cloudflare Pages, cron-job.org, Brevo, healthchecks.io | $0 |
| Dominio `letrerosherrera.cl` (NIC Chile, compra del usuario) | pago anual, fuera de este total |
| **Total en la nube** | **≈ 5 USD** |
