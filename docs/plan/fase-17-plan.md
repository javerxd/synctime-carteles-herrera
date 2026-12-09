# Fase 17: cierre técnico y entregables académicos (plan)

**Estado:** propuesto el 5-12-2026, reescrito el 6-12-2026 y **aprobado por el usuario el 6-12-2026 con todas las recomendaciones (D34 a D46)**. **Ajustado el 6-12-2026** a pedido del usuario, antes del bloque C: figuras, formatos del modelo de datos, skills que falten y pauta del pitch (bloques C, E, F y G, y la sección 4). No se reabre ninguna decisión. Rama `fase-17-cierre`, que nace de `main` (`91d3855`). Aprobar el plan no es construir: después de aprobarlo pregunto antes de empezar.

Esta versión suma a la fase 17 los entregables académicos del PIF, que son el informe, la defensa, el pitch, el video y el manual. Se hace en **ocho bloques (A a H), en orden y con una PARADA al cerrar cada uno.**

## 0. Punto de partida

Lo técnico se midió el 5-12-2026 sobre `852059f`. Desde entonces solo entró el visto bueno de la 16C, sin cambios de código.

| Qué | Estado |
|---|---|
| Matriz (`trazabilidad.md`) | 110 Cumplido, 38 En curso, 4 Pendiente, 7 Desviación y 1 Pendiente externo. **Suman 160 filas, pero el documento habla de 159 identificadores:** hay que cuadrarlo en A5 |
| Pendientes | RFS11, RNFP16, RNFO07 y RNFE04 |
| Módulos sin migrar a capas | Solo `Endpoints/AuthApi.cs` (280 líneas), que está en `EndpointsPendientesDeMigrar`. `arquitectura.md` todavía dice «ocho archivos» |
| Script SQL | `docs/base-de-datos/LetreriaLosHerreraDB.sql` está desfasado: se quedó en la migración de la fase 11, y el código ya va en `HoraDeChileEnLaBase` |
| `OWASP.md` | Solo cubre el OWASP API Security Top 10 |
| Informe técnico, README y manual | El informe técnico está obsoleto y está en `frontend/`. Falta el README de la raíz. El manual no existe |
| Tablero | 14B y 14C siguen «En revisión», la 15 sigue «En curso» y la tabla «Por hacer» está desactualizada |

**Informe PIF actual** (`Informe_PIF_SYNCtime_v(CLAUDE).docx (2).md`, del 20-11, con 26 imágenes). Contrastado con «Estructura del informe», la rúbrica y la autorrevisión EGS:

- **No tiene Sumario**, que es obligatorio y debe ocupar una plana.
- Tiene **9 «Nota para el equipo»** y el **Apéndice C**, que era el seguimiento de la rúbrica. Todo eso se quita.
- Los capítulos **VII, VIII y IX** son borradores. El VII trae 5 pruebas «existentes» y 11 «por escribir», y una de ellas es **CP12, del asistente de IA**. El VIII y el IX solo tienen notas.
- La **IA sigue en 33 lugares**, entre ellos:
  - el caso de uso **CU24**;
  - **RFS11 y RFU23**;
  - el costo «Servicio de IA externo» de la Tabla 5.2.
- La **factibilidad económica** dice «Por cotizar» y el capítulo V la deja pendiente de un dato.
- En el capítulo VI quedan pendientes:
  - la Tabla 6.6, con «8 observaciones al script»;
  - las maquetas;
  - el pantallazo del modelo físico.
- Faltan los anexos y los apéndices: entrevistas, aceptación del dueño y script.
- El informe ya está **en tercera persona**: no encontré ninguna forma en primera persona plural.

**Presentación `Bienvenidos.pptx`** (10 diapositivas, sin notas de orador):

- Cumple el máximo de diapositivas y trae los 10 puntos exigidos.
- La diapositiva 7 todavía tiene «RF 11: Endpoint de IA externa».
- La diapositiva 10 tiene **cifras viejas**: 160 requisitos, 85 cumplidos (53 %), 49 en curso, y dice que «lo pendiente se concentra en Google, reportes y despliegue». Ya todo eso está hecho.
- Las conclusiones individuales dicen «Integrante 1, 2 y 3».
- El título dice «Gestión de personal, servicios y horario», que no coincide con el objetivo del informe.
- El nombre aparece como «SyncTime», mientras que el informe usa «SYNCtime», que es la sigla de la sección 4.2.

