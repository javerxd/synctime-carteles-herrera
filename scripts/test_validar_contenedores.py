"""Fase 16A: pruebas del validador de contenedores (scripts/validar-contenedores.py).

Se escribieron ANTES del validador. Cada prueba copia los archivos reales a una carpeta temporal, los ESTROPEA a proposito
(el «fallo a proposito» del plan) y comprueba que el validador lo detecta y nombra la regla. La primera comprueba que los archivos
reales pasan. Uso:  python scripts/test_validar_contenedores.py
"""
import importlib.util
import shutil
import tempfile
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ARCHIVOS = [
    "compose.yaml", "render.yaml", ".env.example", ".gitignore",
    "backend/Proyecto-Carteles-herrera-synctime-main/Dockerfile",
    "backend/Proyecto-Carteles-herrera-synctime-main/.dockerignore",
    "backend/Proyecto-Carteles-herrera-synctime-main/entrada.sh",
    "backend/Proyecto-Carteles-herrera-synctime-main/construir-bundle.sh",
    "frontend/synctimefront/Dockerfile",
    "frontend/synctimefront/.dockerignore",
    "frontend/synctimefront/public/_headers",
    "frontend/synctimefront/public/assets/404.html",
    "frontend/synctimefront/functions/api/[[path]].js",
    "backend/Proyecto-Carteles-herrera-synctime-main/LetrerosHerreraSYNCTIMEapi/Api/ProxyDelSitio.cs",
    "frontend/synctimefront/nginx/default.conf.template",
    "frontend/synctimefront/nginx/cabeceras-seguridad.conf",
    "frontend/synctimefront/despertador/wrangler.toml",
    "frontend/synctimefront/despertador/index.js",
]
API = "backend/Proyecto-Carteles-herrera-synctime-main"
WEB = "frontend/synctimefront"
FUNCION = f"{WEB}/functions/api/[[path]].js"
CABECERAS = f"{WEB}/public/_headers"
DESPERTADOR = f"{WEB}/despertador/wrangler.toml"
DESPERTADOR_JS = f"{WEB}/despertador/index.js"


def cargar_validador():
    ruta = RAIZ / "scripts" / "validar-contenedores.py"
    especificacion = importlib.util.spec_from_file_location("validar_contenedores", ruta)
    modulo = importlib.util.module_from_spec(especificacion)
    especificacion.loader.exec_module(modulo)
    return modulo


