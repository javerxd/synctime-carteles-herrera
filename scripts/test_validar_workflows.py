"""Fase 16B (RNFO15): pruebas del validador de workflows (scripts/validar-workflows.py).

Se escribieron ANTES del validador y de los workflows. Cada prueba copia los archivos reales a una carpeta temporal, los ESTROPEA a
proposito (el «fallo a proposito» del plan) y comprueba que el validador lo detecta y nombra la regla. La primera comprueba que los
archivos reales pasan. Uso:  python scripts/test_validar_workflows.py   (necesita PyYAML)
"""
import importlib.util
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
API = "backend/Proyecto-Carteles-herrera-synctime-main"
CI = ".github/workflows/ci.yml"
MIGRAR = ".github/workflows/migrar.yml"
RESPALDO = ".github/workflows/respaldo.yml"
COMPROBAR = "docs/base-de-datos/permisos-synctime-app-comprobar.sql"
LANZADOR = ".claude/launch.json"
ARCHIVOS = [CI, MIGRAR, RESPALDO, COMPROBAR, LANZADOR, ".github/dependabot.yml", ".gitleaks.toml", ".trivyignore", "scripts/ci-resumen.py"]
# Una prueba de integracion cualquiera, para la regla de «sin DateTime.Now».
PRUEBA_BACKEND = f"{API}/LetrerosHerreraSYNCTIMEapi.Tests/FlujoNegocioTests.cs"


def cargar_validador():
    ruta = RAIZ / "scripts" / "validar-workflows.py"
    especificacion = importlib.util.spec_from_file_location("validar_workflows", ruta)
    modulo = importlib.util.module_from_spec(especificacion)
    especificacion.loader.exec_module(modulo)
    return modulo


