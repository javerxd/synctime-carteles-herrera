# Despliegue de SyncTime

Estado: **fase 16C-1** (el código y los archivos para la nube gratuita, sin crear ningún servicio), sobre los contenedores de la 16A y el pipeline de la 16B. La guía completa de la nube (Azure SQL, Render, Vercel, respaldos, rotación de claves, licencias) se escribe en la **16C-3**, cuando existan los servicios; lo que sigue es lo que ya está construido y lo que cada pieza necesita.

## 1. Todo el proyecto en cualquier equipo con Docker (compose)

Pensado para que cualquier persona o evaluador clone el repositorio y lo levante sin instalar .NET, Node ni SQL Server.

```bash
./scripts/crear-env.sh          # Windows (PowerShell): .\scripts\crear-env.ps1
docker compose up --build
```

- Sitio: <http://localhost:8080> · Correos de prueba (nada sale a internet): <http://localhost:8025>.
- El script crea `.env` con claves **al azar** (no se sube a git) y muestra una vez la clave de los usuarios de demostración. Usuarios: `dueno`, `admin`, `disenador`, `operario` y `cliente`, todos `@letreria.test`.
- Orden de arranque: `sql` → `migrador` (aplica las migraciones y termina) → `semilla` (datos inventados y termina) → `api` → `web` (nginx). `docker compose down -v` borra los datos.
- Solo se publican el sitio y el buzón de correo, y solo en `127.0.0.1`. La base de datos y la API no son accesibles desde fuera.
- La imagen de SQL Server es solo para amd64 (en Apple Silicon corre emulada) y pide unos 2 GB de memoria libre.
- **Verificación**: `./scripts/verificar-compose.sh` (en un Codespace; el equipo de desarrollo no tiene Docker). Deja la evidencia en `docs/evidencias/compose-<fecha>.md`.
- **Validación estática** (sin Docker): `python scripts/validar-contenedores.py` y `python scripts/test_validar_contenedores.py` (necesitan PyYAML).

## 2. Variables de entorno de la API

Los nombres son los de .NET (`__` separa niveles). Los valores **nunca** se escriben en archivos del repositorio.

| Variable | Qué es | Obligatoria |
|---|---|---|
| `ConnectionStrings__DefaultConnection` | Cadena de conexión. En Azure SQL: `Encrypt=True;Connect Timeout=60` (la base gratuita se pausa sola) | sí |
| `Jwt__Key`, `Jwt__Issuer`, `Jwt__Audience` | Firma de las sesiones | sí |
| `Cors__AllowedOrigins__0` | Origen del sitio, sin barra final, en minúsculas (`https://….pages.dev`) | sí fuera de desarrollo |
| `Sitio__UrlPublica` | Dirección del sitio para los enlaces de los correos y el QR | sí fuera de desarrollo |
| `ForwardedHeaders__Habilitado`, `…__RedesDeConfianza__0`, `…__ProxiesDeConfianza__0`, `…__LimiteDeSaltos` | Qué proxies pueden decir la IP y el protocolo reales (ver 3) | sí detrás de un proxy |
| `BaseDeDatos__ReintentosMaximos` (5), `…__RetardoMaximoSegundos` (30) | Reintentos ante fallos transitorios de Azure SQL; `0` los apaga | no |
| `BaseDeDatos__ArranqueMinutosMaximos` (30), `…__ArranqueEsperaInicialSegundos` (5), `…__ArranqueEsperaMaximaSegundos` (60) | Cuánto insiste, y con qué espera, el arranque en segundo plano mientras la base despierta (ver 7) | no |
| `Almacen__Modo` | `Disco` (compose y desarrollo) o `Blob` (la nube: Azure Blob Storage). **Se declara siempre fuera de desarrollo**: sin él la API no arranca (ver 7) | sí fuera de desarrollo |
| `Almacen__Blob__CadenaDeConexion` | Cadena de conexión de la cuenta de almacenamiento (**secreto**: lleva la clave de la cuenta) | sí con `Blob` |
| `Almacen__Blob__Contenedor` (`archivos`), `…__TiempoEsperaSegundos` (30), `…__ReintentosMaximos` (3) | Contenedor **privado** y tiempos del SDK | no |
| `Correo__Modo` | `Smtp` (compose, desarrollo), `Api` (la nube: HTTPS) o `Bandeja` (solo desarrollo) | no |
| `Correo__Api__Clave` | Clave de la API de Brevo (**secreto**) | sí con `Api` |
| `Correo__Api__Proveedor` (`Brevo`), `…__Url` (`https://api.brevo.com/v3/smtp/email`), `…__UrlLogo`, `…__TiempoEsperaSegundos` (20) | Proveedor, dirección (solo https), logotipo y plazo de cada envío | no |
| `Correo__*`, `Google__ClientId`, `RostroFacial__ClaveCifrado`, `Bootstrap__Admin__*` | Como hasta ahora (README del backend) | según el caso |
| `PORT` | Puerto de escucha (Render lo entrega solo; por omisión 8080) | no |

Fuera de desarrollo, la API **no arranca** si falta `Cors__AllowedOrigins__0`, `Sitio__UrlPublica` o `Almacen__Modo`, si están mal escritos, o si `Almacen__Modo=Blob` no trae su cadena de conexión: es preferible a un sitio que parece funcionar y falla en el navegador (o que guarda los adjuntos de los clientes en un disco que se pierde).

