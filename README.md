# SyncTime · Letreros Herrera

Sistema web del taller Letreros Herrera: portada pública con vitrina, horario y estado del local; portal del cliente para pedir cotizaciones y seguir sus pedidos; y panel del personal para solicitudes, cotizaciones, pedidos, abonos, calendario, mantenedores, reportes y métricas.

En producción: <https://letrerosherrera.cl>

## Estructura

| Carpeta | Qué hay |
| --- | --- |
| `backend/Proyecto-Carteles-herrera-synctime-main/` | API REST en ASP.NET Core 10 (Minimal APIs, EF Core, SQL Server), con sus pruebas unitarias y de integración |
| `frontend/synctimefront/` | Sitio en React 19 y Vite, con pruebas de Vitest y Playwright, y la función de Cloudflare Pages que hace de proxy hacia la API |
| `docs/` | Informe técnico, arquitectura, contrato de la API, base de datos, despliegue, evidencias y plan |
| `scripts/` | Creación del archivo de variables para compose, validadores del CI y pruebas de carga |
| `compose.yaml` | Todo el proyecto en un equipo con Docker (entorno de demostración) |
| `render.yaml` | La API en Render |

## Cómo ejecutarlo

**Con Docker (lo más simple).** Crea el archivo de variables con claves al azar y levanta todo:

```powershell
.\scripts\crear-env.ps1
```

```powershell
docker compose up --build
```

Luego abre <http://localhost:8080>. Los correos de prueba se ven en <http://localhost:8025>. La base es de demostración, con datos inventados.

**Por separado, para desarrollar.** Hace falta el SDK de .NET de `global.json`, Node 20 o superior y SQL Server Express (`localhost\SQLEXPRESS`). La configuración de la API (base de demostración, primer administrador, correo, ingreso facial) está en el [README del backend](backend/Proyecto-Carteles-herrera-synctime-main/README.md) y la del sitio, en el [README del frontend](frontend/synctimefront/README.md).

## Pruebas

```powershell
dotnet test .\backend\Proyecto-Carteles-herrera-synctime-main\LetrerosHerreraSYNCTIMEapi.slnx -c Release
```

```powershell
cd .\frontend\synctimefront; npm test; npm run lint; npm run test:e2e
```

Las de integración crean y borran sus propias bases (`SyncTime_Pruebas_…`). El CI de GitHub corre todo en cada PR, y `main` solo acepta cambios por PR con las comprobaciones en verde.

## Documentos

- [Informe técnico](docs/informe-tecnico.md): qué es, cómo está hecho, calidad, rendimiento y límites.
- [Arquitectura](docs/arquitectura.md): capas, patrones y cómo agregar un módulo.
- [Contrato de la API](docs/api/contrato.md), [OpenAPI](docs/api/openapi.json) y [permisos por rol](docs/api/permisos.md).
- [Base de datos](docs/base-de-datos/): script SQL, diccionario de datos y modelo entidad-relación.
- [Despliegue](docs/despliegue.md): compose, variables, CI/CD, la nube y cuánto cuesta.
- [Seguridad (OWASP)](backend/Proyecto-Carteles-herrera-synctime-main/OWASP.md).
- [Licencias](docs/licencias.md).
- [Trazabilidad de requisitos](docs/plan/trazabilidad.md), [desviaciones](docs/plan/desviaciones.md) y [tablero](docs/plan/tablero.md).

El manual de usuario es un documento Word que se entrega aparte, fuera de este repositorio.
