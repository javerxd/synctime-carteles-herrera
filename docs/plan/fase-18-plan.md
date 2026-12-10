# Fase 18: correcciones de la revisión con la profesora (plan)

**Estado:** propuesto el 9-12-2026 a las 15:00 y **aprobado por el usuario el 9-12-2026 con la D1**, que vale para todos los equipos donde la persona inició sesión. Aprobar el plan no es construir: después de aprobarlo pregunto antes de empezar.

**Origen:**
- la reunión de revisión con la profesora Guerrero;
- las cuatro observaciones del usuario;
- los tres pedidos del usuario del 9-12:
  - el rostro desde cualquier equipo;
  - borrar los registros que no se usan;
  - las confirmaciones con SweetAlert2.

**Plazo:** la revisión es **hoy, 9-12, a las 18:00**. Hay unas 3 horas para construir, pasar el CI, fusionar y desplegar, así que el plan se divide en dos partes:

- **Parte 1, antes de las 18:00:** bloques A a F. Es lo que se ve al probar el sistema.
- **Parte 2, después de la revisión:** bloques G a K. Cambian el esquema de Azure o son documentos.

**Rama:** `fase-18-correcciones`, que nace de `main` (`35cb389`).

**Cómo se trabaja cada bloque:**
- pruebas primero;
- revisión de ECC al cerrar la parte 1;
- sin commit ni push hasta que el usuario lo pida;
- nada de `git add .`, y `.impeccable/` queda fuera.

## 0. Punto de partida (leído en el código el 9-12)

| Tema | Qué hay hoy |
|---|---|
| Regla de contraseña | Solo el largo: de 8 a 72 bytes (`AuthService.EsPasswordValida`). Ocho espacios pasan |
| Ingreso | Rechaza la contraseña en blanco (`ReglasIngreso.cs:20`). Por eso no se puede entrar con la que se guardó de ocho espacios |
| Alta de personal | El segundo campo es «Tu contraseña actual» (la de quien da el alta), no «repite la contraseña» |
| Recuperación | Busca solo en el tipo de cuenta elegido y responde siempre lo mismo (RNFP13) |
| Mantenedores | No se puede borrar nada; solo activar o desactivar. Solo el personal pide confirmación al desactivar, y no se pide motivo |
| Nombres repetidos | Los ataja el índice único, con la intercalación `Modern_Spanish_CI_AS`: distingue las tildes, así que «Acrílico» y «Acrilico» entran como nombres distintos |
| Rostro | El dueño y el administrador solo pueden ingresar con el rostro desde un equipo que autorizaron con su contraseña (`EquipoAutorizado` y `AutorizarEquipoAsync`) |
| Ciclo | El ciclo existe, pero repartido en tres estados (ver la tabla siguiente) |
| Cotización | Tiene material, mano de obra y otros costos. **Faltan la instalación y el traslado como partidas propias** |
| SweetAlert2 | **Ya está instalado** (11.26.26, MIT) en `frontend/synctimefront` (`package.json` y `package-lock.json` modificados el 9-12). No lo instalé yo. Además hay un `package.json`, un `package-lock.json` y un `node_modules/` sueltos en la **raíz** del repositorio, de las 14:13, que parecen un error. Propongo borrarlos y te pido el «sí» antes |
| CSP | `style-src` ya permite `'unsafe-inline'`, así que SweetAlert2 inyecta sus estilos sin cambiar las cabeceras |

Cómo está repartido hoy el ciclo:

| Qué | Estados |
|---|---|
| Solicitud | solicitado → cotizado → aceptado o rechazado |
| Cotización | pendiente → aprobada o rechazada, con el motivo |
| Pedido | aceptado → en_proceso → terminado → entregado, con fecha estimada y fecha real |
| Pago del pedido | no_pagado → abonado → pagado_total |

## Parte 1: antes de las 18:00

### Bloque A: contraseñas y campos de texto (observaciones 1 y 2)