## 3. Detrás de un proxy: IP y protocolo reales

Render y el nginx de compose terminan el HTTPS y hablan HTTP con la API. Sin leer `X-Forwarded-For` y `X-Forwarded-Proto`, todos los visitantes comparten la IP del proxy (y su cupo de peticiones) y la redirección a HTTPS entra en bucle. Esas cabeceras las escribe cualquiera, así que solo se leen si vienen de un proxy **declarado**:

- `ForwardedHeaders__Habilitado=true` exige al menos un proxy o red de confianza; una red más ancha que `/8` o una dirección mal escrita impide arrancar.
- `LimiteDeSaltos` es cuántos proxies hay en la cadena (1 por omisión).

### En la nube: Cloudflare Pages delante de Render (16C-2b, D25)

El sitio reenvía `/api/*` a la API con una Pages Function (`frontend/synctimefront/functions/api/[[path]].js`). Para la API quien conecta es la red de Cloudflare, así que la Function envía la IP del visitante (`X-SyncTime-IP-Visitante`) junto con una clave compartida (`X-SyncTime-Clave-Proxy`), descarta las que mande el navegador, no sigue redirecciones y no guarda en caché. La API usa esa IP **solo** si la clave coincide; sin clave, o sin `Proxy__Clave`, se comporta como antes.

| Dónde | Variable | Valor |
|---|---|---|
| Cloudflare Pages | `API_ORIGEN` | `https://<servicio>.onrender.com`, sin ruta ni barra final |
| Cloudflare Pages | `PROXY_CLAVE` (secreta, cifrada) | la misma que en Render |
| Render | `Proxy__Clave` | la misma que en Cloudflare |

La clave la generas y la pegas tú en los dos paneles; nunca va al repositorio ni al chat. En PowerShell, esto la deja en el portapapeles sin mostrarla:

```powershell
$b = New-Object byte[] 36; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Set-Clipboard ([Convert]::ToBase64String($b))
```

Si la Function no tiene `API_ORIGEN` o `PROXY_CLAVE`, responde 503 con el código `proxy_sin_configurar` (falla a la vista, no en silencio). Del lado de la API, el registro de Render avisa al arrancar si falta `Proxy__Clave` y, como mucho cada 10 minutos, si llega una clave que no coincide. **Rotar la clave:** cambiarla en Render y en Cloudflare y volver a desplegar ambos; entre uno y otro, todos los visitantes comparten el límite de intentos.

- **Pendiente de la 16C-3 (medir, no suponer):** entrar por el sitio y comprobar en Auditoría que la IP guardada es la del visitante; luego llamar directo a Render con una cabecera `X-SyncTime-IP-Visitante` inventada y sin clave, y comprobar que **no** se guarda. Los valores `ForwardedHeaders` de `render.yaml` siguen provisionales.
- El plan gratuito de Cloudflare permite 100.000 solicitudes de Functions al día; solo `/api` las usa.

**Al crear el proyecto de Cloudflare Pages (16C-3):**

| Ajuste | Valor | Por qué |
|---|---|---|
| Carpeta raíz y salida | `frontend/synctimefront`, `dist` | |
| Orden de construcción | `npm ci --ignore-scripts && npm run build` | Como hacía antes la configuración de Vercel: los paquetes no ejecutan guiones al instalarse |
| `SKIP_DEPENDENCY_INSTALL` | `true` | Si no, Cloudflare instala por su cuenta antes de la orden |
| `NODE_VERSION` | `24.22.3` | La misma del `Dockerfile` |
| `API_ORIGEN` y `PROXY_CLAVE` | **solo en Production**, nunca en Preview | Cualquier rama genera una vista previa; con las variables ahí, una rama podría hacer que la Function revele la clave, y escribiría en la API de verdad |
| Fecha de compatibilidad | la del día en que se crea | Con una anterior a 11-11-2024, `cache: 'no-store'` falla y todo `/api` respondería 502 (fecha sin confirmar en la documentación) |
| «Fail open / closed», si aparece | **Fail closed** | Agotada la cuota diaria, en «open» `/api` devolvería la página principal con estado 200 (no pude confirmarlo en la documentación) |

**Comprobar en la 16C-3:** `curl -I https://<sitio>/assets/no-existe.js` debe responder 404 y **no** traer `max-age=31536000`. Si lo trae, un archivo que faltó durante un despliegue quedaría roto un año en ese navegador y hay que cambiar `_headers`.
- `public/_headers` pone las cabeceras de seguridad del sitio (no se aplica a `/api`, que las pone la API) y `public/assets/404.html` evita que un archivo de `/assets/` que ya no existe se entregue como la página principal. **No** agregar un `404.html` en la raíz: se perderían las rutas de la aplicación.

## 4. Migraciones

La API **nunca** migra sola fuera de desarrollo (a propósito: con respaldo previo). Se aplican con el **migrador** (`efbundle`, imagen `--target migrador`), una vez, a mano:

```bash
docker build --target migrador -t synctime-migrador ./backend/Proyecto-Carteles-herrera-synctime-main
docker run --rm --env-file <variables> synctime-migrador
```

