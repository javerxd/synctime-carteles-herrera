#!/usr/bin/env python3
"""Fase 16B (RNFO15): validacion ESTATICA del pipeline (GitHub Actions) y de lo que lo rodea.

Los workflows no se pueden ejecutar en el equipo de desarrollo, asi que esto comprueba lo que si se puede comprobar: que las acciones de
terceros esten fijadas por SHA, que los permisos sean los minimos, que ningun secreto este escrito, que la publicacion de imagenes dependa
de que TODO lo demas haya pasado, que la migracion y el respaldo tengan sus protecciones y que las pruebas del backend no dependan de la
hora del equipo. La verificacion REAL es la ejecucion en GitHub (y en un Codespace para compose).

Uso:  python scripts/validar-workflows.py [raiz]        (necesita PyYAML: pip install pyyaml)
Sale con codigo 1 si hay algun FALLO. Las pruebas de este validador son scripts/test_validar_workflows.py.
"""
import json
import re
import sys
from pathlib import Path

import yaml

API = "backend/Proyecto-Carteles-herrera-synctime-main"
CARPETA_WORKFLOWS = ".github/workflows"
SQL_IMAGEN = "mcr.microsoft.com/mssql/server:2022-CU27-GDR2-ubuntu-22.04"
NOMBRE_SECRETO = re.compile(r"(PASSWORD|SECRET|TOKEN|CLAVE|_KEY$|__KEY$|APIKEY|CONNECTIONSTRING)", re.IGNORECASE)

# Disparadores permitidos por workflow: la migracion JAMAS corre sola y la CI no se programa.
DISPARADORES = {
    "ci.yml": {"push", "workflow_dispatch"},
    "migrar.yml": {"workflow_dispatch"},
    "respaldo.yml": {"schedule", "workflow_dispatch"},
}
# (workflow, job) -> permisos de ESCRITURA que ese job puede pedir. Todo lo demas es de solo lectura.
ESCRITURA_PERMITIDA = {
    ("ci.yml", "publicar"): {"packages"},
    ("migrar.yml", "migrar"): {"id-token"},
    ("respaldo.yml", "respaldar"): {"id-token"},
}
SECRETOS_EVIDENTES = [
    (re.compile(r"ghp_[0-9A-Za-z]{36}"), "un token de GitHub"),
    (re.compile(r"github_pat_[0-9A-Za-z_]{22,}"), "un token de GitHub"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "una clave privada"),
    (re.compile(r"AKIA[0-9A-Z]{16}"), "una clave de acceso de AWS"),
    (re.compile(r"xox[baprs]-[0-9A-Za-z-]{10,}"), "un token de Slack"),
    (re.compile(r"AccountKey=[A-Za-z0-9+/=]{20,}"), "la llave de una cuenta de almacenamiento de Azure"),
    (re.compile(r"[?&]sig=[A-Za-z0-9%+/=]{20,}"), "una firma de acceso compartido (SAS) de Azure"),
    (re.compile(r"(?i)password\s*=\s*(?!\$|\{|<|\"?\s*;|[\s;]|$)[^;\s'\"$]{6,}"), "una contrasena escrita en una cadena de conexion"),
    (re.compile(r"GOCSPX-[A-Za-z0-9_-]{10,}"), "un secreto de cliente de Google"),
    (re.compile(r"\b[0-9]{6,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com\b"), "un ID de cliente de Google"),
]


def leer(raiz, relativo):
    ruta = raiz / relativo
    return ruta.read_text(encoding="utf-8") if ruta.exists() else None


def cargar_workflow(texto):
    datos = yaml.safe_load(texto)
    # PyYAML (YAML 1.1) lee la clave «on» como True.
    if isinstance(datos, dict) and True in datos and "on" not in datos:
        datos["on"] = datos.pop(True)
    return datos


def disparadores_de(workflow):
    on = workflow.get("on")
    if isinstance(on, str):
        return {on}
    if isinstance(on, list):
        return set(on)
    return set(on or {})


def pasos_de(trabajo):
    return [p for p in (trabajo.get("steps") or []) if isinstance(p, dict)]


def nombres_de_pasos(trabajo):
    return [str(p.get("name", "")) for p in pasos_de(trabajo)]


def lineas_de_codigo(texto):
    """Lineas que no son comentarios completos (para no marcar una palabra que solo aparece explicada en un comentario)."""
    return [l for l in texto.splitlines() if not l.lstrip().startswith("#")]


