# Informe técnico — SyncTime (Letreros Herrera)

Estado al cierre de la fase 17 (6-12-2026). Reemplaza al informe del frontend de octubre, que describía un diseño anterior. Es la fuente técnica del capítulo VII del informe del proyecto, pero no lo reemplaza: aquí está lo que se puede comprobar en el repositorio.

En producción: **https://letrerosherrera.cl**.

## 1. Qué es y qué resuelve

SyncTime es el sistema de Letreros Herrera, un taller de letreros e impresión. Reemplaza el cuaderno, el WhatsApp y la planilla con que se llevaban las solicitudes, cotizaciones y pedidos:

- **Portada pública.** Vitrina de trabajos reales, horario y cartel «abierto / ausente», mapa, contacto y código QR.
- **Clientes.** Se registran con correo o con Google, envían solicitudes con medidas, opciones y adjuntos, aprueban o rechazan cotizaciones y siguen sus pedidos. Pueden descargar sus datos o dar de baja su cuenta.
- **Personal** (dueño, administrador, diseñador y operario, cada uno con sus permisos):
  - registra solicitudes presenciales;
  - cotiza con materiales, mano de obra y otros costos;
  - lleva los pedidos con su estado operativo y su estado de pago, abonos, calendario y cobranza;
  - mantiene el catálogo;
  - ve indicadores y exporta reportes en Excel, PDF y CSV.
- **Dueño y administrador.** Pueden entrar al panel con el rostro, con prueba de vida.
- **Transversal.** Avisos por correo en cada cambio de estado, bitácora de auditoría inmutable, y consentimientos con su versión.

## 2. Arquitectura

```text
Navegador ── https://letrerosherrera.cl ──► Cloudflare Pages (React, estático)
                                              │  /api/* por una Function que agrega la IP real y una clave compartida
                                              ▼
                                         Render (API .NET 10 en Docker) ──► Azure SQL Database (Basic)
                                              │                         └─► Azure Blob Storage (archivos de los clientes)
                                              └─► Brevo (correo por HTTPS) · Google (validar el ingreso)
```

**Backend.** Se organiza en capas (RNFO10; detalle y reglas en [`docs/arquitectura.md`](arquitectura.md)):
- **API:** `Endpoints/`, `Api/`, `Middleware/`.
- **Negocio:** `Negocio/`, `Services/`, `Security/`.
- **Datos:** `Datos/`, `Models/`, `Migrations/`.

Una prueba de arquitectura lee el código y falla si un endpoint consulta la base directamente o si el negocio conoce HTTP o Entity Framework. En la fase 17 se migró el último módulo anterior a esta regla (`AuthApi.cs`), y la lista de excepciones quedó vacía.

**Patrones.** Repository y Unit of Work (`Datos/Repositorio.cs`), inyección de dependencias, cadena de middleware y colas en segundo plano. El correo y las exportaciones nunca hacen esperar la petición.

**Frontend.** React con rutas por rol:
- `src/paginas/` tiene una carpeta por módulo;
- `src/api/` concentra las llamadas a la API, en un solo cliente;
- `src/sesion/` guarda el token solo en memoria, con renovación por cookie;
- `src/estilos/` contiene el sistema de diseño propio en modo claro.

No usa librerías de componentes ni de gráficos: los gráficos son SVG propio.

## 3. Tecnologías

| Capa | Tecnología |
|---|---|
| API | .NET 10 (SDK 10.0.404, fijado en `global.json`), ASP.NET Core Minimal APIs, EF Core 10 con SQL Server, JWT, BCrypt |
| Documentos | DocumentFormat.OpenXml (Excel), PDFsharp-MigraDoc (PDF), SkiaSharp (imágenes y gráficos del PDF) |
| Integraciones | Google.Apis.Auth (ingreso con Google), Brevo por HTTPS y MailKit en local (correo), Azure.Storage.Blobs (archivos) |
| Frontend | React 19, React Router 7, Vite 8 |
| Pruebas | xUnit (unitarias e integración contra SQL Server), Vitest, Playwright con axe |
| Base | SQL Server 2025 Express en desarrollo; Azure SQL Database (Basic, 5 DTU) en producción |
| Infraestructura | Docker (API, migrador y web), `docker compose`, GitHub Actions, Render, Cloudflare Pages y Workers, Azure |

Las licencias de cada dependencia, fuente e imagen están en [`docs/licencias.md`](licencias.md).

## 4. Modelo de datos

