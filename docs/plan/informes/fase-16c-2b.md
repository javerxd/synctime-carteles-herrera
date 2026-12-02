# Informe de la fase 16C-2b — Ajustes para operar 24/7 y seguridad pendiente

Fecha: 30-11-2026 · Estado: **APROBADA el 1-12-2026** (fusionada en `main`: PR 7 y PR 8; cierre en el PR de `fase-16c-2b-cierre`) · Plan: `docs/plan/fase-16c-2b-plan.md` (D20 a D27, aprobado el 30-11) · Al construir no se tocó la nube: las paradas y las pruebas en la nube se hicieron después, cada una con tu «sí» (secciones 6 y 7) · No se empezó la 16C-3.

**Actualización del 1-12-2026:** fusionada en `main` (PR 7 y PR 8), las tres paradas hechas y lo que estaba sin comprobar, probado salvo el primer respaldo programado en la cuenta nueva (secciones 6 y 7). Las secciones 1 a 5 describen el estado al terminar de construir.

Requisitos tocados: **RNFE03** (HTTPS y HSTS en el sitio nuevo), **RNFP07** (el límite por IP sigue contando por visitante detrás de Cloudflare), **RNFP09** (respaldos: cuenta aparte creada el 30-11 y restauración desde ella probada el 1-12), **RNFP01** y **RNFP04** (se miden en la 16C-3), **RNFO15** (cambia `migrar.yml`).

## 1. Qué se construyó

| Parte | Qué | Estado |
|---|---|---|
| A | `render.yaml`: las colas revisan la base cada 60 s; `Proxy__Clave` como secreto | Hecho |
| B | Pages Function que reenvía `/api` con la IP del visitante y la clave (D25); la API usa esa IP solo si la clave coincide; `public/_headers`; `public/assets/404.html`; `vercel.json` borrado (D27); validador y pruebas | Hecho; **sin probar en Cloudflare** |
| C #2 | `migrar.yml` construye el migrador con su propio código, sin GHCR ni `packages` | Hecho; **sin ejecutar** (no hay Docker aquí) |
| C #3 | Cuenta de almacenamiento solo para respaldos | **Solo el procedimiento** (`docs/despliegue.md` sección 9): espera tu «sí» |
| C #4 | Guion `DENY` para `synctime_app` y su vuelta atrás | Probado en base temporal local; **sin aplicar en Azure**: espera tu «sí» |

**Añadido sin estar en el plan:** `migrar.yml` ahora exige que la CI haya quedado en verde en `main` para ese commit. Antes lo garantizaba la imagen publicada; al construir dentro del workflow se habría perdido.

### Agregado tras tu revisión (30-11)

| Qué | Cómo quedó |
|---|---|
| IPv6 por bloque /64 | Todos los límites por IP usan la misma función que la regla contra solicitudes falsas. **Corrijo:** esa regla ya agrupaba por /64 desde la fase 7; la revisión y yo dijimos que no |
| Permisos en `migrar.yml` | Paso nuevo tras migrar: `permisos-synctime-app-comprobar.sql` (solo lee) pregunta qué puede hacer de verdad `synctime_app`; si no da 0, queda en rojo. **Hasta aplicar los `DENY`, una migración terminaría en rojo** |
| Alarma de respaldo (opción A) | `respaldo.yml` avisa a healthchecks.io tras guardar la copia; **sin vigilar hasta que crees la comprobación y el secreto** (`docs/despliegue.md` sección 6) |
| Dependabot (opción C) | Rutina mensual documentada; `.github/dependabot.yml` ya abre los PR |
| Pausa del cron | Vuelve a **02:00 a 05:00** (el plan aprobado decía 06:00; se actualizó) |

## 2. Verificación

Las pruebas se escribieron antes del código y fallaron primero.

| Qué | Resultado |
|---|---|
| Backend: unitarias | 863 en verde; 11 de Blob omitidas aquí (corren en la CI con Azurite) |
| Backend: integración | 828 en verde en la corrida completa (este equipo, SQL Server Express), más la prueba de permisos agregada después (15 de 15 en su clase) |
| Frontend: Vitest, lint y build | 1028 en verde; lint y build sin errores; presupuesto de peso cumplido. Una prueba de abonos (sin cambios) falló una vez con el equipo ocupado y pasó sola y en la corrida siguiente |
| Validadores | Contenedores y workflows en verde; 58, 85 y 21 pruebas de «fallo a propósito» |
| Los dos pasos nuevos de los workflows | Ensayados con `curl` y `docker` falsos; `sqlcmd -b` local termina en error si falta `synctime_app` |
| Orden de los dos pasos que leen la IP | Invertido a propósito: la prueba falla (luego restaurado) |
| Pasos de shell de los workflows | Sin errores de sintaxis (`bash -n`) |
| Consulta de la CI en verde | Probada con `gh` contra el repositorio: responde 1 para `main` |

