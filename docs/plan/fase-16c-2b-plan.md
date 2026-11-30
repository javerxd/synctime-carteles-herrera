# Plan de la fase 16C-2b — Ajustes para operar 24/7 y seguridad pendiente

Fecha: 30-11-2026 · Estado: **APROBADO por el usuario el 30-11-2026** (D20 a D27 como se recomiendan; D24 (a); D25 (a)); construcción sin iniciar, en una sesión nueva · Va antes de la 16C-3. Sustituye a la propuesta del 29-11 (pensada para la capa gratuita de la base).

Reglas: las de la 16C (pruebas primero; sin commit ni push; ninguna clave pasa por el asistente; **parada antes de cada creación, cambio o borrado en la nube**; revisiones de ECC e informe al cerrar).

## 0. Tus decisiones del 30-11-2026

| Pieza | Decisión | Sustituye a |
|---|---|---|
| Base de datos | **Azure SQL Basic** (5 DTU), de pago, sin cuota ni pausa | D10 (pausar al agotar) |
| Frontend | **Cloudflare Pages** | D2 y D11 (Vercel Hobby, que no permite uso comercial) |
| Backend | **Render Free**, único servicio de la cuenta, despierto con **cron-job.org** cada 10 minutos contra `GET /salud`, salvo de **02:00 a 05:00** (hora de Chile). Al aprobar se había ampliado a 06:00; el mismo 30-11, ya construida la fase, volvió a 05:00 para que esté despierto antes de las 05:30 | D9 (monitor) |

## 1. Lo que hay que saber (consultado en la documentación el 30-11)