El migrador arma la aplicación para conocer el contexto, así que necesita las mismas variables que la API (cadena de conexión, `Jwt__*`, `Cors__*`, `Sitio__UrlPublica`). **Contra una base real: respaldo antes, con tu permiso.**

### Migración de hora de Chile (`20261122073024_HoraDeChileEnLaBase`)

Cambia el valor por defecto de 8 columnas de fecha (clientes, catálogo, cartel, solicitudes, cotizaciones, pedidos y pagos ×2) de `SYSDATETIME()` (hora local del servidor) a la hora de Chile calculada desde UTC, porque Azure SQL y los contenedores corren en UTC. No modifica ninguna fila. **Está escrita y probada, pero NO aplicada a ninguna base real ni a la demo:** queda para la 16C con respaldo y permiso.

> Aviso: la base de demostración de desarrollo (`…_Demo`) y las bases de pruebas **migran solas** al arrancar la API en desarrollo. Arrancar la API local contra `LetreriaLosHerreraDB_Demo` aplicará esta migración a esa base (no toca datos; se deshace con `dotnet ef database update 20261121161200_GoogleParaPersonal`). La base real (`LetreriaLosHerreraDB`) nunca migra sola.

## 5. Salud

- `/salud`: el proceso responde (no consulta la base). La usa el `HEALTHCHECK` de la imagen y Render.
- `/salud/lista`: además consulta la base. **No** se usa como chequeo periódico de Render: gastaría la cuota gratuita de Azure SQL y la mantendría despierta.
- `/salud/correo`: estado de los avisos por correo (degradado, nunca «fallo»).

## 6. Pipeline de CI/CD (fase 16B, RNFO15)

Tres workflows en `.github/workflows/`. Las reglas que cumplen (acciones fijadas por SHA, permisos mínimos, sin secretos, publicar solo si todo pasa) las comprueba `python scripts/validar-workflows.py` (85 pruebas de «fallo a propósito» en `scripts/test_validar_workflows.py`).

| Workflow | Cuándo corre | Qué hace |
|---|---|---|
| `ci.yml` | Cada subida de cualquier rama, etiquetas `v*` y a mano | `estatica` (validadores en Python), `backend` (compila, 749 unitarias y 768 de integración contra un SQL Server 2022 en contenedor con el reloj en UTC, vulnerabilidades de NuGet), `frontend` (lint, Vitest 981, build, presupuesto de peso, `npm audit`), `secretos` (gitleaks sobre todo el historial, con una autoprueba que planta un secreto), `imagenes` (construye API, migrador y frontend una sola vez, prueba lo básico y las analiza con Trivy), `compose` (`docker compose up` real con `verificar-compose.sh`) y `publicar` |
| `migrar.yml` | **Solo a mano** y con aprobación de una persona | Exige la CI en verde en `main` para ese commit, construye el migrador con su propio código, respaldo exportado a Blob Storage y verificado, migración contra Azure SQL y comprobación de que la última migración del código es la de la base y de que `synctime_app` conserva sus permisos recortados; el cortafuegos se cierra siempre |
| `respaldo.yml` | Todos los días 07:17 UTC y a mano | Exporta la base (`.bacpac`), comprueba que sea válida y traiga filas de `__EFMigrationsHistory`, `categorias` y `productos` (si no, no sube, no avisa y no rota), la sube al contenedor privado `respaldos`, avisa a healthchecks.io y borra lo de más de 30 días (nunca baja de 7 copias) |

**`publicar` solo corre si los otros siete pasaron** y solo en `main`, en etiquetas `v*` o en una ejecución manual con `publicar` marcado. Sube las **mismas** imágenes que se analizaron, a `ghcr.io/<usuario>/synctime-{api,migrador,web}`, con la etiqueta `sha-<12 primeros del commit>` (y la versión si es una etiqueta `vX.Y.Z`). **Nunca `latest`.** Es el único job con permiso de escribir paquetes.

### Pruebas de integración contra SQL Server con usuario y clave
`TEST_SQL_SERVER` indica el servidor. Sin más variables, todo sigue como siempre (Windows, `localhost\SQLEXPRESS`). Con `TEST_SQL_PASSWORD` (y `TEST_SQL_USER`, por omisión `sa`) se usa la autenticación de SQL Server, como en el pipeline. Un usuario sin clave es un error, no cae en Windows en silencio. La clave del pipeline se genera al azar en cada ejecución y se enmascara en el registro.

### Análisis y excepciones
- Vulnerabilidades: falla cualquier **alta o crítica con corrección publicada** (imágenes y dependencias; NuGet y npm con sus propias herramientas). Una excepción va en `.trivyignore` con motivo y **fecha de vencimiento** (`exp:AAAA-MM-DD`), y se anota en `docs/plan/desviaciones.md`.
- Secretos: `.gitleaks.toml` extiende las reglas por omisión; las excepciones se documentan ahí.
- Binarios descargados (gitleaks, Trivy): versión fija y suma SHA-256 verificada. Se eligió bajar los binarios y no usar `aquasecurity/trivy-action` por el incidente de marzo de 2026 con sus etiquetas.
- `.github/dependabot.yml` propone cada mes los SHA nuevos de las acciones y las imágenes base de los Dockerfile (no toca NuGet ni npm).

