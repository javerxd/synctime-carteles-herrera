# Inventario de validaciones (fase 18, bloque J)

Cada formulario del sistema, campo por campo: la regla de la API (que manda), la de la pantalla (que avisa antes de enviar) y el mensaje que ve la persona. La columna **Prueba** dice dónde se prueba: los nombres `…Tests` son de `LetrerosHerreraSYNCTIMEapi.Tests` (contra la API) o de `LetrerosHerreraSYNCTIMEapi.UnitTests`; los `….test.js(x)` son de `frontend/synctimefront/src/test`.

Levantado del código el 9-12-2026. Si una regla cambia, se cambia aquí, en la API y en la pantalla, y se ajusta su prueba.

## Regla común de los textos

| Dónde | Qué hace | Prueba |
|---|---|---|
| Pantalla, todo formulario hecho con `useFormulario` | Al salir de un campo de texto quita los espacios de los extremos. En `nombre` y `apellido` junta además los espacios repetidos (también tabuladores y espacios duros) en uno. Un texto de solo espacios queda vacío y salta el error de «obligatorio». Las contraseñas no se tocan nunca (`utilidades/limpiarTexto.js`). | `limpiarTexto.test.js`; `cuenta.test.jsx` («fase 18 (J)») |
| API, textos libres | Se guardan recortados (`Limpiar`); un texto de solo espacios cuenta como vacío y, si es obligatorio, responde `400` con el error en su campo. Los largos se cuentan sin los espacios de los extremos. | `ValidacionTests`; `MantenedoresYAvisosTests` («Fase 18 (J)») |
| API, nombres y apellidos de personas | **No se corrigen en silencio**: con espacios en los extremos o dobles responden `400` («Quita los espacios al inicio y al final.» / «Deja un solo espacio entre palabras, hasta 6 palabras.»). La pantalla ya los limpia antes de enviar, así que la persona no llega a verlo; la API protege de los clientes que no son la pantalla. Es la decisión de la fase 12D y se mantiene. | Los mismos casos en los dos lados: `CasosNombre.json` con `ReglaNombreTests` y `reglaNombreCasosCompartidos.test.js` |
| API, nombres de catálogo (categoría, producto, material) | Se recortan al guardar; para detectar duplicados se comparan sin mayúsculas, tildes ni espacios repetidos («ACRILICO  azul» = «Acrílico azul»; la ñ cuenta). | `MantenedoresYAvisosTests` («Fase 18 (J)»); `Fase18CorreccionesTests` |
| Contraseñas | Ni la pantalla ni la API las recortan: un espacio al inicio o al final se rechaza con su mensaje, porque recortarla guardaría otra contraseña. | `Fase18PasswordTests`; `fase18Password.test.jsx`; `limpiarTexto.test.js` |

## Cuentas

### Crear cuenta de cliente (`/cuenta/registro`) y Mi cuenta

| Campo | API | Pantalla | Mensaje | Prueba |
|---|---|---|---|---|
| nombre, apellido | `ReglaNombre`: obligatorio, solo letras, hasta 20 caracteres, un espacio entre palabras, hasta 6 palabras | La misma regla (`utilidades/reglaNombre.js`) y la limpieza común | «Escribe tu nombre.» / «Usa solo letras, hasta 20 caracteres.» | `ReglaNombreTests`; `reglaNombreCasosCompartidos.test.js` |
| telefono | 9 dígitos chilenos | Igual | «Escribe un teléfono de 9 dígitos, por ejemplo 9 1234 5678.» | `CuentasTests`; `cuenta.test.jsx` |
| rut | Opcional; dígito verificador válido | Igual (`utilidades/rut.js`) | «El RUT no es válido. Revisa el número y el dígito verificador, por ejemplo 12.345.678-5.» | `CuentasTests`; `cuenta.test.jsx` |
| direccion | Opcional, hasta 255 | Igual | «La dirección puede tener hasta 255 caracteres.» | `CuentasTests` |
| correo | Formato válido, hasta 254; se guarda en minúsculas | Igual | «Escribe un correo válido, por ejemplo nombre@correo.cl. …» | `CuentasTests`; `cuenta.test.jsx` |
| password | 8 a 72 bytes, con letra y número, sin espacios en los bordes, no común | Igual | Uno por regla («Usa al menos 8 caracteres.», «Agrega al menos un número.», …) | `Fase18PasswordTests`; `fase18Password.test.jsx` |
| repetida (solo pantalla) | — | Igual a la contraseña; como ella, no se recorta | «Las contraseñas no coinciden. Escríbela igual en los dos campos.» | `cuenta.test.jsx` |
| aceptaTerminosYPrivacidad | Obligatoria | Obligatoria, con el foco en la casilla | «Para crear la cuenta debes aceptar los términos y condiciones y la política de privacidad.» | `CuentasYSesionTests`; `cuenta.test.jsx` |

