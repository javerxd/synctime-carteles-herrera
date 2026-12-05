# Informe global de la fase 16C — Despliegue y operación en la nube

Fecha: 22-11 al 5-12-2026 · Estado: **APROBADA por el usuario el 5-12-2026** (16C-1, 16C-2 y 16C-2b aprobadas antes; la 16C-3 y esta 16C completa, el 5-12, tras fusionar el cierre en el PR 18 con la CI en verde) · Plan general: `docs/plan/fase-16c-plan.md` (D8 a D17), corregido por `fase-16c-2b-plan.md` (D20 a D27) y `fase-16c-3-plan.md` (D28 a D31, más D32 y D33) · Informes de cada parte: `fase-16c-1.md`, `fase-16c-2.md`, `fase-16c-2b.md` y `fase-16c-3.md`.

## 1. Resultado

SyncTime funciona en producción en **<https://letrerosherrera.cl>** por unos **5 USD al mes** más el dominio:

| Pieza | Dónde | Plan |
|---|---|---|
| Sitio (React) y Function `/api` | Cloudflare Pages `letrerosherrera` | Gratuito |
| API (.NET 10 en Docker) | Render `synctime-api`, Ohio | Gratuito; la despierta el Worker `synctime-despertar` cada 10 minutos (salvo de 02:00 a 04:59) |
| Base de datos | Azure SQL `synctime-db`, Central US | **Basic** (≈ 4,90 USD al mes) |
| Archivos de los clientes y respaldos | Dos cuentas de Azure Storage (una solo para respaldos) | Centavos |
| Correo | Brevo, desde `avisos@letrerosherrera.cl` (SPF, DKIM y DMARC en *pass*) | Gratuito |
| Dominio | `letrerosherrera.cl` en NIC Chile, zona en Cloudflare | Pago anual |
| CI/CD, migración y respaldo diario | GitHub Actions, `main` protegido | Gratuito |

El inventario completo (qué existe, costo y cómo se borra cada cosa, en orden) está en `docs/despliegue.md`, sección 10, y la operación diaria en la sección 11.

## 2. Las cuatro partes

| Parte | Qué hizo | Aprobada |
|---|---|---|
| **16C-1** (22-11) | Código para la nube gratuita, sin crear nada: archivos en disco o Azure Blob, correo por HTTPS con Brevo, arranque que tolera la base en pausa y aviso «el sistema está despertando» | 22-11-2026 |
| **16C-2** (23 al 28-11) | Azure: presupuesto, base, almacenamiento, identidades OIDC, entornos de GitHub, primera migración, respaldo diario y restauración probada | 29-11-2026 |
| **16C-2b** (30-11 y 1-12) | Cambio de rumbo a 24/7 barato: Cloudflare Pages con la IP real del visitante, cuenta solo para respaldos, `DENY` para la aplicación, alarma de respaldo, `main` protegido | 1-12-2026 |
| **16C-3** (2 al 5-12) | Despliegue real: Basic, Render, Pages, Google, despertador (Worker), medición, dominio propio con correo autenticado, cierre | 5-12-2026 |

## 3. Decisiones que cambiaron el camino

- **30-11 (rumbo):** operación 24/7 real para la microempresa sin suscripciones caras. Vercel se reemplazó por Cloudflare Pages (su plan gratuito Hobby es solo para uso no comercial, D11; `vercel.json` se borró, D27), la base pasó de la oferta gratuita a **Basic** (la API la consultaba cada minuto y habría agotado la cuota) y Render Free quedó despierto con un llamado periódico.
- **D28:** Render en Ohio, cerca de la base (Central US).
- **D32:** sin `maxShutdownDelaySeconds` (Render gratuito lo rechaza).
- **D33:** el despertador es un Worker de Cloudflare: cron-job.org no lograba despertar a Render.
- **Dominio propio (2 al 5-12):** resolvió el riesgo de D8 (un remitente `@gmail.com` no se puede autenticar y caía en spam) y subió el SEO a 100.

## 4. Requisitos

| Requisito | Estado al cerrar la 16C |
|---|---|
| RNFP01 (95 % en 2 s) | **Cumple en la nube:** 100 % de 727 respuestas, p95 303 ms |
| RNFP04 (99 % mensual) | **Límite documentado:** Render Free no da garantía. El Worker lo mantiene despierto y el sitio cubre los 36 s del despertar; falta un mes de uso medido |
| RNFP09 y RNFP20 (respaldo diario y restauración) | **Cumplen:** respaldo diario verificado y con alarma, en una cuenta aparte; restauración probada (en local) |
| RNFE03 (HTTPS) | **Cumple:** certificado vigente con renovación automática, HSTS y redirección única a HTTPS |
| RNFP29 (CORS cerrado) | **Cumple:** solo los dos orígenes del sitio |
| RNFO15 (CI/CD) | **Cumple:** 7 comprobaciones obligatorias en `main`; migración con aprobación y respaldo previo |
| RNFO17 (licencias) | **Cumple:** `docs/licencias.md` completo (paquetes, imágenes, herramientas y servicios) |

El detalle por requisito está en `docs/plan/trazabilidad.md`.

## 5. Cómo se trabajó

- **Una parada por cada cambio en la nube**, diciendo qué cambia, cuánto cuesta y cómo se deshace, y esperando tu «sí». Los clics del portal y los secretos los hiciste tú; se verificó por nombre y desde fuera (`curl`, `gh` y los conectores de Render, Brevo y Cloudflare).
- **Ningún secreto, correo personal, IP ni identificador** en el repositorio público (lo revisó `security-reviewer` en el cierre).
- **Todo por PR** con la CI en verde: los PR 2 a 17 (desde el 1-12, con las 7 comprobaciones obligatorias en `main`).
- `LetreriaLosHerreraDB` (la base real local) **no se tocó**.

## 6. Abierto al cerrar

Lo detalla `fase-16c-3.md`, sección 5. En corto: verificar la marca de Google (decidiste dejarlo para después de todo el plan, con el diseño y el posicionamiento), DMARC a `quarantine` en unas semanas, restaurar en Azure y una migración con cambios cuando toque, y medir la disponibilidad real.

**Siguiente:** con tu visto bueno, la **fase 17** (cierre y verificación de trazabilidad).