**Contenido.** 35 tablas, 4 vistas, 3 triggers y 1 procedimiento, creados con 20 migraciones de EF Core. El modelo de EF Core es la fuente única del esquema.

**Documentos de la base:**
- [diccionario de datos](base-de-datos/diccionario-de-datos.md), con cada tabla y cada columna;
- [modelo entidad-relación](base-de-datos/modelo-entidad-relacion.md);
- [script de creación](base-de-datos/LetreriaLosHerreraDB.sql), que en la fase 17 se comprobó igual a las migraciones ([evidencia](evidencias/17-script-sql-2026-12-06.md)).

**Decisiones que sostienen las reglas del negocio en la base, y no solo en la API:**
- **Estado del pedido y estado de pago independientes.** El estado de pago y el saldo son columnas calculadas a partir del monto abonado, y un trigger mantiene ese monto como la suma de los abonos vigentes. Un pedido solo se cierra entregado **y** pagado.
- **Una cotización pendiente por solicitud y un pedido por cotización**, con índices únicos filtrados.
- **Control de concurrencia.** `row_version` en todo lo que se edita, con `If-Match` en la API.
- **Montos en pesos enteros**, con restricciones CHECK.
- **Fechas.** Las de negocio van en hora de Chile, calculadas desde UTC, porque Azure SQL corre en UTC. Las de seguridad van en `datetimeoffset`.
- **Bitácora inmutable.** Un trigger rechaza todo cambio salvo borrar la IP a los 90 días. En producción, el usuario de la API además tiene `DENY` sobre ella.

## 5. API

- **Contrato.** Una sola versión, `/api/v1`, con 156 operaciones. El contrato está en [`docs/api/openapi.json`](api/openapi.json) y se explica en [`docs/api/contrato.md`](api/contrato.md). Una prueba compara el contrato con las rutas reales y exige que cada una declare quién puede usarla (`x-acceso`).
- **Errores.** Todos usan un mismo formato (`ErrorApi`), con errores por campo en español.
- **Listados.** Tienen paginación, búsqueda y orden, y el orden solo acepta campos de una lista escrita en el código.
- **Escrituras.** Las rutas que crean aceptan `Idempotency-Key`, para que un reintento no duplique nada.
- **Documentación interactiva.** Scalar, solo en desarrollo.

## 6. Seguridad

El detalle, con la prueba de cada control y lo que queda fuera, está en [`OWASP.md`](../backend/Proyecto-Carteles-herrera-synctime-main/OWASP.md). Recorre el OWASP Top 10:2025 y el OWASP API Security Top 10 (2023). En resumen:

- **Acceso.** Cada ruta declara su política. Un cliente solo alcanza lo suyo, y un objeto ajeno responde `404`.
- **Sesión.**
  - JWT corto, con renovación por cookie `HttpOnly`, cabecera anti-CSRF y rotación: un token reutilizado cierra la sesión completa.
  - Límites por IP y por cuenta.
  - Respuesta idéntica si la cuenta no existe o si la contraseña está mal.
- **Datos sensibles.**
  - Contraseñas con BCrypt.
  - Tokens y códigos guardados solo como hash.
  - Rostro cifrado con AES-GCM y nunca como foto.
  - IP de las solicitudes guardada como HMAC.
- **Infraestructura.**
  - Cabeceras de seguridad y CSP; CORS cerrado.
  - La API no arranca en producción con una configuración insegura.
  - El CI busca secretos (gitleaks), vulnerabilidades (NuGet, npm, Trivy) y fija sus herramientas con suma SHA-256.

## 7. Calidad y pruebas

Todas corren en cada PR. `main` está protegido con 7 comprobaciones obligatorias.

| Suite | Qué cubre | Resultado al 6-12-2026 |
|---|---|---|
| Unitarias (xUnit) | Reglas de negocio sin HTTP ni base, arquitectura, generadores de archivos | 911; las 11 de Azure Blob requieren el emulador Azurite y corren en el CI |
| Integración (xUnit + SQL Server) | Cada ruta contra una base temporal creada con las migraciones: permisos por rol, concurrencia, idempotencia, migraciones y la base en UTC | 829 de 829 |
| Vitest | Componentes, reglas del frontend, contenedores y que la interfaz esté en español | 1.061 |
| Playwright + axe | 128 recorridos de pantalla, accesibilidad a 360, 768 y 1440 px en todas las rutas, Google simulado, rostro y red lenta | En el CI |
| Manual | Teclado y lector de pantalla NVDA (22-11-2026, sin hallazgos); Google real en producción (2-12-2026) | Hecha |