1. **Una sola regla de contraseña** en `AuthService` y su copia en `reglasCuenta.js`. La contraseña debe:
   - tener entre 8 y 72 bytes, como hoy;
   - no ser solo espacios;
   - no empezar ni terminar con un espacio (los del medio se permiten);
   - tener al menos una letra y un número;
   - no estar en una lista corta de contraseñas comunes, como `admin123`, `12345678` o `password`.

   Los mensajes dicen **qué falta**, por ejemplo «Falta un número» o «No puede empezar ni terminar con un espacio». La pantalla muestra en vivo una lista de lo que se cumple. La regla rige en el registro, la recuperación, el cambio de contraseña, el alta de personal, las credenciales del cliente, `AdminBootstrapper` y `SemillaDemo`.
2. **Las cuentas que ya existen no cambian:** la regla se aplica solo al elegir una contraseña nueva. Compruebo, sin mostrarla, que la contraseña demo cumple la regla nueva. Si no la cumple, te aviso para que la cambies tú.
3. **Alta de personal:**
   - agregar el campo «Repite la contraseña inicial»;
   - cambiar el nombre del campo de confirmación a «Tu contraseña (la de tu cuenta, para autorizar el alta)», con una ayuda clara.
4. **Pruebas:**
   - xUnit de la regla, caso por caso;
   - integración: la recuperación rechaza ocho espacios y el alta rechaza `admin123`;
   - Vitest de los mensajes y del campo para repetir la contraseña.

### Bloque B: mantenedores (profesora y usuario)

Abarca las categorías, los materiales, los tipos de letrero y la vitrina. El personal no se borra nunca, porque queda en pedidos y en la auditoría: solo se desactiva.

1. **Borrar lo que no se usa.** Se puede borrar:
   - una categoría sin tipos de letrero;
   - un material que no esté en ningún tipo de letrero ni en ninguna cotización;
   - un tipo de letrero sin solicitudes, cotizaciones ni vitrina;
   - una publicación de la vitrina, junto con su imagen.

   Si el registro está en uso, el servidor responde 409 con «Tiene registros asociados: desactívalo». Como respaldo, se atrapa la falla de clave foránea (547). El borrado queda en la auditoría por el interceptor (es un `Remove` normal).
2. **Motivo al desactivar**, obligatorio, de 3 a 200 caracteres y nunca solo espacios. Se guarda en el detalle de la auditoría del cambio, así que **no cambia el esquema** y se ve en la pantalla de auditoría. Pasarlo a una columna propia queda para la parte 2 si la profesora lo pide.
3. **Nombres repetidos sin importar mayúsculas, tildes ni espacios dobles.** Antes de guardar, se compara el nombre normalizado con los del mismo mantenedor (las tablas son pequeñas). El índice único se queda tal cual, como respaldo ante dos altas simultáneas.
4. **Asteriscos** en todos los campos obligatorios (reviso los cuatro formularios) y **volver a la lista** después de crear.
5. **Pruebas:**
   - integración: borrar sin uso → 204; borrar en uso → 409; desactivar sin motivo → 400; «acrilico» choca con «Acrílico»;
   - Vitest de cada pantalla.

### Bloque C: confirmaciones con SweetAlert2 (plan del bloque, para tu aprobación)