### Qué hay que configurar en GitHub (lo haces tú, en la 16C)
En **Settings → Environments** crear dos entornos:
- `azure-sql-produccion`: **Required reviewers** (tú) y **Deployment branches** solo `main`. Aquí viven los secretos de la migración.
- `azure-respaldo`: sin aprobación (el respaldo es automático), con su propia identidad de Azure y **Deployment branches solo `main`** (si no, cualquiera con escritura podría crear una rama que pida ese entorno y leer la base).

Secretos y variables (solo **nombres**; los valores los cargas tú y nunca pasan por el repositorio):

| Entorno | Secretos | Variables |
|---|---|---|
| `azure-sql-produccion` | `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_SQL_MIGRACION_USUARIO`, `AZURE_SQL_MIGRACION_PASSWORD` | `AZURE_RESOURCE_GROUP`, `AZURE_SQL_SERVIDOR`, `AZURE_SQL_BASE`, `AZURE_STORAGE_ACCOUNT`, `SITIO_ORIGEN`, `SITIO_URL_PUBLICA` |
| `azure-respaldo` | `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_SQL_RESPALDO_USUARIO`, `AZURE_SQL_RESPALDO_PASSWORD`, `HEALTHCHECKS_URL` | `AZURE_RESOURCE_GROUP`, `AZURE_SQL_SERVIDOR`, `AZURE_SQL_BASE`, `AZURE_STORAGE_ACCOUNT` |

Azure se inicia con **OIDC** (credencial federada, sin contraseña guardada) y Blob Storage con ese mismo inicio de sesión (`--auth-mode login`, sin llaves de cuenta). Los dos workflows **se ejecutaron de verdad en la 16C-2** (migración el 27-11-2026; respaldo a mano y programado el mismo día): `docs/evidencias/16c2-azure-2026-11-27.md`.

Como el repositorio usa el formato **inmutable** del sujeto OIDC (repositorios creados después del 15-07-2026), la credencial federada de Azure debe llevar `repo:<dueño>@<id>/<repo>@<id>:environment:<entorno>`; el prefijo exacto lo informa `gh api repos/<dueño>/<repo>/actions/oidc/customization/sub`.

**Respaldo programado:** el cron es 07:17 UTC, pero GitHub lo ha lanzado entre las 16:15 y las 20:20 UTC. Si el respaldo se atrasa o se detiene, la regla de ciclo de vida sigue borrando `respaldos/diario/` a los 90 días: conviene revisar cada semana que haya copias recientes. Además, [en un repositorio público GitHub desactiva solo los workflows programados tras 60 días sin actividad](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows): el respaldo dejaría de correr. Se reactiva en Actions → el workflow → *Enable workflow*, o con `gh workflow enable respaldo.yml`.

### Alarma si faltan respaldos y rutina mensual (decidido el 30-11-2026)