# --------------------------------------------------------------------------------------------------------------------
def revisar_texto_comun(nombre, texto, resultados):
    for patron, descripcion in SECRETOS_EVIDENTES:
        if patron.search(texto):
            resultados.append(f"FALLO [secretos] {nombre} contiene {descripcion}")
    if re.search(r"curl[^\n|]*\|\s*(ba)?sh|wget[^\n|]*\|\s*(ba)?sh", texto):
        resultados.append(f"FALLO [descarga-ejecutada] {nombre} descarga y ejecuta codigo sin verificar")
    for linea in lineas_de_codigo(texto):
        m = re.match(r"^\s*-?\s*uses:\s*(\S+)(.*)$", linea)
        if not m:
            continue
        referencia, resto = m.group(1), m.group(2)
        if referencia.startswith("./") or referencia.startswith("docker://"):
            continue
        if not re.fullmatch(r"[\w.-]+/[\w./-]+@[0-9a-f]{40}", referencia):
            resultados.append(f"FALLO [accion-fijada] {nombre}: «{referencia}» no esta fijada por SHA completo de 40 caracteres")
        elif not re.match(r"\s+#\s*v?\d", resto):
            resultados.append(f"FALLO [accion-fijada] {nombre}: «{referencia}» no lleva el comentario con su version (# vX.Y.Z)")


def revisar_workflow(nombre, texto, workflow, resultados):
    """Reglas que valen para TODOS los workflows."""
    archivo = nombre.rsplit("/", 1)[-1]
    # Disparadores
    activos = disparadores_de(workflow)
    permitidos = DISPARADORES.get(archivo)
    if "pull_request_target" in activos or "workflow_run" in activos:
        resultados.append(f"FALLO [disparadores] {nombre}: pull_request_target y workflow_run ejecutan codigo ajeno con secretos")
    if permitidos is not None and activos - permitidos:
        resultados.append(f"FALLO [disparadores] {nombre}: dispara con {sorted(activos - permitidos)}; solo se permite {sorted(permitidos)}")
    # Permisos
    permisos = workflow.get("permissions")
    if not isinstance(permisos, dict) or permisos.get("contents") != "read" or any(v != "read" for v in permisos.values()):
        resultados.append(f"FALLO [permisos] {nombre}: debe declarar «permissions: contents: read» (y nada de escritura) a nivel de workflow")
    for id_trabajo, trabajo in (workflow.get("jobs") or {}).items():
        permisos_trabajo = trabajo.get("permissions")
        if isinstance(permisos_trabajo, str):
            resultados.append(f"FALLO [permisos] {nombre}: el job «{id_trabajo}» usa «permissions: {permisos_trabajo}»; declare cada permiso")
        elif isinstance(permisos_trabajo, dict):
            permitidas = ESCRITURA_PERMITIDA.get((archivo, id_trabajo), set())
            for permiso, valor in permisos_trabajo.items():
                if valor == "write" and permiso not in permitidas:
                    resultados.append(f"FALLO [permisos] {nombre}: el job «{id_trabajo}» pide «{permiso}: write», que no le corresponde")
        # Robustez
        minutos = trabajo.get("timeout-minutes")
        if not isinstance(minutos, int) or not 0 < minutos <= 120:
            resultados.append(f"FALLO [timeout] {nombre}: el job «{id_trabajo}» necesita timeout-minutes (1 a 120)")
        if trabajo.get("runs-on") != "ubuntu-24.04":
            resultados.append(f"FALLO [ejecutor] {nombre}: el job «{id_trabajo}» debe usar «runs-on: ubuntu-24.04» (no «latest»)")
        for paso in pasos_de(trabajo):
            descripcion = paso.get("name") or paso.get("uses") or "(sin nombre)"
            ejecuta = paso.get("run")
            if isinstance(ejecuta, str):
                if "${{" in ejecuta:
                    resultados.append(f"FALLO [inyeccion] {nombre}: el paso «{descripcion}» usa «${{{{ }}}}» dentro de run; pase el valor por env")
                if re.search(r"openssl rand|\$RANDOM", ejecuta) and re.search(r"GITHUB_(ENV|OUTPUT)", ejecuta) and "::add-mask::" not in ejecuta:
                    resultados.append(f"FALLO [mascara] {nombre}: el paso «{descripcion}» guarda un valor generado sin «::add-mask::» antes")
                if ("releases/download" in ejecuta or re.search(r"curl[^\n]*(--output|-o |-O )", ejecuta)) and "sha256sum --check" not in ejecuta:
                    resultados.append(f"FALLO [suma-verificada] {nombre}: el paso «{descripcion}» descarga un binario sin «sha256sum --check»")
                if re.search(r"--account-key|account-key|--connection-string|--sas-token", ejecuta):
                    resultados.append(f"FALLO [secretos] {nombre}: el paso «{descripcion}» usa llaves de cuenta; use «--auth-mode login»")
            if str(paso.get("uses", "")).startswith("actions/checkout@"):
                if (paso.get("with") or {}).get("persist-credentials") is not False:
                    resultados.append(f"FALLO [checkout] {nombre}: el checkout de «{id_trabajo}» debe declarar persist-credentials: false")
            for origen, entorno in (("paso", paso.get("env")),):
                _revisar_entorno(nombre, entorno, f"{origen} «{descripcion}»", resultados)
        _revisar_entorno(nombre, trabajo.get("env"), f"job «{id_trabajo}»", resultados)
    _revisar_entorno(nombre, workflow.get("env"), "el workflow", resultados)