1. **Paquete.** No hace falta descargar nada: `sweetalert2` 11.26.26 ya está en `frontend/synctimefront/node_modules`, con su entrada en el `package-lock.json`. Me apoyo en eso y no vuelvo a instalar. Si quieres reinstalarlo limpio, te pido permiso con el nombre, el origen y el tamaño.
2. **Módulo único `src/paginas/compartidos/alertas.js`**, con un `Swal.mixin` base:
   - azul `#416ade` para confirmar y gris `#6b7280` para cancelar;
   - botones invertidos, con «Cancelar» a la izquierda (`reverseButtons`);
   - bordes de 10 px;
   - la fuente del sitio;
   - `returnFocus: true`.

   Sus funciones:

   | Función | Qué hace |
   |---|---|
   | `confirmarEliminar(nombre)` | Ícono de advertencia, «¿Eliminar «nombre»?», «Esta acción no se puede deshacer.», botón rojo `#b91c1c` «Sí, eliminar» y el foco en «Cancelar». Devuelve `true` o `false` |
   | `pedirMotivo(titulo)` | Área de texto obligatoria con etiqueta visible y asterisco. `inputValidator` rechaza el texto vacío o de solo espacios, con un largo máximo. Devuelve el motivo sin los espacios de los extremos, o `null` |
   | `confirmarGuardar()` | «¿Guardar los cambios?», con «Sí, guardar». Devuelve `true` o `false` |
   | `avisoExito(texto)` | Aviso breve en la esquina superior derecha, que se cierra solo en unos 2 segundos con barra de progreso. Usa `role="status"` y no roba el foco |
   | `mostrarError(titulo, texto)` | Ícono de error con «Entendido». Es para las respuestas del servidor, como un nombre repetido, un 409 o un registro en uso |

   Los textos van en español y se escapan siempre: uso `text` y `inputLabel`, nunca `html` con datos, para que un nombre no pueda inyectar HTML. Las pantallas **solo importan `alertas.js`**, y una prueba de arquitectura falla si otro archivo importa `sweetalert2`.
3. **Qué reemplazo y qué dejo** (revisé `Dialogos.jsx` y dónde se usa):

   | Hoy | Decisión |
   |---|---|
   | `Confirmacion` para eliminar una cotización (`AccionesCotizacion.jsx`) | **Reemplazar** por `confirmarEliminar` |
   | `Confirmacion` para eliminar un pedido (`FichaPedido.jsx`) | **Reemplazar** por `confirmarEliminar` |
   | `Confirmacion` para desactivar personal (`Zonas.jsx`) | **Reemplazar** por `pedirMotivo`, avisando que se borra su rostro y se cierran sus sesiones |
   | Activar o desactivar en los otros mantenedores, hoy sin confirmación | **Agregar**: `pedirMotivo` al desactivar y `confirmarGuardar` al activar |
   | Borrar en los mantenedores (nuevo, bloque B) | **Agregar** `confirmarEliminar` |
   | Guardar la edición en los mantenedores | **Agregar** `confirmarGuardar` solo al editar un registro que ya existe, no al crear |
   | `Confirmacion` para registrar o retirar la autorización de la vitrina | **Reemplazar** por `confirmarGuardar` y `confirmarEliminar` (retirar) |
   | Cambiar el estado de un pedido (en proceso, terminado), hoy sin confirmación | **Agregar** `confirmarGuardar` con el estado nuevo en el título |
   | Rechazar una solicitud, anular un pedido o anular un abono, que ya piden motivo en un formulario propio | **Dejar** el `Dialogo` (tienen límites, contador y errores en el mismo diálogo) |
   | Registrar un abono o una entrega (monto, fecha, factura, nota) | **Dejar**: son formularios |
   | Aprobar o rechazar una cotización, del dueño (`DialogoRespuesta`) o del cliente (`Seguimiento`) | **Dejar**: tienen opciones y un motivo |
   | Todo lo que pide contraseña: reautenticación, dar de baja la cuenta, avisos del taller, rostro y Google | **Dejar**: SweetAlert2 no debe manejar contraseñas |
   | Reenviar un correo no enviado | **Dejar**: no está en lo que pediste; se puede sumar después |
   | Los errores de las fichas (`AvisoFalla`, «otra persona lo modificó») | **Dejar**: están dentro de la página y llevan el botón «Ver versión actual» |

   `Confirmacion` se queda en `Dialogos.jsx` mientras alguien la use. Si queda sin uso después del cambio, la borro junto con su prueba.
