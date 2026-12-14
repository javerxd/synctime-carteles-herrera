import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { trabajo } from './reportesFalsos.js';

// Recorrido de las pantallas de la revisión (fase 3) con la API simulada (e2e/apiSimulada.js, compartida desde la fase 15B): así se
// prueban sin la contraseña de la base demo. Los datos imitan la semilla de demostración.
import {
  paginaDe,
  POR_COBRAR,
  RESPUESTAS,
  COMPROBANTE,
  FICHA,
  CLIENTES,
  HOY_CHILE,
  diaChile,
  cotizacionDe,
  COT_PENDIENTE,
  COT_APROBADA,
  FICHA_PEDIDO,
  CALENDARIO,
  PERSONAL,
  PUBLICACION,
  PUBLICACION_LOGO,
  DESTINO_ACTIVO,
  AVISOS_TALLER,
  IMAGEN_PRUEBA,
  tokenDePrueba,
  destinoDe,
  CLIENTE,
  MI_CUENTA,
  entrarComo,
  entrarComoCliente,
  simularGoogle,
} from './apiSimulada.js';
import { ESENCIALES, PANTALLAS, prepararApi } from './rutas.js';


for (const ancho of [360, 768, 1440]) {
  for (const [ruta, titulo] of PANTALLAS) {
    test(`${ruta} a ${ancho} px: carga, sin desborde ni fallas graves de accesibilidad${ESENCIALES.has(ruta) ? ' @esencial' : ''}`, async ({ page }) => {
      const errores = [];
      page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errores.push(m.text()));
      // Una respuesta 4xx o 5xx se anota con su dirección: el mensaje de la consola no la dice.
      page.on('response', (r) => r.status() >= 400 && errores.push(`${r.status()} ${new URL(r.url()).pathname}`));
      await page.setViewportSize({ width: ancho, height: 900 });
      await prepararApi(page, ruta);
      await page.goto(ruta);
      await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).exclude('[data-color-de-marca]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
      expect(errores).toEqual([]);
      if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/${ruta.replace(/[/?=&]/g, '_')}-${ancho}.png`, fullPage: true });
    });
  }
}

test('un operario ve su menú sin Gestión y la dirección antigua de los indicadores lo lleva a su inicio', async ({ page }) => {
  await entrarComo(page, 'operario');
  await page.goto('/panel');
  const menu = page.getByRole('navigation', { name: 'Panel del taller' });
  await expect(menu.getByRole('link', { name: 'Inicio' })).toBeVisible();
  await expect(menu.getByRole('link', { name: /Dashboard|Indicadores/ })).toHaveCount(0);
  await page.goto('/panel/indicadores');
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Hola, Marta' })).toBeVisible();
});

// Fase 20 (revisión de la profesora Morelia, Fase 4): el dashboard con storytelling contra la API simulada, a 360 px.
test('dashboard: período en listas, cinco bloques en orden, tabla de la tendencia y sin desbordes @esencial', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await entrarComo(page, 'dueño');
  await page.goto('/panel');
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();

  const barra = page.getByRole('search', { name: 'Período del dashboard' });
  await barra.getByLabel('Ver por').selectOption('anio');
  await expect(page).toHaveURL(/periodo=anio/);
  await expect(barra.getByLabel('Mes')).toHaveCount(0);
  await barra.getByLabel('Ver por').selectOption('mes');

  const bloques = page.getByRole('heading', { level: 3 });
  await expect(bloques.nth(0)).toHaveText('Trabajos del período');
  await expect(bloques.nth(4)).toHaveText('Origen y conversión');
  const trabajos = page.getByRole('region', { name: 'Trabajos del período' });
  // Cierre de la fase 20: sin la suma «2 + 4 + 1 + 5 = 12 pedidos» bajo el bloque.
  await expect(trabajos.getByText(/= \d+ pedidos/)).toHaveCount(0);

  const tendencia = page.getByRole('region', { name: 'Tendencia mensual' });
  await tendencia.getByRole('button', { name: 'Ver como tabla' }).click();
  await expect(tendencia.getByRole('table')).toBeVisible();

  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).exclude('[data-color-de-marca]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
});

test('sin sesión, el panel lleva al acceso del personal', async ({ page }) => {
  await simularGoogle(page);
  await page.goto('/panel/pedidos');
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible();
});

test('el código QR del portal se dibuja y se puede descargar', async ({ page }) => {
  await entrarComo(page, 'dueño');
  await page.goto('/panel/local');
  await expect(page.getByRole('img', { name: /Código QR que abre/ })).toBeVisible();
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar SVG' }).click();
  expect((await descarga).suggestedFilename()).toBe('qr-letreria-los-herrera.svg');
});

test('el mensaje del cartel: el error enfoca el campo y al guardar el foco no se pierde', async ({ page }) => {
  await entrarComo(page, 'dueño');
  await page.goto('/panel/local');
  // Fase 20 (Personal): el mensaje se guarda con «Guardar mensaje»; «Dar vuelta el cartel» solo cambia el estado.
  const mensaje = page.getByRole('textbox', { name: 'Mensaje para los clientes' });
  await mensaje.fill('');
  const boton = page.getByRole('button', { name: 'Guardar mensaje' });
  await boton.click();
  await expect(mensaje).toBeFocused();
  await expect(page.getByText('Escribe el mensaje que verán los clientes.')).toBeVisible();
  await mensaje.fill('Volvemos pronto');
  await boton.click();
  await expect(page.getByText('Mensaje guardado').first()).toBeVisible();
  await expect(boton).toBeFocused();
  await expect(mensaje).toHaveValue('Volvemos pronto');
});

test('desde otra página, «Horario» lleva a la portada y baja hasta la sección', async ({ page }) => {
  await page.route('**/api/v1/**', (ruta) => {
    const destino = new URL(ruta.request().url()).pathname.replace(/\/$/, '');
    return ruta.fulfill({ json: RESPUESTAS[destino] ?? [] });
  });
  await page.setViewportSize({ width: 1440, height: 700 });
  await simularGoogle(page);
  await page.goto('/ingresar');
  await page.getByRole('navigation').getByRole('link', { name: 'Horario' }).first().click();
  await expect(page).toHaveURL(/\/#horario$/);
  await expect(page.locator('#horario')).toBeInViewport();
});

// ── Fase 5 ──

// Fase 19: varias pruebas públicas terminan en /ingresar o /cuenta/registro, que cargan Google al abrir: se simula siempre.
async function simularApiPublica(page) {
  await simularGoogle(page);
  return page.route('**/api/v1/**', (ruta) =>
    ruta.fulfill({ status: ruta.request().method() === 'POST' ? 202 : 200, json: RESPUESTAS[new URL(ruta.request().url()).pathname.replace(/\/$/, '')] ?? [] }));
}

test('la portada muestra el estado del local, el libro de trabajos realizados y el horario en hora de Chile @esencial', async ({ page }) => {
  await simularApiPublica(page);
  await page.goto('/');
  const mostrador = page.getByRole('complementary', { name: 'En el taller ahora' });
  await expect(mostrador.getByText('Salimos a una instalación')).toBeVisible();
  await expect(mostrador.getByText('16:30')).toBeVisible();
  // Fase 20: la vitrina con búsqueda y categorías pasó a ser el libro «Trabajos realizados» (se carga al acercarse).
  const trabajos = page.locator('#trabajos');
  await trabajos.scrollIntoViewIfNeeded();
  const libro = trabajos.getByRole('region', { name: 'Libro de trabajos realizados' });
  await expect(libro.getByRole('article', { name: /Letrero luminoso para panadería/ }).locator('img')).toHaveAttribute('loading', 'lazy');
  await expect(page.getByText(/Hora de Chile\. Ahora son las 11:30/)).toBeVisible();
});

test('el aviso de cookies ofrece dos opciones iguales y no vuelve tras decidir @esencial', async ({ page }) => {
  await simularApiPublica(page);
  await page.goto('/');
  const aviso = page.getByRole('region', { name: 'Cookies y privacidad' });
  // Fase 16C-3: sin casilla; dos botones directos, del mismo tamaño en la pantalla real (no solo la misma clase).
  await expect(aviso.getByRole('checkbox')).toHaveCount(0);
  await expect(aviso.getByRole('link', { name: 'Más información sobre las cookies' })).toBeVisible();
  const rechazar = aviso.getByRole('button', { name: 'Solo las necesarias' });
  const guardar = aviso.getByRole('button', { name: 'Aceptar todas' });
  const cajaR = await rechazar.boundingBox();
  const cajaG = await guardar.boundingBox();
  expect(Math.abs(cajaR.width - cajaG.width)).toBeLessThan(2);
  expect(Math.abs(cajaR.height - cajaG.height)).toBeLessThan(2);
  await rechazar.click();
  await expect(aviso).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Cookies y privacidad' })).toHaveCount(0);
});

test('el formulario de contacto valida, exige la privacidad y confirma el envío', async ({ page }) => {
  await simularApiPublica(page);
  await page.addInitScript(() => localStorage.setItem('synctime_cookies', JSON.stringify({ analitica: false })));
  // Fase 12C: el formulario vive en /consultas; el enlace antiguo /#contacto lleva ahí.
  await page.goto('/#contacto');
  await expect(page).toHaveURL(/\/consultas$/);
  const formulario = page.locator('#contenido');
  await formulario.getByRole('button', { name: 'Enviar consulta' }).click();
  await expect(formulario.getByRole('textbox', { name: /Nombre/ })).toBeFocused();
  await formulario.getByRole('textbox', { name: /Nombre/ }).fill('Pedro Soto');
  await formulario.getByRole('textbox', { name: /Correo/ }).fill('pedro@correo.cl');
  await formulario.getByRole('textbox', { name: /Asunto/ }).fill('Letrero para mi local');
  await formulario.getByRole('textbox', { name: /Mensaje/ }).fill('Quisiera cotizar un letrero luminoso de dos metros.');
  await formulario.getByRole('button', { name: 'Enviar consulta' }).click();
  await expect(formulario.getByRole('checkbox', { name: /política de privacidad/ })).toHaveAttribute('aria-invalid', 'true');
  await formulario.getByRole('checkbox', { name: /política de privacidad/ }).check();
  const envio = page.waitForRequest((r) => r.url().endsWith('/api/v1/contacto') && r.method() === 'POST');
  await formulario.getByRole('button', { name: 'Enviar consulta' }).click();
  expect((await envio).postDataJSON()).toMatchObject({ aceptaPrivacidad: true, versionPrivacidad: '1.0', sitioWeb: '' });
  await expect(formulario.getByText('Consulta enviada')).toBeVisible();
});

// Fase 20 (Fase 10): el mapa es la inserción de Google Maps; «Ver la fachada» cambia a Street View y no tapa el mapa.
// (Las pruebas del recuadro del mapa interactivo de las fases 17 y 19 se quitaron con ese mapa.)
test('«Ver la fachada» cambia el mapa por Street View y «Volver al mapa» lo regresa', async ({ page }) => {
  await simularApiPublica(page);
  await page.route(/https:\/\/www\.google\.com\/maps\/embed.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>Mapa</p>' }));
  await page.addInitScript(() => localStorage.setItem('synctime_cookies', JSON.stringify({ analitica: false })));
  await page.setViewportSize({ width: 360, height: 900 });
  await page.goto('/#ubicacion');
  const ubicacion = page.locator('#ubicacion');
  await expect(ubicacion.locator('iframe[title$="en Google Maps"]')).toBeAttached();
  await ubicacion.getByRole('button', { name: 'Ver la fachada' }).click();
  await expect(ubicacion.locator('iframe[title$="en Google Street View"]')).toBeAttached();
  await ubicacion.getByRole('button', { name: 'Volver al mapa' }).click();
  await expect(ubicacion.locator('iframe[title$="en Google Maps"]')).toBeAttached();
});

// Fase 20 (Fase 10): el mapa oficial de Google Maps con carga diferida: arriba de la portada no se pide; al llegar al bloque, sí.
test('el mapa de Google tiene carga diferida y se pide al llegar al bloque de ubicación', async ({ page }) => {
  const google = [];
  page.on('request', (r) => {
    if (/google\.com\/maps\/embed/.test(r.url())) google.push(r.url());
  });
  await simularApiPublica(page);
  await page.route(/https:\/\/www\.google\.com\/maps\/embed.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>Mapa</p>' }));
  await page.addInitScript(() => localStorage.setItem('synctime_cookies', JSON.stringify({ analitica: false })));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: /Villagrán 810/ })).toHaveAttribute('href', 'https://maps.app.goo.gl/qRvKiXbEUMYFhKiy5');
  // La carga diferida es la nativa del navegador (loading="lazy"): él decide a qué distancia lo pide.
  await expect(page.locator('iframe[title$="en Google Maps"]')).toHaveAttribute('loading', 'lazy');

  await page.locator('#ubicacion').scrollIntoViewIfNeeded();
  await expect(page.locator('iframe[title$="en Google Maps"]')).toBeVisible();
  await expect.poll(() => google.length).toBeGreaterThan(0);
});

test('los documentos legales muestran su versión y llevan al apartado pedido', async ({ page }) => {
  await simularApiPublica(page);
  await page.addInitScript(() => localStorage.setItem('synctime_cookies', JSON.stringify({ analitica: false })));
  await page.goto('/privacidad#cookies');
  await expect(page.getByText(/Versión 1\.0/)).toBeVisible();
  await expect(page.locator('#cookies')).toBeInViewport();
});

// ── Fase 6: cuentas y sesión ──

test('el token no queda en el almacenamiento del navegador y la sesión se recupera al recargar @esencial', async ({ page }) => {
  await entrarComo(page, 'dueño');
  await page.goto('/panel');
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  const almacenado = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }));
  expect(almacenado).not.toContain('cabecera.');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
});

test('salir del panel avisa a la API y vuelve al acceso del personal', async ({ page }) => {
  await entrarComo(page, 'dueño');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/panel');
  const salida = page.waitForRequest((r) => r.url().endsWith('/api/v1/auth/salir') && r.method() === 'POST');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await salida;
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible();
});

test('sin sesión, Mi cuenta lleva al ingreso único; su «¿Olvidaste tu contraseña?» va a la recuperación', async ({ page }) => {
  await simularApiPublica(page);
  await page.goto('/cuenta');
  // Fase 18 (I): la guarda lleva al ingreso único (ya no hay selector ni formularios separados).
  await expect(page).toHaveURL(/\/ingresar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible();
  await expect(page.getByRole('link', { name: '¿Olvidaste tu contraseña?' })).toHaveAttribute('href', '/cuenta/recuperar');
});

test('registro: casillas desmarcadas, la obligatoria bloquea el envío y al crear la cuenta se llega a Mi cuenta @esencial', async ({ page }) => {
  let registro = null;
  await page.route('**/api/v1/**', (ruta) => {
    const destino = destinoDe(ruta);
    if (destino === '/api/v1/auth/registro-cliente') {
      registro = ruta.request().postDataJSON();
      return ruta.fulfill({ status: 201, json: { token: tokenDePrueba(), tipo: 'cliente', usuario: CLIENTE } });
    }
    if (destino === '/api/v1/mi-cuenta') return ruta.fulfill({ json: MI_CUENTA });
    return ruta.fulfill({ json: RESPUESTAS[destino] ?? [] });
  });
  await page.addInitScript(() => localStorage.setItem('synctime_cookies', JSON.stringify({ analitica: false })));
  await simularGoogle(page);
  await page.goto('/ingresar');
  await page.getByRole('link', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Crear cuenta' })).toBeVisible();

  const terminos = page.getByRole('checkbox', { name: 'Leí y acepto los términos y condiciones y la política de privacidad' });
  const marketing = page.getByRole('checkbox', { name: 'Quiero recibir novedades y promociones' });
  await expect(terminos).not.toBeChecked();
  await expect(marketing).not.toBeChecked();

  await page.getByRole('textbox', { name: /^Nombre/ }).fill('Rosa');
  await page.getByRole('textbox', { name: /^Apellido/ }).fill('Pino');
  await page.getByRole('textbox', { name: /^Teléfono/ }).fill('912345678');
  await page.getByRole('textbox', { name: /^Correo electrónico/ }).fill('rosa@correo.test');
  await page.getByLabel(/^Contraseña/).fill('una-clave-larga-1');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(terminos).toHaveAttribute('aria-invalid', 'true');
  await expect(terminos).toBeFocused();
  expect(registro).toBeNull();

  await terminos.check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeVisible();
  await expect(page.getByText('Tu cuenta está lista')).toBeVisible();
  await expect(page.getByText('Confirma tu correo')).toBeVisible();
  expect(registro).toMatchObject({
    correo: 'rosa@correo.test', aceptaTerminosYPrivacidad: true, aceptaMarketing: false, versionTerminos: '1.0', versionPrivacidad: '1.0',
  });
  // En el teléfono (menos de 64 rem) el menú vive dentro del cajón, cerrado: la página actual se comprueba solo con el menú lateral a la vista.
  if ((page.viewportSize()?.width ?? 1280) >= 1024) {
    await expect(page.getByRole('navigation', { name: 'Mi cuenta' }).getByRole('link', { name: 'Mi cuenta' })).toHaveAttribute('aria-current', 'page');
  }
});

test('recuperación en dos pasos: pide el código, cambia la contraseña y vuelve al ingreso con un aviso', async ({ page }) => {
  const pedidos = [];
  await page.route('**/api/v1/**', (ruta) => {
    const destino = destinoDe(ruta);
    if (destino === '/api/v1/auth/recuperar') {
      pedidos.push(ruta.request().postDataJSON());
      return ruta.fulfill({ status: 202, json: { mensaje: 'Si el correo tiene una cuenta, te enviamos un código. Vence en 15 minutos.' } });
    }
    if (destino === '/api/v1/auth/restablecer') {
      const cuerpo = ruta.request().postDataJSON();
      pedidos.push(cuerpo);
      const mensaje = 'El código no es válido o ya venció. Pide uno nuevo.';
      return cuerpo.codigo === '123456'
        ? ruta.fulfill({ status: 204 })
        : ruta.fulfill({ status: 400, json: { error: mensaje, codigo: 'datos_invalidos', nivel: 'api', errores: { codigo: [mensaje] } } });
    }
    return ruta.fulfill({ json: RESPUESTAS[destino] ?? [] });
  });
  await simularGoogle(page);
  await page.goto('/ingresar');
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Recuperar tu contraseña' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Correo electrónico' }).fill('rosa@correo.test');
  await page.getByRole('button', { name: 'Enviar código' }).click();

  await expect(page.getByRole('heading', { name: 'Escribe el código' })).toBeFocused();
  await expect(page.getByText('Si el correo tiene una cuenta, te enviamos un código. Vence en 15 minutos.')).toBeVisible();
  const codigo = page.getByRole('textbox', { name: /Código de 6 dígitos/ });
  await codigo.fill('000000');
  await page.getByLabel(/^Contraseña nueva/).fill('nueva-clave-1');
  await page.getByLabel(/^Repite la contraseña nueva/).fill('nueva-clave-1');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(codigo).toHaveAttribute('aria-invalid', 'true');
  await expect(codigo).toBeFocused();

  await codigo.fill('123456');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible();
  await expect(page.getByText('Tu contraseña se cambió. Ingresa con la nueva.')).toBeVisible();
  // Fase 20: sin el tipo de cuenta; un correo es de una sola cuenta.
  expect(pedidos[0]).toEqual({ correo: 'rosa@correo.test' });
  expect(pedidos[2]).toEqual({ correo: 'rosa@correo.test', codigo: '123456', password: 'nueva-clave-1' });
});

test('verificar el correo: llama una sola vez a la API y lo confirma', async ({ page }) => {
  let llamadas = 0;
  await page.route('**/api/v1/**', (ruta) => {
    const destino = destinoDe(ruta);
    if (destino === '/api/v1/auth/verificar-correo') {
      llamadas += 1;
      return ruta.fulfill({ json: { verificado: true } });
    }
    return ruta.fulfill({ json: RESPUESTAS[destino] ?? [] });
  });
  await page.goto('/cuenta/verificar?token=enlace-de-prueba');
  await expect(page.getByRole('heading', { level: 1, name: 'Tu correo está confirmado' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(llamadas).toBe(1);
  const { violations } = await new AxeBuilder({ page }).exclude('[data-color-de-marca]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => v.id)).toEqual([]);
  if (process.env.CAPTURAS) {
    for (const ancho of [360, 1440]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.screenshot({ path: `${process.env.CAPTURAS}/_cuenta_verificar-${ancho}.png`, fullPage: true });
    }
  }
});

// ── Fase 7: flujos de solicitudes, adjuntos y clientes ──

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const TEXTO_SOLICITUD = 'Letrero para la fachada de la panadería, con el horario abajo.';

/** Llena el primer letrero y la descripción del formulario del cliente. */
async function llenarSolicitud(page) {
  await page.getByRole('combobox', { name: /Tipo de letrero/ }).selectOption('1');
  await page.getByRole('textbox', { name: /^Ancho/ }).fill('120');
  await page.getByRole('textbox', { name: /^Alto/ }).fill('60');
  await page.getByRole('textbox', { name: /^Cantidad/ }).fill('2');
  await page.getByRole('textbox', { name: /^Detalles/ }).fill(TEXTO_SOLICITUD);
}

// Fase 20: sin sesión, «Solicitar cotización» abre el formulario sin cuenta (/cotizar). El formulario de la cuenta sigue
// pidiendo el ingreso y, al entrar, vuelve a él.
test('sin sesión, «Solicitar cotización» abre /cotizar y el formulario de la cuenta pasa por el ingreso y vuelve @esencial', async ({ page }) => {
  await page.route('**/api/v1/**', (ruta) => {
    const destino = destinoDe(ruta);
    if (destino === '/api/v1/auth/ingresar') {
      return ruta.fulfill({ json: { token: tokenDePrueba(), tipo: 'cliente', usuario: { ...CLIENTE, correoVerificado: true } } });
    }
    if (destino === '/api/v1/mi-cuenta') return ruta.fulfill({ json: { ...MI_CUENTA, correoVerificado: true } });
    return ruta.fulfill({ json: RESPUESTAS[destino] ?? [] });
  });
  await page.addInitScript(() => localStorage.setItem('synctime_cookies', JSON.stringify({ analitica: false })));
  await simularGoogle(page);
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: 'Solicitar cotización' }).first().click();
  await expect(page).toHaveURL(/\/cotizar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Solicitar una cotización' })).toBeVisible();

  await page.goto('/cuenta/solicitud');
  await expect(page).toHaveURL(/\/ingresar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Correo electrónico' }).fill('rosa@correo.test');
  await page.getByLabel(/^Contraseña/).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/cuenta\/solicitud$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Solicitar una cotización' })).toBeVisible();
});

test('«Cotizar este servicio» abre el formulario sin cuenta con el servicio elegido', async ({ page }) => {
  await simularApiPublica(page);
  await page.addInitScript(() => localStorage.setItem('synctime_cookies', JSON.stringify({ analitica: false })));
  await page.goto('/#servicios');
  await page.getByRole('link', { name: /^Cotizar este servicio\s*: Letreros y estructuras$/ }).click();
  await expect(page).toHaveURL(/\/cotizar\?servicio=Letreros/);
  await expect(page.getByRole('heading', { level: 1, name: 'Solicitar una cotización' })).toBeVisible();
  await expect(page.locator('p', { hasText: /^Servicio: Letreros y estructuras$/ })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /^Detalles/ }).first()).toHaveValue(/Me interesa el servicio «Letreros y estructuras»/);
});

test('solicitud en línea con un adjunto, de punta a punta, termina en el comprobante @esencial', async ({ page }) => {
  await entrarComoCliente(page, { verificado: true });
  const subidas = [];
  let enviada = null;
  await page.route('**/api/v1/mis/adjuntos', (ruta) => {
    if (ruta.request().method() !== 'POST') return ruta.fallback();
    subidas.push(ruta.request().headers()['content-type']);
    return ruta.fulfill({ status: 201, json: { idAdjunto: 41, tipo: 'imagen', nombre: 'logo.png', bytes: PNG_1X1.length, ancho: 1, alto: 1, urlMiniatura: '/api/v1/adjuntos/41/miniatura' } });
  });
  await page.route('**/api/v1/mis/solicitudes', (ruta) => {
    if (ruta.request().method() !== 'POST') return ruta.fallback();
    enviada = ruta.request().postDataJSON();
    return ruta.fulfill({ status: 201, json: { ...COMPROBANTE, adjuntos: [{ idAdjunto: 41, tipo: 'imagen', nombre: 'logo.png', bytes: 70, urlMiniatura: '/api/v1/adjuntos/41/miniatura' }] } });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/cuenta/solicitud');
  await llenarSolicitud(page);
  await expect(page.getByText('1,44 m²').first()).toBeVisible();

  // Un formato fuera de la lista se rechaza en el navegador, sin subirlo; el PNG se sube y queda con su «×».
  // (Desde la fase 20 el SVG sí se acepta: se guarda tal cual y solo se descarga.)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') },
    { name: 'logo.png', mimeType: 'image/png', buffer: PNG_1X1 },
  ]);
  await expect(page.getByText(/Formato no aceptado/).first()).toBeVisible();
  const quitar = page.getByRole('button', { name: 'Quitar logo.png' });
  await expect(quitar).toBeVisible();
  await expect(page.getByText('1 de 5', { exact: true })).toBeVisible();
  const caja = await quitar.boundingBox();
  expect(caja.width).toBeGreaterThanOrEqual(24);
  expect(caja.height).toBeGreaterThanOrEqual(24);
  expect(subidas).toHaveLength(1);
  expect(subidas[0]).toMatch(/^multipart\/form-data/);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/_cuenta_solicitud_adjunto-360.png`, fullPage: true });

  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Recibimos tu solicitud #123' })).toBeFocused();
  // Fase 20: los detalles y los archivos van con cada letrero; la descripción general queda vacía.
  expect(enviada).toEqual({
    descripcionGeneral: '',
    detalles: [{ idProducto: 1, descripcion: TEXTO_SOLICITUD, anchoMm: 1200, altoMm: 600, cantidad: 2, adjuntos: [41] }],
    adjuntos: [],
  });
  await expect(page.getByRole('button', { name: 'Ver logo.png en grande' }).locator('img')).toHaveAttribute('src', /^blob:/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).exclude('[data-color-de-marca]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => v.id)).toEqual([]);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/_cuenta_solicitud_comprobante-360.png`, fullPage: true });
});