class ValidadorDeWorkflows(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.validador = cargar_validador()

    def setUp(self):
        self.carpeta = Path(tempfile.mkdtemp(prefix="validar-workflows-"))
        for relativo in [*ARCHIVOS, PRUEBA_BACKEND]:
            destino = self.carpeta / relativo
            destino.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(RAIZ / relativo, destino)

    def tearDown(self):
        shutil.rmtree(self.carpeta, ignore_errors=True)

    def cambiar(self, relativo, patron, reemplazo, veces=1):
        """Sustituye con una expresion regular. Falla si el patron ya no existe: asi una prueba desactualizada no pasa en falso."""
        ruta = self.carpeta / relativo
        texto = ruta.read_text(encoding="utf-8")
        nuevo, cantidad = re.subn(patron, reemplazo, texto, count=veces, flags=re.MULTILINE | re.DOTALL)
        self.assertGreater(cantidad, 0, f"la prueba esta desactualizada: {relativo} ya no contiene {patron!r}")
        ruta.write_text(nuevo, encoding="utf-8")

    def agregar(self, relativo, texto):
        ruta = self.carpeta / relativo
        ruta.write_text(ruta.read_text(encoding="utf-8") + texto, encoding="utf-8")

    def fallos(self):
        return [f for f in self.validador.validar(self.carpeta) if f.startswith("FALLO")]

    def assertDetecta(self, regla):
        fallos = self.fallos()
        self.assertTrue(any(f"[{regla}]" in f for f in fallos), f"no se detecto [{regla}]; fallos: {fallos}")

    def test_los_archivos_reales_pasan(self):
        self.assertEqual([], self.fallos())

    # --- Acciones de terceros ---
    def test_accion_fijada_por_etiqueta_en_vez_de_sha(self):
        self.cambiar(CI, r"actions/checkout@[0-9a-f]{40} # v[0-9.]+", "actions/checkout@v7")
        self.assertDetecta("accion-fijada")

    def test_accion_fijada_por_rama(self):
        self.cambiar(CI, r"actions/checkout@[0-9a-f]{40} # v[0-9.]+", "actions/checkout@main")
        self.assertDetecta("accion-fijada")

    def test_accion_con_sha_pero_sin_comentario_de_version(self):
        self.cambiar(CI, r"(actions/setup-python@[0-9a-f]{40}) # v[0-9.]+", r"\1")
        self.assertDetecta("accion-fijada")

    def test_accion_con_sha_corto(self):
        self.cambiar(CI, r"actions/checkout@([0-9a-f]{7})[0-9a-f]{33} # v[0-9.]+", r"actions/checkout@\1 # v7.0.1")
        self.assertDetecta("accion-fijada")

    # --- Permisos ---
    def test_sin_permisos_declarados(self):
        self.cambiar(CI, r"^permissions:\n  contents: read\n", "")
        self.assertDetecta("permisos")

    def test_permisos_write_all(self):
        self.cambiar(CI, r"^permissions:\n  contents: read\n", "permissions: write-all\n")
        self.assertDetecta("permisos")

    def test_un_job_de_pruebas_con_permiso_de_escritura(self):
        self.cambiar(CI, r"(  backend:\n    name:[^\n]*\n)", r"\1    permissions:\n      contents: read\n      packages: write\n")
        self.assertDetecta("permisos")

    def test_el_trabajo_de_migracion_pide_mas_que_id_token(self):
        self.cambiar(MIGRAR, r"(permissions:\n      id-token: write)", r"\1\n      deployments: write")
        self.assertDetecta("permisos")

    # --- Disparadores ---
    def test_pull_request_target(self):
        self.cambiar(CI, r"^on:\n", "on:\n  pull_request_target:\n")
        self.assertDetecta("disparadores")

    def test_la_migracion_se_dispara_sola(self):
        self.cambiar(MIGRAR, r"^on:\n", "on:\n  push:\n")
        self.assertDetecta("disparadores")

    def test_el_respaldo_no_esta_programado(self):
        self.cambiar(RESPALDO, r"  schedule:\n    - cron: [^\n]*\n", "")
        self.assertDetecta("disparadores")

    def test_la_ci_se_programa_sola(self):
        self.cambiar(CI, r"^on:\n", "on:\n  schedule:\n    - cron: '0 3 * * *'\n")
        self.assertDetecta("disparadores")

    # --- La publicacion solo ocurre si todo pasa ---
    def test_publicar_no_espera_al_compose(self):
        self.cambiar(CI, r"(  publicar:\n.*?    needs: \[)([^\]]*?), compose\]", r"\1\2]")
        self.assertDetecta("publicar")

    def test_publicar_no_espera_a_los_secretos(self):
        self.cambiar(CI, r"(  publicar:\n.*?    needs: \[[^\]]*?)secretos, ", r"\1")
        self.assertDetecta("publicar")

    def test_publicar_se_ejecuta_aunque_algo_falle(self):
        self.cambiar(CI, r"(  publicar:\n.*?    if: )>-\n", r"\1always() && >-\n")
        self.assertDetecta("publicar")

    # Fase 17 (revision de seguridad, L4): la ejecucion manual solo publica desde main, no desde cualquier rama.
    def test_publicar_a_mano_desde_cualquier_rama(self):
        self.cambiar(CI, r"github\.event_name == 'workflow_dispatch' && github\.ref == 'refs/heads/main' && ", "github.event_name == 'workflow_dispatch' && ")
        self.assertDetecta("publicar")

    def test_otro_job_publica_imagenes(self):
        self.cambiar(CI, r"(  frontend:\n.*?    steps:\n)", r"\1      - run: docker push ghcr.io/x/y:z\n")
        self.assertDetecta("publicar")

    def test_la_publicacion_usa_latest(self):
        self.cambiar(CI, r'etiquetas=\("sha-\$\{corto\}"\)', 'etiquetas=("sha-${corto}" "latest")')
        self.assertDetecta("sin-latest")

    # --- Secretos y registros ---
    def test_secreto_escrito_en_el_entorno_de_un_job(self):
        self.cambiar(CI, r"(  backend:\n    name:[^\n]*\n)", r"\1    env:\n      MSSQL_SA_PASSWORD: hunter2hunter2\n")
        self.assertDetecta("secretos")

    def test_token_de_github_escrito_en_un_archivo(self):
        # Se arma en la prueba para que este archivo no contenga un secreto completo.
        self.agregar(CI, "\n# ghp_" + "a1B2c3D4e5F6" * 3 + "\n")
        self.assertDetecta("secretos")

    def test_clave_privada_escrita_en_un_archivo(self):
        self.agregar(RESPALDO, "\n# -----BEGIN " + "RSA PRIVATE KEY-----\n")
        self.assertDetecta("secretos")

    def test_la_clave_aleatoria_se_escribe_sin_enmascarar(self):
        self.cambiar(CI, r'\n[^\n]*::add-mask::[^\n]*', "")
        self.assertDetecta("mascara")

    def test_una_expresion_dentro_de_run_permite_inyeccion(self):
        self.cambiar(CI, r"(  estatica:\n.*?    steps:\n)", r"\1      - run: echo ${{ github.event.head_commit.message }}\n")
        self.assertDetecta("inyeccion")

    def test_una_entrada_manual_dentro_de_run(self):
        self.cambiar(MIGRAR, r"(  migrar:\n.*?    steps:\n)", r"\1      - run: echo ${{ inputs.sha }}\n")
        self.assertDetecta("inyeccion")

    def test_checkout_guarda_credenciales(self):
        self.cambiar(CI, r"persist-credentials: false", "persist-credentials: true")
        self.assertDetecta("checkout")

    def test_checkout_sin_decidir_credenciales(self):
        self.cambiar(CI, r"(actions/checkout@[0-9a-f]{40} # v[0-9.]+)\n        with:\n          persist-credentials: false\n", r"\1\n")
        self.assertDetecta("checkout")

    # --- Robustez ---
    def test_un_job_sin_limite_de_tiempo(self):
        self.cambiar(CI, r"(  estatica:\n.*?)    timeout-minutes: \d+\n", r"\1")
        self.assertDetecta("timeout")

    def test_ejecutor_flotante(self):
        self.cambiar(CI, r"runs-on: ubuntu-24.04", "runs-on: ubuntu-latest")
        self.assertDetecta("ejecutor")

    def test_descarga_de_un_binario_sin_verificar_la_suma(self):
        self.cambiar(CI, r"[^\n]*sha256sum --check[^\n]*\n", "", veces=1)
        self.assertDetecta("suma-verificada")

    # --- Contenido que la CI no puede perder ---
    def test_sin_autoprueba_del_escaner_de_secretos(self):
        self.cambiar(CI, r"Autoprueba del escáner de secretos", "Otra cosa")
        self.assertDetecta("ci-contenido")

    def test_las_pruebas_de_integracion_sin_la_clave_de_sql(self):
        self.cambiar(CI, r"TEST_SQL_PASSWORD=", "OTRA_VARIABLE=")
        self.assertDetecta("ci-contenido")

    def test_la_ci_no_verifica_compose(self):
        self.cambiar(CI, r"verificar-compose\.sh", "otra-cosa.sh")
        self.assertDetecta("ci-contenido")

    def test_la_ci_no_comprueba_que_la_api_sin_tzdata_se_niega_a_arrancar(self):
        self.cambiar(CI, r"scripts/fallos-a-proposito\.sh", "scripts/otra-cosa.sh")
        self.assertDetecta("ci-contenido")

    def test_publicar_no_espera_al_fallo_a_proposito_de_tzdata(self):
        self.cambiar(CI, r"(  publicar:\n.*?    needs: \[[^\]]*?)fallo-tzdata, ", r"\1")
        self.assertDetecta("publicar")

    def test_la_ci_no_corre_el_presupuesto_de_peso(self):
        self.cambiar(CI, r"scripts/presupuesto\.mjs", "scripts/otra.mjs")
        self.assertDetecta("ci-contenido")

    def test_la_ci_no_analiza_vulnerabilidades(self):
        self.cambiar(CI, r"trivy image", "echo image")
        self.assertDetecta("ci-contenido")

    def test_sql_server_distinto_al_de_compose(self):
        self.cambiar(CI, r"mssql/server:2022-CU27-GDR2-ubuntu-22\.04", "mssql/server:2019-latest")
        self.assertDetecta("ci-contenido")

    # --- Fase 16C-1: Azurite para el almacen en Blob ---
    def test_la_ci_no_levanta_azurite(self):
        self.cambiar(CI, r"azure-storage/azurite:3\.38\.0", "azure-storage/otra-cosa:1")
        self.assertDetecta("ci-contenido")

    def test_azurite_sin_version_fija(self):
        self.cambiar(CI, r"azure-storage/azurite:3\.38\.0", "azure-storage/azurite:latest")
        self.assertDetecta("sin-latest")

    def test_la_ci_omite_las_pruebas_de_blob(self):
        self.cambiar(CI, r'  DOTNET_NOLOGO: "1"\n', '  DOTNET_NOLOGO: "1"\n  SYNCTIME_OMITIR_BLOB: "1"\n')
        self.assertDetecta("ci-blob")

    # --- Migracion manual con aprobacion ---
    def test_la_migracion_sin_entorno_protegido(self):
        self.cambiar(MIGRAR, r"    environment: [^\n]*\n", "")
        self.assertDetecta("migrar")

    def test_la_migracion_sin_confirmacion_escrita(self):
        self.cambiar(MIGRAR, r"      confirmar:\n", "      confirmacion:\n")
        self.assertDetecta("migrar")

    def test_la_migracion_sin_respaldo_previo(self):
        self.cambiar(MIGRAR, r"Respaldo previo", "Otra cosa")
        self.assertDetecta("migrar")

    def test_la_migracion_no_cierra_el_cortafuegos_si_falla(self):
        self.cambiar(MIGRAR, r"(Cerrar el cortafuegos[^\n]*\n\s+if: )always\(\)", r"\1success()")
        self.assertDetecta("migrar")

    def test_la_migracion_sin_comprobacion_posterior(self):
        self.cambiar(MIGRAR, r"Comprobación posterior", "Otra cosa")
        self.assertDetecta("migrar")

    # --- Revision de seguridad de ECC (16B) ---
    def test_la_migracion_puede_lanzarse_desde_cualquier_rama(self):
        self.cambiar(MIGRAR, r"    if: github\.ref == 'refs/heads/main'\n", "")
        self.assertDetecta("rama-main")

    def test_el_respaldo_puede_correr_desde_cualquier_rama(self):
        self.cambiar(RESPALDO, r"    if: github\.ref == 'refs/heads/main'\n", "")
        self.assertDetecta("rama-main")

    def test_el_cortafuegos_que_no_se_borra_solo_avisa(self):
        self.cambiar(MIGRAR, r'\|\| \{ echo "::error::[^\n]*exit 1; \}', '|| echo "::warning::no se borro"')
        self.assertDetecta("cortafuegos")

    def test_el_respaldo_deja_el_cortafuegos_abierto_sin_avisar(self):
        self.cambiar(RESPALDO, r'\|\| \{ echo "::error::[^\n]*exit 1; \}', '|| echo "::warning::no se borro"')
        self.assertDetecta("cortafuegos")

    # --- 16C-2: visto en la ejecucion real, «az» no acepta --yes al borrar la regla y el cortafuegos quedaria abierto ---
    def test_la_migracion_borra_la_regla_con_un_argumento_que_az_rechaza(self):
        self.cambiar(MIGRAR, r"(firewall-rule delete [^\n]*?)(?: --yes)?( \\\n)", r"\1 --yes\2")
        self.assertDetecta("cortafuegos")

    def test_el_respaldo_borra_la_regla_con_un_argumento_que_az_rechaza(self):
        self.cambiar(RESPALDO, r"(firewall-rule delete [^\n]*?)(?: --yes)?( \\\n)", r"\1 --yes\2")
        self.assertDetecta("cortafuegos")

    def test_el_respaldo_lee_a_az_con_sustitucion_de_proceso_y_su_fallo_se_pierde(self):
        self.cambiar(RESPALDO, r"(\n(\s+)limite=)", r"\n\2mapfile -t otros < <(az storage blob list --output tsv)\1")
        self.assertDetecta("fallo-silencioso")

    def test_la_autoprueba_acepta_cualquier_error_como_deteccion(self):
        self.cambiar(CI, r"--exit-code 42", "--exit-code 1")
        self.assertDetecta("autoprueba-exacta")

    def test_un_secreto_en_el_entorno_de_todo_el_job_de_migracion(self):
        self.cambiar(MIGRAR, r"(    env:\n      API_DIR:[^\n]*\n)", r"\1      SQL_PASSWORD: ${{ secrets.AZURE_SQL_MIGRACION_PASSWORD }}\n")
        self.assertDetecta("secretos-por-paso")

    def test_un_secreto_en_el_entorno_de_todo_el_job_de_respaldo(self):
        self.cambiar(RESPALDO, r"(    env:\n      GRUPO:[^\n]*\n)", r"\1      SQL_PASSWORD: ${{ secrets.AZURE_SQL_RESPALDO_PASSWORD }}\n")
        self.assertDetecta("secretos-por-paso")

    # --- 16C-2b (#2): el migrador se construye aqui, con el codigo de esta ejecucion; no se baja de un registro que otra rama puede reescribir ---
    def test_la_migracion_no_construye_su_propio_migrador(self):
        self.cambiar(MIGRAR, r"--target migrador", "--target api")
        self.assertDetecta("migrar")

    def test_la_migracion_baja_una_imagen_de_un_registro(self):
        self.cambiar(MIGRAR, r"(  migrar:\n.*?    steps:\n)", r"\1      - run: docker pull ghcr.io/x/synctime-migrador:sha-1\n")
        self.assertDetecta("migrar")

    def test_la_migracion_ejecuta_otra_imagen_que_la_construida(self):
        self.cambiar(MIGRAR, r"(--env Sitio__UrlPublica) synctime-migrador:local", r"\1 otra-imagen:1")
        self.assertDetecta("migrar")

    def test_la_migracion_pide_leer_paquetes(self):
        self.cambiar(MIGRAR, r"(      id-token: write\n)", r"\1      packages: read\n")
        self.assertDetecta("migrar")

    def test_la_migracion_construye_el_migrador_despues_de_iniciar_sesion_en_azure(self):
        self.cambiar(MIGRAR, r"(      - name: Construir el migrador)", r"      - uses: azure/login@a641126d1b8aa4d1fa005f4f92df94a3a4c4c906 # v3.1.0\n\1")
        self.assertDetecta("migrar")

    def test_la_migracion_construye_el_codigo_de_otra_referencia(self):
        self.cambiar(MIGRAR, r"(          persist-credentials: false\n)", r"\1          ref: otra-rama\n")
        self.assertDetecta("migrar")

    # Al dejar de usar la imagen publicada se perdia, sin querer, la exigencia de que la CI estuviera en verde para ese commit.
    def test_la_migracion_no_exige_la_ci_en_verde(self):
        self.cambiar(MIGRAR, r"actions/workflows/ci\.yml/runs", "actions/runs")
        self.assertDetecta("migrar")

    # 16C-2b: una migracion que vuelva a crear la bitacora borraria los DENY de synctime_app sin que nadie lo note.
    def test_la_migracion_no_comprueba_los_permisos_de_la_aplicacion(self):
        self.cambiar(MIGRAR, r"Comprobar los permisos de la aplicación", "Otra cosa")
        self.assertDetecta("migrar")

    def test_la_comprobacion_de_permisos_no_detiene_el_trabajo(self):
        self.cambiar(MIGRAR, r"(no tiene los permisos recortados[^\n]*\n\s+)exit 1", r"\1true")
        self.assertDetecta("migrar")

    def test_la_comprobacion_de_permisos_ignora_un_error_de_sql(self):
        self.cambiar(MIGRAR, r"-b -h -1", "-h -1")
        self.assertDetecta("migrar")

    def test_falta_el_guion_que_comprueba_los_permisos(self):
        (self.carpeta / COMPROBAR).unlink()
        self.assertDetecta("migrar")

    def test_la_migracion_acepta_una_ci_que_no_paso(self):
        self.cambiar(MIGRAR, r"&status=success", "")
        self.assertDetecta("migrar")

    def test_la_publicacion_puede_cancelarse_a_la_mitad(self):
        self.cambiar(CI, r"(  publicar:\n.*?)    concurrency:\n      group: publicar-ghcr\n      cancel-in-progress: false\n", r"\1")
        self.assertDetecta("publicar")

    # --- Respaldo diario de 30 dias ---
    def test_respaldo_con_retencion_distinta_de_30_dias(self):
        self.cambiar(RESPALDO, r'RETENCION_DIAS: "30"', 'RETENCION_DIAS: "7"')
        self.assertDetecta("respaldo")

    def test_respaldo_sin_contenedor_privado(self):
        self.cambiar(RESPALDO, r"respaldos", "publico", veces=0)
        self.assertDetecta("respaldo")

    def test_respaldo_sin_limpiar_el_cortafuegos(self):
        self.cambiar(RESPALDO, r"(Cerrar el cortafuegos[^\n]*\n\s+if: )always\(\)", r"\1success()")
        self.assertDetecta("respaldo")

    # --- 16C-2b (opcion A): alarma si pasan 36 horas sin respaldo. El aviso sale solo despues de guardar la copia ---
    def test_el_respaldo_no_avisa_que_se_guardo(self):
        self.cambiar(RESPALDO, r"Avisar que el respaldo se guardó", "Otra cosa")
        self.assertDetecta("respaldo")

    def test_el_respaldo_avisa_aunque_haya_fallado(self):
        self.cambiar(RESPALDO, r"(      - name: Avisar que el respaldo se guardó[^\n]*?\n)", r"\1        if: always()\n")
        self.assertDetecta("respaldo")

    def test_el_respaldo_avisa_antes_de_guardar_la_copia(self):
        self.cambiar(RESPALDO, r"(      - name: Subir el respaldo)", r"      - name: Avisar que el respaldo se guardó\n        run: echo\n\1")
        self.assertDetecta("respaldo")

    def test_la_direccion_de_la_alarma_escrita_en_el_workflow(self):
        self.cambiar(RESPALDO, r"\$\{\{ secrets\.HEALTHCHECKS_URL \}\}", "https://hc-ping.com/ejemplo")
        self.assertDetecta("respaldo")

    def test_la_direccion_de_la_alarma_en_el_entorno_de_todo_el_job(self):
        self.cambiar(RESPALDO, r"(    env:\n      GRUPO:[^\n]*\n)", r"\1      HEALTHCHECKS_URL: ${{ secrets.HEALTHCHECKS_URL }}\n")
        self.assertDetecta("secretos-por-paso")

    # Revision de seguridad: formas de desactivar la alarma o la comprobacion que pasaban sin que el validador lo notara.
    def test_la_exportacion_que_falla_no_detiene_el_respaldo(self):
        self.cambiar(RESPALDO, r"(      - name: Exportar la base[^\n]*?\n)", r"\1        continue-on-error: true\n")
        self.assertDetecta("respaldo")

    def test_la_subida_que_falla_no_detiene_el_respaldo(self):
        self.cambiar(RESPALDO, r"(      - name: Subir el respaldo[^\n]*?\n)", r"\1        continue-on-error: true\n")
        self.assertDetecta("respaldo")

    def test_la_alarma_visita_una_direccion_escrita(self):
        self.cambiar(RESPALDO, r'"\$HEALTHCHECKS_URL"\)', '"https://hc-ping.com/ejemplo")')
        self.assertDetecta("respaldo")

    def test_la_alarma_da_por_buena_cualquier_respuesta(self):
        # healthchecks.io responde 200 tambien a una direccion que no existe: solo «OK» confirma el aviso.
        self.cambiar(RESPALDO, r'!= "OK"', '!= ""')
        self.assertDetecta("respaldo")

    def test_la_comprobacion_de_permisos_desactivada(self):
        self.cambiar(MIGRAR, r"if: \$\{\{ !cancelled\(\) && steps\.aplicar\.outcome != 'skipped' \}\}", "if: false")
        self.assertDetecta("migrar")

    def test_la_comprobacion_de_permisos_se_salta_si_la_migracion_falla_a_medias(self):
        self.cambiar(MIGRAR, r"        if: \$\{\{ !cancelled\(\) && steps\.aplicar\.outcome != 'skipped' \}\}\n", "")
        self.assertDetecta("migrar")

    # --- El respaldo tiene que traer datos (decidido el 1-12-2026) ---
    def test_el_respaldo_deja_de_exigir_datos_de_productos(self):
        self.cambiar(RESPALDO, r'(TABLAS_CON_DATOS: "[^"\n]*?) productos\b', r"\1")
        self.assertDetecta("respaldo")

    def test_el_respaldo_deja_de_exigir_empleados(self):
        # 16C-3 (3-12-2026): ya existe el primer administrador; una copia sin empleados no permitiria ingresar al restaurarla.
        self.cambiar(RESPALDO, r'(TABLAS_CON_DATOS: "[^"\n]*?) empleados\b', r"\1")
        self.assertDetecta("respaldo")

    def test_la_verificacion_que_falla_se_ignora(self):
        self.cambiar(RESPALDO, r"<<'PY'\n", "<<'PY' || true\n")
        self.assertDetecta("respaldo")

    def test_la_verificacion_no_recibe_las_tablas(self):
        self.cambiar(RESPALDO, r' \$TABLAS_CON_DATOS <<', " <<")
        self.assertDetecta("respaldo")

    def test_la_verificacion_del_respaldo_desactivada(self):
        self.cambiar(RESPALDO, r"(      - name: Verificar el respaldo[^\n]*?\n)", r"\1        if: false\n")
        self.assertDetecta("respaldo")

    def test_el_respaldo_se_sube_antes_de_verificarlo(self):
        self.cambiar(RESPALDO, r"(      - name: Verificar el respaldo)", r"      - name: Subir el respaldo antes\n        run: echo\n\1")
        self.assertDetecta("respaldo")

    # --- Escaneres ---
    def test_trivyignore_sin_fecha_de_vencimiento(self):
        self.agregar(".trivyignore", "\nCVE-2099-0001\n")
        self.assertDetecta("trivyignore")

    def test_gitleaks_sin_las_reglas_por_omision(self):
        self.cambiar(".gitleaks.toml", r"useDefault = true", "useDefault = false")
        self.assertDetecta("gitleaks")

    # --- Pruebas del backend ---
    def test_prueba_del_backend_con_datetime_now(self):
        self.agregar(PRUEBA_BACKEND, "\n// var ahora = DateTime.Now;\nclass Mala { object o = DateTime.Now; }\n")
        self.assertDetecta("hora-de-pruebas")

    # --- Lanzador local (fase 17, bloque B): la API de demostracion no puede terminar en la base real ---
    def test_el_lanzador_local_no_fija_la_base_de_demostracion(self):
        self.cambiar(LANZADOR, r'\s*"--ConnectionStrings:DefaultConnection=[^"]*",', "")
        self.assertDetecta("lanzador-local")

    def test_el_lanzador_local_apunta_a_la_base_real(self):
        self.cambiar(LANZADOR, r"LetreriaLosHerreraDB_Demo", "LetreriaLosHerreraDB")
        self.assertDetecta("lanzador-local")

    def test_el_lanzador_local_repite_la_conexion_y_gana_la_real(self):
        # En .NET gana el ULTIMO valor de la linea de comandos.
        self.cambiar(LANZADOR, r'("--ConnectionStrings:DefaultConnection=[^"]*",)', r'\1 "--ConnectionStrings:DefaultConnection=Server=x;Database=LetreriaLosHerreraDB;",')
        self.assertDetecta("lanzador-local")

    def test_el_lanzador_local_pasa_la_conexion_antes_del_separador(self):
        # Antes de «--» el argumento es de dotnet run y no llega a la API.
        self.cambiar(LANZADOR, r'"https",\s*"--",\s*("--ConnectionStrings:DefaultConnection=[^"]*",)', r'"https", \1 "--",')
        self.assertDetecta("lanzador-local")

    def test_el_lanzador_local_sin_correo_en_bandeja(self):
        self.cambiar(LANZADOR, r',\s*"--Correo:Modo=Bandeja"(\s*\])', r"\1")
        self.assertDetecta("lanzador-local")

    def test_el_lanzador_local_sin_configuracion_de_la_api(self):
        self.cambiar(LANZADOR, r"LetrerosHerreraSYNCTIMEapi\"", 'OtraCosa"', veces=0)
        self.assertDetecta("lanzador-local")

    def test_el_lanzador_local_falta(self):
        # Fase 17 (bloque H): si se borra o se renombra el archivo, la regla no puede pasar en silencio.
        (self.carpeta / LANZADOR).unlink()
        self.assertDetecta("lanzador-local")


class VerificacionDelRespaldo(unittest.TestCase):
    """Ejecuta el guion REAL del paso «Verificar el respaldo» contra copias inventadas con la forma de un .bacpac de sqlpackage:
    los datos de cada tabla con filas van en «Data/dbo.<tabla>/TableData-*.BCP» y una tabla vacia no aparece (visto en una copia real)."""

    @classmethod
    def setUpClass(cls):
        workflow = cargar_validador().cargar_workflow((RAIZ / RESPALDO).read_text(encoding="utf-8"))
        paso = next(p for p in workflow["jobs"]["respaldar"]["steps"] if "Verificar el respaldo" in p.get("name", ""))
        guion = re.search(r"<<'PY'\n(.*?)\nPY\b", paso["run"], flags=re.DOTALL)
        cls.guion = guion.group(1) if guion else None
        cls.tablas = str(workflow.get("env", {}).get("TABLAS_CON_DATOS", "")).split()

    def setUp(self):
        self.assertIsNotNone(self.guion, "el paso de verificacion ya no trae su guion de Python entre <<'PY' y PY")
        self.carpeta = Path(tempfile.mkdtemp(prefix="verificar-respaldo-"))

    def tearDown(self):
        shutil.rmtree(self.carpeta, ignore_errors=True)

    def verificar(self, con_datos, tablas=None, modelo=True, contenido=b"fila"):
        copia = self.carpeta / "respaldo.bacpac"
        with zipfile.ZipFile(copia, "w") as archivo:
            if modelo:
                archivo.writestr("model.xml", "<modelo/>")
            for tabla in con_datos:
                archivo.writestr(f"Data/dbo.{tabla}/TableData-000-00000.BCP", contenido)
        return subprocess.run(
            [sys.executable, "-X", "utf8", "-", str(copia), *(self.tablas if tablas is None else tablas)],
            input=self.guion, capture_output=True, text=True, encoding="utf-8")

    def test_se_exigen_las_tablas_que_siembran_las_migraciones(self):
        self.assertLessEqual({"__EFMigrationsHistory", "categorias", "productos"}, set(self.tablas))

    def test_una_copia_con_datos_pasa(self):
        resultado = self.verificar([*self.tablas, "materiales"])
        self.assertEqual(0, resultado.returncode, resultado.stdout + resultado.stderr)

    def test_sin_datos_de_productos_falla_y_lo_nombra(self):
        resultado = self.verificar([t for t in self.tablas if t != "productos"])
        self.assertEqual(1, resultado.returncode, resultado.stdout + resultado.stderr)
        self.assertIn("::error::", resultado.stdout)
        self.assertIn("productos", resultado.stdout)

    def test_una_base_sin_filas_falla(self):
        self.assertEqual(1, self.verificar([]).returncode)

    def test_una_tabla_de_nombre_parecido_no_cuenta(self):
        otras = [t for t in self.tablas if t != "productos"]
        self.assertEqual(1, self.verificar([*otras, "productos_antiguos"]).returncode)

    def test_un_archivo_de_datos_vacio_no_cuenta(self):
        self.assertEqual(1, self.verificar(self.tablas, contenido=b"").returncode)

    def test_sin_el_modelo_falla(self):
        self.assertEqual(1, self.verificar(self.tablas, modelo=False).returncode)

    def test_sin_tablas_que_exigir_falla(self):
        self.assertEqual(1, self.verificar(["productos"], tablas=[]).returncode)


if __name__ == "__main__":
    unittest.main(verbosity=1)