## 1. Decisiones que te pido (recomendación primero)

### Siguen abiertas desde el plan anterior

- **D34. El informe técnico del repositorio.** Recomiendo uno nuevo en `docs/informe-tecnico.md`, con la Sección 11 de `desviaciones.md`, y borrar el de `frontend/`, que describe un diseño que ya no existe. Ese informe alimenta el capítulo VII del PIF, pero no lo reemplaza.
- **D35. Los README.** Recomiendo un `README.md` nuevo en la raíz y dejar cortos los del backend y el frontend.
- **D36. El manual.** El bloque G lo reemplaza por un **.docx fuera del repositorio**. Recomiendo no duplicarlo en `docs/`: el README solo dirá que existe.
- **D37. `LetreriaLosHerreraDB`.** Recomiendo **no tocarla** y anotarlo como desviación: producción es Azure y la base local queda como copia histórica.
- **D38. Lo que depende del taller** (el WhatsApp real en S01, los permisos de logos en RNFO17 y la revisión legal). Recomiendo pasarlo a **Pendiente externo**, con «el dueño» como responsable.
- **D39. Los 4 pendientes:**
  - RFS11 pasa a **Desviación**, porque la IA se eliminó el 20-11 junto con RFU23 y RNFE07.
  - RNFP16 se cierra con las pruebas por rol.
  - RNFO07 se cierra con un recorrido completo y una prueba que busque textos en inglés.
  - RNFE04 se cierra con la parte A3.

### Nuevas

- **D40. El nombre en los entregables.** Recomiendo **«SYNCtime»** en el informe, la presentación, el pitch y el manual, porque es la sigla que explica la sección 4.2. Mientras tanto, «SyncTime» se queda en el código y en el repositorio. El título de la portada de la presentación pasaría a ser: *«SYNCtime: solicitudes, cotizaciones y pedidos en línea para Letreros Herrera»*.
- **D41. El caso de uso CU24, del asistente de IA.** Recomiendo **no renumerar** los demás casos. En el catálogo, CU24 quedaría como «Retirado (ver Desviación 7.x)», sin ficha ni diagrama, y la ficha de CP12 sale de las pruebas. Así se mantiene la trazabilidad con la matriz.
- **D42. Las conclusiones individuales**, que van en la 9.2 del informe y en la diapositiva 10. Son textos personales. Recomiendo que cada uno me pase **3 o 4 líneas propias** sobre su aporte y lo que aprendió, y yo solo las ajusto al formato. La alternativa es que yo escriba un borrador según el rol de cada uno y ustedes lo reescriban.
- **D43. Anexos y apéndices que dependen de ustedes:**
  - las entrevistas con el dueño;
  - un documento de aceptación del proyecto firmado por él.

  Recomiendo incluirlos si los tienen. Si no, el informe lleva los que produce el proyecto:
  - el script SQL;
  - la matriz de trazabilidad;
  - los resultados de las pruebas;
  - el inventario de la nube.

  En ese caso, las entrevistas quedan como pendiente declarado. La rúbrica exige que haya anexos y apéndices, pero no pide uno en particular.
- **D44. El pantallazo del modelo físico** (6.3). Recomiendo que **tú** tomes el diagrama de SSMS de la base de pruebas `SyncTime_Pruebas_*` que se crea en A2, en *Diagramas de base de datos → Nuevo diagrama → todas las tablas*. Es lo que pide «pantallazo». La alternativa es que yo genere el diagrama desde el esquema.
- **D45. La demostración en la defensa.** Recomiendo mostrar la parte pública en **producción**: la portada, la vitrina, el estado del local y una solicitud de prueba que se anula después. El panel interno se mostraría sobre la **base demo en local**, con un **video de respaldo** grabado por si falla la red o Render tarda en despertar (unos 36 s). La alternativa es hacer todo en producción con cuentas de prueba.
- **D46. Quién expone cada diapositiva**, en 30 minutos y con tiempos parejos. Recomiendo:
  - **Javier:** diapositivas 1 a 4, más la apertura y el pitch.
  - **Luis:** diapositivas 5 a 7, con objetivos, alcances y requisitos.
  - **Benjamín:** diapositivas 8 y 9, con el MER y la demostración.
  - **Los tres:** la 10.

  Son unos 9 a 10 minutos por persona. Si la reparten distinto, me dicen.