4. **Flujo con la API:** confirmar → llamar → `avisoExito`. Si la API falla, `mostrarError` con el texto del servidor, y ante un 409 se recarga la ficha. Si se cancela, no se llama a la API.
5. **Pruebas primero:**
   - Vitest de cada función de `alertas.js` con `Swal` simulado (`vi.mock('sweetalert2')`): las opciones que recibe y lo que devuelve, confirmando y cancelando, y que `pedirMotivo` rechaza el texto vacío o de solo espacios;
   - por cada pantalla tocada: se pide la confirmación antes de llamar a la API, y no se llama si se cancela;
   - ajustar las pruebas de `Confirmacion` que cambien.
6. **Accesibilidad:**
   - el foco vuelve al botón que abrió el diálogo (`returnFocus`);
   - Esc cancela;
   - el foco empieza en «Cancelar» al eliminar;
   - el título y el texto se leen con lector de pantalla (`role="dialog"`, `aria-labelledby` y `aria-describedby`);
   - el aviso breve usa `role="status"`.

   Lo compruebo en el navegador, en una pantalla, al terminar.
7. **Alcance hasta las 18:00:** los mantenedores, más eliminar una cotización y eliminar o cambiar el estado de un pedido. Si no alcanza el tiempo, las acciones de solicitudes y pedidos pasan a la parte 2.
8. **Revisión de ECC al cerrar el bloque.**

### Bloque D: rostro desde cualquier equipo (usuario)

El registro del rostro queda **tal cual**. Lo que cambia es la exigencia de un equipo autorizado. Hay dos maneras, y elige tú:

- **D1 (recomendada):** cuando el dueño o el administrador inician sesión con su contraseña en cualquier celular o PC, ese equipo queda autorizado solo, sin el paso de «Autorizar este equipo». Desde ahí puede entrar con el rostro.
- **D2:** quitar la exigencia del equipo. El rostro funciona en cualquier equipo, aunque nunca se haya iniciado sesión en él.

**El riesgo de D2:** hoy los intentos fallidos solo cuentan desde un equipo autorizado. Sin esa exigencia, cualquiera que conozca el correo del dueño puede gastarle los intentos y bloquearle el ingreso con el rostro durante el tiempo del bloqueo; la contraseña sigue funcionando. Además, cualquiera puede probar con una foto o un video desde cualquier parte, con los giros como única defensa. D1 conserva la protección y en la práctica funciona igual en cualquier equipo donde ya entraron.

**Decisión (9-12): D1, en todos los equipos.** Si la persona inició sesión con su contraseña en su celular, en su PC y en otros equipos, puede entrar con el rostro en todos ellos.

**Por qué cambia el diseño.** Hoy el rostro guarda **un solo** equipo (`TokenEquipoHash`), así que autorizar un equipo nuevo invalida el anterior. Para no tocar el esquema de Azure, la marca del equipo pasa a ser un **token firmado** que no se guarda en la base:
- **qué lleva:** el id del empleado, el id del rostro y la fecha en que se emitió;
- **cómo se firma:** con HMAC-SHA256 y una clave derivada de la configuración que ya existe, no de Data Protection, porque Render Free reinicia el contenedor y perdería las claves;
- **cuándo se entrega:** al iniciar sesión con la contraseña, y cada equipo guarda el suyo;
- **cuánto dura:** la misma vigencia de hoy;
- **cuándo deja de valer:** si se vuelve a registrar o se revoca el rostro, si el empleado se desactiva o si vence.

**Pruebas:** integración de cuatro casos:
- dos equipos con sesión iniciada entran los dos;
- un equipo sin sesión no entra;
- un token alterado o vencido no entra;
- un rostro registrado de nuevo invalida los tokens viejos.

Además, Vitest del texto de la pantalla de rostro.

### Bloque E: mensaje de la recuperación (observación 4)

- Se mantiene la respuesta igual para todos, por RNFP13 y la enumeración de cuentas, pero el mensaje es más útil: «Si ese correo tiene una cuenta de cliente, te enviamos un código. Revisa también la carpeta de correo no deseado. ¿Eres del taller? Usa *Acceso del personal*.» El personal ve el mensaje inverso.
- **Pruebas:** Vitest de los dos textos.

