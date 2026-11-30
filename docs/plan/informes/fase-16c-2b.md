# Informe de la fase 16C-2b — Ajustes para operar 24/7 y seguridad pendiente

Fecha: 30-11-2026 · Estado: **construida, en revisión** (sin commit ni push) · Plan: `docs/plan/fase-16c-2b-plan.md` (D20 a D27, aprobado el 30-11) · **No se creó, cambió ni borró nada en la nube** · No se empezó la 16C-3.

Requisitos tocados: **RNFE03** (HTTPS y HSTS en el sitio nuevo), **RNFP07** (el límite por IP sigue contando por visitante detrás de Cloudflare), **RNFP09** (respaldos: falta crear la cuenta aparte), **RNFP01** y **RNFP04** (se miden en la 16C-3), **RNFO15** (cambia `migrar.yml`).

## 1. Qué se construyó

| Parte | Qué | Estado |
|---|---|---|
| A | `render.yaml`: las colas revisan la base cada 60 s; `Proxy__Clave` como secreto | Hecho |
| B | Pages Function que reenvía `/api` con la IP del visitante y la clave (D25); la API usa esa IP solo si la clave coincide; `public/_headers`; `public/assets/404.html`; `vercel.json` borrado (D27); validador y pruebas | Hecho; **sin probar en Cloudflare** |
| C #2 | `migrar.yml` construye el migrador con su propio código, sin GHCR ni `packages` | Hecho; **sin ejecutar** (no hay Docker aquí) |
| C #3 | Cuenta de almacenamiento solo para respaldos | **Solo el procedimiento** (`docs/despliegue.md` sección 9): espera tu «sí» |
| C #4 | Guion `DENY` para `synctime_app` y su vuelta atrás | Probado en base temporal local; **sin aplicar en Azure**: espera tu «sí» |

**Añadido sin estar en el plan:** `migrar.yml` ahora exige que la CI haya quedado en verde en `main` para ese commit. Antes lo garantizaba la imagen publicada; al construir dentro del workflow se habría perdido.

## 2. Verificación

Las pruebas se escribieron antes del código y fallaron primero.

| Qué | Resultado |
|---|---|
| Backend: unitarias | 863 en verde; 11 de Blob omitidas aquí (corren en la CI con Azurite) |
| Backend: integración | 822 en verde (en este equipo, SQL Server Express) |
| Frontend: Vitest, lint y build | 1028 en verde; lint y build sin errores; presupuesto de peso cumplido. Una prueba de abonos (sin cambios) falló una vez con el equipo ocupado y pasó sola y en la corrida siguiente |
| Validadores | Contenedores y workflows en verde; 58, 70 y 21 pruebas de «fallo a propósito» |
| Orden de los dos pasos que leen la IP | Invertido a propósito: la prueba falla (luego restaurado) |
| Pasos de shell de los workflows | Sin errores de sintaxis (`bash -n`) |
| Consulta de la CI en verde | Probada con `gh` contra el repositorio: responde 1 para `main` |

**No verificado:** la Function y `_headers` en Cloudflare, `migrar.yml` con Docker, la IP real a través de Cloudflare y Render, los permisos en Azure y el rendimiento en Basic y Render Free. No se corrieron las pruebas de Playwright: no cambió ninguna pantalla.

## 3. Revisiones de ECC

`security-reviewer`, `database-reviewer`, `csharp-reviewer` y `react-reviewer`: sin hallazgos críticos ni altos.

**Corregido:** aviso en el registro cuando falta la clave del proxy o no coincide; la Function rechaza una clave que no puede viajar en una cabecera y registra la causa de un fallo; los guiones SQL sin `GO` (el editor del portal no lo admite) y con la advertencia de cuándo repetirlos; pruebas que podían pasar sin comprobar lo que decían (orden de los pasos, trigger inexistente, vuelta atrás vacía) o dañar la base de pruebas; documentación de los ajustes de Cloudflare Pages.

**Para decidir (sin tocar), por urgencia:**

1. **IPv6, antes de la 16C-3 (media).** Solo el límite de Google agrupa por bloque /64; en los demás, quien rote direcciones estrena cupo. Venía de antes; con la IP real del visitante pasa a importar.
2. **Comprobar las 13 filas `DENY` desde `migrar.yml`:** una migración que reconstruya la bitácora los borraría sin aviso.
3. **Protección de rama y `CODEOWNERS`** (pendiente desde la 16C-2): sin ella, quien cambie `main` cambia también las comprobaciones.
4. **Bitácora:** `synctime_app` puede insertar filas con fecha antigua (baja; aceptar o cubrir con el trigger).

## 4. Propuesta: que GitHub no desactive el respaldo diario (sin construir)

**El problema.** [En un repositorio público, GitHub desactiva los workflows programados tras 60 días sin actividad](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows). La documentación leída **no define** qué cuenta como actividad ni dice que avise antes.

| Opción | ¿Evita la desactivación? | Costo y riesgo |
|---|---|---|
| **A. Alarma de «no llegó el respaldo»** (healthchecks.io u otro): `respaldo.yml` avisa al terminar bien; si pasan 36 horas sin aviso, te escriben | No, pero te enteras en un día y medio | $0 en su plan gratuito (sin verificar); una cuenta y una dirección secreta en el entorno `azure-respaldo` |
| **B. Que cron-job.org lance el respaldo** (API `workflow_dispatch`) y quitar el `schedule` | En teoría sí: la regla habla de workflows **programados**. Sin confirmar | $0; un token de GitHub guardado en cron-job.org (solo este repositorio, permiso «Actions»), que vence y hay que renovar. Con él se pueden lanzar o desactivar workflows (la migración seguiría pidiendo tu aprobación) |
| C. Rutina: fusionar cada mes el PR de Dependabot | Probablemente (es un commit en `main`) | $0; depende de que lo hagas y de que haya PR |
| D. Que el workflow se reactive solo o haga commits vacíos | Dudoso | **Descartada:** no está documentado que reactivar reinicie el contador, y [el repositorio de la acción más conocida para esto está bloqueado por GitHub por incumplir sus condiciones](https://github.com/gautamkrishnar/keepalive-workflow) |
| E. Repositorio privado | Probablemente | **Descartada:** hasta donde sé (sin verificar), en el plan gratuito se perdería la aprobación obligatoria de la migración |

**Recomiendo A, y además C.** A avisa de cualquier causa (desactivado, fallo de Azure, GitHub atrasado), no solo de esta; hoy nada avisa si el respaldo simplemente deja de correr. Si el repositorio va a quedar sin cambios por meses, agregar B, comprobando antes que un workflow sin `schedule` no se desactiva. Si llega a desactivarse:

```powershell
gh workflow enable respaldo.yml
```

## 5. Lo que necesito de ti

1. Revisar y decidir si hago el commit y subo la rama.
2. «Sí» o «no» a las dos paradas: **cuenta de respaldos** y **permisos en Azure** (`docs/despliegue.md` sección 9).
3. Decidir los puntos de la sección 3 y la opción de la sección 4.

**La CI todavía no ha visto estos cambios.** El `migrar.yml` nuevo se prueba de verdad en la próxima migración.