**Prueba de las pruebas.** Durante la construcción se introdujeron fallos a propósito en fórmulas, filtros y reglas para comprobar que las pruebas los detectaran. Lo que no detectaban se convirtió en una prueba nueva (`docs/evidencias/fallos-a-proposito-2026-11-22.md`).

## 8. Rendimiento y accesibilidad

- **Carga** (RNFP01). En producción, 20 visitantes simultáneos: el 100 % de las respuestas en 2 s o menos, con un p95 de 303 ms ([`docs/evidencias/carga-16c3.md`](evidencias/carga-16c3.md)). En local, 1.500 clientes y búsquedas en el servidor ([`carga-15a.md`](evidencias/carga-15a.md)).
- **Lighthouse:** en producción, 100 en accesibilidad, buenas prácticas y SEO (fase 16C-3); en la fase 15B, rendimiento móvil de 93 a 100 en las pantallas medidas ([`lighthouse-15b.md`](evidencias/lighthouse-15b.md)).
- **Peso.** El JavaScript inicial está limitado a 150 KB comprimidos, y el CI falla si se pasa. Las imágenes van en WebP, en dos tamaños y con carga diferida.
- **Accesibilidad.** Cumple WCAG 2.2 AA:
  - contraste verificado por prueba;
  - foco visible;
  - textos alternativos;
  - estados anunciados;
  - movimiento reducido.

## 9. Despliegue y operación

La operación completa está en [`docs/despliegue.md`](despliegue.md):
- variables de entorno;
- proxy e IP real;
- migraciones con aprobación y respaldo previo;
- respaldo diario fuera del servidor, con alarma si falta y restauración probada;
- inventario de la nube, con lo que cuesta cada pieza y cómo se borra.

**Costo mensual: unos 5 USD**, que es la base Basic, más el dominio, que se paga una vez al año. El resto está en planes gratuitos:
- Render se mantiene despierto con un Worker de Cloudflare que lo llama cada 10 minutos;
- Brevo envía hasta 300 correos al día;
- el correo del dominio está autenticado con SPF, DKIM y DMARC.

**En local.** `docker compose up` levanta todo. Sin Docker, la API y el frontend corren por separado (ver los README).

## 10. Trazabilidad

[`docs/plan/trazabilidad.md`](plan/trazabilidad.md) recorre las 160 filas: los 159 requisitos del documento más uno añadido. Al cierre: **141 Cumplido, 12 Desviación y 7 Pendiente externo**, sin ninguno «En curso» ni «Pendiente».

- **Las desviaciones** tienen su motivo y su fecha en [`docs/plan/desviaciones.md`](plan/desviaciones.md). La mayor es el asistente de IA, eliminado por decisión del equipo el 20-11-2026.
- **Los Pendiente externo** dependen de terceros o del uso real:
  - el WhatsApp oficial del taller;
  - la revisión legal de los textos;
  - el cronómetro con un cliente real;
  - la disponibilidad medida durante un mes.

## 11. Limitaciones y mejoras futuras

| Tema | Situación | Mejora |
|---|---|---|
| Facturación | El sistema registra el número de factura y lista lo que se debe, pero la factura se emite fuera | Facturación mensual automatizada para clientes habituales (sugerencia de la profesora guía, 12-11-2026) |
| Disponibilidad | Render Free y el Worker no garantizan el 99 % (RNFP04) | Un plan pagado de Render si el uso lo justifica |
| Segundo factor | El personal entra con contraseña, Google o rostro, sin un segundo factor | TOTP para dueño y administrador |
| Alertas | Todo queda registrado, pero solo avisa el presupuesto de Azure y la falta de respaldos | Alertas por intentos fallidos y errores |
| Bandeja de consultas | Las consultas del formulario llegan por correo; no hay bandeja en el panel (RFU32) | Bandeja con «revisada» |
| Contrato | 14 de 156 operaciones detallan sus códigos de respuesta; el resto usa el formato común (RNFP19) | Completar los códigos por operación |
| Compatibilidad | Probado en Chrome, Edge, Brave y Android; falta Safari real (RNFP05) | Probar en un dispositivo Apple |
| Textos legales | Versión 1.1 vigente, sin revisión de un abogado | Revisión legal antes de crecer |
| Posicionamiento | Sitio con 100 en SEO técnico, sin Search Console ni marca verificada en Google | Search Console, verificación de la marca y DMARC en `quarantine` (decidido para después del plan) |