### Bloque F: datos de prueba en Azure

`SemillaSintetica` ya crea doce meses de solicitudes, cotizaciones, pedidos y abonos con una marca fija, y se borra con el comando inverso, que queda en la auditoría.

- **Cuánto crea:** hoy entre 9 y 24 solicitudes por mes. La profesora pidió unas 5–6 solicitudes y 8 cotizaciones por mes. Propongo bajarlo a 5–8 solicitudes por mes, para que los indicadores cambien de mes a mes sin que parezca inflado.
- **Es un cambio en la nube**, y te pido el «sí» con:
  - qué crea: hasta 45 clientes y 5 personas del taller inventados, con unas 60 a 100 solicitudes en el año y sus cotizaciones, pedidos y abonos;
  - cuánto cuesta: 0, entra en la Basic;
  - cómo se deshace: el comando `--borrar-sinteticos`.
- **Las cuentas de prueba por rol** las creas tú en el portal. Yo te dejo la lista de los roles y los pasos, sin claves en el chat.

### Cierre de la parte 1

1. Pruebas completas: unitarias, integración, Vitest, el validador y el `build`.
2. Revisión de ECC.
3. Commit cuando lo pidas.
4. Tú subes la rama, abres el PR y fusionas con las 7 comprobaciones en verde.
5. Despliegue:
   - Cloudflare Pages se despliega solo;
   - en Render hay que dar «Deploy latest commit». Te lo indico con la ruta exacta de clics.
6. Prueba en `letrerosherrera.cl`.

**Hora límite para fusionar: 17:30.** Lo que no esté listo a las 16:45 pasa a la parte 2.

### Estado de la parte 1 (9-12, tarde)

| Bloque | Estado |
|---|---|
| A, contraseñas | Hecho: regla única, lista de requisitos en vivo y «Repite la contraseña inicial» |
| E, recuperación | Hecho: el mensaje depende del tipo de cuenta, con un enlace a la otra recuperación |
| D, rostro | Hecho: token firmado por equipo, que se entrega al iniciar sesión con contraseña; autorizar un equipo ya no anula los demás. Sin cambio de esquema |
| B, mantenedores | Hecho: eliminar lo que no tiene nada asociado (409 `en_uso`), motivo obligatorio al desactivar (queda en la auditoría), nombres repetidos sin importar mayúsculas ni tildes, leyenda de los obligatorios y volver a la lista tras crear |
| C, SweetAlert2 | Hecho en los mantenedores (desactivar con motivo, activar, editar, eliminar, autorización del logo), en eliminar cotización, en eliminar pedido y en los cambios de estado del pedido. Se carga bajo demanda para no pasar el presupuesto por ruta. Las solicitudes (`FichaSolicitud.jsx`) quedan para la parte 2 |
| F, datos de prueba | Hecho en código: seis meses, de 5 a 8 solicitudes al mes y 20 clientes, con un pedido anulado y uno atrasado sin pagar siempre presentes. La carga en Azure espera tu «sí» |

Pruebas: integración 844/844; unitarias 945/945, sin `AlmacenEnBlobTests`, que piden el emulador Azurite; Vitest 1089/1089, con el presupuesto.

## Parte 2: después de la revisión