## 2. Bloques

### A. Cierre técnico (en el repositorio)

1. **`AuthApi.cs` a capas, con las pruebas primero.**
   - Primero van pruebas unitarias del servicio nuevo, que deben fallar antes de mover el código. Las pruebas de integración de ingreso, renovación, salida, Google y rostro deben pasar **sin tocarlas**.
   - Después se mueve la lógica a `Services/` igual que en los demás módulos, `EndpointsPendientesDeMigrar` queda vacía y se corrige `arquitectura.md`.
   - Revisión con `csharp-reviewer`.
2. **Script SQL consolidado.**
   - Se regenera `LetreriaLosHerreraDB.sql` con el esquema definitivo: tablas, vistas, triggers, permisos y datos de demostración.
   - Se comprueba creando `SyncTime_Pruebas_Script` en `localhost\SQLEXPRESS`, comparándolo con la demo y borrándolo al final. Antes de borrarlo, tomas el pantallazo de D44.
   - **`LetreriaLosHerreraDB` no se toca.**
3. **`OWASP.md`** con el **OWASP Top 10:2025** y el **OWASP API Security Top 10 (2023)**. Lleva una tabla con riesgo, mitigación, evidencia (la prueba o el archivo) y estado.
4. **Revisiones de ECC.**
   - Se corren `orch-review` sobre todo el repositorio y `security-reviewer`.
   - Lo crítico y lo alto se corrige con la prueba primero.
   - Lo medio te lo presento para que decidas.
5. **Matriz y tablero.**
   - Se recorren los identificadores uno por uno y se cuadran 159 contra 160. Cada uno termina en una de tres categorías:
     - **Cumplido**, con su prueba o documento;
     - **Desviación**, enlazada a `desviaciones.md`;
     - **Pendiente externo**, con su responsable.
   - El tablero queda al día: 14B, 14C, la 15 y «Por hacer».
6. **El informe técnico (D34) y los README (D35).**
7. **Pruebas.** Todas en verde en local: unitarias, integración, Vitest y Playwright. Después, el **PR 1**, que subes, abres y fusionas tú con las 7 comprobaciones en verde.
8. **PARADA en la nube: Manual Deploy de `synctime-api` en Render**, porque cambia el código de la API.
   - **Qué cambia:** la versión que está en marcha.
   - **Costo:** ninguno.
   - **Cómo se deshace:** con *Rollback* al despliegue anterior.
   - No hay migraciones ni recursos nuevos.
   - Después del despliegue verifico desde fuera que el ingreso funciona.

**→ PARADA A.**

### B. Estado general de la web (solo lecturas)

1. **Producción** (`https://letrerosherrera.cl`):
   - Lighthouse móvil y de escritorio;
   - la consola y la red;
   - los flujos públicos sin enviar nada: portada, vitrina, mapa, estado del local, ingreso y registro (hasta el formulario), privacidad y `robots.txt`;
   - la API en solo lectura: salud, estado del local y catálogo;
   - las cabeceras de seguridad, HTTPS y HSTS.
2. **La app en local sobre la base demo**, en 360, 768 y 1440 px, por rol (visitante, cliente, empleado, administrador y dueño). Reviso la consola sin errores, el desbordamiento horizontal y axe.
3. **Informe** `docs/evidencias/estado-web-2026-12-xx.md`, con los hallazgos y su gravedad (crítica, alta, media o baja). No lleva IP, correos ni identificadores.
   - Lo crítico o alto te lo propongo como arreglo, con la prueba primero, dentro de esta fase.
   - Lo de diseño y posicionamiento queda para después del plan, como decidiste.

**→ PARADA B.**

### C. Informe PIF en .docx (fuera del repositorio, skill `document-skills:docx`)

**Al empezar** te pido acceso a `C:\Users\Admin\Desktop\synctime-entregables` y te pregunto **una sola vez** si tienes el .docx original con la portada institucional. En Descargas veo `Informe PIF – SYNCtime (Letreros Herrera) (1).docx` y `(2).docx`, del 4-11.