**No verificado:** la Function y `_headers` en Cloudflare, `migrar.yml` con Docker, la IP real a través de Cloudflare y Render, los permisos en Azure y el rendimiento en Basic y Render Free. No se corrieron las pruebas de Playwright: no cambió ninguna pantalla.

## 3. Revisiones de ECC

`security-reviewer`, `database-reviewer`, `csharp-reviewer` y `react-reviewer`: sin hallazgos críticos ni altos.

**Corregido:** aviso en el registro cuando falta la clave del proxy o no coincide; la Function rechaza una clave que no puede viajar en una cabecera y registra la causa de un fallo; los guiones SQL sin `GO` (el editor del portal no lo admite) y con la advertencia de cuándo repetirlos; pruebas que podían pasar sin comprobar lo que decían (orden de los pasos, trigger inexistente, vuelta atrás vacía) o dañar la base de pruebas; documentación de los ajustes de Cloudflare Pages.

**Pendiente de decidir (sin tocar), por urgencia:**

1. **El respaldo no comprueba que traiga datos** (baja, antes de la 16C-3): basta con que pese 2 KB y tenga el modelo. Una base vacía o equivocada daría una copia «válida» y la alarma diría que todo va bien. Se podría exigir datos de alguna tabla; hay que probarlo con una exportación real antes, para no romper el respaldo.
2. **Protección de rama y `CODEOWNERS`** (pendiente desde la 16C-2): sin ella, quien cambie `main` cambia también las comprobaciones.
3. **Bitácora:** `synctime_app` puede insertar filas con fecha antigua (baja; aceptar o cubrir con el trigger).

**Segunda revisión (solo lo agregado):** sin críticos ni altos. Corregido: la comprobación de permisos podía dar 0 con `ALTER`, un permiso de columna en el historial o una vista sobre la bitácora; el paso no explicaba un error de `sqlcmd` ni corría si la migración fallaba a medias; healthchecks.io responde 200 también a una dirección que no existe; y el validador no detectaba varias formas de apagar la alarma o la comprobación.

## 4. Que GitHub no desactive el respaldo diario

**Decidido el 30-11: A y C** (construido; ver «Agregado tras tu revisión»). La comparación que lo sostiene:

**El problema.** [En un repositorio público, GitHub desactiva los workflows programados tras 60 días sin actividad](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows). La documentación leída **no define** qué cuenta como actividad ni dice que avise antes.