test('si el servidor está ocupado (503), reintenta una vez tras Retry-After y termina en el comprobante', async ({ page }) => {
  await entrarComoCliente(page, { verificado: true });
  let intentos = 0;
  await page.route('**/api/v1/mis/solicitudes', (ruta) => {
    if (ruta.request().method() !== 'POST') return ruta.fallback();
    intentos += 1;
    return intentos === 1
      ? ruta.fulfill({ status: 503, headers: { 'Retry-After': '1' }, json: { error: 'Ocupado', codigo: 'servicio_ocupado', nivel: 'api' } })
      : ruta.fulfill({ status: 201, json: COMPROBANTE });
  });
  await page.goto('/cuenta/solicitud');
  await llenarSolicitud(page);
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Recibimos tu solicitud #123' })).toBeVisible();
  expect(intentos).toBe(2);
});

test('si sigue ocupado tras el reintento, lo explica sin perder lo escrito', async ({ page }) => {
  await entrarComoCliente(page, { verificado: true });
  await page.route('**/api/v1/mis/solicitudes', (ruta) => (ruta.request().method() === 'POST'
    ? ruta.fulfill({ status: 503, headers: { 'Retry-After': '0' }, json: { error: 'Ocupado', codigo: 'servicio_ocupado', nivel: 'api' } })
    : ruta.fallback()));
  await page.goto('/cuenta/solicitud');
  await llenarSolicitud(page);
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(page.getByText('Estamos recibiendo muchas solicitudes; vuelve a intentarlo en unos segundos.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: /^Detalles/ })).toHaveValue(TEXTO_SOLICITUD);
});

test('contacto directo: la regla contra solicitudes falsas muestra cómo contactarnos sin perder lo escrito', async ({ page }) => {
  await entrarComoCliente(page, { verificado: true });
  const mensaje = 'Para esta solicitud es preferible contactarse directamente con el local.';
  await page.route('**/api/v1/mis/solicitudes', (ruta) => (ruta.request().method() === 'POST'
    ? ruta.fulfill({ status: 409, json: { error: mensaje, codigo: 'contacto_directo', nivel: 'negocio' } })
    : ruta.fallback()));
  await page.goto('/cuenta/solicitud');
  await llenarSolicitud(page);
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(page.getByText('Para esta solicitud es preferible contactarse directamente con el local')).toBeVisible();
  await expect(page.getByText(/Escríbenos por WhatsApp o llámanos/)).toBeVisible();
  await expect(page.getByText(/Hoy: 9:00 a 18:30/)).toBeVisible();
  await expect(page.getByRole('main').getByText('Cerrado / Ausente')).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: /Escribir por WhatsApp/ })).toHaveAttribute('href', /^https:\/\/wa\.me\//);
  await expect(page.getByRole('link', { name: /^Llamar al/ })).toHaveAttribute('href', /^tel:/);
  await expect(page.getByRole('textbox', { name: /^Detalles/ })).toHaveValue(TEXTO_SOLICITUD);
  if (process.env.CAPTURAS) {
    for (const ancho of [360, 1440]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.screenshot({ path: `${process.env.CAPTURAS}/_cuenta_solicitud_contacto-${ancho}.png`, fullPage: true });
    }
  }
});