def _revisar_entorno(nombre, entorno, donde, resultados):
    for variable, valor in (entorno or {}).items():
        if NOMBRE_SECRETO.search(str(variable)) and str(valor) != "" and "${{" not in str(valor):
            resultados.append(f"FALLO [secretos] {nombre}: {variable} en {donde} tiene un valor escrito; debe venir de secrets o generarse")


# --------------------------------------------------------------------------------------------------------------------
def revisar_ci(nombre, texto, workflow, raiz, resultados):
    trabajos = workflow.get("jobs") or {}
    # --- publicar: solo si TODO pasa ---
    publicar = trabajos.get("publicar")
    if publicar is None:
        resultados.append(f"FALLO [publicar] {nombre}: falta el job «publicar»")
    else:
        necesita = publicar.get("needs") or []
        necesita = [necesita] if isinstance(necesita, str) else list(necesita)
        faltan = sorted(set(trabajos) - {"publicar"} - set(necesita))
        if faltan:
            resultados.append(f"FALLO [publicar] {nombre}: «publicar» debe esperar a TODOS los demas jobs; no espera a {faltan}")
        concurrencia = publicar.get("concurrency")
        if not isinstance(concurrencia, dict) or concurrencia.get("cancel-in-progress") is not False:
            resultados.append(f"FALLO [publicar] {nombre}: «publicar» necesita su propia «concurrency» con cancel-in-progress: false (una publicacion a medias dejaria un conjunto incompleto en GHCR)")
        bloque = re.search(r"^  publicar:\n(.*?)(?=^  [A-Za-z0-9_-]+:\n|\Z)", texto, re.MULTILINE | re.DOTALL)
        condicion = re.search(r"^    if:.*?(?=^    [A-Za-z-]+:)", bloque.group(1), re.MULTILINE | re.DOTALL) if bloque else None
        if condicion is None:
            resultados.append(f"FALLO [publicar] {nombre}: «publicar» necesita una condicion «if» (solo main, etiquetas v* o ejecucion manual)")
        elif re.search(r"always\(\)|failure\(\)|cancelled\(\)", condicion.group(0)):
            resultados.append(f"FALLO [publicar] {nombre}: la condicion de «publicar» usa always()/failure()/cancelled(): publicaria aunque algo fallara")
        elif "workflow_dispatch" in condicion.group(0) and not re.search(
                r"workflow_dispatch'\s*&&\s*github\.ref\s*==\s*'refs/heads/main'", condicion.group(0)):
            # Fase 17 (revision de seguridad, L4): a mano solo se publica desde main; desde otra rama subiria imagenes sin revisar.
            resultados.append(f"FALLO [publicar] {nombre}: la ejecucion manual de «publicar» debe exigir github.ref == 'refs/heads/main'")
    for id_trabajo, trabajo in trabajos.items():
        if id_trabajo == "publicar":
            continue
        for paso in pasos_de(trabajo):
            if isinstance(paso.get("run"), str) and re.search(r"docker\s+push|docker\s+login|--push", paso["run"]):
                resultados.append(f"FALLO [publicar] {nombre}: el job «{id_trabajo}» publica o inicia sesion en un registro; solo «publicar» puede")
    if any(re.search(r"(^|[:\"' ])latest([\"' ]|$)", l) for l in lineas_de_codigo(texto) if "ubuntu" not in l):
        resultados.append(f"FALLO [sin-latest] {nombre}: no se publican ni se usan etiquetas «latest»")
    # --- contenido que la CI no puede perder ---
    imagen_sql = SQL_IMAGEN
    compose = leer(raiz, "compose.yaml")
    if compose:
        m = re.search(r"image:\s*(mcr\.microsoft\.com/mssql/server:\S+)", compose)
        imagen_sql = m.group(1) if m else SQL_IMAGEN
    exigidos = [
        (imagen_sql, "SQL Server de las pruebas igual al de compose"),
        ("TEST_SQL_PASSWORD=", "clave de SQL Server para las pruebas de integracion"),
        ("Autoprueba del escáner de secretos", "autoprueba del escaner de secretos"),
        ("gitleaks", "analisis de secretos"),
        ("trivy image", "analisis de vulnerabilidades de las imagenes"),
        ("trivy fs", "analisis de vulnerabilidades del repositorio"),
        ("verificar-compose.sh", "verificacion de docker compose"),
        ("scripts/fallos-a-proposito.sh", "comprobacion de que la API sin tzdata se niega a arrancar"),
        ("scripts/presupuesto.mjs", "presupuesto de peso"),
        ("npm run lint", "lint del frontend"),
        ("npm test", "pruebas del frontend"),
        ("npm run build", "construccion del frontend"),
        ("validar-contenedores.py", "validacion estatica de contenedores"),
        ("validar-workflows.py", "validacion estatica del pipeline"),
        ("pip install", "instalacion de PyYAML"),
        ("ci-resumen.py", "resumen y pisos de pruebas"),
        ("dotnet list", "vulnerabilidades de NuGet"),
        ("npm audit", "vulnerabilidades de npm"),
        ("synctime-api", "imagen de la API"),
        ("synctime-web", "imagen del frontend"),
        ("synctime-migrador", "imagen del migrador"),
    ]
    for cadena, descripcion in exigidos:
        if cadena not in texto:
            resultados.append(f"FALLO [ci-contenido] {nombre}: falta {descripcion} (no aparece «{cadena}»)")
    # Fase 16C-1: las pruebas del almacen en Blob corren contra Azurite (version fija) y NUNCA se omiten en la CI.
    if not re.search(r"mcr\.microsoft\.com/azure-storage/azurite:\d+\.\d+\.\d+", texto):
        resultados.append(f"FALLO [ci-contenido] {nombre}: falta Azurite con version fija (mcr.microsoft.com/azure-storage/azurite:X.Y.Z) para las pruebas del almacen en Blob")
    if "SYNCTIME_OMITIR_BLOB" in texto:
        resultados.append(f"FALLO [ci-blob] {nombre}: la CI no puede omitir las pruebas de Blob (SYNCTIME_OMITIR_BLOB): sin Azurite deben FALLAR, no saltarse")
    if "--exit-code 42" not in texto:
        resultados.append(f"FALLO [autoprueba-exacta] {nombre}: la autoprueba del escaner debe exigir un codigo de salida EXACTO (--exit-code 42); si no, cualquier error de gitleaks se confunde con una deteccion")
    if len(re.findall(r"dotnet test", texto)) < 2:
        resultados.append(f"FALLO [ci-contenido] {nombre}: deben correr las pruebas unitarias Y las de integracion (dos «dotnet test»)")