**Contenido:**

- **Sumario nuevo**, en una plana: qué se hizo, cómo se hizo y cuáles fueron los resultados.
- **IA fuera:**
  - CU24 y RFU23 se retiran según D41;
  - RFS11 y RNFE07 pasan a desviación;
  - CP12 sale de las pruebas;
  - la Tabla 5.2 y la diapositiva 7 se corrigen.
  - La desviación queda explicada en la 3.5 (Limitaciones) y en una tabla de desviaciones del capítulo VII.
- **Capítulos I a VI:**
  - se ajustan a lo construido: arquitectura física real (Cloudflare Pages, Render y Azure SQL), modelo de datos final, Tabla 6.6 cerrada con el script de A2, maquetas reemplazadas por pantallas reales y el pantallazo de D44;
  - se quitan las 9 notas para el equipo y el Apéndice C.
- **Capítulo V, factibilidad económica:**
  - con costos reales: Azure SQL Basic a unos 4,90 USD al mes, almacenamiento por centavos, el dominio `.cl` anual (verifico la tarifa de NIC Chile) y todo lo demás gratuito;
  - convertido a CLP con el tipo de cambio y la fecha indicados;
  - con el cálculo de pedidos que cubren el costo y los beneficios intangibles.
- **Capítulo VII:** la construcción real, con el árbol de carpetas en capas, y las pruebas reales con cifras y gráficos:
  - unitarias, de integración, Vitest y Playwright con axe;
  - la carga de 20 visitantes (p95 de 303 ms);
  - Lighthouse;
  - la restauración del respaldo;
  - la tabla de casos de prueba por proceso y por requisito.
- **Capítulo VIII:**
  - el plan de capacitación por rol, con sesiones, duración, materiales (el manual del bloque G) y evaluación;
  - la instalación (Azure, Render, Cloudflare, Brevo, dominio, CI/CD y el código QR);
  - la evaluación de la puesta en marcha, con disponibilidad, rendimiento y correo autenticado, más lo que aún falta medir.
- **Capítulo IX:**
  - las conclusiones generales por objetivo específico;
  - las conclusiones individuales (D42);
  - el **trabajo futuro**: la **facturación mensual automática para clientes habituales** que sugirió la profesora guía, pago en línea, emisión tributaria con el SII, reserva de citas, respaldo de los diseños, verificación de la marca de Google y DMARC en `quarantine`.

**Figuras** (ajuste del 6-12):

- **Arquitectura física real, despliegue y flujos** (Cloudflare Pages con su Function, Render, Azure SQL, Brevo, GitHub Actions y el despertador): con la skill `diagram-design:diagram-design`, exportados como imagen (PNG a 300 ppp) para el .docx.
- **Gráficos de las pruebas** (p95 de la carga, puntajes de Lighthouse y cantidad de pruebas por suite): con la skill `dataviz`, como imagen.
- **Modelo físico:** sigue D44, el pantallazo de SSMS que tomas tú.
- **Cada figura** lleva número («Figura N.») y título, y se cita en el texto antes de aparecer, como pide el formato EGS. Las fuentes de los diagramas y gráficos quedan en `synctime-entregables/informe/figuras/`, fuera del repositorio.

**Modelo de datos y diccionario** (ajuste del 6-12): **al empezar el bloque C leo** las dos pautas de `C:\Users\Admin\Downloads` y sigo su formato:

- el modelo entidad-relación, según `TPI -Ejemplo documentar mer 2026.docx`;
- el diccionario de datos (documentación de tablas), según `TPI_ BD_Documentación diseño lógico de datos -  (Documentación de tablas) 2026.docx`.

Los datos salen del esquema verificado en A2 (`docs/base-de-datos/LetreriaLosHerreraDB.sql`) y del diccionario del repositorio.

**Formato EGS** (lo reviso con la tabla de autorrevisión antes de entregarlo):

