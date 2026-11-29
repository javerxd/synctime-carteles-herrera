# Informe de la fase 16C-2 — Azure

Fecha: 28-11-2026 · Estado: **construida, en revisión: esperando el visto bueno del usuario** · Evidencia: `docs/evidencias/16c2-azure-2026-11-27.md` · No se empezó la 16C-3.

Requisitos tocados: **RNFP09** (respaldo diario fuera del servidor), **RNFP20** (respaldo y restauración documentados y probados), **RNFO15** (primera ejecución real de `migrar.yml` y `respaldo.yml`), **RNFP04** (la cuota gratuita pasa a ser un riesgo de disponibilidad).

## 1. Qué se hizo

Cada creación se hizo tras una «parada de creación» aprobada por el usuario. Ninguna clave pasó por el asistente ni por el repositorio: el usuario las escribió en el portal y en los secretos de GitHub, y solo se verificaron los nombres.

| Paso | Resultado |
|---|---|
| Suscripción y región | Plan de Azure de pago (no «Students Starter»), compatible con la oferta gratuita. **Central US**: East US y East US 2 sin capacidad |
| 1. Presupuesto | 1 USD al mes con 4 alertas |
| 2 y 3. Grupo, servidor y base | `synctime-rg`, `synctime-sql`, `synctime-db` (oferta gratuita, pausa hasta el mes siguiente al agotar, sin cobro por exceso, cortafuegos sin reglas) |
| 4. Usuarios | Aplicación (lectura y escritura), migración (`db_owner` de la base) y respaldo (solo lectura) |
| 5. Almacenamiento | `synctimestore2026`, contenedores privados `archivos` y `respaldos`, borrado lógico 7 días, ciclo de vida de 30 días en `respaldos/diario/` |
| 6. Identidades | Dos aplicaciones con credencial federada (OIDC), sin secretos; rol propio de cortafuegos y Blob solo en `respaldos` |
| 7. GitHub | Entornos `azure-sql-produccion` (revisor obligatorio, solo `main`) y `azure-respaldo` (solo `main`) |
| 8. Primera migración | Respaldo previo, 20 migraciones (incluida la hora de Chile), catálogo real, comprobación correcta |
| 9. Respaldo | A mano y, el mismo día, el primero programado; ambos en verde |
| 10. Restauración | Probada en `localhost\SQLEXPRESS` con otro nombre: 34 s, datos iguales a Azure, `DBCC CHECKDB` sin errores; procedimiento en `docs/despliegue.md` sección 8 |

## 2. Fallos encontrados y corregidos

| Qué | Cómo se vio | Arreglo |
|---|---|---|
| `az sql server firewall-rule delete` no admite `--yes`: **el cortafuegos habría quedado abierto** | Registro de las ejecuciones programadas anteriores a configurar | PR 3: se quitó el argumento; regla y 2 pruebas |
| El listado de copias leído con `< <(az …)` ocultaba un fallo de `az` | Revisión de seguridad | Pasa por una variable; regla y prueba en rojo antes del arreglo; paso ensayado con un `az` falso en 3 casos. **Falta subirlo** (ver 6) |

Validador de workflows: **63 de 63** pruebas y las reglas en verde en este equipo.

Errores míos durante la fase, ya corregidos: copié mal el identificador de la suscripción de un texto sin cotejarlo con la captura; anticipé un formato antiguo del sujeto OIDC (el correcto era el que generó el portal); y recomendé bajar la pausa automática a 15 minutos, que la oferta gratuita no permite.

## 3. Consumo y costo de Azure

| Dato | Valor |
|---|---|
| Cuota gratuita restante antes del primer respaldo (27-11 07:02 UTC) | **97.420 de 100.000** vCore-segundos (≈ 2.580 gastados en crear, usuarios y migrar) |
| Cuota restante después de los respaldos y la restauración | **Pendiente: captura del usuario** |
| Costo del mes en «Análisis de costos» | **Pendiente: captura del usuario** |
| Almacenamiento | Unos 66 KB en `respaldos` (tres copias al 27-11) |

Estimación sin medir: el respaldo diario, con la pausa de 60 minutos, gastaría entre 56.000 y 76.000 vCore-segundos al mes.

## 4. Lo que no quedó verificado

- La quinta vista que cuenta Azure y no está en la copia (las 4 de la aplicación sí).
- Restaurar de vuelta **en Azure** y la rotación a los 30 días.
- Permisos menores que `db_owner` para el usuario de migración.
- El consumo real y el costo (sección 3).

## 5. Revisiones de ECC

`security-reviewer`: sin críticos, 3 altos. `database-reviewer`: 1 crítico (la cuota, de la 16C-3), 1 alto (la purga al restaurar), sin defectos que bloqueen la migración ni la restauración local. Corregido y anotado en `docs/plan/desviaciones.md` (sección 16C-2).

**Para decidir, por urgencia (no se tocó nada de esto):**

1. **Ciclo de vida a 90 días y plazo para `premigracion/`.** Hoy, si el respaldo falla 30 días, no queda ninguna copia.
2. **Imagen del migrador:** puede suplantarse desde una rama y correría con `db_owner`. Antes de la próxima migración.
3. **Cuenta aparte para los respaldos** antes de dar la clave de almacenamiento a Render.
4. **`DENY` para `synctime_app`** sobre el historial de migraciones y la auditoría.
5. **Revisión obligatoria y `CODEOWNERS`** en `.github/`.

## 6. Lo que necesito de ti

1. Subir la corrección de `respaldo.yml` y estos documentos y fusionar con la CI en verde.
2. Dos capturas: *Free amount remaining* y «Análisis de costos» del mes.
3. Tu visto bueno a la 16C-2, o lo que quieras corregir.

**Antes de la 16C-3 (bloqueante):** la API consulta la base cada 5 y 30 segundos, y la portada cada 60: agotaría la cuota en unos dos días. Hay que cambiar código y revisar D10 (`docs/despliegue.md` sección 9).