def revisar_trabajo_con_azure(nombre, trabajo, resultados):
    """Reglas de los dos workflows que tocan Azure (migrar y respaldo)."""
    if "refs/heads/main" not in str(trabajo.get("if", "")):
        resultados.append(f"FALLO [rama-main] {nombre}: el job debe llevar «if: github.ref == 'refs/heads/main'»: desde una rama sin revisar no se tocan las credenciales reales")
    for variable, valor in (trabajo.get("env") or {}).items():
        if "secrets." in str(valor) and "GITHUB_TOKEN" not in str(valor) or "secrets.AZURE_SQL" in str(valor):
            resultados.append(f"FALLO [secretos-por-paso] {nombre}: {variable} esta en el env de TODO el job; los secretos van solo en el env de los pasos que los usan")
    cierre = next((p for p in pasos_de(trabajo) if "Cerrar el cortafuegos" in str(p.get("name", ""))), None)
    ejecuta = str((cierre or {}).get("run", ""))
    if cierre is not None and not ("::error::" in ejecuta and "exit 1" in ejecuta):
        resultados.append(f"FALLO [cortafuegos] {nombre}: si la regla del cortafuegos no se puede borrar, el job debe quedar en ROJO (::error:: y exit 1), no solo avisar")
    # «az sql server firewall-rule delete» no admite --yes: lo rechaza y la regla queda abierta (visto el 26-11-2026).
    sin_continuaciones = ejecuta.replace("\\\n", " ")
    if re.search(r"firewall-rule delete[^\n|;]*\s--yes\b", sin_continuaciones):
        resultados.append(f"FALLO [cortafuegos] {nombre}: «az sql server firewall-rule delete» no admite «--yes»; el comando falla y la regla queda abierta")
    # «< <(az …)» esconde el fallo de az: el paso sigue en verde con una lista vacia (revision de seguridad de la 16C-2).
    if any(re.search(r"<\s*<\(\s*az\s", linea) for p in pasos_de(trabajo) for linea in lineas_de_codigo(str(p.get("run", "")))):
        resultados.append(f"FALLO [fallo-silencioso] {nombre}: la salida de «az» se lee con «< <(…)»: si az falla, el paso queda en verde. Guardela primero en una variable")
    nombres = nombres_de_pasos(trabajo)
    instalar = next((i for i, n in enumerate(nombres) if "Instalar sqlpackage" in n), None)
    iniciar = next((i for i, p in enumerate(pasos_de(trabajo)) if str(p.get("uses", "")).startswith("azure/login@")), None)
    if instalar is not None and iniciar is not None and instalar > iniciar:
        resultados.append(f"FALLO [secretos-por-paso] {nombre}: sqlpackage se instala DESPUES de iniciar sesion en Azure; instale primero lo que baja codigo de internet")


