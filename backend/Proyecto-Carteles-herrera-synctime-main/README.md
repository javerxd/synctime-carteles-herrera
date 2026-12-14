# LetrerosHerreraSYNCTIMEapi

API REST de SyncTime, el sistema del taller Letreros Herrera. ASP.NET Core 10 con Minimal APIs, EF Core y SQL Server.

Lo general del proyecto está en el [README de la raíz](../../README.md) y en el [informe técnico](../../docs/informe-tecnico.md). Aquí va solo lo necesario para ejecutar y probar la API en un equipo de desarrollo.

## Documentos

- `OWASP.md`: riesgos del OWASP Top 10:2025 y del API Security Top 10 (2023), con su mitigación y su prueba.
- `docs/api/openapi.json`: el contrato. Se edita antes de implementar una ruta; `ContratoTests` falla si no coincide con la API.
- `docs/api/contrato.md`: reglas de negocio y lo que devuelve cada ruta.
- `docs/api/permisos.md`: qué puede hacer cada rol, verificado por una prueba.
- `docs/arquitectura.md`: capas, patrones y cómo agregar un módulo.
- `docs/despliegue.md`: variables de entorno, proxy, migraciones en producción, correo por Brevo, Azure y Render.
- `docs/base-de-datos/`: script SQL completo, diccionario de datos y modelo entidad-relación.

## Proyecto

La solución está en `LetrerosHerreraSYNCTIMEapi.slnx`:

- `LetrerosHerreraSYNCTIMEapi/`: la API (`Endpoints/` para HTTP, `Services/` para los casos de uso, `Negocio/` para las reglas puras, `Infraestructura/` para correo, archivos y otros adaptadores).
- `LetrerosHerreraSYNCTIMEapi.UnitTests/`: reglas de negocio y arquitectura, sin base de datos.
- `LetrerosHerreraSYNCTIMEapi.Tests/`: integración; levantan la API contra una base temporal.

## Base de datos

El modelo de EF Core y sus migraciones son la única fuente de verdad del esquema. Todo corre en `localhost\SQLEXPRESS` con autenticación de Windows.

| Base | Para qué | Cómo se usa |
| --- | --- | --- |
| `LetreriaLosHerreraDB_Demo` | Desarrollo y demostración, con datos inventados | `dotnet run` (perfiles `http` y `https`) |
| `LetreriaLosHerreraDB` | La base real | `dotnet run --launch-profile base-real` |
| `SyncTime_Pruebas_…` | Temporales de las pruebas | Las crean y borran las propias pruebas |

La API aplica sola las migraciones pendientes solo en la base de demostración (nombre terminado en `_Demo`) y en las de las pruebas. En cualquier otra solo avisa: hay que respaldarla y aplicarlas a mano.

```powershell
dotnet ef database update --project .\LetrerosHerreraSYNCTIMEapi
```

Reglas:

- Los cambios de esquema se hacen en el modelo y con `dotnet ef migrations add`, nunca con scripts sueltos. Una prueba falla si el modelo cambia sin su migración.
- Si se ejecuta un `.sql` con acentos usando `sqlcmd`, hay que agregar `-f 65001`.
- `dotnet ef migrations remove --force` también revierte la migración en la base configurada: sus tablas y datos se pierden.

## Datos de demostración

Primero se define la contraseña que tendrán los usuarios de demostración (`Out-Null` evita que se muestre):

```powershell
dotnet user-secrets set "Demo:Password" "UNA_PASSWORD_PROPIA" --project .\LetrerosHerreraSYNCTIMEapi | Out-Null
```

```powershell
dotnet run --project .\LetrerosHerreraSYNCTIMEapi -- sembrar-demo
```

Crea un usuario por rol (`dueno`, `admin`, `disenador` y `operario`, todos `@letreria.test`), un cliente con cuenta, solicitudes, cotizaciones, 12 pedidos con abonos y la vitrina con las fotos de `docs/imagenes-trabajos/vitrina/`. Se niega a escribir en una base que no termine en `_Demo`, y repetirlo no duplica nada.

