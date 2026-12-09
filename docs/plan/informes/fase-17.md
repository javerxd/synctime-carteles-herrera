# Informe de la fase 17 — Cierre técnico y entregables académicos

Fecha: 6 al 9-12-2026 · Estado: **APROBADA** (bloque H aprobado por el usuario el 9-12-2026; A a G, del 6 al 8-12) · Plan: `docs/plan/fase-17-plan.md` (aprobado el 6-12 con D34 a D46; ajustado el 6-12 antes del bloque C) · Evidencia: `docs/evidencias/estado-web-2026-12-06.md` · PR: 20 (bloque A), 21 (bloque B) y el PR 2 de la fase (este cierre).

**SyncTime queda cerrado en lo técnico y con sus entregables académicos listos.** Lo técnico está en el repositorio. El informe PIF, la presentación, el guion, el video y el manual están fuera de él, en la carpeta de entregables del equipo, como se decidió en el plan (sección 3).

## 1. Los ocho bloques

| Bloque | Qué | Resultado | Aprobado |
|---|---|---|---|
| **A.** Cierre técnico | `AuthApi.cs` a capas (`ServicioIngreso` y `ReglasIngreso`, sin módulos pendientes); script SQL consolidado y comprobado contra las migraciones; diccionario y modelo E-R al día (35 tablas); `OWASP.md` con el Top 10:2025 y el API Security Top 10 (2023); matriz cerrada; tablero; `docs/informe-tecnico.md` nuevo; README de la raíz | PR 20 (`e3f4dd6`). Decisiones de la parada A: imagen estática del mapa quitada, clave JWT validada al arrancar, contraseña contada en bytes, publicación manual solo desde `main`. Desplegado en Render el 6-12 (*Manual Deploy*, con el «sí» del usuario) | 6-12 |
| **B.** Estado de la web | Lecturas de producción y de la app local en tres anchos y por rol | `estado-web-2026-12-06.md`: sin críticos; el alto (la API local podía arrancar sobre la base real) quedó corregido con la regla `lanzador-local`; recuadro del mapa corregido; razón social y RUT en los textos legales. PR 21 (`219c364`) | 6-12 |
| **C.** Informe PIF (.docx) | Formato EGS, figuras numeradas, modelo de datos y diccionario según las pautas, sin la IA | 211 páginas, con su autorrevisión | 7-12 |
| **D.** Presentación | `Bienvenidos.pptx` revisada: 10 diapositivas con notas por integrante, más la guía de la defensa y las preguntas de la comisión | Versión 2 y guía | 7-12 |
| **E.** Guion del pitch | Tres voces, según la pauta del Elevator Pitch, con la tabla que compara cada sección | Guion en .md y .docx | 8-12 |
| **F.** Video del pitch | Remotion, con las voces del equipo y subtítulos palabra por palabra | 1:23 en 1920×1080; hay una segunda versión hecha con otra herramienta | 8-12 |
| **G.** Manual de usuario (.docx) | Guía por módulo y por rol, mensajes reales del sistema, capturas con la API simulada (sin datos reales) | 63 páginas, 49 figuras y 6 tablas | 8-12 |
| **H.** Cierre | Este informe, el inventario final de la nube, la revisión final de ECC y el PR 2 | Secciones 2 a 4 | Pendiente |

**El 7-12 el usuario decidió eliminar la IA de los entregables.** RFU23, RNFE07, E19, S17 y CU24 salen del informe y de la presentación sin renumerar los demás; RFS11 queda como el ingreso facial y CP12 como la prueba de vida. En el repositorio, la matriz conserva sus 160 filas (141 Cumplido, 12 Desviación y 7 Pendiente externo, ninguna En curso ni Pendiente), con la IA registrada como desviación.

## 2. Inventario final de la nube (comprobado de nuevo el 8-12-2026)

La tabla completa (qué existe, cuánto cuesta y cómo se borra cada cosa) sigue en `docs/despliegue.md`, sección 10. Aquí va lo que se comprobó el 8-12 (Azure, el 9-12), **solo con lecturas: no se creó, cambió ni borró nada**.