class ValidadorDeContenedores(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.validador = cargar_validador()

    def setUp(self):
        self.carpeta = Path(tempfile.mkdtemp(prefix="validar-contenedores-"))
        for relativo in ARCHIVOS:
            destino = self.carpeta / relativo
            destino.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(RAIZ / relativo, destino)

    def tearDown(self):
        shutil.rmtree(self.carpeta, ignore_errors=True)

    def estropear(self, relativo, antes, despues):
        ruta = self.carpeta / relativo
        texto = ruta.read_text(encoding="utf-8")
        self.assertIn(antes, texto, f"la prueba esta desactualizada: {relativo} ya no contiene {antes!r}")
        ruta.write_text(texto.replace(antes, despues, 1), encoding="utf-8")

    def fallos(self):
        return [f for f in self.validador.validar(self.carpeta) if f.startswith("FALLO")]

    def assertDetecta(self, regla):
        fallos = self.fallos()
        self.assertTrue(any(regla in f for f in fallos), f"no se detecto {regla}; fallos: {fallos}")

    def test_los_archivos_reales_pasan(self):
        self.assertEqual([], self.fallos())

    # --- Dockerfile ---
    def test_imagen_base_con_latest(self):
        self.estropear(f"{WEB}/Dockerfile", "node:24.22.3-alpine3.24", "node:latest")
        self.assertDetecta("imagen-fija")

    def test_imagen_base_sin_etiqueta(self):
        self.estropear(f"{API}/Dockerfile", "dotnet/aspnet:10.0.16-noble", "dotnet/aspnet")
        self.assertDetecta("imagen-fija")

    def test_sin_healthcheck_en_la_api(self):
        self.estropear(f"{API}/Dockerfile", "HEALTHCHECK", "# HEALTHCHECK")
        self.assertDetecta("healthcheck")

    def test_la_api_corre_como_root(self):
        self.estropear(f"{API}/entrada.sh", "exec setpriv", "exec env")
        self.assertDetecta("sin-privilegios")

    def test_el_frontend_corre_como_root(self):
        self.estropear(f"{WEB}/Dockerfile", "USER nginx", "USER root")
        self.assertDetecta("sin-privilegios")

    def test_sin_tzdata_en_la_imagen(self):
        self.estropear(f"{API}/Dockerfile", "curl tzdata", "curl")
        self.assertDetecta("tzdata")

    # Fase 16B: la primera ejecucion de la CI mostro que el migrador no se construia («No se configuro Jwt:Key»): la herramienta de EF arma la
    # API y esta exige su configuracion. Estas pruebas impiden que el script de construccion pierda esa configuracion.
    def test_el_bundle_se_construye_sin_el_script_de_diseno(self):
        self.estropear(f"{API}/Dockerfile", "RUN sh /usr/local/bin/construir-bundle.sh", "RUN dotnet ef migrations bundle")
        self.assertDetecta("bundle-config")

    def test_el_script_del_bundle_sin_la_clave_jwt(self):
        self.estropear(f"{API}/construir-bundle.sh", "export Jwt__Audience=synctime\n", "")
        self.assertDetecta("bundle-config")

    def test_el_script_del_bundle_sin_cors(self):
        self.estropear(f"{API}/construir-bundle.sh", "export Cors__AllowedOrigins__0=http://localhost\n", "")
        self.assertDetecta("bundle-config")

    def test_el_script_del_bundle_con_la_clave_jwt_escrita(self):
        self.estropear(f"{API}/construir-bundle.sh", 'Jwt__Key="$(head -c 48 /dev/urandom | base64 | tr -d \'\\n\')"', "Jwt__Key=una-clave-escrita-a-mano-0123456789")
        self.assertDetecta("bundle-config")

    # Fase 16B: la CI encontro 14 vulnerabilidades altas o criticas en los paquetes de Alpine de la imagen de nginx y no hay una etiqueta mas nueva.
    def test_el_frontend_sin_actualizar_los_paquetes_de_alpine(self):
        self.estropear(f"{WEB}/Dockerfile", "RUN apk upgrade --no-cache\n", "")
        self.assertDetecta("parches-base")

    def test_el_frontend_que_se_queda_como_root_tras_actualizar(self):
        self.estropear(f"{WEB}/Dockerfile", "USER nginx", "USER root")
        self.assertDetecta("sin-privilegios")

    def test_secreto_escrito_en_el_dockerfile(self):
        self.estropear(f"{WEB}/Dockerfile", "ENV API_UPSTREAM", "ENV JWT_KEY=abcdef123456 \\\n    API_UPSTREAM")
        self.assertDetecta("secretos")

    def test_dockerignore_deja_pasar_el_env(self):
        self.estropear(f"{WEB}/.dockerignore", ".env\n", "")
        self.assertDetecta("dockerignore")

    # --- compose ---
    def test_compose_con_imagen_latest(self):
        self.estropear("compose.yaml", "mssql/server:2022-CU27-GDR2-ubuntu-22.04", "mssql/server:latest")
        self.assertDetecta("imagen-fija")

    def test_compose_publica_la_base_de_datos(self):
        self.estropear("compose.yaml", "    volumes:\n      - sql-datos:/var/opt/mssql\n", "    ports:\n      - \"127.0.0.1:1433:1433\"\n    volumes:\n      - sql-datos:/var/opt/mssql\n")
        self.assertDetecta("puertos")

    def test_compose_publica_el_sitio_sin_limitar_a_localhost(self):
        self.estropear("compose.yaml", '"127.0.0.1:${WEB_PORT:-8080}:8080"', '"${WEB_PORT:-8080}:8080"')
        self.assertDetecta("puertos")

    def test_compose_con_clave_escrita_a_mano(self):
        self.estropear("compose.yaml", "Jwt__Key: ${JWT_KEY:?Falta JWT_KEY - ejecute scripts/crear-env.sh}", "Jwt__Key: una-clave-escrita-a-mano-0123456789")
        self.assertDetecta("secretos")

    def test_el_migrador_se_reinicia(self):
        self.estropear("compose.yaml", "    # Un solo uso: aplica las migraciones y termina. No se reinicia.\n    restart: \"no\"", "    restart: unless-stopped")
        self.assertDetecta("migrador")

    def test_la_api_no_espera_al_migrador(self):
        self.estropear("compose.yaml", "      migrador:\n        condition: service_completed_successfully\n      semilla:", "      semilla:")
        self.assertDetecta("migrador")

    def test_compose_con_socket_de_docker(self):
        self.estropear("compose.yaml", "      - almacen-api:/app/almacen\n    networks: [interna]\n    healthcheck:",
                       "      - almacen-api:/app/almacen\n      - /var/run/docker.sock:/var/run/docker.sock\n    networks: [interna]\n    healthcheck:")
        self.assertDetecta("privilegios")

    def test_compose_con_yaml_roto(self):
        self.estropear("compose.yaml", "services:\n  sql:", "services:\n sql:\n    - roto: [")
        self.assertDetecta("yaml")

    # --- .env.example y .gitignore ---
    def test_env_example_con_un_secreto(self):
        self.estropear(".env.example", "JWT_KEY=\n", "JWT_KEY=ZXhhbXBsZXNlY3JldGtleWV4YW1wbGU=\n")
        self.assertDetecta("secretos")

    def test_gitignore_deja_pasar_el_env(self):
        ruta = self.carpeta / ".gitignore"
        lineas = [linea for linea in ruta.read_text(encoding="utf-8").splitlines() if linea.strip() != ".env"]
        ruta.write_text("\n".join(lineas) + "\n", encoding="utf-8")
        self.assertDetecta("gitignore")

    # --- render.yaml ---
    def test_render_con_un_secreto_escrito(self):
        self.estropear("render.yaml", "      - key: Jwt__Key\n        sync: false", "      - key: Jwt__Key\n        value: una-clave-escrita-a-mano")
        self.assertDetecta("render-secretos")

    def test_render_vigila_la_base_en_cada_chequeo(self):
        self.estropear("render.yaml", "healthCheckPath: /salud\n", "healthCheckPath: /salud/lista\n")
        self.assertDetecta("render")

    # --- render.yaml gratuito (fase 16C-1: D1, D2, D8) ---
    def test_render_con_disco_persistente(self):
        # El plan gratuito no tiene disco: un Blueprint con disco no se puede crear sin pagar, y los archivos se perderian si se ignorara.
        self.estropear("render.yaml", "    plan: free\n", "    plan: free\n    disk:\n      name: synctime-almacen\n      mountPath: /app/almacen\n      sizeGB: 5\n")
        self.assertDetecta("render")

    def test_render_con_un_plan_de_pago(self):
        self.estropear("render.yaml", "    plan: free\n", "    plan: starter\n")
        self.assertDetecta("render")

    def test_render_sin_plan(self):
        self.estropear("render.yaml", "    plan: free\n", "")
        self.assertDetecta("render")

    def test_render_guarda_los_archivos_en_disco(self):
        self.estropear("render.yaml", "      - key: Almacen__Modo\n        value: Blob", "      - key: Almacen__Modo\n        value: Disco")
        self.assertDetecta("render")

    def test_render_sin_declarar_el_modo_del_almacen(self):
        self.estropear("render.yaml", "      - key: Almacen__Modo\n        value: Blob\n", "")
        self.assertDetecta("render")

    def test_render_envia_el_correo_por_smtp(self):
        # Render gratuito bloquea los puertos 25, 465 y 587.
        self.estropear("render.yaml", "      - key: Correo__Modo\n        value: Api", "      - key: Correo__Modo\n        value: Smtp")
        self.assertDetecta("render")

    def test_render_con_la_cadena_de_blob_escrita(self):
        self.estropear("render.yaml", "      - key: Almacen__Blob__CadenaDeConexion", "      - key: Almacen__Blob__CadenaDeConexion\n        value: DefaultEndpointsProtocol=https;AccountName=x")
        self.assertDetecta("render-secretos")

    def test_render_con_la_clave_del_proveedor_de_correo_escrita(self):
        self.estropear("render.yaml", "      - key: Correo__Api__Clave", "      - key: Correo__Api__Clave\n        value: xkeysib-no-es-real")
        self.assertDetecta("render-secretos")

    def test_render_con_la_cadena_de_blob_sin_sync_false(self):
        self.estropear("render.yaml", "      - key: Almacen__Blob__CadenaDeConexion   # cadena de conexion de la cuenta de almacenamiento de Azure (lleva la clave de la cuenta)\n        sync: false",
                       "      - key: Almacen__Blob__CadenaDeConexion\n        sync: true")
        self.assertDetecta("render-secretos")

    def test_render_con_un_secreto_de_smtp_que_ya_no_corresponde(self):
        # Quedaba de la 16A: una clave de SMTP en el Blueprint de la nube sugiere que el correo seguiria por un puerto bloqueado.
        self.estropear("render.yaml", "      - key: Correo__Api__Clave", "      - key: Correo__Smtp__Password\n        sync: false\n      - key: Correo__Api__Clave")
        self.assertDetecta("render")

    # --- Fase 16C-2b, parte A: sondeo a 60 s y clave del proxy del sitio ---
    def test_render_con_la_cola_de_reportes_cada_5_segundos(self):
        self.estropear("render.yaml", '      - key: Reportes__IntervaloSegundos\n        value: "60"', '      - key: Reportes__IntervaloSegundos\n        value: "5"')
        self.assertDetecta("render-intervalo")

    def test_render_sin_el_intervalo_de_la_cola_de_correo(self):
        self.estropear("render.yaml", '      - key: Correo__Cola__IntervaloSegundos\n        value: "60"\n', "")
        self.assertDetecta("render-intervalo")

    def test_render_sin_la_clave_del_proxy(self):
        self.estropear("render.yaml", "      - key: Proxy__Clave", "      - key: Otra__Cosa")
        self.assertDetecta("render")

    def test_render_con_la_clave_del_proxy_escrita(self):
        self.estropear("render.yaml", "      - key: Proxy__Clave", "      - key: Proxy__Clave\n        value: una-clave-escrita-a-mano")
        self.assertDetecta("render-secretos")

    # --- Fase 16C-3 (D28): la region de Render, la mas cercana a la base (Azure SQL en Central US). No se puede cambiar despues de crear ---
    def test_render_en_virginia(self):
        self.estropear("render.yaml", "    region: ohio\n", "    region: virginia\n")
        self.assertDetecta("render-region")

    def test_render_sin_region(self):
        # Sin region, Render usa la suya por omision (oregon), lejos de la base.
        self.estropear("render.yaml", "    region: ohio\n", "")
        self.assertDetecta("render-region")

    # --- Fase 16C-3 (D32): el plan gratuito de Render rechaza maxShutdownDelaySeconds y no deja crear el Blueprint ---
    def test_render_gratuito_con_espera_de_apagado(self):
        self.estropear("render.yaml", '    autoDeployTrigger: "off"\n', '    autoDeployTrigger: "off"\n    maxShutdownDelaySeconds: 60\n')
        self.assertDetecta("render-apagado")

    # --- Fase 16C-2b, parte B: Cloudflare Pages (_headers y la Function que reenvia /api) y nginx ---
    def test_vuelve_a_aparecer_vercel_json(self):
        (self.carpeta / WEB / "vercel.json").write_text("{}", encoding="utf-8")
        self.assertDetecta("vercel")

    def test_sin_el_archivo_de_cabeceras(self):
        (self.carpeta / CABECERAS).unlink()
        self.assertDetecta("cloudflare")

    def test_sin_la_funcion_que_reenvia_la_api(self):
        (self.carpeta / FUNCION).unlink()
        self.assertDetecta("cloudflare")

    def test_sin_el_404_de_assets(self):
        # Sin el, un archivo de /assets/ que ya no existe devolveria index.html con la cache de un ano.
        (self.carpeta / WEB / "public/assets/404.html").unlink()
        self.assertDetecta("cloudflare")

    def test_con_un_404_en_la_raiz_se_pierden_las_rutas_de_la_aplicacion(self):
        (self.carpeta / WEB / "public/404.html").write_text("no", encoding="utf-8")
        self.assertDetecta("cloudflare")

    def test_cabeceras_con_cross_origin_opener_policy(self):
        self.estropear(CABECERAS, "  X-Frame-Options: DENY\n", "  X-Frame-Options: DENY\n  Cross-Origin-Opener-Policy: same-origin\n")
        self.assertDetecta("coop")

    def test_cabeceras_sin_cache_larga_en_assets(self):
        self.estropear(CABECERAS, "public, max-age=31536000, immutable", "public, max-age=60")
        self.assertDetecta("cache")

    def test_cabeceras_con_cache_larga_fuera_de_assets(self):
        self.estropear(CABECERAS, "/index.html\n  Cache-Control: no-cache", "/index.html\n  Cache-Control: public, max-age=31536000, immutable")
        self.assertDetecta("cache")

    def test_cabeceras_sin_x_content_type_options(self):
        self.estropear(CABECERAS, "  X-Content-Type-Options: nosniff\n", "")
        self.assertDetecta("cabeceras-igual")

    def test_cabeceras_sin_hsts(self):
        self.estropear(CABECERAS, "  Strict-Transport-Security:", "  X-Otra:")
        self.assertDetecta("cabeceras-igual")

    def test_la_funcion_sigue_las_redirecciones(self):
        self.estropear(FUNCION, "redirect: 'manual'", "redirect: 'follow'")
        self.assertDetecta("proxy")

    def test_la_funcion_guarda_en_cache(self):
        self.estropear(FUNCION, "cache: 'no-store'", "cache: 'force-cache'")
        self.assertDetecta("proxy")

    def test_la_funcion_con_la_clave_escrita(self):
        self.estropear(FUNCION, "env.PROXY_CLAVE", "'una-clave-escrita-a-mano-de-treinta-y-dos'")
        self.assertDetecta("proxy")

    def test_la_funcion_y_la_api_usan_cabeceras_distintas(self):
        self.estropear(FUNCION, "X-SyncTime-IP-Visitante", "X-Otra-IP")
        self.assertDetecta("proxy")

    def test_nginx_sin_cache_larga_en_assets(self):
        self.estropear(f"{WEB}/nginx/default.conf.template", "max-age=31536000, immutable", "max-age=60")
        self.assertDetecta("cache")

    def test_nginx_cambia_el_csp_y_deja_de_coincidir_con_el_sitio(self):
        self.estropear(f"{WEB}/nginx/cabeceras-seguridad.conf", "object-src 'none'", "object-src 'self'")
        self.assertDetecta("csp-igual")

    def test_nginx_con_coop(self):
        self.estropear(f"{WEB}/nginx/cabeceras-seguridad.conf", 'add_header X-Frame-Options "DENY" always;',
                       'add_header X-Frame-Options "DENY" always;\nadd_header Cross-Origin-Opener-Policy "same-origin" always;')
        self.assertDetecta("coop")

    # --- Fase 16C-3 (D33): el Worker que despierta a Render (cron-job.org no lo despertaba) ---
    def test_sin_el_despertador(self):
        (self.carpeta / DESPERTADOR).unlink()
        self.assertDetecta("despertador")

    def test_despertador_con_otro_intervalo(self):
        # Cada 20 minutos Render se dormiria entre llamadas (se duerme a los 15).
        self.estropear(DESPERTADOR, 'crons = ["*/10 * * * *"]', 'crons = ["*/20 * * * *"]')
        self.assertDetecta("despertador")

    def test_despertador_con_direccion_publica(self):
        self.estropear(DESPERTADOR, "workers_dev = false", "workers_dev = true")
        self.assertDetecta("despertador")

    def test_despertador_con_variables(self):
        self.estropear(DESPERTADOR, "[triggers]", '[vars]\nCLAVE = "algo"\n\n[triggers]')
        self.assertDetecta("despertador")

    def test_despertador_llama_a_otro_servidor(self):
        self.estropear(DESPERTADOR_JS, "'https://synctime-api.onrender.com/salud'", "'https://otro.example/salud'")
        self.assertDetecta("despertador")

    def test_despertador_sin_la_pausa_de_la_madrugada(self):
        self.estropear(DESPERTADOR_JS, "[2, 3, 4]", "[]")
        self.assertDetecta("despertador")

    def test_despertador_sin_limite_de_espera(self):
        self.estropear(DESPERTADOR_JS, "signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),", "")
        self.assertDetecta("despertador")

    def test_despertador_sigue_las_redirecciones(self):
        self.estropear(DESPERTADOR_JS, "redirect: 'manual'", "redirect: 'follow'")
        self.assertDetecta("despertador")

    def test_despertador_guarda_en_cache(self):
        self.estropear(DESPERTADOR_JS, "cache: 'no-store',", "")
        self.assertDetecta("despertador")

    def test_despertador_no_avisa_si_salud_falla(self):
        # Sin el error, un /salud que no responde 200 se veria como una ejecucion buena en Cloudflare.
        self.estropear(DESPERTADOR_JS, "respuesta.status !== 200", "respuesta.status === 0")
        self.assertDetecta("despertador")

    def test_despertador_con_triggers_que_no_es_una_tabla(self):
        self.estropear(DESPERTADOR, "[triggers]", 'triggers = "cada rato"\n\n[otra]')
        self.assertDetecta("despertador")

    def test_despertador_sin_render_yaml(self):
        (self.carpeta / "render.yaml").unlink()
        self.assertDetecta("despertador")

    def test_despertador_con_render_yaml_ilegible(self):
        self.estropear("render.yaml", "services:", "services: [")
        self.assertDetecta("despertador")


if __name__ == "__main__":
    unittest.main(verbosity=2)