test('fase 20: con el correo sin confirmar, el cliente igual puede enviar su solicitud', async ({ page }) => {
  await entrarComoCliente(page);
  await page.goto('/cuenta/solicitud');
  await expect(page.getByRole('heading', { level: 1, name: 'Solicitar una cotización' })).toBeVisible();
  await expect(page.getByText('Confirma tu correo para enviar solicitudes')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Enviar solicitud' })).toBeEnabled();
});

test('bandeja → ficha → rechazar con motivo @esencial', async ({ page }) => {
  let rechazo = null;
  let metodo = null;
  // RFU11: también el operario rechaza.
  await entrarComo(page, 'operario');
  let version = null;
  await page.route('**/api/v1/solicitudes/123/estado', (ruta) => {
    rechazo = ruta.request().postDataJSON();
    version = ruta.request().headers()['if-match'];
    metodo = ruta.request().method();
    return ruta.fulfill({ status: 204 });
  });
  await page.route('**/api/v1/solicitudes/123', (ruta) => ruta.fulfill({
    json: rechazo ? {
      ...FICHA, estado: 'rechazado', motivoRechazo: rechazo.motivo,
      historial: [...FICHA.historial, {
        estadoAnterior: 'solicitado', estadoNuevo: 'rechazado', motivo: rechazo.motivo, fechaChile: COMPROBANTE.fechaChile,
        actor: 'personal', por: 'Marta Fuentes',
      }],
    } : FICHA,
  }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/panel/solicitudes');
  const filtros = page.getByRole('search', { name: 'Filtros de solicitudes' });
  await expect(filtros.getByRole('status')).toHaveText('3 solicitudes');
  const pedido = page.waitForRequest((r) => r.url().includes('/api/v1/solicitudes?') && r.url().includes('estado=solicitado'));
  await filtros.getByRole('combobox', { name: 'Estado' }).selectOption('solicitado');
  await pedido;
  await expect(page).toHaveURL(/estado=solicitado/);

  await page.getByRole('link', { name: 'Solicitud #123', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Solicitud #123' })).toBeVisible();
  const miniatura = page.getByRole('button', { name: 'Ver fachada.jpg en grande' });
  await expect(miniatura.locator('img')).toHaveAttribute('src', /^blob:/);
  await miniatura.click();
  await expect(page.getByRole('dialog', { name: 'fachada.jpg' }).getByRole('img')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Rechazar con motivo' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Rechazar la solicitud #123' });
  const motivo = dialogo.getByRole('textbox', { name: /Motivo del rechazo/ });
  await expect(motivo).toBeFocused();
  await dialogo.getByRole('button', { name: 'Rechazar solicitud' }).click();
  await expect(motivo).toHaveAttribute('aria-invalid', 'true');
  expect(rechazo).toBeNull();
  await motivo.fill('No fabricamos letreros de ese tamaño');
  await dialogo.getByRole('button', { name: 'Rechazar solicitud' }).click();
  await expect(dialogo).toBeHidden();
  expect(metodo).toBe('PATCH');
  expect(version).toBe('"AAAAAAAAB9E="');
  expect(rechazo).toEqual({ estado: 'rechazado', motivo: 'No fabricamos letreros de ese tamaño' });
  await expect(page.getByText('Motivo: No fabricamos letreros de ese tamaño')).toBeVisible();
  await expect(page.getByRole('main').getByText('Rechazada', { exact: true }).first()).toBeVisible();
});

test('el enlace «Ver solicitud» del correo pide ingresar y vuelve a la ficha', async ({ page }) => {
  let conectado = false;
  const sesion = () => ({ token: tokenDePrueba(), tipo: 'empleado', usuario: { idEmpleado: 2, nombre: 'Hugo', apellido: 'Vera', email: 'operario@letreria.test', rol: 'operario' } });
  await page.route('**/api/v1/**', (ruta) => {
    const destino = destinoDe(ruta);
    if (destino === '/api/v1/auth/ingresar') {
      conectado = true;
      return ruta.fulfill({ json: sesion() });
    }
    if (destino === '/api/v1/auth/renovar') return conectado ? ruta.fulfill({ json: sesion() }) : ruta.fulfill({ status: 401, json: { error: 'Sin sesión' } });
    if (/\/adjuntos\/\d+\/miniatura$/.test(destino)) return ruta.fulfill({ path: IMAGEN_PRUEBA, contentType: 'image/webp' });
    return ruta.fulfill({ json: RESPUESTAS[destino] ?? [] });
  });
  await page.goto('/panel/solicitudes/123');
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Correo electrónico' }).fill('operario@letreria.test');
  await page.getByLabel(/^Contraseña/).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(page).toHaveURL(/\/panel\/solicitudes\/123$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Solicitud #123' })).toBeVisible();
});

test('el inicio del panel (diseñador) muestra las nuevas solicitudes', async ({ page }) => {
  await entrarComo(page, 'diseñador');
  await page.goto('/panel');
  const seccion = page.getByRole('region', { name: 'Nuevas solicitudes' });
  await expect(seccion.getByRole('link', { name: /#123 · Rosa Pino/ })).toHaveAttribute('href', '/panel/solicitudes/123');
});

// ── Fase 8: flujos de cotizaciones, pedidos, abonos y calendario ──

/** Revisa que la página no desborde y no tenga fallas graves de accesibilidad. */
async function sinFallasGraves(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).exclude('[data-color-de-marca]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
}

test('el personal cotiza la solicitud: el catálogo sugiere el costo, el total va en vivo y la vista previa lo muestra', async ({ page }) => {
  await entrarComo(page, 'operario');
  let emitida = null;
  await page.route('**/api/v1/solicitudes/123/cotizaciones', (ruta) => {
    emitida = ruta.request().postDataJSON();
    return ruta.fulfill({ status: 201, json: { ...cotizacionDe(90, 'pendiente'), costoManoObra: 30000, otrosCostos: 0 } });
  });
  await page.route('**/api/v1/cotizaciones/90', (ruta) => ruta.fulfill({ json: cotizacionDe(90, 'pendiente') }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/panel/solicitudes/123');
  await page.getByRole('link', { name: 'Cotizar', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cotizar la solicitud #123' })).toBeFocused();

  await page.getByRole('button', { name: 'Agregar material' }).click();
  const material = page.getByRole('combobox', { name: /^Material/ });
  await expect(material).toBeFocused();
  await expect(material.getByRole('option', { name: 'Perfil de aluminio' })).toHaveCount(0);
  await material.selectOption('1');
  // Fase 19 (E): un material por m² se cotiza con ancho y alto, y su costo es «Precio por m²».
  await expect(page.getByRole('textbox', { name: /^Precio por m²/ })).toHaveValue('18500');
  await page.getByRole('textbox', { name: /^Ancho/ }).fill('125');
  await page.getByRole('textbox', { name: /^Alto/ }).fill('120');
  await page.getByRole('textbox', { name: /^Mano de obra/ }).fill('30.000');
  const pie = page.locator('form').getByText('Total de la cotización', { exact: true }).locator('..');
  await expect(pie).toContainText('$57.750');
  const previa = page.getByRole('complementary', { name: 'Vista previa para el cliente' });
  await expect(previa.getByRole('listitem').filter({ hasText: 'Acrílico 3 mm' })).toBeVisible();
  await expect(previa.getByText('$57.750')).toBeVisible();
  await sinFallasGraves(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/_flujo_cotizar-1440.png`, fullPage: true });

  await page.getByRole('button', { name: 'Emitir cotización' }).click();
  await expect(page).toHaveURL(/\/panel\/cotizaciones\/90$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Cotización #90' })).toBeVisible();
  expect(emitida).toMatchObject({
    // Fase 20 (Fase 5): 125 × 120 cm × 1 = 1,5 m²; la medida la arma la API.
    materiales: [{ idMaterial: 1, cantidad: 1.5, costoUnitario: 18500, ancho: 125, alto: 120, unidadMedidas: 'cm', piezas: 1 }],
    costoManoObra: 30000, otrosCostos: 0, observaciones: null,
  });
});

test('el personal registra que el cliente aprobó por teléfono, con la versión vista', async ({ page }) => {
  await entrarComo(page, 'diseñador');
  let respuesta = null;
  let version = null;
  await page.route('**/api/v1/cotizaciones/45/respuesta', (ruta) => {
    respuesta = ruta.request().postDataJSON();
    version = ruta.request().headers()['if-match'];
    return ruta.fulfill({ json: { ...COT_APROBADA, idCotizacion: 45, numero: '#45' } });
  });
  await page.goto('/panel/cotizaciones/45');
  await page.getByRole('button', { name: 'Registrar respuesta del cliente' }).click();
  const dialogo = page.getByRole('dialog', { name: /Respuesta del cliente a la cotización #45/ });
  await expect(dialogo.getByRole('radio', { name: /La aprobó/ })).toBeFocused();
  await dialogo.getByRole('button', { name: 'Registrar respuesta' }).click();
  await expect(dialogo.getByText('Elige si el cliente la aprobó o la rechazó.')).toBeVisible();
  await dialogo.getByRole('radio', { name: /La aprobó/ }).check();
  await dialogo.getByRole('radio', { name: 'WhatsApp' }).check();
  await dialogo.getByRole('button', { name: 'Registrar respuesta' }).click();
  await expect(dialogo).toBeHidden();
  expect(respuesta).toEqual({ decision: 'aprobada', via: 'whatsapp' });
  expect(version).toBe('"AAAAAAAACOT="');
});

test('el cliente revisa su cotización y la aprueba tras confirmar «Al aprobar, el taller comienza tu trabajo»', async ({ page }) => {
  await entrarComoCliente(page, { verificado: true });
  let respuesta = null;
  let version = null;
  await page.route('**/api/v1/mis/cotizaciones/45/respuesta', (ruta) => {
    respuesta = ruta.request().postDataJSON();
    version = ruta.request().headers()['if-match'];
    return ruta.fulfill({ json: { ...COT_PENDIENTE, estado: 'aprobada', respuesta: { fechaChile: `${HOY_CHILE}T12:00:00`, via: 'cliente_web', motivo: null, registradaPor: null } } });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/cuenta/solicitudes');
  await expect(page.getByText('Por responder: ábrela para aprobarla o rechazarla.')).toBeVisible();
  await expect(page.getByText('Saldo $59.065', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Solicitud #123', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Solicitud #123' })).toBeVisible();
  const seguimiento = page.getByRole('region', { name: 'Seguimiento' });
  await expect(seguimiento.getByText('Lista para que la revises')).toBeVisible();
  const cotizacion = page.getByRole('region', { name: 'Tu cotización' });
  await expect(cotizacion.getByText('$84.065').first()).toBeVisible();
  await sinFallasGraves(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/_flujo_cliente_cotizacion-360.png`, fullPage: true });

  // Rechazar y aprobar se ven igual de grandes.
  const aprobar = cotizacion.getByRole('button', { name: 'Aprobar', exact: true });
  const rechazar = cotizacion.getByRole('button', { name: 'Rechazar', exact: true });
  expect(Math.abs((await aprobar.boundingBox()).height - (await rechazar.boundingBox()).height)).toBeLessThan(2);
  await aprobar.click();
  const confirmar = page.getByRole('dialog', { name: '¿Aprobar la cotización?' });
  await expect(confirmar).toContainText('Al aprobar, el taller comienza tu trabajo');
  await expect(confirmar.getByRole('button', { name: 'Volver' })).toBeFocused();
  await confirmar.getByRole('button', { name: 'Aprobar cotización' }).click();
  await expect(confirmar).toBeHidden();
  expect(respuesta).toEqual({ decision: 'aprobada' });
  expect(version).toBe('"AAAAAAAACOT="');
});

test('el cliente rechaza con un motivo opcional; un 409 de versión se explica con palabras para el cliente', async ({ page }) => {
  await entrarComoCliente(page, { verificado: true });
  let intentos = 0;
  await page.route('**/api/v1/mis/cotizaciones/45/respuesta', (ruta) => {
    intentos += 1;
    return intentos === 1
      ? ruta.fulfill({ status: 409, json: { error: 'Otra persona modificó esta cotización.', codigo: 'version_obsoleta', nivel: 'negocio' } })
      : ruta.fulfill({ json: { ...COT_PENDIENTE, estado: 'rechazada' } });
  });
  await page.goto('/cuenta/solicitudes/123');
  await page.getByRole('region', { name: 'Tu cotización' }).getByRole('button', { name: 'Rechazar', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: '¿Rechazar la cotización?' });
  await dialogo.getByRole('textbox', { name: /Por qué la rechazas/ }).fill('Necesito un tamaño menor');
  await dialogo.getByRole('button', { name: 'Rechazar cotización' }).click();
  await expect(dialogo.getByText('La cotización cambió. Te mostramos la versión actual.')).toBeVisible();
  await dialogo.getByRole('button', { name: 'Rechazar cotización' }).click();
  await expect(dialogo).toBeHidden();
  expect(intentos).toBe(2);
});

test('avance del pedido y abonos: transición con If-Match, tope del saldo y 409 abono_excede_saldo @esencial', async ({ page }) => {
  await entrarComo(page, 'operario');
  let cambio = null;
  let version = null;
  let abonos = 0;
  let ultimoAbono = null;
  let ficha = FICHA_PEDIDO;
  await page.route('**/api/v1/pedidos/1', (ruta) => ruta.fulfill({ json: ficha }));
  await page.route('**/api/v1/pedidos/1/estado', (ruta) => {
    cambio = ruta.request().postDataJSON();
    version = ruta.request().headers()['if-match'];
    ficha = {
      ...FICHA_PEDIDO, estadoPedido: 'en_proceso', transicionesPosibles: ['terminado', 'aceptado', 'anulado'], rowVersion: 'AAAAAAAAPE2=',
      historial: [...FICHA_PEDIDO.historial, { fechaChile: `${HOY_CHILE}T10:00:00`, estadoAnterior: 'aceptado', estadoNuevo: 'en_proceso', nota: null, empleado: 'Marta Fuentes' }],
    };
    return ruta.fulfill({ json: ficha });
  });
  await page.route('**/api/v1/pedidos/1/pagos', (ruta) => {
    abonos += 1;
    ultimoAbono = ruta.request().postDataJSON();
    if (abonos === 1) return ruta.fulfill({ status: 409, json: { error: 'El abono supera el saldo pendiente ($19.065).', codigo: 'abono_excede_saldo', nivel: 'negocio' } });
    ficha = { ...ficha, montoAbonado: 59065, saldoPendiente: 40000 };
    return ruta.fulfill({ status: 201, json: ficha });
  });
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto('/panel/pedidos/1');
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido #1' })).toBeVisible();
  // El abono anulado queda tachado, con su motivo.
  await expect(page.getByText('Motivo: Se ingresó dos veces', { exact: false })).toBeVisible();
  await expect(page.locator('s', { hasText: '$4.000' })).toBeVisible();

  await page.getByRole('button', { name: 'Pasar a «En proceso»' }).click();
  // Fase 19: el cambio de estado se confirma.
  await page.getByRole('dialog', { name: '¿Pasar el pedido #1 a «En proceso»?' }).getByRole('button', { name: 'Sí, cambiar el estado' }).click();
  await expect(page.getByRole('button', { name: 'Pasar a «Terminado»' })).toBeVisible();
  expect(cambio).toEqual({ estado: 'en_proceso' });
  expect(version).toBe('"AAAAAAAAPED="');
  await expect(page.getByRole('button', { name: 'Volver a «Aceptado»' })).toBeVisible();

  await page.getByRole('button', { name: 'Registrar abono' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Registrar abono del pedido #1' });
  const monto = dialogo.getByRole('textbox', { name: /^Monto/ });
  await expect(monto).toBeFocused();
  await monto.fill('70.000');
  await dialogo.getByRole('combobox', { name: /^Medio de pago/ }).selectOption('efectivo');
  await dialogo.getByRole('button', { name: 'Registrar abono' }).click();
  await expect(monto).toHaveAccessibleDescription(/supera el saldo pendiente \(\$59\.065\)/);
  expect(abonos).toBe(0);

  await monto.fill('20.000');
  await dialogo.getByRole('button', { name: 'Registrar abono' }).click();
  await expect(monto).toHaveAccessibleDescription('El abono supera el saldo pendiente ($19.065).');
  // Fase 19: el monto solo acepta dígitos (los puntos de miles no se escriben).
  await expect(monto).toHaveValue('20000');
  await monto.fill('19.065');
  await dialogo.getByRole('button', { name: 'Registrar abono' }).click();
  await expect(dialogo).toBeHidden();
  expect(ultimoAbono).toEqual({ monto: 19065, medioPago: 'efectivo', observacion: null });
  await sinFallasGraves(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/_flujo_pedido-768.png`, fullPage: true });
});

test('editar el pedido con una versión vieja avisa sin perder lo escrito y ofrece guardar sobre la actual', async ({ page }) => {
  await entrarComo(page, 'administrador');
  await page.route('**/api/v1/pedidos/1', (ruta) => (ruta.request().method() === 'PUT'
    ? ruta.fulfill({ status: 409, json: { error: 'Otra persona modificó este pedido.', codigo: 'version_obsoleta', nivel: 'negocio' } })
    : ruta.fulfill({ json: FICHA_PEDIDO })));
  await page.goto('/panel/pedidos/1');
  await page.getByRole('button', { name: 'Editar datos' }).click();
  const factura = page.getByRole('textbox', { name: /^Número de factura/ });
  await factura.fill('F-1204');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Otra persona modificó este pedido mientras lo editabas', { exact: true })).toBeVisible();
  await expect(factura).toHaveValue('F-1204');
  await expect(page.getByRole('button', { name: 'Guardar sobre la versión actual' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Descartar mis cambios y ver la versión actual' })).toBeVisible();
});

test('«Por cobrar» pide cobranza=true a la API y muestra el total de todo el filtro', async ({ page }) => {
  await entrarComo(page, 'administrador');
  const pedidosCobranza = [];
  await page.route('**/api/v1/pedidos?*', (ruta) => {
    const url = new URL(ruta.request().url());
    const cobranza = url.searchParams.get('cobranza') === 'true';
    if (cobranza) pedidosCobranza.push(url.search);
    return ruta.fulfill({ json: cobranza ? paginaDe(POR_COBRAR, { total: 31, totalPaginas: 2, resumen: { totalPorCobrar: 1234567, cantidadPorCobrar: 31 } }) : RESPUESTAS['/api/v1/pedidos'] });
  });
  await page.goto('/panel/pedidos');
  const filtros = page.getByRole('search', { name: 'Filtros de pedidos' });
  await expect(filtros.getByRole('status')).toHaveText('6 pedidos · $235.000 por cobrar');
  await filtros.getByRole('button', { name: 'Por cobrar' }).click();
  await expect(page).toHaveURL(/cobranza=true/);
  await expect(page.getByRole('heading', { level: 1, name: 'Pedidos por cobrar' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Total por cobrar' })).toContainText('$1.234.567');
  await expect(filtros.getByRole('status')).toHaveText('31 pedidos · $1.234.567 por cobrar');
  expect(pedidosCobranza.at(-1)).toContain('pagina=1');
  await page.getByRole('link', { name: 'Pedido #2', exact: true }).click();
  await expect(page).toHaveURL(/\/panel\/pedidos\/2$/);
});

test('calendario: mes con color, ícono y texto; anterior, siguiente y «Hoy»; cada pedido abre su ficha', async ({ page }) => {
  await entrarComo(page, 'operario');
  const rangos = [];
  await page.route('**/api/v1/pedidos/calendario?*', (ruta) => {
    const url = new URL(ruta.request().url());
    rangos.push([url.searchParams.get('desde'), url.searchParams.get('hasta')]);
    return ruta.fulfill({ json: CALENDARIO });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/panel/calendario');
  const cuadricula = page.getByRole('list', { name: /^Entregas de / });
  await expect(cuadricula.getByRole('link', { name: /Atrasado.*#4 · Minimarket Don Lucho/ })).toBeVisible();
  await expect(cuadricula.getByRole('link', { name: /Entregado.*#2 · Ferretería Biobío/ })).toBeVisible();
  await expect(page.locator('[aria-current="date"]')).toHaveCount(1);
  const [desde, hasta] = rangos[0];
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000 + 1;
  expect(dias % 7).toBe(0);
  expect(dias).toBeLessThanOrEqual(62);
  await sinFallasGraves(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/_flujo_calendario-1440.png`, fullPage: true });

  await page.getByRole('button', { name: /^Mes siguiente/ }).click();
  await expect(page).toHaveURL(/\?mes=\d{4}-\d{2}$/);
  await expect.poll(() => rangos.length).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Hoy' }).click();
  await expect(page).toHaveURL(/\/panel\/calendario$/);

  // En el teléfono, una lista con solo los días que tienen entregas.
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByRole('heading', { level: 3, name: /entregas?$/ }).first()).toBeVisible();
  await sinFallasGraves(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/_flujo_calendario-360.png`, fullPage: true });
  await page.getByRole('link', { name: /#1 · Panadería El Trigal/ }).click();
  await expect(page).toHaveURL(/\/panel\/pedidos\/1$/);
});

test('pedido directo: busca al cliente, describe el trabajo, cotiza, fija la entrega y deja un abono', async ({ page }) => {
  await entrarComo(page, 'dueño');
  let creado = null;
  await page.route('**/api/v1/clientes/buscar?*', (ruta) => ruta.fulfill({ json: [CLIENTES.elementos[0]] }));
  await page.route('**/api/v1/pedidos/directo', (ruta) => {
    creado = ruta.request().postDataJSON();
    return ruta.fulfill({ status: 201, json: { ...FICHA_PEDIDO, idPedido: 77, numero: '#77', origen: 'directo' } });
  });
  await page.route('**/api/v1/pedidos/77', (ruta) => ruta.fulfill({ json: { ...FICHA_PEDIDO, idPedido: 77, numero: '#77', origen: 'directo' } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/panel/pedidos');
  await page.getByRole('link', { name: 'Pedido directo en el taller' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido directo en el taller' })).toBeVisible();
  await page.getByRole('textbox', { name: /^Teléfono/ }).fill('912345678');
  await page.getByRole('button', { name: 'Buscar cliente' }).click();
  await expect(page.getByText('Rosa Pino', { exact: true })).toBeVisible();

  const tipo = page.getByRole('combobox', { name: /Tipo de letrero/ });
  await expect(tipo).toBeFocused();
  await tipo.selectOption('1');
  await page.getByRole('textbox', { name: /^Ancho/ }).fill('100');
  await page.getByRole('textbox', { name: /^Alto/ }).fill('50');
  // Fase 20: la cantidad parte vacía y es obligatoria.
  await page.getByRole('textbox', { name: 'Cantidad', exact: true }).fill('1');
  await page.getByRole('textbox', { name: /^Descripción del trabajo/ }).fill('Cartel para la vitrina, entrega rápida.');
  await page.getByRole('button', { name: 'Agregar material' }).click();
  await page.getByRole('combobox', { name: /^Material/ }).selectOption('2');
  // Fase 20 (Fase 5): el vinilo es por m²; 100 × 100 cm × 1 = 1 m².
  const lineaMaterial = page.getByRole('group', { name: 'Material 1' });
  await lineaMaterial.getByRole('textbox', { name: /^Ancho/ }).fill('100');
  await lineaMaterial.getByRole('textbox', { name: /^Alto/ }).fill('100');
  await page.getByRole('textbox', { name: /^Mano de obra/ }).fill('20000');
  await page.getByRole('textbox', { name: /^Entrega estimada/ }).fill(diaChile(5));
  await page.getByRole('radio', { name: 'Retiro en el local' }).check();
  await page.getByRole('textbox', { name: /^Monto/ }).fill('10.000');
  await page.getByRole('combobox', { name: /^Medio de pago/ }).selectOption('efectivo');
  const resumen = page.getByRole('region', { name: 'Montos del pedido' });
  await expect(resumen).toContainText('$29.900');
  await expect(resumen).toContainText('$19.900');
  await sinFallasGraves(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/_flujo_directo-1440.png`, fullPage: true });

  await page.getByRole('button', { name: 'Crear pedido directo' }).click();
  await expect(page).toHaveURL(/\/panel\/pedidos\/77$/);
  expect(creado).toMatchObject({
    idCliente: 9,
    descripcionGeneral: 'Cartel para la vitrina, entrega rápida.',
    detalles: [{ idProducto: 1, descripcion: null, anchoMm: 1000, altoMm: 500, cantidad: 1 }],
    materiales: [{ idMaterial: 2, cantidad: 1, costoUnitario: 9900, ancho: 100, alto: 100, unidadMedidas: 'cm', piezas: 1 }],
    costoManoObra: 20000, otrosCostos: 0, observaciones: null,
    idEmpleadoResponsable: 1, fechaEntregaEstimada: diaChile(5), modalidadEntrega: 'retiro_local', requiereInstalacion: false,
    direccionInstalacion: null, costoInstalacionAdicional: 0, numeroFactura: null,
    abonoInicial: { monto: 10000, medioPago: 'efectivo', observacion: null },
  });
});

test('el inicio del panel muestra a gestión las entregas atrasadas, las próximas y el total por cobrar', async ({ page }) => {
  await entrarComo(page, 'dueño');
  await page.goto('/panel');
  const alertas = page.getByRole('region', { name: 'Entregas y cobranza' });
  await expect(alertas.getByRole('region', { name: /Atrasadas/ }).getByRole('link', { name: /#4 · Minimarket Don Lucho/ })).toHaveAttribute('href', '/panel/pedidos/4');
  await expect(alertas.getByRole('region', { name: /Por cobrar/ })).toContainText('$235.000');
  await expect(alertas.getByRole('link', { name: 'Ver cobranza' })).toHaveAttribute('href', '/panel/pedidos?cobranza=true');
});

test('un operario no ve las alertas de gestión en el inicio', async ({ page }) => {
  await entrarComo(page, 'operario');
  await page.goto('/panel');
  await expect(page.getByRole('heading', { level: 1, name: 'Hola, Marta' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Entregas y cobranza' })).toHaveCount(0);
});

// ── Fase 9 ──

test('avisos del taller: reemplazar el correo deja el anterior activo hasta que el nuevo confirma desde el enlace', async ({ page }) => {
  await entrarComo(page, 'dueño');
  let pedido = null;
  await page.route('**/api/v1/avisos-taller', (ruta) => ruta.fulfill({
    json: pedido
      ? {
        ...AVISOS_TALLER,
        destinos: [DESTINO_ACTIVO, {
          idDestinatario: 2, correo: pedido.correo, estado: 'pendiente', reemplazaA: { idDestinatario: 1, correo: DESTINO_ACTIVO.correo },
          fechaSolicitudChile: `${HOY_CHILE}T10:00:00`, fechaConfirmacionChile: null, venceChile: `${diaChile(1)}T10:00:00`,
        }],
      }
      : AVISOS_TALLER,
  }));
  await page.route('**/api/v1/avisos-taller/destinos', (ruta) => {
    pedido = ruta.request().postDataJSON();
    return ruta.fulfill({ status: 201, json: {} });
  });
  await page.goto('/panel/perfil');
  const seccion = page.getByRole('region', { name: 'Avisos del taller' });
  await expect(seccion.getByText('Configuración del taller', { exact: true })).toBeVisible();
  await expect(seccion.getByRole('button', { name: `Quitar ${DESTINO_ACTIVO.correo}` })).toHaveAttribute('aria-disabled', 'true');
  await seccion.getByRole('button', { name: `Reemplazar ${DESTINO_ACTIVO.correo}` }).click();
  const campo = seccion.getByRole('textbox', { name: /Correo que reemplaza/ });
  await expect(campo).toBeFocused();
  await campo.fill('nuevo@taller.cl');
  await seccion.getByLabel(/Tu contraseña, para confirmar el cambio/).fill('mi-clave');
  await seccion.getByRole('button', { name: 'Enviar enlace de confirmación' }).click();
  await expect(seccion.getByText('Pendiente de confirmar')).toBeVisible();
  await expect(seccion.getByText(/Sigue recibiendo los avisos hasta que se confirme el cambio/)).toBeVisible();
  expect(pedido).toEqual({ correo: 'nuevo@taller.cl', idReemplaza: 1, passwordActual: 'mi-clave' });
  await expect(seccion.getByRole('button', { name: 'Agregar correo' })).toBeFocused();
  await sinFallasGraves(page);

  // Quien recibe el correo abre el enlace, sin sesión.
  const confirmacion = page.waitForRequest((r) => r.url().endsWith('/api/v1/avisos-taller/confirmar') && r.method() === 'POST');
  await page.goto('/avisos/confirmar?token=un-solo-uso');
  expect((await confirmacion).postDataJSON()).toEqual({ token: 'un-solo-uso' });
  await expect(page.getByRole('heading', { level: 1, name: 'Correo confirmado' })).toBeVisible();
  await expect(page).toHaveURL(/\/avisos\/confirmar$/);
});

test('avisos del taller: el correo de prueba consulta el estado hasta «Salió bien»', async ({ page }) => {
  await entrarComo(page, 'administrador');
  let consultas = 0;
  await page.route('**/api/v1/avisos-taller/prueba', (ruta) => ruta.fulfill({
    status: 202, json: { idsCorreos: [41], destinatarios: [DESTINO_ACTIVO.correo], usaRespaldo: false },
  }));
  await page.route('**/api/v1/avisos-taller/prueba/estado?**', (ruta) => {
    consultas += 1;
    return ruta.fulfill({ json: [{ idCorreo: 41, destinatario: DESTINO_ACTIVO.correo, estado: consultas > 1 ? 'enviado' : 'pendiente', intentos: consultas - 1, error: null }] });
  });
  await page.goto('/panel/perfil');
  await page.getByRole('button', { name: 'Enviar correo de prueba' }).click();
  const resultado = page.getByRole('list', { name: 'Resultado del correo de prueba' });
  await expect(resultado.getByText('Salió bien')).toBeVisible({ timeout: 10000 });
  expect(consultas).toBe(2);
});

test('un operario no ve los avisos del taller en su perfil', async ({ page }) => {
  await entrarComo(page, 'operario');
  const pedidas = [];
  page.on('request', (r) => r.url().includes('/avisos-taller') && pedidas.push(r.url()));
  await page.goto('/panel/perfil');
  await expect(page.getByRole('heading', { level: 1, name: 'Mi perfil' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Avisos del taller' })).toHaveCount(0);
  expect(pedidas).toEqual([]);
});

test('un operario da vuelta el cartel y edita su disponibilidad, pero no el horario', async ({ page }) => {
  await entrarComo(page, 'operario');
  let cartel = null;
  let franjas = null;
  await page.route('**/api/v1/cartel-digital', (ruta) => {
    if (ruta.request().method() === 'PUT') {
      cartel = ruta.request().postDataJSON();
      return ruta.fulfill({ status: 204 });
    }
    return ruta.fulfill({ json: RESPUESTAS['/api/v1/cartel-digital'] });
  });
  await page.route('**/api/v1/mi-disponibilidad', (ruta) => {
    if (ruta.request().method() === 'PUT') {
      franjas = ruta.request().postDataJSON();
      return ruta.fulfill({ status: 204 });
    }
    return ruta.fulfill({ json: RESPUESTAS['/api/v1/mi-disponibilidad'] });
  });
  await page.goto('/panel/local');
  // Fase 20 (Personal): sin el select «Estado»; «Dar vuelta el cartel» cambia de Cerrado a Abierto.
  await page.getByRole('button', { name: 'Dar vuelta el cartel' }).click();
  await expect(page.getByText('El cartel dice Abierto').first()).toBeVisible();
  expect(cartel).toEqual({ abiertoEnLocal: true, mensajeEstado: 'Local abierto y atendiendo', tiempoEstimadoRegreso: null });
  await expect(page.getByRole('button', { name: 'Guardar horario' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Disponibilidad del equipo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Agregar franja el martes' }).click();
  await page.getByRole('button', { name: 'Guardar mi disponibilidad' }).click();
  await expect(page.getByText('Disponibilidad guardada').first()).toBeVisible();
  expect(franjas).toEqual({ franjas: [
    { diaSemana: 1, horaInicio: '09:00:00', horaFin: '13:00:00' }, { diaSemana: 2, horaInicio: '09:00:00', horaFin: '18:30:00' },
  ] });
  await sinFallasGraves(page);
});

// Fase 18: desactivar pide el motivo (obligatorio), que viaja con la versión vista.
test('desactivar a una persona pide confirmar con el motivo y envía la versión vista', async ({ page }) => {
  await entrarComo(page, 'dueño');
  let cambio = null;
  await page.route('**/api/v1/empleados/2/activo', (ruta) => {
    cambio = { cuerpo: ruta.request().postDataJSON(), version: ruta.request().headers()['if-match'] };
    return ruta.fulfill({ json: { ...PERSONAL[1], activo: false } });
  });
  await page.goto('/panel/empleados');
  await page.getByRole('link', { name: 'Hugo Vera', exact: true }).click();
  await page.getByRole('button', { name: 'Desactivar a esta persona' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Desactivar a «Hugo Vera»' });
  await expect(dialogo.getByText(/Se borrará su acceso con rostro y se cerrarán sus sesiones\./)).toBeVisible();
  // axe mide los colores ya puestos: se espera a que termine la animación de entrada del diálogo.
  // Solo las finitas: un esqueleto o un indicador de carga giran sin fin y colgarían la espera.
  await expect.poll(() => page.evaluate(() => document.getAnimations()
    .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity).length), { timeout: 5_000 }).toBe(0);
  await sinFallasGraves(page);
  await dialogo.getByRole('textbox', { name: /^Motivo/ }).fill('Dejó el taller');
  await dialogo.getByRole('button', { name: 'Sí, desactivar' }).click();
  await expect(dialogo).toBeHidden();
  expect(cambio).toEqual({ cuerpo: { activo: false, motivo: 'Dejó el taller' }, version: '"AAAAAAAAEM2="' });
});

test('la vitrina bloquea mostrar una publicación con logo sin autorización y lo explica', async ({ page }) => {
  await entrarComo(page, 'administrador');
  await page.route('**/api/v1/catalogo?**', (ruta) => ruta.fulfill({ json: paginaDe([PUBLICACION, PUBLICACION_LOGO]) }));
  await page.goto('/panel/mantenedores/vitrina');
  const interruptor = page.getByRole('switch', { name: `Mostrar «${PUBLICACION_LOGO.titulo}» en la vitrina` });
  await expect(interruptor).toHaveAttribute('aria-disabled', 'true');
  await expect(interruptor).toHaveAccessibleDescription(/registra su autorización/);
  await expect(page.getByRole('switch', { name: `Mostrar «${PUBLICACION.titulo}» en la vitrina` })).toHaveAttribute('aria-checked', 'true');
  await sinFallasGraves(page);
});

test('la portada muestra las franjas de atención junto al horario, sin nombres', async ({ page }) => {
  await simularApiPublica(page);
  await page.goto('/#horario');
  const horario = page.locator('#horario');
  await expect(horario.getByText('Atención: 9:00 a 13:00 · 15:00 a 18:00').first()).toBeVisible();
  await expect(horario.getByText(/Marta|Hugo/)).toHaveCount(0);
});

// ── Fase 11: notificaciones, auditoría y privacidad ──

for (const ancho of [360, 768, 1440]) {
  test(`fase 11: reenviar un correo a ${ancho} px, la confirmación dice a quién irá y no tiene fallas graves`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await entrarComo(page, 'dueño');
    await page.goto('/panel/correos-no-enviados');
    await page.getByRole('button', { name: 'Reenviar el correo #51' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Reenviar este correo' });
    await expect(dialogo.getByText(/destinos activos de hoy/)).toBeVisible();
    await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await sinFallasGraves(page);
    await dialogo.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialogo).toBeHidden();
    await page.getByRole('button', { name: 'Reenviar el correo #52' }).click();
    await expect(page.getByRole('dialog', { name: 'Reenviar este correo' }).getByText(/misma dirección.*r•••a@correo\.test/)).toBeVisible();
  });

  test(`fase 11: auditoría a ${ancho} px, el detalle se abre y se lee sin fallas graves`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await entrarComo(page, 'dueño');
    await page.goto('/panel/auditoria');
    await page.getByText('Ver detalle').first().click();
    await expect(page.getByText('Estado del pedido')).toBeVisible();
    await expect(page.getByText('en_proceso')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await sinFallasGraves(page);
  });

  test(`fase 11: mi cuenta a ${ancho} px, el diálogo de baja explica qué se conserva y no tiene fallas graves`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await entrarComoCliente(page, { verificado: true });
    await page.goto('/cuenta');
    await expect(page.getByRole('heading', { name: 'Correos que recibo' })).toBeVisible();
    await expect(page.getByText('Los correos de seguridad de tu cuenta siempre se envían.')).toBeVisible();
    await page.getByRole('button', { name: 'Dar de baja mi cuenta' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Dar de baja mi cuenta' });
    await expect(dialogo.getByText(/Se conservan tus solicitudes, cotizaciones, pedidos y abonos/)).toBeVisible();
    await sinFallasGraves(page);
  });
}

test('fase 11: el enlace de baja no actúa al abrirse, saca el token de la dirección y da de baja solo al confirmar', async ({ page }) => {
  const posts = [];
  await page.route('**/api/v1/**', (ruta) => {
    const destino = new URL(ruta.request().url()).pathname.replace(/\/$/, '');
    if (destino === '/api/v1/correos/baja' && ruta.request().method() === 'POST') {
      posts.push(ruta.request().postDataJSON());
      return ruta.fulfill({ json: { avisosEstado: false, marketing: false } });
    }
    return ruta.fulfill({ json: RESPUESTAS[destino] ?? [] });
  });
  await page.goto('/baja?t=abc123');
  await expect(page.getByRole('heading', { level: 1, name: 'Darte de baja de los correos' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(posts).toEqual([]);
  await expect(page).toHaveURL(/\/baja$/);
  await page.getByRole('button', { name: 'Confirmar baja' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Listo, te diste de baja' })).toBeFocused();
  expect(posts).toEqual([{ t: 'abc123', avisosEstado: false, marketing: false }]);
  await sinFallasGraves(page);
});

test('fase 11: el inicio avisa de los correos no enviados y la preferencia de avisos marca el error sin enviar', async ({ page }) => {
  await entrarComo(page, 'dueño');
  await page.goto('/panel');
  await page.getByRole('link', { name: 'Ver los correos no enviados' }).click();
  await expect(page).toHaveURL(/\/panel\/correos-no-enviados\?revisado=false$/);
  await page.goto('/panel/perfil');
  const grupo = page.getByRole('group', { name: /Avisos que recibe contacto/ });
  await grupo.getByRole('checkbox', { name: 'Solicitudes en línea' }).uncheck();
  await grupo.getByRole('button', { name: 'Guardar preferencia' }).click();
  await expect(grupo.getByText('Marca al menos un tipo de solicitud.')).toBeVisible();
  await expect(grupo.getByRole('checkbox', { name: 'Solicitudes en línea' })).toBeFocused();
});

test('fase 11: un operario no ve auditoría ni correos no enviados en el menú y recibe 403 por la dirección', async ({ page }) => {
  await entrarComo(page, 'operario');
  await page.goto('/panel');
  const menu = page.getByRole('navigation', { name: 'Panel del taller' });
  await expect(menu.getByRole('link', { name: /Auditoría/ })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: /Correos no enviados/ })).toHaveCount(0);
  await page.goto('/panel/auditoria');
  await expect(page.getByRole('heading', { name: 'No tienes permiso para ver esta página' })).toBeVisible();
});

// ── Fase 12C: portal público (barra, cartel, consultas, vitrina e ingreso) ──

test('12C: la barra tiene Trabajos, Horario y Consultas; sin «Cómo llegar» ni el cartel pequeño', async ({ page }) => {
  await simularApiPublica(page);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  const barra = page.getByRole('banner');
  for (const nombre of ['Servicios', 'Trabajos', 'Horario', 'Consultas']) await expect(barra.getByRole('link', { name: nombre })).toBeVisible();
  await expect(barra.getByRole('link', { name: 'Catálogo' })).toHaveCount(0);
  await expect(barra.getByRole('link', { name: 'Cómo llegar' })).toHaveCount(0);
  await expect(barra.getByRole('link', { name: 'Contacto' })).toHaveCount(0);
  // Cierre de la fase 20: el estado del local está solo en el cartel grande de la portada.
  await expect(barra.getByText('Cerrado')).toHaveCount(0);
  await barra.getByRole('link', { name: 'Consultas' }).click();
  await expect(page).toHaveURL(/\/consultas$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Escríbenos' })).toBeVisible();
});

test('12C: los botones de la barra pasan a naranja con letras blancas al pasar el cursor y al enfocar', async ({ page }) => {
  await simularApiPublica(page);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  const enlace = page.getByRole('banner').getByRole('link', { name: 'Horario' });
  await enlace.hover();
  await expect(enlace).toHaveCSS('background-color', 'rgb(194, 65, 12)');
  await expect(enlace).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.mouse.move(5, 400);
  await expect(enlace).not.toHaveCSS('background-color', 'rgb(194, 65, 12)');
  await enlace.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(enlace).toHaveCSS('background-color', 'rgb(194, 65, 12)');
});

test('12C: con reducción de movimiento el cartel y los botones no se mueven', async ({ page }) => {
  await simularApiPublica(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('complementary', { name: 'En el taller ahora.' }).getByText('Cerrado', { exact: true })).toBeVisible();
  const animacion = await page.evaluate(() => getComputedStyle(document.querySelector('aside h2').closest('[data-estado]').parentElement).animationName);
  expect(animacion).toBe('none');
  const boton = page.getByRole('main').getByRole('link', { name: 'Solicitar cotización' });
  await boton.hover();
  await page.waitForTimeout(250);
  await expect(boton).toHaveCSS('transform', 'none');
});

test('12C: el cartel se balancea sin parar; con reducción de movimiento arranca quieto y un botón lo mueve', async ({ page }) => {
  await simularApiPublica(page);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  const cartel = page.getByRole('complementary', { name: 'En el taller ahora.' });
  const giro = () => cartel.evaluate((e) => getComputedStyle(e.querySelector('[data-estado]')).transform);
  await expect.poll(giro).not.toBe('none');
  const primero = await giro();
  await expect.poll(giro).not.toBe(primero);
  await cartel.getByRole('button', { name: 'Pausar el balanceo' }).click();
  await expect.poll(giro).toBe('none');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => localStorage.removeItem('synctime.cartel.movimiento'));
  await page.reload();
  await expect(cartel.getByRole('button', { name: 'Balancear el cartel' })).toBeVisible();
  expect(await giro()).toBe('none');
  await cartel.getByRole('button', { name: 'Balancear el cartel' }).click();
  await expect.poll(giro).not.toBe('none');
});

test('12C: la marca, «Consultas» y «Ingresar» llevan arriba aunque ya se esté en esa página', async ({ page }) => {
  await simularApiPublica(page);
  // Ventana baja: /consultas e /ingresar son cortas y así tienen algo que desplazar.
  await page.setViewportSize({ width: 1440, height: 420 });
  await page.goto('/');
  const barra = page.getByRole('banner');
  // Se repite el desplazamiento hasta que la página (que aún carga) sea lo bastante larga.
  const bajar = () => expect.poll(() => page.evaluate(() => { window.scrollTo(0, 600); return window.scrollY; })).toBeGreaterThan(100);
  for (const [enlace, ruta] of [['Letreros Herrera', '/'], ['Consultas', '/consultas'], ['Iniciar sesión', '/ingresar']]) {
    await bajar();
    await barra.getByRole('link', { name: enlace }).click();
    await expect(page).toHaveURL(new RegExp(`${ruta}$`));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await bajar(); // otra vez, ya en esa página
    await barra.getByRole('link', { name: enlace }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test('12C: sin reducción de movimiento el botón se eleva al pasar el cursor, pero no en el panel del taller', async ({ page }) => {
  await simularApiPublica(page);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  const boton = page.getByRole('main').getByRole('link', { name: 'Solicitar cotización' });
  await boton.hover();
  await expect.poll(() => boton.evaluate((e) => getComputedStyle(e).transform)).not.toBe('none');
  await entrarComo(page, 'dueño');
  await page.goto('/panel/pedidos');
  const enPanel = page.getByRole('main').getByRole('button').first();
  await enPanel.hover();
  await page.waitForTimeout(250);
  await expect(enPanel).toHaveCSS('transform', 'none');
});

test('fase 20: el libro de trabajos se hojea con los botones y la portada ya no tiene búsqueda ni categorías', async ({ page }) => {
  await simularApiPublica(page);
  // En el teléfono el libro muestra una página a la vez (en el escritorio, las dos abiertas).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const trabajos = page.locator('#trabajos');
  await trabajos.scrollIntoViewIfNeeded();
  const libro = trabajos.getByRole('region', { name: 'Libro de trabajos realizados' });
  await expect(libro.getByRole('article', { name: /Letrero luminoso para panadería/ })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Buscar trabajos' })).toHaveCount(0);
  await expect(page.locator('#vitrina')).toHaveCount(0);
  await libro.getByRole('button', { name: /siguiente/i }).click();
  await expect(libro.getByRole('article', { name: /Vinilo para vitrina de ferretería/ })).toBeVisible();
});

test('18 (I): las direcciones antiguas del ingreso llevan al ingreso único', async ({ page }) => {
  await simularApiPublica(page);
  for (const antigua of ['/ingresar/cliente', '/personal/ingresar', '/login']) {
    await page.goto(antigua);
    await expect(page).toHaveURL(/\/ingresar$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible();
  }
});

test('12C: a 360 px la barra muestra marca, «Ingresar» y menú sin desbordar', async ({ page }) => {
  await simularApiPublica(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  const barra = page.getByRole('banner');
  await expect(barra.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(barra.getByRole('button', { name: 'Menú' })).toBeVisible();
  await expect(barra.getByText('Cerrado')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

// ── Fase 12D: paneles con menú lateral azul, cuenta del cliente, inicio en dos columnas, origen y catálogo editable ──

for (const ancho of [360, 768, 1440]) {
  test(`fase 12D: la cuenta del cliente tiene su menú lateral (${ancho} px), con el pie anclado y sin fallas graves`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 800 });
    await entrarComoCliente(page, { verificado: true });
    await page.goto('/cuenta');
    await expect(page.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeVisible();

    // «Mi cuenta» ya no trae los accesos que pasaron al menú.
    await expect(page.getByRole('link', { name: 'Solicitar una cotización' })).toHaveCount(0);
    if (ancho < 1024) {
      await page.getByRole('button', { name: 'Menú' }).click();
      const cajon = page.getByRole('dialog', { name: 'Menú: Mi cuenta' });
      await expect(cajon.getByRole('link', { name: 'Mis solicitudes' })).toBeVisible();
      await expect(cajon.getByRole('link', { name: 'Solicitar cotización' })).toBeVisible();
      await expect(cajon.getByRole('button', { name: 'Cerrar sesión' })).toBeInViewport();
      await expect(cajon.getByRole('link', { name: 'Volver a la página principal' })).toBeInViewport();
      await sinFallasGraves(page);
      await page.keyboard.press('Escape');
      await expect(cajon).toBeHidden();
      await expect(page.getByRole('button', { name: 'Menú' })).toBeFocused();
    } else {
      const menu = page.getByRole('navigation', { name: 'Mi cuenta' });
      await expect(menu.getByRole('link', { name: 'Mis solicitudes' })).toBeVisible();
      await expect(menu.getByRole('link', { name: 'Solicitar cotización' })).toBeVisible();
      await expect(menu.getByRole('link', { name: 'Mi cuenta' })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeInViewport();
      const fondo = await menu.evaluate((el) => getComputedStyle(el.parentElement).backgroundColor);
      expect(fondo).toBe('rgb(29, 78, 216)');
      await sinFallasGraves(page);
    }
  });
}

test('fase 12D: el pie del panel queda siempre visible aunque el menú sea largo y la ventana baja', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 560 });
  await entrarComo(page, 'dueño');
  await page.goto('/panel');
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();

  await expect(page.getByRole('link', { name: 'Volver a la página principal' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeInViewport();
  const menu = page.getByRole('navigation', { name: 'Panel del taller' });
  expect(await menu.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  // El menú se desplaza solo: el lateral entero no.
  expect(await page.evaluate(() => document.querySelector('nav[aria-label="Panel del taller"]').parentElement.scrollHeight <= document.querySelector('nav[aria-label="Panel del taller"]').parentElement.clientHeight)).toBe(true);
  await expect(page.getByRole('link', { name: 'Volver a la página principal' })).toHaveAttribute('href', '/');
  await expect(page.locator('[data-animar]')).toHaveCount(0);
});

test('fase 12D: el dueño ve «Empleados» en el menú y la pantalla lista al personal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarComo(page, 'dueño');
  await page.goto('/panel');
  await page.getByRole('navigation', { name: 'Panel del taller' }).getByRole('link', { name: 'Empleados' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Empleados' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Hugo Vera', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Agregar persona' })).toBeVisible();
  // Ya no es una pestaña del mantenedor genérico.
  await page.goto('/panel/mantenedores/categorias');
  await expect(page.getByRole('navigation', { name: 'Mantenedores' }).getByRole('link', { name: 'Personal' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Mantenedores' }).getByRole('link', { name: 'Empleados' })).toHaveCount(0);
});

test('fase 12D: diseñador y operario no ven «Empleados» y reciben 403 en su ruta', async ({ page }) => {
  await entrarComo(page, 'diseñador');
  await page.goto('/panel');
  await expect(page.getByRole('navigation', { name: 'Panel del taller' }).getByRole('link', { name: 'Empleados' })).toHaveCount(0);
  await page.goto('/panel/empleados');
  await expect(page.getByRole('heading', { name: 'No tienes permiso para ver esta página' })).toBeVisible();
});

test('fase 20: el dashboard se lee de izquierda a derecha en el escritorio y apilado en el teléfono', async ({ page }) => {
  await entrarComo(page, 'dueño');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/panel');
  const trabajos = page.getByRole('region', { name: 'Trabajos del período' });
  const categorias = page.getByRole('region', { name: 'Por categoría de servicio' });
  const hoy = page.getByRole('region', { name: 'Hoy en el taller' });
  await expect(trabajos).toBeVisible();
  await expect(categorias).toBeVisible();
  const a = await trabajos.boundingBox();
  const b = await categorias.boundingBox();
  expect(a.x).toBeLessThan(b.x);
  expect(Math.abs(a.y - b.y)).toBeLessThan(8);
  expect((await hoy.boundingBox()).y).toBeGreaterThan(a.y);

  await page.setViewportSize({ width: 360, height: 900 });
  const apilada = await trabajos.boundingBox();
  const debajo = await categorias.boundingBox();
  expect(apilada.y).toBeLessThan(debajo.y);
  expect(Math.abs(apilada.x - debajo.x)).toBeLessThan(8);
});

test('fase 12D: el diseñador ve solo las nuevas solicitudes, sin el dashboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarComo(page, 'diseñador');
  await page.goto('/panel');
  await expect(page.getByRole('region', { name: 'Nuevas solicitudes' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toHaveCount(0);
});

test('fase 12D: el origen de cada solicitud lleva color, texto e icono, en la lista de solicitudes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarComo(page, 'dueño');
  await page.goto('/panel/solicitudes');
  await expect(page.getByRole('heading', { level: 1, name: 'Solicitudes' })).toBeVisible();
  const enLinea = page.getByRole('table').getByText('En línea').first();
  const presencial = page.getByRole('table').getByText('Presencial').first();
  await expect(enLinea).toBeVisible();
  await expect(presencial).toBeVisible();
  const fondo = (etiqueta) => etiqueta.evaluate((n) => getComputedStyle(n.parentElement).backgroundColor);
  expect(await fondo(enLinea)).toBe('rgb(220, 252, 231)');
  expect(await fondo(presencial)).toBe('rgb(254, 249, 195)');
  // Cada etiqueta lleva su icono además del texto.
  expect(await enLinea.evaluate((n) => n.parentElement.querySelectorAll('svg').length)).toBe(1);
  expect(await presencial.evaluate((n) => n.parentElement.querySelectorAll('svg').length)).toBe(1);
  await sinFallasGraves(page);
});

test('fase 12D: el editor de medidas y opciones guarda en milímetros con la versión vista', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarComo(page, 'dueño');
  let envio = null;
  await page.route('**/api/v1/productos/1/medidas-y-opciones', (ruta) => {
    envio = { cuerpo: ruta.request().postDataJSON(), version: ruta.request().headers()['if-match'] };
    return ruta.fulfill({ json: RESPUESTAS['/api/v1/productos/1'] });
  });
  await page.goto('/panel/mantenedores/tipos-de-letrero/1');
  await expect(page.getByRole('heading', { name: 'Medidas y opciones' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Ancho mínimo (cm)' })).toHaveValue('80');

  await page.getByRole('textbox', { name: 'Ancho mínimo (cm)' }).fill('70,5');
  await page.getByRole('button', { name: 'Agregar valor' }).click();
  await page.getByRole('textbox', { name: 'Valor 3 de Diseño' }).fill('Mixto');
  await sinFallasGraves(page);
  await page.getByRole('button', { name: 'Guardar medidas y opciones' }).click();

  await expect(page.getByText('Medidas y opciones guardadas', { exact: true })).toBeVisible();
  expect(envio.version).toBe('"AAAAAAAAPRO="');
  expect(envio.cuerpo).toEqual({
    anchoMinMm: 705, anchoMaxMm: 1500, altoMinMm: 2000, altoMaxMm: 3000, medidasFijas: [],
    opciones: [{ grupo: 'Diseño', valores: ['Del cliente', 'Desarrollado por la oficina', 'Mixto'] }],
  });
});

// Fase 19: el nombre solo acepta letras (con ' ´ ’ y -) y el teléfono solo dígitos: lo demás no llega a escribirse.
test('fase 12D: en el registro, los números no se escriben en el nombre ni las letras en el teléfono', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await simularGoogle(page);
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: RESPUESTAS[new URL(r.request().url()).pathname.replace(/\/$/, '')] ?? [] }));
  await page.goto('/cuenta/registro');
  const nombre = page.getByRole('textbox', { name: /^Nombre/ });
  await expect(nombre).toHaveAttribute('maxlength', '20');
  await nombre.pressSequentially('Ana2');
  await expect(nombre).toHaveValue('Ana');
  const telefono = page.getByRole('textbox', { name: /^Teléfono/ });
  await telefono.pressSequentially('9a1b2');
  await expect(telefono).toHaveValue('912');
  await expect(nombre).not.toHaveAttribute('aria-invalid', 'true');
});

// ── Fase 13B: exportaciones (RFU26, RNFP18); fase 20 (Fase 11): solo del dashboard, en Excel y PDF ──

const ARCHIVO_DE_PRUEBA = Buffer.from('PK-archivo-de-prueba');

/** La API de exportaciones simulada: el POST responde 202 y el estado pasa por «procesando» antes de «listo». */
async function exportacionesSimuladas(page, { formato = 'xlsx', fallar = false, consultasAntes = 1 } = {}) {
  const nombre = `dashboard-2026-11-20.${formato}`;
  const trabajoBase = { formato, nombreArchivo: nombre };
  const registro = { pedidos: [], consultas: 0 };
  await page.route('**/api/v1/reportes/dashboard/exportaciones', (ruta) => {
    registro.pedidos.push(ruta.request().postDataJSON());
    return fallar
      ? ruta.fulfill({ status: 500, json: { error: 'El servidor tuvo un problema.', codigo: 'error_interno', nivel: 'api' } })
      : ruta.fulfill({ status: 202, json: trabajo('pendiente', trabajoBase), headers: { Location: '/api/v1/reportes/exportaciones/3f2b6c1e-0000-4000-8000-000000000001' } });
  });
  await page.route('**/api/v1/reportes/exportaciones/*/archivo', (ruta) => ruta.fulfill({
    status: 200, body: ARCHIVO_DE_PRUEBA, headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename=${nombre}` },
  }));
  await page.route(/\/api\/v1\/reportes\/exportaciones\/[0-9a-f-]+$/, (ruta) => {
    registro.consultas += 1;
    return ruta.fulfill({ json: registro.consultas <= consultasAntes
      ? trabajo('procesando', trabajoBase)
      : trabajo('listo', { ...trabajoBase, fechaTermino: '2026-11-20T14:35:09-03:00', filas: 6, tamanoBytes: ARCHIVO_DE_PRUEBA.length }) });
  });
  return registro;
}

// Fase 20 (Fase 11): ya no hay un apartado de reportes ni reportes aparte; el dashboard conserva sus filtros y exporta lo que
// muestra, solo en Excel y PDF.
for (const ancho of [360, 768, 1440]) {
  test(`exportar desde el dashboard a ${ancho} px: pedir un Excel, ver cómo se prepara y bajarlo, sin desborde ni fallas graves de accesibilidad`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await entrarComo(page, 'dueño');
    const registro = await exportacionesSimuladas(page);
    await page.goto('/panel?anio=2026&mes=11');
    const exportar = page.getByRole('region', { name: 'Exportar' });
    await expect(exportar.getByRole('button', { name: 'Exportar a Excel' })).toBeVisible();
    await expect(exportar.getByRole('button', { name: /CSV/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Imprimir' })).toHaveCount(0);
    await sinFallasGraves(page);

    const descarga = page.waitForEvent('download');
    await exportar.getByRole('button', { name: 'Exportar a Excel' }).click();

    // Mientras se prepara: el botón dice «Preparando…», los dos quedan inactivos y la pantalla sigue usable.
    const preparando = exportar.getByRole('button', { name: /Preparando/ });
    await expect(preparando).toBeVisible();
    await expect(preparando).toHaveAttribute('aria-disabled', 'true');
    await expect(exportar.getByRole('button', { name: 'Exportar a PDF' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('status').filter({ hasText: 'Preparando tu archivo' })).toBeVisible();

    expect((await descarga).suggestedFilename()).toBe('dashboard-2026-11-20.xlsx');
    await expect(page.getByRole('status').filter({ hasText: 'Tu archivo está listo' })).toBeVisible();
    await expect(exportar.getByRole('button', { name: 'Exportar a PDF' })).not.toHaveAttribute('aria-disabled', 'true');
    // El archivo lleva lo que muestra el dashboard, del mismo período.
    expect(registro.pedidos).toEqual([{ formato: 'xlsx', filtros: { periodo: 'mes', anio: '2026', mes: '11' } }]);
    await sinFallasGraves(page);
  });
}

test('exportar: un fallo al pedir el archivo es una alerta con el motivo y «Reintentar»; no hay lista de reportes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await entrarComo(page, 'dueño');
  const registro = await exportacionesSimuladas(page, { fallar: true });
  await page.goto('/panel?periodo=anio&anio=2026');

  await expect(page.getByLabel('Reporte')).toHaveCount(0);
  await page.getByRole('button', { name: 'Exportar a PDF' }).click();

  const alerta = page.getByRole('alert').filter({ hasText: 'No pudimos preparar tu archivo' });
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText('El servidor tuvo un problema.');
  await expect(alerta.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  expect(registro.pedidos).toEqual([{ formato: 'pdf', filtros: { periodo: 'anio', anio: '2026' } }]);
  await sinFallasGraves(page);
});

test('reportes: ya no hay un apartado; la dirección antigua lleva al panel y el menú no lo ofrece', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await entrarComo(page, 'dueño');
  await page.goto('/panel/reportes?reporte=gerencial');
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();

  await page.getByRole('button', { name: 'Menú' }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Reportes' })).toHaveCount(0);
});