- Arial 12;
- márgenes de 3 cm a la izquierda y arriba, y de 2,5 cm a la derecha y abajo;
- número de página arriba a la derecha;
- índices automáticos de contenido, tablas y figuras;
- títulos con numeración multinivel (1., 1.1, 1.1.1), dos saltos después de los títulos principales y uno después de los secundarios;
- interlineado uniforme;
- tercera persona;
- cada «Figura N.» y «Tabla N.» citada en el texto;
- introducción en cada capítulo y conclusión final;
- bibliografía en APA 7, y anexos (fuentes externas) y apéndices (elaboración propia) citados en el cuerpo.

**Salida:**

- `synctime-entregables/informe/Informe_PIF_SYNCtime_v2.docx`;
- un PDF de control;
- la tabla de autorrevisión llena para que la firme cada uno.

**→ PARADA C.**

### D. Revisión de `Bienvenidos.pptx` (skill `document-skills:pptx`)

1. Contraste con la rúbrica: 10 diapositivas como máximo, 30 minutos, los 10 puntos obligatorios, punteos en lugar de párrafos, lenguaje formal y participación equilibrada.
2. **La lista de cambios** que ya veo:
   - el título (D40);
   - el RF 11 de IA de la diapositiva 7;
   - la diapositiva 6 dice «pausa nocturna en Render» y debe decir «despertador con pausa de 02:00 a 04:59»;
   - la 10 con las cifras finales de A5;
   - los nombres y las conclusiones individuales de la 10;
   - la 4 con el video del pitch;
   - la 8, que está densa;
   - la 9, con el guion de la demostración (D45).
3. **Versión corregida:** `synctime-entregables/presentacion/Bienvenidos_v2.pptx`, con **notas de orador por integrante** (D46) y el tiempo de cada diapositiva.
4. **Posibles preguntas de la comisión con sus respuestas**, unas 20, técnicas y metodológicas. Por ejemplo:
   - por qué Kanban;
   - por qué capas;
   - cómo se protege la contraseña y el rostro;
   - qué pasa si Render se duerme;
   - por qué se quitó la IA;
   - cuánto cuesta operar;
   - cómo se restaura un respaldo;
   - cómo se cumple la Ley 21.719.

**→ PARADA D.**

### E. Guion del pitch para 3 voces

- Lo hablan **Javier Morales, Luis García y Benjamín León**. Dura unos **75 s, con un máximo de 1:30**.
- Sigue la estructura de la guía, sin jerga:
  1. el gancho (5 a 10 s);
  2. el problema;
  3. la solución;
  4. la propuesta de valor;
  5. la llamada a la acción.

  La guía sugiere de 30 a 45 s, y ustedes decidieron 75 s. Lo dejo dentro de ese tiempo.
- Cada línea indica quién habla, el tiempo aproximado y qué se ve en pantalla.
- **Pauta** (ajuste del 6-12): el guion sigue explícitamente `TPI -  Elevator PITCH.pdf` (en `C:\Users\Admin\Downloads`). Lo leo al empezar el bloque, y entrego el guion con una tabla que compara cada sección con la pauta: qué pide, dónde se cumple en el guion y cuánto dura.
- Salida: `synctime-entregables/pitch/guion.md` y `.docx`.

**→ PARADA E: ustedes graban el audio** (WAV o M4A, en un archivo o uno por voz) y me pasan **una foto de cada uno** con la referencia de cómo deben verse. Todo va a `synctime-entregables/privado/`, **nunca al repositorio**.

### F. Video del pitch con Remotion

- **Skills:** `remotion-best-practices`, `remotion-create`, `remotion-captions` y `remotion-render`, que ya están instaladas. Verifico la licencia de Remotion con `remotion-license`: es gratuita para equipos de hasta 3 personas.
- **Proyecto** en `synctime-entregables/video/`, fuera del repositorio.
- **Estilo:**
  - personajes planos 2D tipo avatar, en SVG con contorno y colores planos, hechos a mano;
  - parecidos a las fotos en peinado, lentes, piel y ropa;
  - sin 3D y sin copiar marcas ni personajes de las referencias;
  - subtítulos grandes, palabra por palabra, con la palabra clave resaltada;
  - fondo del taller y la marca de Letreros Herrera.