def revisar_origen_del_migrador(nombre, trabajo, resultados):
    """16C-2b (#2): el migrador corre con db_owner, asi que se construye con el codigo de la propia ejecucion y no se baja de ningun registro."""
    pasos = pasos_de(trabajo)
    codigos = ["\n".join(lineas_de_codigo(str(p.get("run", "")))).replace("\\\n", " ") for p in pasos]
    iniciar = next((i for i, p in enumerate(pasos) if str(p.get("uses", "")).startswith("azure/login@")), len(pasos))
    construir = next((i for i, c in enumerate(codigos) if re.search(r"docker build [^\n]*--target migrador [^\n]*synctime-migrador:local", c)), None)
    if construir is None or construir > iniciar:
        resultados.append(f"FALLO [migrar] {nombre}: el migrador se construye aqui («docker build --target migrador») y antes de iniciar sesion en Azure")
    if any(re.search(r"docker\s+(pull|login)|ghcr\.io", c) for c in codigos):
        resultados.append(f"FALLO [migrar] {nombre}: no se baja ni se usa una imagen de un registro: otra rama podria haberla publicado")
    if not any(re.search(r"docker run [^\n]*--pull never [^\n]*synctime-migrador:local", c) for c in codigos):
        resultados.append(f"FALLO [migrar] {nombre}: la migracion debe ejecutar la imagen construida aqui (synctime-migrador:local, --pull never)")
    if "packages" in (trabajo.get("permissions") or {}):
        resultados.append(f"FALLO [migrar] {nombre}: el job no necesita ningun permiso sobre paquetes")
    if any("ref" in (p.get("with") or {}) for p in pasos if str(p.get("uses", "")).startswith("actions/checkout@")):
        resultados.append(f"FALLO [migrar] {nombre}: el checkout no puede elegir otra referencia que la de la ejecucion")
    ci = next((i for i, c in enumerate(codigos) if "actions/workflows/ci.yml/runs?head_sha=" in c), None)
    if ci is None or ci > iniciar or "&status=success" not in codigos[ci] or "&branch=main" not in codigos[ci] or "exit 1" not in codigos[ci]:
        resultados.append(f"FALLO [migrar] {nombre}: antes de tocar Azure hay que exigir la CI en verde en main para este commit (y detenerse si no)")


def revisar_migrar(nombre, texto, workflow, resultados):
    trabajo = (workflow.get("jobs") or {}).get("migrar")
    if trabajo is None:
        resultados.append(f"FALLO [migrar] {nombre}: falta el job «migrar»")
        return
    revisar_trabajo_con_azure(nombre, trabajo, resultados)
    revisar_origen_del_migrador(nombre, trabajo, resultados)
    if not trabajo.get("environment"):
        resultados.append(f"FALLO [migrar] {nombre}: el job debe usar un «environment» protegido (pide la aprobacion de una persona)")
    entradas = ((workflow.get("on") or {}).get("workflow_dispatch") or {}).get("inputs") or {}
    for entrada in ("confirmar", "sha"):
        if entrada not in entradas:
            resultados.append(f"FALLO [migrar] {nombre}: falta la entrada «{entrada}» (se escribe «MIGRAR» y el commit exacto)")
    if '"MIGRAR"' not in texto:
        resultados.append(f"FALLO [migrar] {nombre}: no se exige escribir MIGRAR para continuar")
    if not workflow.get("concurrency") and not trabajo.get("concurrency"):
        resultados.append(f"FALLO [migrar] {nombre}: dos migraciones al mismo tiempo no pueden ocurrir; falta «concurrency»")
    nombres = nombres_de_pasos(trabajo)

    def indice(parte):
        return next((i for i, n in enumerate(nombres) if parte in n), None)

    respaldo, aplicar, comprobar, cierre = indice("Respaldo previo"), indice("Aplicar las migraciones"), indice("Comprobación posterior"), indice("Cerrar el cortafuegos")
    for parte, valor in (("Respaldo previo", respaldo), ("Aplicar las migraciones", aplicar), ("Comprobación posterior", comprobar), ("Cerrar el cortafuegos", cierre)):
        if valor is None:
            resultados.append(f"FALLO [migrar] {nombre}: falta el paso «{parte}»")
    if None not in (respaldo, aplicar, comprobar):
        if not respaldo < aplicar < comprobar:
            resultados.append(f"FALLO [migrar] {nombre}: el orden debe ser respaldo previo, migracion y comprobacion posterior")
    if cierre is not None and "always()" not in str(pasos_de(trabajo)[cierre].get("if", "")):
        resultados.append(f"FALLO [migrar] {nombre}: el cortafuegos de Azure SQL debe cerrarse SIEMPRE («if: always()»), tambien si algo falla")
    if not any(str(p.get("uses", "")).startswith("azure/login@") for p in pasos_de(trabajo)):
        resultados.append(f"FALLO [migrar] {nombre}: falta el inicio de sesion en Azure (azure/login)")
    # 16C-2b: despues de migrar se comprueba que la API siga con permisos recortados.
    permisos = indice("Comprobar los permisos de la aplicación")
    if permisos is None or aplicar is None or permisos < aplicar:
        resultados.append(f"FALLO [migrar] {nombre}: despues de migrar hay que «Comprobar los permisos de la aplicación»")
        return
    paso = pasos_de(trabajo)[permisos]
    codigo = str(paso.get("run", ""))
    exigido = ("permisos-synctime-app-comprobar.sql", " -b ", '!= "0"', "exit 1")
    if any(parte not in codigo for parte in exigido) or paso.get("continue-on-error"):
        resultados.append(f"FALLO [migrar] {nombre}: la comprobacion de permisos debe usar el guion con «sqlcmd -b» y detener el trabajo si no da 0")
    # Corre tambien si la migracion fallo a medias, y no admite otra condicion (un «if: false» la apagaria sin que se note).
    if pasos_de(trabajo)[aplicar].get("id") != "aplicar" or paso.get("if") != "${{ !cancelled() && steps.aplicar.outcome != 'skipped' }}":
        resultados.append(f"FALLO [migrar] {nombre}: la comprobacion de permisos debe correr siempre que la migracion haya empezado")