| Bloque | Qué |
|---|---|
| G | **Cotización con instalación y traslado** como partidas propias, que se ven aunque valgan 0. El correo lleva el total, con el detalle o sin él, según una opción del dueño. **Cambio de esquema en Azure:** dos columnas `decimal` con valor 0 por defecto. Se deshace borrándolas. Te pido el «sí» antes |
| H | **Ciclo y seguimiento:**<ul><li>la línea de seguimiento ya existe (`Seguimiento.jsx`, con íconos): se le agregan números y los pasos del pedido y del abono;</li><li>la regla «no pasa a *en proceso* sin el abono», si se confirma;</li><li>el indicador con el % de cotizaciones rechazadas, que no existe. Va en el panel como una tarjeta con el número grande, sin gráfico (decidido el 9-12): «38 % rechazadas»; debajo, siempre, «3 de 8 cotizaciones respondidas en diciembre», porque con pocas cotizaciones el porcentaje engaña; y al lado, «▲ 12 puntos frente a noviembre»;</li><li>explicar en el informe que «abonado, en espera» es el pedido *aceptado* con el pago *abonado*</li></ul> |
| I | **Google desde «Iniciar sesión»:** si la cuenta no existe, llevar a «Crear cuenta» con los datos de Google ya puestos, en vez de mostrar un error |
| J | **«Valida cada campo»:** inventario de todos los formularios (campo → regla del servidor → regla de la pantalla → mensaje), con una prueba por regla. Regla común: quitar los espacios de los extremos, rechazar los textos de solo espacios y juntar los espacios dobles en los nombres |
| K | **Documentos, fuera del repositorio:**<ul><li>manual único con una tabla de permisos por rol;</li><li>matriz de requisitos × roles;</li><li>en el alcance, el inventario queda fuera;</li><li>cambio del requisito de contraseña en el informe</li></ul> |
| — | La SweetAlert2 en las pantallas que no alcancen hoy |

## Parte 2: plan detallado (9-12, noche)

Leído en el código antes de escribirlo. Orden propuesto: primero lo que no cambia el esquema ni la nube (H, I, la SweetAlert2 pendiente), después G, que necesita una migración en Azure, y al final J y K. Cada bloque: pruebas primero, sin commit hasta que lo pidas, y revisión de ECC al cerrar la parte.

### H1. Tarjeta «% de cotizaciones rechazadas»

- **Qué mide:** de las cotizaciones **respondidas en el mes** (aprobadas + rechazadas, por su `fecha_respuesta`), cuántas fueron rechazadas. Las pendientes no cuentan: todavía no tienen respuesta.
- **Backend:** una tarjeta más, `rechazo`, en `ServicioIndicadores.ResumenAsync`, con el mismo mecanismo que `conversion` (porcentaje, variación en **puntos** frente al mes anterior) y su detalle `{ rechazadas, respondidas }`. Sin datos en el mes: «Sin cotizaciones respondidas en diciembre», sin porcentaje.
- **Pantalla:** en el inicio del panel (`MetricasInicio.jsx`) y en el dashboard. Número grande «38 % rechazadas»; debajo, siempre, «3 de 8 cotizaciones respondidas en diciembre»; al lado, «▲ 12 puntos frente a noviembre». Sin gráfico. Subir el rechazo **no** se pinta de verde: la flecha lleva texto («más rechazos»), no solo color.
- **Pruebas:** la regla del porcentaje (0 de 0, 1 de 2, redondeo), la tarjeta en el JSON del resumen y la tarjeta en Vitest con el «3 de 8» siempre visible.

### H2. Línea de seguimiento numerada

- `Seguimiento.jsx` y `reglasSeguimiento.js`: cada paso lleva su número (1, 2, 3…) además del ícono y el texto, y se agrega el paso del **pago**: «Sin abono» → «Abono recibido» → «Pagado», con el monto pagado y el saldo.
- Los pasos quedan: 1 Solicitud enviada · 2 Cotización · 3 Pago · 4 Fabricación · 5 Entrega. Los casos detenidos (rechazada, anulado, eliminado) se mantienen.
- La misma línea, numerada, en la ficha del pedido del panel, para que el personal vea lo mismo que el cliente.

### H3. Sin abono no hay fabricación (decidido el 9-12)

La API rechaza `aceptado → en_proceso` cuando el pedido no tiene ningún abono vigente (409 `sin_abono`: «Registra el abono antes de empezar la fabricación»). Vale para **todos** los pedidos, también los directos del mostrador. La ficha del pedido muestra la transición deshabilitada con esa explicación y un botón a «Registrar abono». La semilla sintética se ajusta para no crear pedidos en proceso sin abono.