**Costo: unos 5 USD al mes** (la base Basic), más el dominio, que se paga una vez al año. Todo lo demás está en planes gratuitos.

| Dónde | Qué se comprobó el 8-12 | Cómo |
|---|---|---|
| **Cloudflare** | Proyecto Pages `letrerosherrera`: producción en `main`, sin vistas previas de ramas, último despliegue de `219c364`, dominios `letrerosherrera.pages.dev` y `letrerosherrera.cl`; variables de producción `API_ORIGEN`, `PROXY_CLAVE`, `VITE_GOOGLE_CLIENT_ID`, `VITE_URL_PORTAL`, `NODE_VERSION` y `SKIP_DEPENDENCY_INSTALL`. Worker `synctime-despertar` con el cron `*/10 * * * *`. Zona `letrerosherrera.cl` (plan Free, activa): raíz y `www` hacia Pages con proxy, tres MX de Email Routing, un solo SPF, DKIM de Brevo y de Cloudflare, DMARC `p=none` y la verificación de Brevo. Reglas «www al dominio principal» y «sin script de analisis»; *Always Use HTTPS* encendido. Email Routing listo, con una regla de reenvío | Conector de Cloudflare |
| **Render** | Un solo servicio, `synctime-api`: Docker, **Free**, Ohio, despliegue automático apagado, sin vistas previas, `/salud` como comprobación. En marcha, el despliegue manual de `e3f4dd6` (PR 20); el PR 21 no tocó el backend, así que la API está al día con `main`. 26 variables (solo se leyeron los nombres), ninguna `Bootstrap__Admin__*` | Conector de Render |
| **Desde fuera** | `https://synctime-api.onrender.com/salud` 200; `https://letrerosherrera.cl/` 200; `www` responde 301 hacia la raíz | `curl` |
| **GitHub** | Entornos `azure-respaldo`, `azure-sql-produccion` y `main - synctime-api` (este lo crea Render); ruleset «Proteger main» activo; workflows CI, Migrar, Respaldo diario y Dependabot activos; respaldo diario en verde todos los días del 3 al 7-12; imágenes `synctime-api`, `synctime-migrador` y `synctime-web` públicas | `gh` |
| **Azure** (9-12) | Suscripción activa. `synctime-rg` con los mismos recursos de la sección 10: `synctime-sql`, `synctime-db` (**Basic**, en línea, 2 GB, respaldo local), `synctimestore2026` y `synctimerespaldos2026` (Central US, LRS). Cortafuegos de `synctime-sql` solo con `render-ohio-1` y `render-ohio-2`; TLS mínimo 1.2. Registro de actividad: los últimos cambios en el grupo son del 1-12 (reglas temporales del cortafuegos creadas y borradas ese día); ninguno desde entonces. Presupuesto `synctime-presupuesto-mensual`: 0,96 USD gastados de 7 en diciembre | `az`, con la sesión del usuario; solo lecturas |
| **Brevo, Google, healthchecks.io, cron-job.org y NIC Chile** | Sin cambios desde el 5-12 (sección 10 de `despliegue.md`). El respaldo en verde implica que la alarma de healthchecks.io recibe su aviso | Sin lectura nueva |

**Novedad desde el 5-12:** los comandos de mantenimiento `sembrar-sintetico` y `borrar-sintetico` (`despliegue.md`, sección 11) cargan y borran un año de datos inventados y marcados, para mostrar los paneles con movimiento. Solo tocan la base de producción si se pide de forma explícita, y no crean recursos ni cambian el costo.

**Orden para apagar todo sin dejar cobros** (sin cambios): respaldo descargado → Worker → proyecto Pages → servicio y Blueprint de Render → `synctime-rg` → identidades, rol y entornos de GitHub → Brevo, Google, healthchecks.io y cron-job.org → zona de Cloudflare (después de mover los servidores de nombres) → presupuesto → dominio (no renovar). Los datos sintéticos, si quedaron, se van con la base.

## 3. Revisión final de ECC (lo que cambió desde el PR 20)