### Ingresar (`/ingresar`), recuperar y cambiar la contraseña

| Campo | API | Pantalla | Mensaje | Prueba |
|---|---|---|---|---|
| correo, password | Obligatorios; credenciales malas dan el mismo `401` al personal y al cliente; límite por cuenta (`429`) | Obligatorios | «Correo o contraseña incorrectos. Revisa los dos y vuelve a intentarlo.» | `Fase18CorreccionesTests` (`IngresoUnico_*`); `Login.test.jsx` |
| tipo (correo con dos cuentas) | `personal` o `cliente`; otro valor, `400` | «Entrar como personal del taller» / «Entrar como cliente» | — | `Fase18CorreccionesTests`; `Login.test.jsx` |
| passwordActual, passwordNueva | La nueva, con la regla de la contraseña | Igual, y la repetida | Como en el registro | `Fase18PasswordTests`; `fase18Password.test.jsx` |

### Personal (mantenedor)

| Campo | API | Pantalla | Mensaje | Prueba |
|---|---|---|---|---|
| nombre, apellido | `ReglaNombre` | Igual, y la limpieza común | «El nombre es obligatorio.» | `ReglaNombreTests`; `mantenedores.test.jsx` |
| rut | Válido y único | Válido | «El RUT no es válido. …» | `MantenedoresYAvisosTests`; `mantenedores.test.jsx` |
| telefono | 9 dígitos | Igual | «Escribe un teléfono de 9 dígitos, …» | `MantenedoresYAvisosTests`; `mantenedores.test.jsx` |
| email | Válido y único; con él se ingresa, también con Google si coincide | Igual | «Escribe un correo válido, por ejemplo nombre@letrerosherrera.cl. …» | `MantenedoresYAvisosTests`; `GoogleFase14cTests` |
| rol | Uno de los roles | Lista cerrada | «Rol inválido. …» | `MantenedoresYAvisosTests` |
| motivo de desactivación | Obligatorio, 3 a 200 sin contar los extremos | Igual | «Escribe el motivo de la desactivación.» | `MantenedoresYAvisosFase9Tests`, `MantenedoresYAvisosTests` («Fase 18 (J)»); `mantenedores.test.jsx` |

## Catálogo, local y contacto