### H4. «Abonado, en espera»

Texto para el informe (fuera del repositorio): es el pedido en estado *aceptado* con el pago *abonado*; no es un estado nuevo.

### I. Un solo ingreso para clientes y personal (decidido el 9-12)

Hoy hay dos páginas: `/ingresar/cliente` y `/personal/ingresar`. Pasan a ser **una sola**, «Iniciar sesión», sin elegir el tipo de cuenta:

- **Con correo y contraseña:** la API busca el correo en el personal y en los clientes. Si está en uno solo, entra con ese tipo de cuenta. Si el mismo correo está en los dos, pregunta «¿Entrar como personal o como cliente?» antes de pedir de nuevo nada. El mensaje de error sigue siendo el mismo para correo inexistente y contraseña incorrecta (no revela qué cuentas existen) y se mantiene el límite de intentos.
- **Con Google:**
  - Google ya vinculado: entra, como hoy.
  - Google **no** vinculado y su correo (verificado por Google) es el de un empleado **activo** que un administrador ya creó: entra como personal y queda vinculado. Se audita la vinculación. Un correo de personal **desactivado** no entra.
  - Google no vinculado y el correo es de un cliente: como hoy, se explica que vincule Google desde Mi cuenta (la cuenta de cliente tiene contraseña y no se toma sin ella).
  - Correo nuevo: «Completa tu registro» como **cliente**, con los datos de Google puestos. Nadie puede crearse una cuenta del personal: esas las crea solo un administrador.
- **Con rostro:** el botón «Entrar con rostro» sigue en la misma página (solo sirve al dueño y la administración en los equipos autorizados).
- **Rutas antiguas:** `/ingresar/cliente` y `/personal/ingresar` redirigen a la nueva, así los enlaces y el QR siguen sirviendo. «¿Olvidaste tu contraseña?» sigue preguntando el tipo de cuenta (bloque E).
- **Pruebas:** cada caso de la lista anterior en la API y en Vitest, más que el error no distinga correo inexistente de contraseña incorrecta.

### Pendiente de la parte 1: SweetAlert2 en las solicitudes

`FichaSolicitud.jsx`: «Devolver» y «Eliminar» pasan a `alertas.js` (hoy usan su propio diálogo), con las pruebas de «cancelar no llama a la API».

### G. Instalación y traslado en la cotización (cambio de esquema)

- **Esquema:** dos columnas en `cotizaciones`: `costo_instalacion` y `costo_traslado`, `decimal(12,2) NOT NULL DEFAULT 0`. Una migración de EF; las cotizaciones antiguas quedan en 0. El total pasa a ser materiales + mano de obra + otros + instalación + traslado.
- **Pantallas:** las dos partidas se ven siempre en la cotización (también en 0, como «Sin costo»), en el panel, en la vista del cliente y en el PDF.
- **El pedido:** al aprobar, la instalación de la cotización pasa a `costo_instalacion_adicional` del pedido, que ya existe; ya no se escribe dos veces.
- **El correo:** lleva siempre el detalle de cada partida (materiales, mano de obra, otros, instalación y traslado) y el total.
- **Azure:** la migración se aplica con el flujo `migrar.yml` (a mano, con respaldo previo). Te pido el «sí» antes, diciendo qué cambia y cómo se deshace (la migración inversa borra las dos columnas).

### J. «Valida cada campo»

Inventario de todos los formularios (campo → regla del servidor → regla de la pantalla → mensaje) en `docs/requisitos/validaciones.md`, con una prueba por regla que falte. Regla común, en el servidor y en la pantalla: quitar los espacios de los extremos, rechazar los textos de solo espacios y juntar los espacios dobles en los nombres. Es el bloque más largo: si el tiempo no alcanza, el inventario va completo y las pruebas que falten quedan listadas.