def revisar_respaldo(nombre, texto, workflow, resultados):
    trabajo = (workflow.get("jobs") or {}).get("respaldar")
    if trabajo is None:
        resultados.append(f"FALLO [respaldo] {nombre}: falta el job «respaldar»")
        return
    revisar_trabajo_con_azure(nombre, trabajo, resultados)
    cron = (workflow.get("on") or {}).get("schedule") if isinstance(workflow.get("on"), dict) else None
    if not cron or not cron[0].get("cron"):
        resultados.append(f"FALLO [disparadores] {nombre}: el respaldo diario necesita un «schedule» con cron")
    entorno = workflow.get("env") or {}
    if str(entorno.get("RETENCION_DIAS")) != "30":
        resultados.append(f"FALLO [respaldo] {nombre}: la retencion debe ser de 30 dias (RETENCION_DIAS: \"30\"; RNFP09)")
    if entorno.get("CONTENEDOR") != "respaldos":
        resultados.append(f"FALLO [respaldo] {nombre}: el contenedor de Blob Storage debe ser el privado «respaldos»")
    if "respaldos" not in texto or re.search(r"--public-access\s+(blob|container)", texto):
        resultados.append(f"FALLO [respaldo] {nombre}: el contenedor de respaldos no puede ser publico")
    if not workflow.get("concurrency") and not trabajo.get("concurrency"):
        resultados.append(f"FALLO [respaldo] {nombre}: dos respaldos al mismo tiempo no pueden ocurrir; falta «concurrency»")
    nombres = nombres_de_pasos(trabajo)
    cierre = next((i for i, n in enumerate(nombres) if "Cerrar el cortafuegos" in n), None)
    if cierre is None or "always()" not in str(pasos_de(trabajo)[cierre].get("if", "")):
        resultados.append(f"FALLO [respaldo] {nombre}: el cortafuegos de Azure SQL debe cerrarse SIEMPRE («if: always()»)")
    for parte in ("Exportar la base", "Subir el respaldo", "Verificar el respaldo", "Borrar respaldos de mas de"):
        if not any(parte in n for n in nombres):
            resultados.append(f"FALLO [respaldo] {nombre}: falta el paso «{parte}»")
    if not any(str(p.get("uses", "")).startswith("azure/login@") for p in pasos_de(trabajo)):
        resultados.append(f"FALLO [respaldo] {nombre}: falta el inicio de sesion en Azure (azure/login)")
    # 1-12-2026: una copia «valida» pero sin filas no sirve. La verificacion exige datos, corre antes de subir y no puede saltarse.
    # 16C-3 (3-12-2026): con el primer administrador creado se exige tambien «empleados» (sin el, una copia restaurada no deja ingresar).
    exigidas = set(str(entorno.get("TABLAS_CON_DATOS", "")).split())
    if not {"__EFMigrationsHistory", "categorias", "productos", "empleados"} <= exigidas:
        resultados.append(f"FALLO [respaldo] {nombre}: TABLAS_CON_DATOS debe exigir «__EFMigrationsHistory», «categorias», «productos» y «empleados»")
    verificar = next((i for i, n in enumerate(nombres) if "Verificar el respaldo" in n), None)
    primera_subida = next((i for i, n in enumerate(nombres) if "Subir el respaldo" in n), None)
    if verificar is None or primera_subida is None or verificar > primera_subida:
        resultados.append(f"FALLO [respaldo] {nombre}: la copia se verifica ANTES de subirla")
    else:
        paso_verificar = pasos_de(trabajo)[verificar]
        lanzamiento = [l for l in lineas_de_codigo(str(paso_verificar.get("run", ""))) if "python3 -" in l]
        if "if" in paso_verificar or not any(" $TABLAS_CON_DATOS <<" in l and "||" not in l for l in lanzamiento):
            resultados.append(f"FALLO [respaldo] {nombre}: la verificacion de los datos recibe $TABLAS_CON_DATOS y no puede saltarse ni ignorar su fallo")
    # 16C-2b: la alarma de «no llego el respaldo» solo sirve si se avisa DESPUES de guardar la copia y nunca cuando algo fallo.
    aviso = next((i for i, n in enumerate(nombres) if "Avisar que el respaldo se guardó" in n), None)
    subir = next((i for i, n in enumerate(nombres) if "Subir el respaldo" in n), None)
    if aviso is None or subir is None or aviso < subir:
        resultados.append(f"FALLO [respaldo] {nombre}: despues de subir la copia hay que «Avisar que el respaldo se guardó»")
        return
    paso = pasos_de(trabajo)[aviso]
    if "if" in paso:
        resultados.append(f"FALLO [respaldo] {nombre}: el aviso no lleva «if»: no puede salir cuando algo anterior fallo")
    codigo = "\n".join(lineas_de_codigo(str(paso.get("run", ""))))
    if (paso.get("env") or {}).get("HEALTHCHECKS_URL") != "${{ secrets.HEALTHCHECKS_URL }}" or '"$HEALTHCHECKS_URL")' not in codigo or "https://" in codigo:
        resultados.append(f"FALLO [respaldo] {nombre}: la direccion de la alarma sale del secreto HEALTHCHECKS_URL, nunca escrita")
    if '!= "OK"' not in codigo:
        resultados.append(f"FALLO [respaldo] {nombre}: solo la respuesta «OK» confirma el aviso (una direccion que no existe tambien responde 200)")
    # Si un paso anterior pudiera fallar sin detener el trabajo, el aviso saldria sin que haya respaldo.
    if any(p.get("continue-on-error") for p in pasos_de(trabajo)[:aviso]):
        resultados.append(f"FALLO [respaldo] {nombre}: ningun paso anterior al aviso puede llevar «continue-on-error»")