## Primer administrador

Si la tabla `empleados` está vacía, la API crea el primero, que es el dueño (fase 20: hay uno solo), con `Bootstrap:Admin` (`Rut`, `Nombre`, `Apellido`, `Telefono`, `Email`, `Password`), configurado con User Secrets. Después del primer arranque hay que borrar la contraseña:

```powershell
dotnet user-secrets remove "Bootstrap:Admin:Password" --project .\LetrerosHerreraSYNCTIMEapi
```

## Ingreso facial

Opcional, solo para el dueño y el administrador, y siempre junto a la contraseña: una foto puede suplantar a una persona. El diseño y sus riesgos están en la sección 7 de `docs/api/contrato.md`. Necesita una clave de 32 bytes; este comando la genera y la guarda sin mostrarla:

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); dotnet user-secrets set "RostroFacial:ClaveCifrado" ([Convert]::ToBase64String($b)) --project .\LetrerosHerreraSYNCTIMEapi | Out-Null
```

Sin clave, la API funciona igual y solo el ingreso facial queda deshabilitado. Si la clave cambia, cada persona debe volver a activar su rostro.

## Correo

Los correos pasan por una cola en la base con reintentos; ninguna operación espera ni falla por el correo. `Correo:Modo` elige cómo salen:

- `Bandeja` (desarrollo): cada correo queda como `.eml` en `bandeja-correo/` y se ve en `https://localhost:7112/dev/bandeja`. No sale nada del equipo.
- `Smtp`: envío por SMTP, con `Correo:Smtp:Usuario` y `Correo:Smtp:Password` en User Secrets.
- `Api`: la API transaccional de Brevo, la que usa producción (ver `docs/despliegue.md`).

`GET /salud/correo` responde `degradado` si hay avisos fallidos o atrasados, falta configuración o no hay destinatarios.

## Configuración

Los valores por omisión están en `LetrerosHerreraSYNCTIMEapi/appsettings.json`, y lo de desarrollo en `appsettings.Development.json`. En producción se escriben como variables de entorno, con `__` en vez de `:` (la lista de Render está en `docs/despliegue.md`, sección 2).

| Sección | Para qué |
| --- | --- |
| `ConnectionStrings:DefaultConnection` | La base |
| `Jwt` | Clave, emisor, audiencia y duración del token (15 minutos por omisión) |
| `Sesion` | Horas de sesión del personal y días del cliente |
| `Sitio:UrlPublica` | La dirección de la web; sin ella no salen los enlaces de los correos |
| `Cors:AllowedOrigins` | Orígenes permitidos, nunca `*` |
| `ForwardedHeaders` | Proxies de confianza, para leer la IP real |
| `RateLimiting` | Límites por IP, por usuario y por cuenta |
| `Correo` | Modo, remitente, destinos de los avisos, topes por hora y la cola |
| `Google:ClientId` | Ingreso con Google; vacío lo desactiva |
| `RostroFacial` | Clave y umbrales del ingreso facial |
| `Almacen`, `Imagenes`, `Adjuntos` | Dónde se guardan las imágenes y los archivos de los clientes (disco o Azure Blob Storage) |
| `Solicitudes` | La regla contra solicitudes falsas y la clave de la huella de la IP |
| `Privacidad` | La purga diaria de datos personales vencidos |
| `Bootstrap:Admin` | El primer administrador (ver arriba) |

## Pruebas

```powershell
dotnet test .\LetrerosHerreraSYNCTIMEapi.slnx -c Release
```

Las de integración usan `localhost\SQLEXPRESS` (otro servidor con la variable `TEST_SQL_SERVER`) y solo crean y borran bases cuyo nombre empieza por `SyncTime_Pruebas_`: nunca tocan la base real ni la de demostración. Las de Azure Blob Storage necesitan Azurite y corren en el CI.

## Secretos

Las claves (JWT, base de datos, correo, Google, almacenamiento) van en User Secrets en desarrollo y en variables de entorno en producción. Nunca en el código ni en GitHub: gitleaks las busca en cada PR.