| Formulario y campo | API | Pantalla | Mensaje | Prueba |
|---|---|---|---|---|
| Categoría: nombre | Obligatorio, 2 a 80, único sin importar tildes ni mayúsculas | Igual | «El nombre debe tener entre 2 y 80 caracteres.» | `MantenedoresYAvisosTests`; `mantenedores.test.jsx` |
| Producto: nombre, categoría, precio base | Nombre 2 a 100; categoría activa; precio entero no negativo | Igual | «Elige la categoría.» / «El precio base es un monto en pesos, entero y no negativo.» | `MantenedoresYAvisosTests`; `mantenedores.test.jsx` |
| Producto: medidas fijas u opciones | Medidas fijas **o** límites; hasta los máximos; sin repetidos | Igual (`reglasMedidasYOpciones.js`) | «Un tipo de letrero usa medidas fijas o límites de medida, no los dos.» | `MedidasYOpcionesTests`; `fase12bCatalogo.test.jsx` |
| Material: nombre, unidad, costo | Nombre 2 a 100; costo obligatorio, entero no negativo | Igual | «Escribe el costo unitario aproximado.» | `MantenedoresYAvisosTests`; `mantenedores.test.jsx` |
| Cartel del local: mensaje, regreso | Mensaje obligatorio, hasta 200; regreso hasta 100 | Igual | «El mensaje es obligatorio.» | `MantenedoresYAvisosTests`; `localFase9.test.jsx` |
| Disponibilidad: días y franjas | Los 7 días, una vez cada uno; hasta 28 franjas | Igual (`reglasLocal.js`) | «Envía los 7 días de la semana, …» | `MantenedoresYAvisosTests`; `localFase9.test.jsx` |
| Contacto (portada): nombre, correo, teléfono, asunto, mensaje, privacidad | Obligatorios salvo el teléfono; privacidad aceptada | Igual (`reglasContacto.js`) | «Escribe el asunto de tu consulta.» | `PortadaTests`; `portada.test.jsx` |

## Solicitudes y clientes

| Campo | API | Pantalla | Mensaje | Prueba |
|---|---|---|---|---|
| descripcionGeneral | 10 a 2000 sin contar los extremos | Igual | «Cuéntanos qué necesitas en 10 a 2000 caracteres.» | `SolicitudesTests`, `MantenedoresYAvisosTests` («Fase 18 (J)»); `solicitudes.test.jsx` |
| detalles | 1 a 10 letreros; producto activo; medidas dentro de los límites del producto o una de sus medidas fijas | Igual | «El ancho de «…» debe estar entre … y … cm.» | `SolicitudesFase7Tests`, `MedidasYOpcionesTests`; `solicitudes.test.jsx` |
| adjuntos | Hasta 5; tipos y tamaño permitidos | Igual (`reglasAdjuntos.js`) | «Puedes adjuntar hasta 5 archivos por solicitud.» | `SolicitudesFase7Tests`; `adjuntos.test.jsx` |
| Cliente presencial: teléfono, RUT, correo | Teléfono obligatorio; RUT y correo opcionales y válidos | Igual (`reglasClientes.js`) | «Escribe un teléfono de 9 dígitos, …» | `SolicitudesFase7Tests`; `solicitudes.test.jsx` |
| Rechazo de solicitud: motivo | Obligatorio, 10 a 500 sin contar los extremos | Igual | «Explica el motivo del rechazo en 10 a 500 caracteres.» | `Fase18CorreccionesTests`; `fase18Rechazo.test.jsx` |

## Cotizaciones

| Campo | API | Pantalla | Mensaje | Prueba |
|---|---|---|---|---|
| materiales | Hasta 30, activos; cantidad mayor que 0 y hasta 100 000 con 2 decimales; costo unitario entero de $0 a $100.000.000 | Igual | «Escribe una cantidad mayor que 0 y hasta 100.000, por ejemplo 2,5.» | `CotizacionesYPedidosTests`, `FlujoNegocioTests`; `cotizaciones.test.jsx` |
| costoManoObra, otrosCostos | Obligatorios ($0 si no hay), enteros de $0 a $100.000.000 | En blanco van como $0 | «La mano de obra va en pesos, sin decimales, …» | `CotizacionesYPedidosFase8Tests`; `cotizaciones.test.jsx` |
| costoInstalacion, costoTraslado (fase 18) | Obligatorios ($0 si no hay), enteros de $0 a $100.000.000; suman al total | En blanco van como $0; el cliente ve «Sin costo» | «La instalación va en pesos, sin decimales, …» | `Fase18CorreccionesTests`; `cotizaciones.test.jsx` |
| total | Mayor que $0 y hasta $2.000.000.000 | Igual, junto a la mano de obra | «La cotización debe sumar más de $0: agrega materiales o escribe la mano de obra.» | `CotizacionesYPedidosTests`; `cotizaciones.test.jsx` |
| observaciones | Hasta 2000 | Igual | «Usa hasta 2.000 caracteres.» | `CotizacionesYPedidosTests`; `cotizaciones.test.jsx` |
| Respuesta: decisión, vía, motivo | Decisión y vía obligatorias; motivo hasta 500 | Igual | «Indica por dónde respondió el cliente: …» | `CotizacionesYPedidosTests`; `cotizaciones.test.jsx` |