- **[Render Free](https://render.com/docs/free) dice que no se use en producción**: puede reiniciarse en cualquier momento, tiene 0,1 CPU y 512 MB, y puede suspender servicios con un tráfico saliente inusualmente alto, incluido el que va a una base externa. 750 horas al mes por espacio de trabajo. Sobre los avisos periódicos para que no se duerma no dice nada.
- **Horas:** con el cron pausado de 02:00 a 05:00 son unas 21 al día, unas 655 en un mes de 31 días (margen de unas 95). Una visita durante la pausa despierta la API igual, con cerca de un minuto de espera. Ninguna tarea de la API tiene hora fija: la purga de datos corre 5 minutos después de cada arranque.
- **Cloudflare Pages:** [`_redirects` no reenvía a otro dominio](https://developers.cloudflare.com/pages/configuration/redirects/), así que `/api` necesita una **Pages Function**; [`_headers` no se aplica a lo que responde una Function](https://developers.cloudflare.com/pages/configuration/headers/); sin `404.html` funciona como aplicación de una página; las Functions cuentan en las [100.000 solicitudes diarias](https://developers.cloudflare.com/pages/functions/pricing/) del plan gratuito.
- **Uso comercial en Cloudflare:** en las condiciones leídas no encontré ni una prohibición ni una autorización expresa. Prohíben procesar datos de tarjetas en planes gratuitos (el sistema no lo hace).
- **[Azure SQL Basic](https://learn.microsoft.com/en-us/azure/azure-sql/database/resource-limits-dtu-single-databases):** 5 DTU, 2 GB, 30 operaciones simultáneas, 300 sesiones, menos de un núcleo. Una base que sale de la [oferta gratuita no puede volver a ella](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-offer-faq) (sí se puede crear otra gratuita). La documentación leída **no dice** si se puede pasar de esa oferta a Basic en la misma base: se comprueba en el portal antes de aplicar.

## 2. Qué queda, qué cambia y qué sale

| Parte del plan anterior | Ahora |
|---|---|
| Reescribir la cola de correo y las exportaciones para no consultar | **Sale.** Sin cuota ni pausa, menos de una consulta pequeña por segundo no carga 5 DTU |
| Sondeo de 5 s y 30 s | **Cambia:** 60 s por configuración en `render.yaml`, sin tocar código (los avisos nuevos siguen saliendo al instante). Reduce también el tráfico que Render vigila |
| Lecturas públicas desde memoria | **Sale.** Solo si la prueba de carga de la 16C-3 muestra que 5 DTU no alcanzan |
| Refresco de la portada cada 60 s | Se queda |
| Un único despertar diario | **Sale** |
| #2 imagen del migrador | **Se mantiene** |
| #3 cuenta aparte para respaldos | **Se mantiene** |
| #4 permisos de `synctime_app` | **Se mantiene** |
| Frontend en Vercel | **Entra** la adaptación a Cloudflare Pages |
| «No crear el monitor» | **Cambia:** cron-job.org se crea en la 16C-3 |

## 3. Decisiones (aprobadas el 30-11: la columna «Recomiendo»; en D24 y D25, la opción (a))

| # | Decisión | Recomiendo |
|---|---|---|
| **D20** | Construir el migrador dentro de `migrar.yml` | Sí |
| **D21** | Cuenta de almacenamiento solo para respaldos | Sí |
| **D22** | `DENY` para `synctime_app` | Sí |
| **D23** | Construir en una sesión nueva | Sí |
| **D24** | Cuándo pasar la base a Basic: **(a)** al empezar la 16C-3, justo antes de desplegar; **(b)** ya | **(a)**: no pagas mientras nadie la usa |
| **D25** | IP real del visitante detrás de Cloudflare: **(a)** la Function la envía con una clave compartida que la API comprueba; **(b)** solo contar saltos entre proxies | **(a)**: sin la IP correcta, todos los visitantes compartirían el límite de intentos, y contando saltos se podría falsear llamando a Render directamente |
| **D26** | Intervalos de sondeo a 60 s por configuración | Sí |
| **D27** | Borrar `vercel.json` | Sí, para que no queden dos configuraciones |

## 4. Qué se construye

### Parte A — Configuración
`render.yaml`: `Reportes__IntervaloSegundos=60`, `Correo__Cola__IntervaloSegundos=60` y los comentarios sobre Cloudflare.

### Parte B — Cloudflare Pages (código, sin nube)
- `frontend/synctimefront/functions/api/[[path]].js`: reenvía `/api/*` a la API (dirección en la variable `API_ORIGEN`); conserva método, cuerpo y cookies; no sigue redirecciones ni guarda en caché; envía la IP del visitante y la clave (`PROXY_CLAVE`, secreta) y descarta las que mande el navegador.
- API: usa esa IP **solo** si la clave coincide (`Proxy__Clave`); sin clave, se comporta como hoy.
- `public/_headers` con las mismas cabeceras y caché que `vercel.json`.
- `validar-contenedores.py`: las reglas de `vercel.json` pasan a `_headers` y a la Function (CSP igual a la de nginx, sin `Cross-Origin-Opener-Policy: same-origin`, `/assets/` un año).
- Pruebas primero: Vitest para la Function, integración para la IP, y las del validador.

### Parte C — Seguridad
- **#2:** `migrar.yml` construye `--target migrador` desde su propio código; se quitan la descarga de GHCR y `packages: read`; regla y pruebas del validador. $0.
- **#3:** cuenta nueva (Central US, LRS) con clave compartida y acceso anónimo desactivados, borrado lógico y ciclo de vida de 90 días; las identidades de GitHub con permiso solo ahí y tú con «Lector de datos de Storage Blob»; cambiar `AZURE_STORAGE_ACCOUNT` en los dos entornos. Parada para crearla y otra para borrar el contenedor antiguo. Centavos.
- **#4:** `DENY INSERT, UPDATE, DELETE` sobre `__EFMigrationsHistory`, y `DENY DELETE` y `DENY UPDATE` (salvo la IP) sobre `auditoria`. Antes, probado en una base temporal local. Parada para aplicarlo en Azure. Se deshace con `REVOKE`.

### Cierre
Revisiones de ECC (`security-reviewer`, `database-reviewer`, `csharp-reviewer`, `react-reviewer`), informe `informes/fase-16c-2b.md`, trazabilidad (RNFP01, RNFP04, RNFP09, RNFE03), tablero, `desviaciones.md`, `despliegue.md`, el comentario de `respaldo.yml` sobre el ciclo de vida, y parada.

## 5. La 16C-3 queda así
Basic y presupuesto (sección 7) → Render desde `render.yaml` → proyecto de Cloudflare Pages (carpeta raíz `frontend/synctimefront`, salida `dist`) → origen de Google → cron-job.org (cada 10 minutos, zona `America/Santiago`, todas las horas menos 2, 3 y 4; es esperable un fallo a las 05:00, cuando Render tarda cerca de un minuto en despertar) → pruebas de humo, **carga de 20 usuarios contra 5 DTU y 0,1 CPU**, Lighthouse y tiempo de despertar.

**Planes B, según la medición** (precios sin verificar en la página oficial): si no alcanzan los 5 DTU, nivel S0; si Render Free no aguanta, Render Starter (≈ 7 USD) o un VPS con `compose.yaml` (≈ 5 a 10 USD; habría que cambiar `MSSQL_PID: Developer` por `Express`).

## 6. Costo mensual esperado

| Pieza | Al mes |
|---|---|
| Azure SQL Basic (0,161 USD al día, Central US, herramienta de precios de Azure) | ≈ 4,90 USD |
| Almacenamiento | centavos |
| Render Free, Cloudflare Pages, cron-job.org, Brevo | $0 en sus planes gratuitos |
| **Total** | **≈ 5 USD** |

## 7. PARADA: pasar `synctime-db` a Basic y ajustar el presupuesto
Se ejecuta **solo con tu «sí»** y cuando indique D24.

- **Qué cambia:** `synctime-db` sale de la oferta gratuita y pasa a **Basic** (5 DTU, 2 GB). Presupuesto nuevo de 7 USD y se elimina el de 1 USD.
- **Costo:** ≈ 4,90 USD al mes, cobrado a tu tarjeta desde que se aplica.
- **Cómo se deshace:** esta base no vuelve a la oferta gratuita. Para dejar de pagar hay que borrarla (con copia previa); se puede crear otra gratuita nueva.
- **Antes:** un respaldo reciente en verde (el del 29-11 lo está).

**Base**
1. `synctime-db` → **Proceso y almacenamiento**.
2. Desactivar **Free database offer**.
3. **Nivel de servicio:** **Básico** (modelo DTU). Tamaño máximo de datos: 2 GB.
4. **Sin pulsar Aplicar**, captura: debe decir Básico, 5 DTU y cerca de 4,90 USD al mes. Si «Básico» no aparece o el precio es otro, descartar los cambios y avisar (alternativa: una base Basic nueva, con su propia parada).
5. Con el visto bueno, **Aplicar**. Comprobar en Información general y lanzar `respaldo.yml` a mano.

**Presupuesto**

6. Suscripción → **Presupuestos** → **+ Agregar**: `synctime-presupuesto-mensual`, 7 USD, mensual; alertas: real 80 %, real 100 % y previsión 100 % a tu correo.
7. Cuando exista, eliminar `synctime-presupuesto-1usd`.

## 8. Orden desde aquí
1. **Ciclo de vida a 90 días** en el portal. **Hecho el 30-11.**
2. **Aprobar este plan** y las decisiones. **Hecho el 30-11.**
3. **Subir los documentos** y fusionar con la CI en verde. **Hecho el 30-11** (PR 5); falta subir la anotación de la aprobación.
4. **Sesión nueva:** construir la 16C-2b (partes A, B y C).
5. **16C-3, otra sesión:** primero la sección 7 (D24 (a)) y luego el despliegue.

## 9. Texto para la sesión nueva

```
Proyecto SyncTime. Fase 16C-2b. Lee docs/plan/fase-16c-2b-plan.md, docs/plan/informes/fase-16c-2.md y docs/despliegue.md.
El plan está aprobado (30-11) con D20 a D27 como se recomiendan: D24 (a) y D25 (a). La pausa del cron es de 02:00 a 06:00, hora de Chile.
Empieza la construcción por las partes A y B, pruebas primero, y sigue con la C. Sin commit ni push; ninguna clave en el chat; para antes de cada creación, cambio o borrado en la nube. No empieces la 16C-3.
```