- **Sincronización:** transcripción con marcas de tiempo por palabra (Whisper, vía `remotion-captions`), que corrijo contra el guion.
- **Salida:** MP4 de 1920×1080, 30 fps, de 1:30 como máximo, en `synctime-entregables/video/out/pitch.mp4`, listo para la diapositiva 4.
- **Descargas que te pido antes:** los paquetes npm de Remotion, y whisper.cpp con el modelo `small` (unos 470 MB) o `medium` (unos 1,5 GB). Te digo el nombre, la fuente y el tamaño.
- **Figuras del video** (ajuste del 6-12): si el video muestra la arquitectura o cifras de las pruebas, se reutilizan las del bloque C (`diagram-design` y `dataviz`), para que coincidan con el informe.

**→ PARADA F.**

### G. Manual de usuario en .docx (estructura del TPI)

- **Portada:** título, versión 1.0, logo de `docs/marca` y fecha.
- **Contenido:**
  - introducción y objetivo;
  - requisitos del sistema: navegadores Chrome, Edge y Brave, teléfono o PC, y conexión;
  - acceso, registro, verificación del correo, recuperación de la contraseña, ingreso con Google y con rostro, y los roles;
  - **una guía por módulo y por rol** (visitante, cliente, empleado, administrador y dueño), con los pasos numerados y capturas;
  - preguntas frecuentes;
  - **solución de problemas con los mensajes reales del sistema**, tomados del código del frontend y de los `ProblemDetails` de la API;
  - glosario.
- **Capturas:** salen de `pantallas.spec.js` con `CAPTURAS=` y la **API simulada**, sin datos reales. Se guardan en `synctime-entregables/manual/capturas/`, fuera del repositorio.
- Usa el mismo formato EGS del informe: cada figura y tabla, numerada y citada en el texto (ajuste del 6-12). Los diagramas de flujo de los procesos, si hacen falta, salen con `diagram-design`.
- **Salida:** `synctime-entregables/manual/Manual_de_usuario_SYNCtime.docx` y su PDF.

**→ PARADA G.**

### H. Cierre

- `docs/plan/informes/fase-17.md`, con el resultado de cada bloque.
- El **inventario final de la nube**: qué existe, su costo y cómo se borra cada cosa, en orden. Sale de `despliegue.md` (sección 10), comprobado de nuevo.
- La revisión final de ECC sobre lo que cambió desde el PR 1.
- **PR 2** con B y H, que subes, abres y fusionas tú.

**→ PARADA para tu visto bueno.**

## 3. Dónde va cada cosa

| Qué | Dónde |
|---|---|
| Código, script, `OWASP.md`, matriz, tablero, README, informe técnico, informe del estado de la web e informe de la fase | Repositorio, rama `fase-17-cierre` (PR 1 tras A y PR 2 tras H) |
| Informe PIF, presentación, guion, video, manual y capturas | `C:\Users\Admin\Desktop\synctime-entregables` |
| Fotos y voces | `synctime-entregables/privado/`, **nunca** en el repositorio ni en una nube sin tu permiso |

## 4. Reglas (siguen vigentes)

- **La nube:** una PARADA antes de cada creación, cambio o borrado, con qué cambia, cuánto cuesta y cómo se deshace. Solo actúo con tu «sí» a esa acción concreta. En este plan solo está previsto el Manual Deploy de A8.
- **Tus manos:** los clics del portal, las cuentas y los secretos los haces tú. No va ninguna clave en el chat ni en el repositorio.
- **El repositorio es público:** no lleva correos, IP, identificadores, fotos ni voces.
- **Commits y PR:**
  - `main` está protegido y todo entra por PR con las 7 comprobaciones en verde. Tú subes, abres y fusionas.
  - No hago commit ni push sin que lo pidas.
  - Los commits van sin `Co-Authored-By` y los PR sin pie de IA.
  - No uso `git add .`, y `.impeccable/` queda fuera.
- **La base real:** `LetreriaLosHerreraDB` no se toca.
- **Calidad:** las pruebas van primero y las revisiones de ECC antes de cerrar. GateGuard se contesta, no se desactiva.
- **Skills que falten** (ajuste del 6-12): si en cualquier bloque falta una skill (diagramas, documentos o video), la busco con `find-skills`. Antes de descargar o instalar nada, te pido permiso con el nombre, la fuente y el tamaño.
- **Para después de todo el plan:** Search Console, la verificación de la marca de Google, las mejoras de diseño y posicionamiento, y DMARC en `quarantine`.