**Alarma (healthchecks.io).** Cuando la copia queda subida y comprobada, `respaldo.yml` visita una dirección secreta. Si pasan 36 horas sin esa visita, healthchecks.io avisa por correo. Cubre cualquier causa: un fallo, un atraso de GitHub o un workflow desactivado. Su plan gratuito (*Hobbyist*) admite 20 comprobaciones; [sus condiciones](https://healthchecks.io/terms/) no restringen el uso comercial, pero permiten cerrar la cuenta sin aviso y no garantizan el servicio.

**Configurada el 30-11-2026** (comprobación en *Up*). **El correo de aviso se probó el 1-12-2026:** llegó al buzón (no a no deseados) con unos 6 minutos de demora. Como GitHub lanza el respaldo con horas de atraso variable, ante un aviso mirar primero si la ejecución solo viene atrasada. Se configura una vez, **lo haces tú**:

1. Crear la cuenta en healthchecks.io.
2. *Add Check*: nombre `respaldo synctime`, **Period 1 day**, **Grace Time 12 hours**; comprobar que la integración de correo esté activa.
3. Copiar la dirección de aviso (`https://hc-ping.com/…`). Quien la tenga puede silenciar la alarma: no va al repositorio ni al chat.
4. En GitHub: *Settings → Environments → azure-respaldo → Add environment secret*, nombre `HEALTHCHECKS_URL`.
5. Con el cambio ya en `main`: *Actions → Respaldo diario → Run workflow*. En healthchecks.io la comprobación debe pasar de *New* a *Up*. **Hasta ese primer aviso la alarma no vigila nada.**

Sin el secreto, el respaldo se hace igual y la ejecución muestra una advertencia. Para probar que el correo llega, bajar un momento el periodo y la gracia, esperar el aviso y volver a 1 día y 12 horas.

**Rutina mensual (Dependabot).** Revisar y fusionar cada mes los PR que abre Dependabot (con la CI en verde). Actualiza las acciones e imágenes base y deja actividad en el repositorio, que es lo que evita (probablemente: GitHub no define qué cuenta como actividad) la desactivación a los 60 días. Si un mes no abre ninguno y la alarma salta, reactivar con `gh workflow enable respaldo.yml`.

### Cómo se usa la migración (16C)
1. **El commit debe estar en `main`** (los workflows de migración y respaldo no corren desde otra rama: ni siquiera piden la aprobación) y **la CI en verde** sobre él: el workflow lo pregunta a GitHub y se detiene si no. El migrador se construye ahí mismo con ese código (16C-2b); ya no se baja de GHCR.
2. **Actions → Migrar la base de datos → Run workflow**, desde `main`; escribir el sha completo y `MIGRAR`.
3. Aprobar el entorno cuando GitHub lo pida. Revisar en el resumen el respaldo guardado y la migración comprobada.
4. Si algo sale mal: el respaldo previo está en `respaldos/premigracion/` (ver «Restaurar un respaldo», sección 8). Conservar la copia de la **primera** ejecución: si se repite la migración, la nueva copia exporta el estado ya a medias.
5. **Con la API ya desplegada**, suspenderla antes de migrar: lo que se escriba después de la copia se pierde al restaurar, y una exportación con escrituras en curso puede no ser consistente. No migrar cerca de la hora del respaldo programado.

### Verificación real de compose en un Codespace
```bash
bash scripts/verificar-compose.sh --limpiar      # levanta todo, recorre el sitio, deja docs/evidencias/compose-<fecha>.md y apaga
bash scripts/fallos-a-proposito.sh               # imagen de la API sin tzdata: debe negarse a arrancar
```
Los guiones se llaman con `bash` porque git guarda los `.sh` sin bit de ejecución.

## 7. La nube gratuita (fase 16C-1)

Render gratuito cambia tres cosas del diseño original; las tres están resueltas **en el código** (sin crear ningún servicio todavía):

### Archivos de los clientes: disco o Azure Blob Storage (H12)

Adjuntos privados, imágenes de la vitrina y reportes exportados pasan por una interfaz (`IAlmacenArchivos`) con dos implementaciones que cumplen **las mismas pruebas de contrato**:

- `Almacen__Modo=Disco`: las carpetas de siempre (`Adjuntos__Carpeta`, `Imagenes__Carpeta`, `Reportes__Carpeta`), escribiendo en un temporal y renombrando. Es lo que usan compose y el desarrollo.
- `Almacen__Modo=Blob`: **un único contenedor privado** (`archivos`) con tres prefijos (`adjuntos/`, `imagenes/`, `exportaciones/`). El nombre del archivo es el mismo `{32 hex}.ext` aleatorio de siempre: ningún dato del cliente va en la dirección. Si el contenedor existe con acceso público (anónimo), la API **se niega a usarlo**; si no existe, lo crea privado. No hay direcciones firmadas ni enlaces directos: los archivos solo salen por la API, que sigue exigiendo sesión y permiso.
- Las descargas son **flujos** (`Results.Stream`): la API no entrega rutas de disco. Las purgas (adjuntos sin registro, exportaciones vencidas) usan la fecha del objeto.
- Render gratuito **no tiene disco persistente**: con `Disco` los archivos se perderían en cada reinicio. Por eso `render.yaml` declara `Almacen__Modo=Blob` y el validador exige que así sea.
- Las pruebas de Blob corren contra **Azurite** (el emulador oficial de Microsoft, `3.38.0`, en un contenedor de la CI), nunca contra la nube. En un equipo sin Azurite se omiten **solo** con `SYNCTIME_OMITIR_BLOB=1`; la CI no lo define y las exige (`validar-workflows.py` lo vigila).
- Paquete nuevo: solo `Azure.Storage.Blobs` (decisión D7).

### Correo por HTTPS (H11, D8)

Render gratuito **bloquea los puertos SMTP 25, 465 y 587**. Con `Correo__Modo=Api` los correos salen por la API transaccional de **Brevo** (`POST https://api.brevo.com/v3/smtp/email`, clave en la cabecera `api-key`), detrás de la misma interfaz (`IEnviadorCorreo`) y de la misma cola con reintentos que el SMTP. Lo que se sabe de Brevo (documentación oficial):

- **No admite imágenes incrustadas (`cid:`)**: el logotipo se pide por una dirección pública (`Correo__Api__UrlLogo`, o por omisión `Sitio__UrlPublica` + `/marca/icono-192.png`); sin dirección, se quita la imagen y el correo sale igual.
- **No se puede autenticar (DKIM/DMARC) un remitente `@gmail.com`**: Brevo cambia esa dirección por una propia para cumplir las reglas de Gmail. Es el riesgo de entregabilidad previsto en D8 (puede caer en spam). Lo ideal es un remitente de un dominio propio; si no se tiene, queda como **límite documentado** y el plan B es Azure Communication Services Email. El remitente (`Correo__Remitente__Direccion`) debe estar **verificado en Brevo** y ser distinto del contacto público del taller.
- **Sin clave de idempotencia**: si la respuesta se pierde después de aceptado el envío, el reintento podría entregar el aviso dos veces. Se prefiere a perderlo.
- Los fallos se clasifican solo por su código HTTP (nunca se guarda el cuerpo del error, que repite el correo del destinatario): 401/403 y 429/5xx detienen el lote y se reintentan sin agotarse; 400 cuenta intentos. `/salud/correo` queda «degradado» si falta la clave.
- El cliente HTTP **no sigue redirecciones** (la clave viaja en una cabecera propia que .NET no retira al redirigir) y `Correo__Api__Url` solo admite `https` (o `http` de localhost, para el servidor simulado de las pruebas). No se hace ninguna llamada real al proveedor en las pruebas.

### Base en pausa y servicio dormido (H13, H14, D10)

- Azure SQL gratuita se **pausa sola** (y, al agotar la cuota, hasta el mes siguiente: D10). Render gratuito **se duerme tras ~15 minutos sin tráfico y despertar tarda cerca de un minuto**, y mientras duerme no corren la cola de correo, las exportaciones ni las purgas. **Límite documentado de RNFP04** (99 % de disponibilidad): no se cumple con un servicio que duerme; D9 propone un monitor externo gratuito (se crea en la 16C-3, con permiso) que lo despierte cada 5 a 10 minutos y que **no** despierta la base (`/salud` no la consulta).
- **Arranque tolerante.** Antes, la API se conectaba a la base al arrancar y con la base dormida no levantaba. Ahora, fuera de desarrollo, la revisión de migraciones pendientes, la lectura de los destinatarios de los avisos y la creación del primer administrador corren **en segundo plano**: el puerto se abre de inmediato, `/salud` responde y `/salud/lista` (que sí consulta la base) la despierta. Los pasos reintentan con espera creciente (5, 10, 20, 40 y 60 s) hasta `BaseDeDatos__ArranqueMinutosMaximos` (30); si no despierta, lo registra (solo el tipo del error) y la API **sigue en pie**. Una configuración inválida (por ejemplo la clave del primer administrador) sigue impidiendo arrancar, porque no necesita la base para saberlo.
- **Sitio.** Si el sitio recibe un 502, 503 o 504 **sin el formato de error de la API** (lo que responden la Function de Cloudflare o Render dormido), repite las **lecturas** solo (3, 4, 5, 6, 8 y 10 s…, unos 66 s en total) y muestra «El sistema está despertando» (región viva para lectores de pantalla). Los **envíos** (POST, PUT, PATCH, DELETE) no se repiten solos: no se sabe si el servidor alcanzó a procesarlos y podrían duplicarse. Un error de la API con su código (por ejemplo `google_no_disponible`) no se confunde con un servidor dormido.
- **Pendiente de medir en la 16C-3**: el tiempo real del despertar (Render dormido + base en pausa) y si 512 MB de memoria alcanzan (D16).

## 8. Azure (fase 16C-2): qué existe, cuánto gasta y cómo se borra

| Recurso | Nombre | Notas |
|---|---|---|
| Grupo de recursos | `synctime-rg` (East US) | Todo lo de Azure está aquí, salvo las identidades |
| Servidor y base | `synctime-sql` y `synctime-db` (**Central US**: East US y East US 2 no tenían capacidad) | Oferta gratuita: 100.000 vCore-segundos y 32 GB al mes; al agotarse se **pausa hasta el mes siguiente** |
| Almacenamiento de archivos | `synctimestore2026` (Central US, LRS) | Contenedor privado `archivos`; borrado lógico 7 días. Su contenedor `respaldos` (copias hasta el 30-11-2026) se **borró el 1-12-2026** (sección 9); ya no guarda respaldos ni reglas de ciclo de vida |
| Almacenamiento de respaldos | `synctimerespaldos2026` (Central US, LRS) | Desde el 30-11-2026. Contenedor privado `respaldos`; sin clave de cuenta ni acceso anónimo; borrado lógico 7 días; ciclo de vida de 90 días en `respaldos/diario/` y en `respaldos/premigracion/` |
| Identidades | `synctime-gh-migracion` y `synctime-gh-respaldo` (Entra ID) | Sin secretos de cliente; **no** se borran con el grupo de recursos |
| Rol propio | `synctime-firewall-sql` | Solo reglas de cortafuegos |
| Presupuesto | `synctime-presupuesto-1usd` | Avisa; **no corta** el gasto |

Usuarios de la base (viven dentro de ella; sin inicio de sesión en `master`):

| Usuario | Permisos | Quién lo usa |
|---|---|---|
| `synctime_app` | `db_datareader`, `db_datawriter`, con los `DENY` de la sección 9 (aplicados el 30-11-2026) | La API (16C-3) |
| `synctime_migracion` | `db_owner` de `synctime-db` | `migrar.yml` |
| `synctime_respaldo` | `db_datareader`, `VIEW DEFINITION` | `respaldo.yml` |

- **Cortafuegos:** sin reglas fijas. Los workflows abren una para su propia IP y la cierran siempre. Para entrar a mano: agregar tu IP, trabajar y **borrarla** al terminar.
- **Mientras siga en la oferta gratuita:** [la documentación dice que se pausa tras 15 minutos sin actividad](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-offer-faq) (se observó eso, aunque el recurso muestre 60) y la cuota se mira en Métricas → *Free amount remaining*; cada despertar aislado gasta unos 750 vCore-segundos (medido). **Decidido el 30-11-2026:** pasar a **Basic** de pago; no hacerlo antes de la parada de `docs/plan/fase-16c-2b-plan.md` (sección 7). Esa base no puede volver a la oferta gratuita.
- **Borrar todo:** eliminar `synctime-rg` (antes, descargar los respaldos), borrar las dos aplicaciones en Entra ID y los entornos de GitHub.

### Restaurar un respaldo (probado el 28-11-2026 y el 1-12-2026, esta vez con una copia de la cuenta nueva)

Probado en `localhost\SQLEXPRESS` con `sqlpackage` (viene con Visual Studio). La base restaurada **siempre** con otro nombre; nunca sobre `LetreriaLosHerreraDB`.

1. Descargar el `.bacpac` desde `synctimerespaldos2026` → `respaldos` → `diario` (o `premigracion`), con el método de autenticación «cuenta de Microsoft Entra» (la cuenta no admite clave). Las copias hasta el 30-11-2026 estaban en `synctimestore2026` y se borraron el 1-12-2026. Lleva todos los datos: no copiarlo dentro del repositorio. La descarga desde la cuenta nueva se probó el 1-12-2026.
2. Los usuarios de la base viven dentro de ella: en un SQL Server local hay que activar, **solo mientras se restaura**, `contained database authentication` (sin esto falla con `Msg 12824` y deja una base a medias que hay que borrar):
   ```sql
   EXEC sp_configure 'contained database authentication', 1; RECONFIGURE;
   ```
3. Importar (34 s con la base recién migrada; crecerá con los datos):
   ```powershell
   & "C:\Program Files\Microsoft Visual Studio\18\Insiders\Common7\IDE\Extensions\Microsoft\SQLDB\DAC\SqlPackage.exe" /Action:Import /SourceFile:"C:\ruta\synctime-FECHA.bacpac" /TargetServerName:"localhost\SQLEXPRESS" /TargetDatabaseName:"SyncTime_Restauracion" /TargetTrustServerCertificate:True
   ```
4. Comprobar: última fila de `__EFMigrationsHistory`, número de tablas, triggers y procedimientos, filas por tabla y `DBCC CHECKDB WITH NO_INFOMSGS`. El 1-12-2026 dio 20 migraciones, 36 tablas, 3 triggers, 1 procedimiento, 4 vistas, `CHECKDB` limpio y 134 s de importación (`docs/evidencias/16c2b-cierre-2026-12-01.md`).
   Los **usuarios y sus roles viajan** en el `.bacpac` (sus claves no), y también los **13 `DENY`** de `synctime_app` (comprobación en 0, probado el 1-12-2026).
5. Al terminar: borrar la base temporal y devolver el ajuste:
   ```sql
   EXEC sp_configure 'contained database authentication', 0; RECONFIGURE;
   ```

**Para restaurar en Azure** (**no probado**). Orden recomendado:

1. **Apagar la purga antes de que la API toque una base restaurada o vacía:** `Privacidad__PurgaActiva=false`. A los 5 minutos de arrancar, la purga **borra del almacenamiento los adjuntos de más de 24 horas que no tengan registro en la base**: con una copia antigua se perderían los subidos después (solo quedaría el borrado lógico de 7 días). Conciliar archivos y base antes de volver a encenderla (apagada, tampoco se aplican los plazos de conservación de datos personales).
2. Suspender la API.
3. Probar primero la restauración a un momento reciente que ofrece Azure (botón «Restaurar» de la base).
4. Si hay que usar el `.bacpac`: crear antes una base **nueva y vacía con la oferta gratuita** e importar en ella (si la crea `sqlpackage`, podría quedar con un nivel que cobra). Nunca sobre la base en uso.
5. Poner claves nuevas a los tres usuarios (`ALTER USER [synctime_app] WITH PASSWORD = '…';`, la exportación no las lleva) y apuntar a la base nueva la variable `AZURE_SQL_BASE` y la cadena de conexión de la API.
6. Comprobar los permisos recortados de `synctime_app` (la consulta del final de `docs/base-de-datos/permisos-synctime-app.sql` debe dar 13 filas; `permisos-synctime-app-comprobar.sql` debe dar 0). Viajan en el `.bacpac`, pero se comprueba igual; si faltan, volver a ejecutar el guion.

El `.bacpac` no incluye los archivos de los clientes (van aparte, en el contenedor `archivos`). Con la cuota gratuita agotada tampoco se hacen respaldos hasta el mes siguiente.

## 9. Pendiente de la 16C-2b y la 16C-3

Rumbo decidido el 30-11-2026 (plan: `docs/plan/fase-16c-2b-plan.md`): base **Azure SQL Basic**, frontend en **Cloudflare Pages**, API en **Render Free** despierta con **cron-job.org** (cada 10 minutos contra `/salud`, salvo de 02:00 a 05:00, hora de Chile, para que ya esté despierto antes de las 05:30). El código de la 16C-2b ya está escrito (informe `docs/plan/informes/fase-16c-2b.md`). Los dos cambios en la nube se hicieron el 30-11, cada uno con su parada (evidencia: `docs/evidencias/16c2b-paradas-2026-11-30.md`). El 1-12-2026 se hizo también el borrado del contenedor antiguo (paso 5) y se probaron la restauración, la alarma y `migrar.yml` (evidencia: `docs/evidencias/16c2b-cierre-2026-12-01.md`).

### Cuenta de almacenamiento solo para respaldos (#3, D21) — hecho (pasos 1 a 4 el 30-11, paso 5 el 1-12)

La clave de `synctimestore2026` (que usará la API en Render) alcanzaba también los respaldos. Las copias nuevas ya no; las antiguas se borraron en el paso 5. Durante 7 días (hasta el 8-12-2026) el contenedor borrado aún se puede restaurar, también con esa clave (borrado temporal): las copias no tenían datos reales.

1. **Crear** la cuenta (`synctimerespaldos2026`) en `synctime-rg`, **Central US**, Standard **LRS**, con **acceso anónimo desactivado** y **acceso con clave de cuenta desactivado**; borrado lógico 7 días.
2. Contenedor privado `respaldos`. Regla de ciclo de vida: borrar `respaldos/diario/` y `respaldos/premigracion/` a los 90 días.
3. Permisos, solo en ese contenedor: «Colaborador de datos de Storage Blob» para `synctime-gh-migracion` y `synctime-gh-respaldo`; «Lector de datos de Storage Blob» para ti (para descargar un respaldo; en el portal, método de autenticación «cuenta de Microsoft Entra»).
4. Cambiar la variable `AZURE_STORAGE_ACCOUNT` en los entornos `azure-sql-produccion` y `azure-respaldo`. Lanzar `respaldo.yml` a mano y comprobar la copia en la cuenta nueva.
5. **Otra parada (hecha el 1-12-2026, con tres copias válidas ya en la nueva):** en `synctimestore2026`, quitar las dos asignaciones «Colaborador de datos de Storage Blob» del contenedor `respaldos`, eliminar el contenedor y quitar sus dos reglas de ciclo de vida. Quedan `archivos` y `$logs`, sin reglas. Las copias antiguas solo traían las tablas de las migraciones y no se descargó ninguna.

Costo: centavos al mes. El paso 5 se deshace durante 7 días desde el portal (Contenedores → «Mostrar contenedores activos y eliminados» → «Restaurar contenedores»); las asignaciones de rol no vuelven solas y ningún workflow las usa. Los pasos 1 a 4 se deshacen devolviendo la variable a `synctimestore2026`, pero ya no hay respaldos allí.

### Permisos recortados para `synctime_app` (#4, D22) — aplicados el 30-11-2026

Resultado: 13 filas `DENY`, la comprobación en 0 y el cortafuegos sin reglas. Los pasos quedan para repetirlos tras una restauración o si `migrar.yml` lo pide.

`docs/base-de-datos/permisos-synctime-app.sql`: la aplicación no puede reescribir `__EFMigrationsHistory`, ni borrar la bitácora, ni cambiar nada de ella salvo la IP (la purga de los 90 días). Probado en una base temporal local (`Fase16c2bPermisosTests.cs`).

1. Entrar a `synctime-db` (editor de consultas del portal) con la cuenta administradora, agregando tu IP al cortafuegos.
2. Pegar y ejecutar el guion completo. La consulta del final debe dar **13 filas** `DENY`.
3. **Quitar la regla del cortafuegos.**

Se deshace con `permisos-synctime-app-deshacer.sql`. Una migración que **vuelva a crear** `auditoria` o `__EFMigrationsHistory`, o que agregue una columna a la bitácora, haría perder parte de estos permisos. `migrar.yml` lo comprueba después de cada migración con `permisos-synctime-app-comprobar.sql` (solo lee; lo correcto es **0**; también ve un `ALTER` o una vista sobre esas tablas) y queda en rojo: se vuelve a ejecutar el guion (con la columna nueva agregada, si la hay).

Sin ellos, `migrar.yml` migra y después queda en rojo. El paso de comprobación se vio correr contra Azure el 1-12-2026 (ejecución 46762029101, sin migraciones pendientes): en verde, con los `DENY` puestos. Falta verlo tras una migración con cambios.

### Antes de la 16C-3

- **No desplegar la API contra la oferta gratuita:** consulta la base sola (ahora cada 60 s) y la mantendría despierta. Primero, pasar a Basic (`fase-16c-2b-plan.md`, sección 7).
- Nunca apuntar el cron a `/salud/correo` ni a `/salud/lista` (consultan la base).
- ~~Borrar el contenedor antiguo de respaldos~~ (hecho el 1-12-2026): la clave de `synctimestore2026` que se cargue en Render ya no alcanza ningún respaldo (salvo restaurar el contenedor durante los 7 días del borrado temporal, hasta el 8-12-2026).
- **Mirar el primer respaldo programado en la cuenta nueva** (`gh run list --workflow=respaldo.yml`): es lo único de la 16C-2b que sigue sin comprobarse. Debe pasar la verificación de datos y avisar a healthchecks.io.
- Render dice que su plan Free no es para producción: medir memoria y carga, con plan B.
- **`main` ya está protegido** (ruleset «Proteger main», con las 7 comprobaciones de la CI desde el 1-12-2026): todo cambio entra por PR con la CI en verde, sin segundo revisor ni `CODEOWNERS` (hay un solo desarrollador). Los cambios de la 16C-3 van por rama y PR.
- **Hecho el 3-12-2026:** `empleados` está en `TABLAS_CON_DATOS` de `respaldo.yml` (el primer administrador se creó en la 16C-3), y `validar-workflows.py` lo exige. Las demás tablas que se exigen las llenan las migraciones: detectan una base vacía o equivocada, no la pérdida de clientes o pedidos.

**16C-3:** parada de Basic y presupuesto, Render desde `render.yaml`, Cloudflare Pages (carpeta raíz `frontend/synctimefront`, salida `dist`, variables de la sección 3), origen de Google, cron-job.org, pruebas de humo, carga de 20 usuarios y Lighthouse, tiempo de despertar, guía completa e inventario de licencias.