def revisar_escaneres(raiz, resultados):
    trivy = leer(raiz, ".trivyignore")
    if trivy is None:
        resultados.append("FALLO [trivyignore] falta .trivyignore (aunque este vacio: es donde se documentan las excepciones)")
    else:
        for linea in trivy.splitlines():
            if linea.strip() and not linea.strip().startswith("#") and not re.search(r"\bexp:\d{4}-\d{2}-\d{2}\b", linea):
                resultados.append(f"FALLO [trivyignore] «{linea.strip()}» no tiene fecha de vencimiento (exp:AAAA-MM-DD): una excepcion no puede ser eterna")
    gitleaks = leer(raiz, ".gitleaks.toml")
    if gitleaks is None or not re.search(r"^\s*useDefault\s*=\s*true", gitleaks, re.MULTILINE):
        resultados.append("FALLO [gitleaks] .gitleaks.toml debe extender las reglas por omision (useDefault = true)")
    dependabot = leer(raiz, ".github/dependabot.yml")
    if dependabot is None or "github-actions" not in dependabot:
        resultados.append("FALLO [dependabot] falta .github/dependabot.yml con el ecosistema github-actions (mantiene al dia los SHA fijados)")
    if leer(raiz, "scripts/ci-resumen.py") is None:
        resultados.append("FALLO [ci-contenido] falta scripts/ci-resumen.py")