### K. Documentos (fuera del repositorio, en `synctime-entregables`)

Manual único con la tabla de permisos por rol; matriz de requisitos × roles; el inventario fuera del alcance; el cambio del requisito de contraseña en el informe; el texto de H4.

### Lo que la parte 2 deja fuera, de la revisión de ECC

Se corrigen en H o J si alcanza: desactivar algo ya inactivo deja otra fila en la auditoría; el foco tras eliminar vuelve al título de la lista; dos altas simultáneas con el mismo nombre. Queda documentado como límite: cambiar la contraseña no anula los equipos autorizados para el rostro (igual hace falta el rostro).

### Estado de la parte 2 (9-12, noche)

| Bloque | Estado |
|---|---|
| H1, H2, H3 | Hechos, con pruebas |
| I | Hecho: página única `/ingresar` (título «Ingresar»), `POST /auth/ingresar`; las rutas antiguas redirigen. El personal entra con Google si su correo es el de su ficha y queda vinculado y auditado |
| SweetAlert2 en solicitudes | Hecho |
| G | Hecho en código: migración `20261210022945_CotizacionInstalacionYTraslado`, correo con cada partida y «Sin costo», pantalla y aviso contra el doble cobro en el pedido. **Falta aplicarla en Azure** (con tu «sí», por `migrar.yml`, que hace el respaldo previo). La API y la pantalla deben desplegarse juntas: la API nueva exige los dos montos y una pantalla vieja recibiría `400` al cotizar |
| J | Hecho: `docs/requisitos/validaciones.md`, regla común en la pantalla (`utilidades/limpiarTexto.js`) y pruebas nuevas en la API y la pantalla. La API no corrige nombres en silencio (decisión de la fase 12D): los rechaza; la pantalla ya los limpia |
| K | En curso: el manual (`manual.md`) ya tiene el ingreso único, la instalación y el traslado, el abono antes de producir y la tabla «Permisos por rol» (8.9). Faltan las capturas nuevas de la pantalla de ingreso, rearmar el .docx (estaba abierto en Word) y los cambios del informe (contraseña, fuera del alcance, matriz de requisitos × roles, texto de H4) |
| Revisión de ECC | Sin críticos ni altos. Corregidos: el motivo de rechazo en el inventario (10 a 500), el aviso de la instalación cotizada visible siempre, «Sin costo» en las cinco partidas de la vista y la contraseña repetida que no se recorta |
| Riesgo aceptado (revisión de ECC, M1) | El autovínculo de Google confía en el correo que escribió la administración en la ficha, que el sistema no verifica: una errata o un correo reciclado daría acceso a quien controle ese Google. Es la decisión I del 9-12; la mitigación es revisar bien el correo al crear al empleado. Si se quiere cerrar, la opción es exigir la contraseña en el primer vínculo |
| De la revisión de la parte 1 | No se alcanzaron: la fila de auditoría repetida al desactivar algo ya inactivo, el foco tras eliminar y dos altas simultáneas con el mismo nombre |

## Decisiones que necesito

1. ~~Rostro~~: D1 en todos los equipos (decidido el 9-12).
2. ~~Bloque C~~: aprobado con el plan el 9-12.
3. ~~Raíz del repositorio~~: borrados el 9-12.
4. ~~Datos de prueba~~: cargados en Azure el 9-12 (20 clientes, 36 solicitudes en 6 meses).
5. ~~H3~~: sin abono no pasa a *en proceso*, tampoco los directos (decidido el 9-12).
6. ~~G, el correo~~: siempre con el detalle y el total (decidido el 9-12). Sin columna extra: solo las dos de instalación y traslado.
7. ~~I~~: un solo ingreso para clientes y personal; el personal entra con Google si un administrador ya creó su cuenta con ese correo (decidido el 9-12).
8. **La parte 2 completa:** ¿la apruebas tal como está escrita arriba, o qué cambias?