| Opción | ¿Evita la desactivación? | Costo y riesgo |
|---|---|---|
| **A. Alarma de «no llegó el respaldo»** (healthchecks.io u otro): `respaldo.yml` avisa al terminar bien; si pasan 36 horas sin aviso, te escriben | No, pero te enteras en un día y medio | $0 en su plan gratuito (sin verificar); una cuenta y una dirección secreta en el entorno `azure-respaldo` |
| **B. Que cron-job.org lance el respaldo** (API `workflow_dispatch`) y quitar el `schedule` | En teoría sí: la regla habla de workflows **programados**. Sin confirmar | $0; un token de GitHub guardado en cron-job.org (solo este repositorio, permiso «Actions»), que vence y hay que renovar. Con él se pueden lanzar o desactivar workflows (la migración seguiría pidiendo tu aprobación) |
| C. Rutina: fusionar cada mes el PR de Dependabot | Probablemente (es un commit en `main`) | $0; depende de que lo hagas y de que haya PR |
| D. Que el workflow se reactive solo o haga commits vacíos | Dudoso | **Descartada:** no está documentado que reactivar reinicie el contador, y [el repositorio de la acción más conocida para esto está bloqueado por GitHub por incumplir sus condiciones](https://github.com/gautamkrishnar/keepalive-workflow) |
| E. Repositorio privado | Probablemente | **Descartada:** hasta donde sé (sin verificar), en el plan gratuito se perdería la aprobación obligatoria de la migración |

A avisa de cualquier causa (desactivado, fallo de Azure, GitHub atrasado), no solo de esta. Queda **B** como reserva si el repositorio va a estar meses sin cambios. Si llega a desactivarse:

```powershell
gh workflow enable respaldo.yml
```

## 5. Lo que necesito de ti

1. Subir la rama, esperar la CI en verde y fusionar.
2. «Sí» o «no» a las dos paradas: **cuenta de respaldos** y **permisos en Azure** (`docs/despliegue.md` sección 9). Los permisos, antes de la próxima migración.
3. Crear la comprobación en healthchecks.io y el secreto `HEALTHCHECKS_URL` (`docs/despliegue.md` sección 6).
4. Decidir los tres puntos de la sección 3.

**La CI todavía no ha visto estos cambios.** El `migrar.yml` nuevo se prueba de verdad en la próxima migración.

## 6. Después de fusionar: paradas hechas (30-11 y 1-12)

La CI de `main` quedó en verde (874 unitarias, 829 de integración, 1028 de Vitest). Detalle y cómo se comprobó cada cosa: `docs/evidencias/16c2b-paradas-2026-11-30.md` y `docs/evidencias/16c2b-cierre-2026-12-01.md`.

| Qué | Estado |
|---|---|
| Cuenta solo para respaldos (`synctimerespaldos2026`) | Creada y en uso desde el 30-11; respaldos a mano en verde |
| Alarma de respaldo (healthchecks.io) | Activa; correo de aviso probado el 1-12 |
| Permisos `DENY` de `synctime_app` | Aplicados en Azure; comprobación en 0 |
| Contenedor antiguo de respaldos | **Borrado el 1-12** (con su parada, antes de cargar la clave en Render) |

Lo que estaba sin comprobar se probó el 1-12 (sección 7), salvo un respaldo **programado** en la cuenta nueva.

### Decisiones sobre los tres puntos de la sección 3 (1-12)

| Punto | Decisión | Estado |
|---|---|---|
| El respaldo no comprueba que traiga datos | Agregar una comprobación simple | `respaldo.yml` exige filas en `__EFMigrationsHistory`, `categorias` y `productos` antes de subir, avisar y rotar. Ensayado con el guion real del paso sobre dos copias exportadas en este equipo: con las filas de las migraciones pasa; sin productos falla. **Ejecutado contra Azure el 1-12** (ejecución 46591179862): verde |
| Protección de `main` | Exigir PR y CI en verde, sin revisor ni `CODEOWNERS` | **Activa desde el 1-12.** El ruleset «Proteger main» existía desde el 22-11 con la lista de comprobaciones vacía; ahora exige las 7 comprobaciones de la CI |
| `INSERT` en la bitácora con fecha antigua | **Aceptado como límite**, sin trigger ni código | Cerrado |

Alcance de la comprobación: esas tablas las llenan las migraciones, así que detecta una base vacía o equivocada, **no** la pérdida de clientes o pedidos. `empleados` se agrega cuando exista el primer administrador. La copia previa de `migrar.yml` no cambió: antes de la primera migración de una base no hay datos que exigir.

## 7. Cierre del 1-12-2026

Lo que estaba «sin comprobar» y cómo salió (evidencia y detalle: `docs/evidencias/16c2b-cierre-2026-12-01.md`):

| Qué | Resultado |
|---|---|
| Verificación de datos del respaldo, contra Azure | Verde (ejecución 46591179862, 32.291 bytes) |
| Correo de la alarma | Llegó al buzón, con unos 6 minutos de demora; plazos repuestos (1 día y 12 horas) |
| Restaurar desde la cuenta nueva | Bien: 20 migraciones, 36 tablas, `CHECKDB` limpio, usuarios con sus roles, 134 s. **Los 13 `DENY` viajan en el `.bacpac`** (comprobación en 0) |
| `migrar.yml` nuevo, sin migraciones pendientes | Verde (ejecución 46762029101, 14 pasos): migrador construido en el workflow, copia previa en la cuenta nueva (32.313 bytes), paso de permisos en verde, cortafuegos cerrado |
| Contenedor antiguo de respaldos | Borrado con tu «sí»: 2 asignaciones de rol, el contenedor y 2 reglas de ciclo de vida. Recuperable 7 días (borrado temporal) |
| Protección de `main` | Activa (sección 6) |

**Sigue sin comprobarse:**

1. **El primer respaldo programado en la cuenta nueva**, con la verificación de datos. El 1-12 a las 20:04 el de ese día aún no corría. Se mira con `gh run list --workflow=respaldo.yml`; si no aparece en uno o dos días, la alarma de healthchecks.io avisará (a las 36 horas del último aviso).
2. Restaurar **de vuelta en Azure** (el procedimiento de `docs/despliegue.md` sigue «no probado»).
3. El borrado por ciclo de vida (90 días) y la rotación (30 días): no hay copias tan antiguas.
4. Una migración **con cambios** con el `migrar.yml` nuevo.
5. La verificación de datos solo detecta una base vacía o equivocada, no la pérdida de clientes o pedidos, hasta agregar `empleados` en la 16C-3.

**Visto bueno del usuario (1-12-2026):** la 16C-2b queda aprobada y cerrada, con el primer respaldo programado como único punto abierto, que se anota en cuanto corra. La 16C-3 empieza en una sesión nueva con la parada de Basic (`docs/plan/fase-16c-2b-plan.md`, sección 7) y la lista «Antes de la 16C-3» de `docs/despliegue.md`.