## Pedidos y abonos

| Campo | API | Pantalla | Mensaje | Prueba |
|---|---|---|---|---|
| idEmpleadoResponsable | Obligatorio y activo | Igual | «Elige a la persona responsable del pedido.» | `CotizacionesYPedidosTests`; `pedidosFase8.test.jsx` |
| fechaEntregaEstimada | Desde hoy (hora de Chile) y hasta 2 años | Igual | «La fecha estimada de entrega debe ser desde hoy y como mucho 2 años adelante.» | `CotizacionesYPedidosTests`; `pedidosFase8.test.jsx` |
| modalidadEntrega, requiereInstalacion, direccionInstalacion | Modalidad válida; en terreno exige instalación; dirección obligatoria salvo retiro, hasta 300 | Igual | «Indica la dirección de entrega o de instalación.» | `CotizacionesYPedidosTests`; `pedidosFase8.test.jsx` |
| costoInstalacionAdicional | Obligatorio, entero desde $0; sin instalación, $0. Lo cotizado ya viene en el monto base (fase 18) | Igual; avisa cuánto cobra ya la cotización | «Sin instalación, el costo de instalación es $0.» | `Fase18CorreccionesTests`; `pedidosFase8.test.jsx` |
| montoBaseTrabajo (al editar) | Entero desde $0; con la instalación, hasta $2.000.000.000 | Igual | «El monto base va en pesos, sin decimales, desde $0.» | `CotizacionesYPedidosTests`; `pedidosFase8.test.jsx` |
| numeroFactura | Hasta 30 | Igual | «El número de factura admite hasta 30 caracteres.» | `CotizacionesYPedidosTests`; `pedidosFase8.test.jsx` |
| Abono: monto, fecha, medio, observación | Monto mayor que $0 y no más que el saldo; fecha no futura ni de hace más de 365 días; medio de la lista; observación hasta 300 | Igual | «El abono va en pesos, sin decimales, y debe ser mayor que $0.» | `PedidoPagoTests`; `pedidosFase8.test.jsx` |
| Pasar a «En proceso» | Exige un abono (H3) | Lo explica y ofrece registrarlo | — | `Fase18CorreccionesTests`; `pedidosFase8.test.jsx` |
| Anulación de pedido o de abono: motivo | 10 a 500 (pedido) y 10 a 300 (abono), sin contar los extremos | Igual | El del motivo | `CotizacionesYPedidosTests`; `pedidosFase8.test.jsx` |

## Pruebas agregadas en la fase 18 (J)

En la pantalla, la limpieza común al salir de un campo: `limpiarTexto.test.js` y el caso del registro en `cuenta.test.jsx`. En la API, `MantenedoresYAvisosTests` («Fase 18 (J)»): un texto obligatorio de solo espacios (también tabuladores y saltos de línea) es vacío en la categoría, el motivo de desactivación y la descripción de la solicitud; los largos se cuentan sin los extremos; `Limpiar` recorta; y la comparación de nombres del catálogo. Las demás reglas ya tenían su prueba en los archivos de la columna **Prueba**; la comprobación (cada campo nombrado aparece en el archivo que lo prueba) está en la sección siguiente.

## Cómo se comprobó

El 9-12-2026, un script recorrió las 49 filas con prueba y buscó el nombre del campo en cada archivo citado. Encontró dos huecos reales (el motivo de desactivación y los nombres del catálogo no tenían prueba unitaria en la API), que se cubrieron con las pruebas de arriba. Las demás filas que el script no reconoció se revisaron a mano: eran nombres de 3 letras (`rut`, `rol`), la contraseña repetida («no coinciden») o filas generales, y todas tienen su prueba.