Dos revisores sobre todo lo que cambió desde `e3f4dd6`: el PR 21 ya fusionado y el trabajo de este cierre (la semilla sintética, el plan ajustado y la regla del lanzador).

| Revisor | Alcance | Críticos | Altos | Medios | Bajos |
|---|---|---|---|---|---|
| `code-reviewer` | Frontend, validador de workflows y evidencia del bloque B | 0 | 0 | 2 | 3 |
| `csharp-reviewer` | `SemillaSintetica.cs`, `Program.cs` y sus pruebas | 0 | 2 | 5 | 7 |

**Corregido con la prueba primero** (y verificado de nuevo por `csharp-reviewer`):

- **Alto 1 (semilla).** El borrado decidía qué era sintético solo porque el teléfono empezara en `91000`, y un móvil real puede empezar así. Ahora hay una sola definición de «cliente sintético», la misma para sembrar y para borrar: tienen que coincidir el teléfono **y** la dirección exactos que genera la semilla, sin correo, sin contraseña y sin cuenta. Para el personal: el dominio de prueba **y** uno de los cinco RUT inventados.
- **Alto 2 (semilla).** Las pruebas no demostraban que el borrado respetara lo real. Ahora, antes de sembrar, la prueba crea un cliente real, uno «parecido» (teléfono `91000…`, sin correo) y un empleado real, y exige que los tres sigan ahí después del borrado. La prueba de rechazo cubre los dos comandos sin la confirmación.
- **Medio (validador).** Si se borraba o se renombraba `.claude/launch.json`, la regla `lanzador-local` pasaba en silencio. Ahora falla (`test_el_lanzador_local_falta`).

- **CI del PR de cierre (9-12).** La primera corrida falló por dos reglas que el trabajo de la semilla no cumplía: la prueba usaba la hora del equipo (`hora-de-pruebas`) y el borrado en masa escribía en tablas auditadas sin declararlo ni dejar rastro (`NingunaEscrituraInvisible_SobreLasTablasAuditadas`). Ahora la prueba usa la fecha de Chile, el borrado registra una fila en la bitácora en la misma transacción (con prueba) y sus siete tablas figuran, con su motivo, entre las escrituras justificadas. En la revisión local del 8-12 esa prueba de arquitectura ya fallaba, y se contó por error entre las de Azurite.

**Pruebas en local (9-12, después de la corrección):** integración 831 de 831; unitarias 926 de 926 (las 11 de `AlmacenEnBlobTests` contra Azurite 3.38.0, la versión de la CI, instalado por npm fuera del repositorio porque este equipo no tiene Docker); validador de workflows 107 de 107 y todas sus reglas en verde. El frontend no cambió desde el PR 21.

**Quedan para la decisión del usuario** (ninguno afecta a lo publicado): de la semilla, la bitácora con las altas sintéticas (es inmutable), el personal sintético activo, el tiempo de espera en la base de 5 DTU, la idempotencia parcial y las fechas de registro de los clientes; del frontend, la versión de los textos legales (ya decidida en el bloque B), el foco tras abrir el mapa, un fragmento del número de prueba antiguo en una prueba y la grafía «Biobío».

## 4. Abierto al cerrar

- **Datos sintéticos en producción: no hay indicios de que se cargaran.** Desde el 1-12 el cortafuegos solo deja entrar a Render, y los comandos se corren desde un equipo, no desde Render. No se contaron filas en la base, porque eso exigía abrir el cortafuegos. Si algún día se cargan, se borran con `borrar-sintetico` antes del primer cliente real.
- **Del plan, para después** (sin cambios): Search Console, la verificación de la marca de Google, las mejoras de diseño y posicionamiento, y DMARC en `quarantine`.
- **De los entregables:** los videos en los espacios reservados de la presentación y la captura de SSMS (D44), con la base local `SyncTime_Pruebas_Script`, que se borra después.
- **Pendiente externo** (D38): el WhatsApp oficial, la revisión legal y el abono y el saldo en los términos, a cargo del dueño; RNFP02 con un cliente real y RNFP04 medido en el uso real.

**Siguiente:** con el visto bueno del usuario, el PR 2 de la fase (lo sube, lo abre y lo fusiona él).