def revisar_pruebas_del_backend(raiz, resultados):
    """Las pruebas no pueden depender de la hora del equipo: en un contenedor o en CI el reloj esta en UTC y «hoy» cambia entre 20:00 y 24:00 de Chile."""
    patron = re.compile(r"\bDateTime(Offset)?\.(Now|Today)\b")
    for carpeta in (f"{API}/LetrerosHerreraSYNCTIMEapi.Tests", f"{API}/LetrerosHerreraSYNCTIMEapi.UnitTests"):
        base = raiz / carpeta
        if not base.exists():
            continue
        for ruta in sorted(base.rglob("*.cs")):
            if any(parte in ("bin", "obj") for parte in ruta.parts):
                continue
            for numero, linea in enumerate(ruta.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
                codigo = linea.split("//", 1)[0]
                if patron.search(codigo):
                    resultados.append(f"FALLO [hora-de-pruebas] {ruta.relative_to(raiz).as_posix()}:{numero} usa la hora del equipo; use HoraChile.Convertir(DateTimeOffset.UtcNow)")


def revisar_lanzador_local(raiz, resultados):
    """Fase 17 (bloque B): las configuraciones de .claude/launch.json que arrancan la API fijan la base de demostracion por la linea
    de comandos. Los user-secrets del equipo pesan mas que appsettings.Development.json y pueden apuntar a la base real; un argumento
    de la linea de comandos pesa mas que ellos."""
    texto = leer(raiz, ".claude/launch.json")
    if texto is None:
        resultados.append("FALLO [lanzador-local] falta .claude/launch.json: sin el, nada fija la API local a la base de demostracion")
        return
    try:
        lanzador = json.loads(texto)
    except json.JSONDecodeError as error:
        resultados.append(f"FALLO [lanzador-local] .claude/launch.json no se puede leer: {error}")
        return
    def ultimo(argumentos, prefijo):
        # En .NET, si un valor se repite en la linea de comandos, gana el ULTIMO.
        valores = [a[len(prefijo):] for a in argumentos if a.startswith(prefijo)]
        return valores[-1] if valores else None

    de_la_api = 0
    for configuracion in lanzador.get("configurations", []):
        argumentos = configuracion.get("runtimeArgs", [])
        if "run" not in argumentos or not any("LetrerosHerreraSYNCTIMEapi" in a for a in argumentos):
            continue
        de_la_api += 1
        nombre = configuracion.get("name")
        # Lo que va antes de «--» es de dotnet run: no llega a la API.
        para_la_api = argumentos[argumentos.index("--") + 1:] if "--" in argumentos else []
        conexion = ultimo(para_la_api, "--ConnectionStrings:DefaultConnection=")
        base = re.search(r"(?:Database|Initial Catalog)\s*=\s*([^;]+)", conexion or "", re.IGNORECASE)
        if base is None or not base.group(1).strip().endswith("_Demo"):
            resultados.append(f"FALLO [lanzador-local] «{nombre}» debe pasar, despues de «--», --ConnectionStrings:DefaultConnection con una base "
                              "terminada en _Demo: sin eso, los user-secrets del equipo pueden llevar la API a la base real")
        if ultimo(para_la_api, "--Correo:Modo=") != "Bandeja":
            resultados.append(f"FALLO [lanzador-local] «{nombre}» debe pasar, despues de «--», --Correo:Modo=Bandeja: sin eso, la API local "
                              "usa el modo de correo de los user-secrets y puede enviar correos de verdad")
    if de_la_api == 0:
        resultados.append("FALLO [lanzador-local] .claude/launch.json no tiene ninguna configuracion que arranque la API: si cambio la forma de "
                          "nombrar el proyecto, actualice esta regla")


def validar(raiz):
    raiz = Path(raiz)
    resultados = []
    carpeta = raiz / CARPETA_WORKFLOWS
    esperados = ["ci.yml", "migrar.yml", "respaldo.yml"]
    for archivo in esperados:
        relativo = f"{CARPETA_WORKFLOWS}/{archivo}"
        texto = leer(raiz, relativo)
        if texto is None:
            resultados.append(f"FALLO [workflow] falta {relativo}")
            continue
        try:
            workflow = cargar_workflow(texto)
        except yaml.YAMLError as error:
            resultados.append(f"FALLO [yaml] {relativo} no se puede leer: {str(error).splitlines()[0]}")
            continue
        if not isinstance(workflow, dict) or not workflow.get("jobs"):
            resultados.append(f"FALLO [workflow] {relativo} no define jobs")
            continue
        revisar_texto_comun(relativo, texto, resultados)
        revisar_workflow(relativo, texto, workflow, resultados)
        if archivo == "ci.yml":
            revisar_ci(relativo, texto, workflow, raiz, resultados)
        elif archivo == "migrar.yml":
            revisar_migrar(relativo, texto, workflow, resultados)
        else:
            revisar_respaldo(relativo, texto, workflow, resultados)
    if carpeta.exists():
        for extra in sorted(carpeta.glob("*.y*ml")):
            if extra.name not in esperados:
                resultados.append(f"FALLO [workflow] {extra.relative_to(raiz).as_posix()} no esta revisado por este validador; agreguelo a DISPARADORES y a las reglas")
    revisar_escaneres(raiz, resultados)
    if leer(raiz, "docs/base-de-datos/permisos-synctime-app-comprobar.sql") is None:
        resultados.append("FALLO [migrar] falta docs/base-de-datos/permisos-synctime-app-comprobar.sql: la migracion lo ejecuta")
    for relativo in (".github/dependabot.yml", ".gitleaks.toml", ".trivyignore", "scripts/ci-resumen.py"):
        texto = leer(raiz, relativo)
        if texto:
            revisar_texto_comun(relativo, texto, resultados)
    revisar_pruebas_del_backend(raiz, resultados)
    revisar_lanzador_local(raiz, resultados)
    if not resultados:
        resultados.append("OK todas las reglas del pipeline se cumplen")
    return resultados


if __name__ == "__main__":
    raiz_argumento = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
    salida = validar(raiz_argumento)
    for linea in salida:
        print(linea)
    sys.exit(1 if any(linea.startswith("FALLO") for linea in salida) else 0)
