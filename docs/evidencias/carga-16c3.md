# Prueba de carga en la nube — fase 16C-3 (D31, RNFP01)

Fecha: 04-12-2026 · Guion: `scripts/carga/carga.mjs --remoto` · Resultado frente a la meta (el 95,0 % de las respuestas en 2 s o menos): **CUMPLE**

## Qué se midió

- Destino: `https://letrerosherrera.pages.dev`, el sitio publicado: cada petición pasa por Cloudflare y su Function, la API en Render y la base en Azure SQL.
- **20 visitantes simultáneos**, solo lecturas públicas (portada, vitrina, filtro por categoría, detalle de un trabajo y el formulario de solicitud, que no se envía). Ninguna cuenta, ningún ingreso, ningún dato creado.
- Ventana medida (UTC): **2026-12-04T03:59:23Z** a **2026-12-04T04:09:23Z** (600 s, más 30 s de calentamiento que no se cuentan). Pausa entre pantallas: 30 a 40 s por persona, la de alguien que lee.
- Todos los visitantes salen de la misma IP, y la API deja 100 peticiones por minuto por IP: por eso la pausa es de lectura real (unas 72 peticiones por minuto previstas). No es una prueba de estrés; veinte personas reales tienen veinte IP.
- Los tiempos incluyen la red desde el equipo que lanzó la prueba (Windows_NT 10.0.26200) hasta Cloudflare, y de ahí a Render (Ohio) y a la base (Central US).

## Resultado

- Respuestas medidas: **727**. Buenas (el código esperado y en 2 s o menos): **727 (100,0 %)** → **CUMPLE**.
- Mediana 241 ms · p95 303 ms · p99 547 ms · máximo 585 ms.
- Límite de tasa (429): 0 · Errores del servidor (5xx): 0 · Sin respuesta: 0 · Respuestas distintas de las esperadas: 0.
- Códigos recibidos: 200 × 727.

### Por ruta (de la más lenta a la más rápida, por p95)

| Ruta | Respuestas | Mediana | p95 | Máximo | Buenas | Inesperadas |
|---|---:|---:|---:|---:|---:|---:|
| `GET /api/v1/catalogo (portada)` | 100 | 240 ms | 536 ms | 568 ms | 100/100 | 0 |
| `GET /api/v1/categorias` | 188 | 245 ms | 397 ms | 560 ms | 188/188 | 0 |
| `GET /api/v1/catalogo?categoria=` | 51 | 246 ms | 391 ms | 525 ms | 51/51 | 0 |
| `GET /api/v1/catalogo (vitrina completa)` | 132 | 245 ms | 280 ms | 585 ms | 132/132 | 0 |
| `GET /api/v1/productos` | 56 | 245 ms | 279 ms | 553 ms | 56/56 | 0 |
| `GET /api/v1/local/estado` | 100 | 242 ms | 279 ms | 555 ms | 100/100 | 0 |
| `GET /api/v1/documentos-legales` | 100 | 168 ms | 230 ms | 469 ms | 100/100 | 0 |

## Notas

- La memoria y la CPU de Render y el DTU de la base durante esta ventana se anotan en la evidencia de la fase 16C-3.
