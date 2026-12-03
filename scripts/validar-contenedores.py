#!/usr/bin/env python3
"""Fase 16A (RNFO14, RNFO15): validacion ESTATICA de los archivos de contenedores y de nube.

En el equipo de desarrollo no hay Docker, asi que esto comprueba lo que se puede comprobar sin construir nada: que los YAML y JSON se
lean, que las imagenes tengan version fija, que nada corra como root ni publique la base de datos, que ningun secreto este escrito en un
archivo y que el sitio lleve las mismas cabeceras en nginx (compose) y en Cloudflare Pages (nube). La verificacion REAL (construir y levantar) es la de la fase 16B,
en un Codespace y en GitHub Actions (scripts/verificar-compose.sh).

Uso:  python scripts/validar-contenedores.py [raiz]        (necesita PyYAML: pip install pyyaml)
Sale con codigo 1 si hay algun FALLO. Las pruebas de este validador son scripts/test_validar_contenedores.py.
"""
import re
import sys
import tomllib
from pathlib import Path

import yaml

API = "backend/Proyecto-Carteles-herrera-synctime-main"
WEB = "frontend/synctimefront"
NOMBRE_SECRETO = re.compile(r"(PASSWORD|SECRET|TOKEN|CLAVE|_KEY$|__KEY$|APIKEY|CONNECTIONSTRING|CADENADECONEXION)", re.IGNORECASE)
# Variables cuyo nombre parece un secreto pero que NO lo son (version, nombre de un archivo, etc.).
NO_SECRETO = re.compile(r"(PUBLIC|ISSUER|AUDIENCE)", re.IGNORECASE)


def leer(raiz, relativo):
    ruta = raiz / relativo
    return ruta.read_text(encoding="utf-8") if ruta.exists() else None


def valida_imagen(referencia):
    """Una imagen es fija si tiene etiqueta explicita que no sea latest ni flotante (sin version numerica)."""
    if "@sha256:" in referencia:
        return True
    if ":" not in referencia.rsplit("/", 1)[-1]:
        return False
    etiqueta = referencia.rsplit(":", 1)[1]
    return etiqueta not in ("latest", "edge", "stable", "main", "master") and bool(re.search(r"\d", etiqueta))


def es_secreto(nombre):
    return bool(NOMBRE_SECRETO.search(nombre)) and not NO_SECRETO.search(nombre)


def referencia_variable(valor):
    return isinstance(valor, str) and re.search(r"\$\{[A-Za-z_][A-Za-z0-9_]*(:?[-?][^}]*)?\}", valor) is not None


def csp_de(texto):
    m = re.search(r'add_header Content-Security-Policy "([^"]*)"', texto)
    return m.group(1) if m else None


# --------------------------------------------------------------------------------------------------------------------
def etapa_final(texto):
    """El texto de la ultima etapa del Dockerfile (la que se ejecuta): ahi se mira el usuario."""
    return re.split(r"^FROM\s", texto, flags=re.MULTILINE | re.IGNORECASE)[-1]


def revisar_dockerfile(raiz, relativo, resultados, es_api):
    texto = leer(raiz, relativo)
    if texto is None:
        resultados.append(f"FALLO [dockerfile] falta {relativo}")
        return
    # ARG con valor por omision: sirven para resolver «FROM ${IMAGEN}».
    argumentos = dict(re.findall(r"^ARG\s+([A-Za-z_]+)=(\S+)", texto, re.MULTILINE))
    etapas = re.findall(r"^FROM\s+(\S+)(?:\s+AS\s+(\S+))?", texto, re.MULTILINE | re.IGNORECASE)
    if not etapas:
        resultados.append(f"FALLO [dockerfile] {relativo} no tiene FROM")
        return
    nombres_etapa = {nombre for _, nombre in etapas if nombre}
    for imagen, _ in etapas:
        if imagen in nombres_etapa:
            continue
        resuelta = re.sub(r"\$\{([A-Za-z_]+)\}", lambda m: argumentos.get(m.group(1), m.group(0)), imagen)
        if not valida_imagen(resuelta):
            resultados.append(f"FALLO [imagen-fija] {relativo}: «{imagen}» → «{resuelta}» no tiene version fija")
    if not re.search(r"^HEALTHCHECK\s", texto, re.MULTILINE):
        resultados.append(f"FALLO [healthcheck] {relativo} no define HEALTHCHECK")
    for linea in texto.splitlines():
        if re.match(r"^\s*(ENV|ARG)\s", linea) or linea.startswith("    ") and "=" in linea:
            for nombre, valor in re.findall(r"([A-Za-z_][A-Za-z0-9_]*)=(\S+)", linea):
                if es_secreto(nombre) and valor not in ('""', "''", "") and not referencia_variable(valor):
                    resultados.append(f"FALLO [secretos] {relativo}: {nombre} lleva un valor escrito en el Dockerfile")
    if re.search(r"curl[^\n|]*\|\s*(ba)?sh|^ADD\s+https?://", texto, re.MULTILINE):
        resultados.append(f"FALLO [dockerfile] {relativo} descarga y ejecuta codigo sin verificar")
    if es_api:
        for paquete in ("curl", "tzdata"):
            if not re.search(rf"apt-get install[^\n]*(\\\n[^\n]*)*\b{paquete}\b", texto):
                resultados.append(f"FALLO [{paquete}] la imagen de la API no instala {paquete}")
        if "efbundle" not in texto or not re.search(r"AS migrador", texto, re.IGNORECASE):
            resultados.append("FALLO [migrador] la imagen de la API no tiene la etapa del migrador con efbundle")
        # Fase 16B: la herramienta de EF arma la API para conocer el contexto y esta exige su configuracion; sin el script de diseno el migrador no se construye.
        if "construir-bundle.sh" not in texto or re.search(r"^RUN\s+dotnet ef migrations bundle", texto, re.MULTILINE):
            resultados.append("FALLO [bundle-config] el migrador debe construirse con construir-bundle.sh (la herramienta de EF arma la API, que exige configuracion)")
        script = leer(raiz, f"{API}/construir-bundle.sh") or ""
        for variable in ("Jwt__Key", "Jwt__Issuer", "Jwt__Audience", "ConnectionStrings__DefaultConnection", "Cors__AllowedOrigins__0", "Sitio__UrlPublica"):
            if not re.search(rf"^(export\s+)?{variable}=", script, re.MULTILINE):
                resultados.append(f"FALLO [bundle-config] construir-bundle.sh no da {variable} a la herramienta de EF")
        if not re.search(r"^Jwt__Key=\"\$\(head -c \d+ /dev/urandom", script, re.MULTILINE):
            resultados.append("FALLO [bundle-config] la clave JWT de diseno debe generarse al azar (/dev/urandom), no escribirse")
        if "exec dotnet ef migrations bundle" not in script:
            resultados.append("FALLO [bundle-config] construir-bundle.sh debe terminar ejecutando «dotnet ef migrations bundle»")
        if etapas[-1][1] != "api":
            resultados.append("FALLO [dockerfile] la ultima etapa debe ser «api» (destino por omision)")
        entrada = leer(raiz, f"{API}/entrada.sh") or ""
        # La API nunca corre como root: o el Dockerfile baja a un usuario, o el punto de entrada baja los privilegios.
        usuarios = re.findall(r"^USER\s+(\S+)", etapa_final(texto), re.MULTILINE)
        baja = "setpriv" in entrada and "ENTRYPOINT [\"/app/entrada.sh\"]" in texto and "--reuid" in entrada
        if not baja and (not usuarios or usuarios[-1] in ("root", "0")):
            resultados.append(f"FALLO [sin-privilegios] {relativo}: la API corre como root y nada baja los privilegios")
        if "${PORT" not in entrada:
            resultados.append("FALLO [puerto] entrada.sh no lee PORT: Render entrega el puerto por variable")
    else:
        # Fase 16B: los paquetes de Alpine de la etiqueta fija de nginx traen vulnerabilidades ya corregidas; se actualizan al construir.
        if not re.search(r"^RUN\s+apk upgrade\b", etapa_final(texto), re.MULTILINE):
            resultados.append(f"FALLO [parches-base] {relativo}: la imagen final debe actualizar los paquetes de Alpine (RUN apk upgrade --no-cache)")
        usuarios = re.findall(r"^USER\s+(\S+)", etapa_final(texto), re.MULTILINE)
        if not usuarios or usuarios[-1] in ("root", "0"):
            resultados.append(f"FALLO [sin-privilegios] {relativo}: el frontend corre como root")


def revisar_dockerignore(raiz, relativo, exigidos, resultados):
    texto = leer(raiz, relativo)
    if texto is None:
        resultados.append(f"FALLO [dockerignore] falta {relativo}")
        return
    # Se compara la linea completa (sin «**/» ni «/» final): «.env.*» o «!.env.example» no cuentan como excluir «.env».
    lineas = {linea.strip().removeprefix("**/").rstrip("/") for linea in texto.splitlines() if linea.strip() and not linea.strip().startswith("#")}
    for patron in exigidos:
        if patron.rstrip("/") not in lineas:
            resultados.append(f"FALLO [dockerignore] {relativo} no excluye «{patron}»")


def revisar_compose(raiz, resultados):
    texto = leer(raiz, "compose.yaml")
    if texto is None:
        resultados.append("FALLO [yaml] falta compose.yaml")
        return
    try:
        compose = yaml.safe_load(texto)
    except yaml.YAMLError as error:
        resultados.append(f"FALLO [yaml] compose.yaml no se puede leer: {str(error).splitlines()[0]}")
        return
    servicios = compose.get("services") or {}
    for requerido in ("web", "api", "sql", "migrador", "correo"):
        if requerido not in servicios:
            resultados.append(f"FALLO [compose] falta el servicio «{requerido}»")
    for nombre, servicio in servicios.items():
        if "image" in servicio and "build" not in servicio and not valida_imagen(servicio["image"]):
            resultados.append(f"FALLO [imagen-fija] compose.yaml: {nombre} usa «{servicio['image']}» sin version fija")
        if servicio.get("privileged") or servicio.get("network_mode") == "host" or servicio.get("pid") == "host":
            resultados.append(f"FALLO [privilegios] compose.yaml: {nombre} corre con privilegios del anfitrion")
        for volumen in servicio.get("volumes") or []:
            origen = volumen if isinstance(volumen, str) else volumen.get("source", "")
            if "docker.sock" in str(origen):
                resultados.append(f"FALLO [privilegios] compose.yaml: {nombre} monta el socket de Docker")
        for puerto in servicio.get("ports") or []:
            texto_puerto = str(puerto)
            if nombre not in ("web", "correo"):
                resultados.append(f"FALLO [puertos] compose.yaml: {nombre} publica el puerto {texto_puerto}; solo web y correo se publican")
            elif not texto_puerto.startswith("127.0.0.1:"):
                resultados.append(f"FALLO [puertos] compose.yaml: {nombre} publica {texto_puerto} a toda la red; debe ser solo 127.0.0.1")
        entorno = servicio.get("environment") or {}
        if isinstance(entorno, list):
            entorno = dict(item.split("=", 1) for item in entorno if "=" in item)
        for variable, valor in entorno.items():
            if es_secreto(variable) and str(valor) != "" and not referencia_variable(str(valor)):
                resultados.append(f"FALLO [secretos] compose.yaml: {nombre}.{variable} tiene un valor escrito")
    # Los bloques compartidos (anclas) tambien se revisan: viven fuera de «services».
    for clave, valor in compose.items():
        if clave.startswith("x-") and isinstance(valor, dict):
            for variable, contenido in valor.items():
                if es_secreto(variable) and str(contenido) != "" and not referencia_variable(str(contenido)):
                    resultados.append(f"FALLO [secretos] compose.yaml: {clave}.{variable} tiene un valor escrito")
    for requerido in ("sql", "api", "web", "correo"):
        if requerido in servicios and "healthcheck" not in servicios[requerido]:
            resultados.append(f"FALLO [healthcheck] compose.yaml: {requerido} no tiene healthcheck")
    migrador = servicios.get("migrador", {})
    if str(migrador.get("restart", "no")) not in ("no", "False", "false"):
        resultados.append("FALLO [migrador] el migrador debe ser de un solo uso (restart: \"no\")")
    dependencias = (servicios.get("api") or {}).get("depends_on") or {}
    if (dependencias.get("migrador") or {}).get("condition") != "service_completed_successfully":
        resultados.append("FALLO [migrador] la API debe esperar a que el migrador termine bien (service_completed_successfully)")
    if (dependencias.get("sql") or {}).get("condition") != "service_healthy":
        resultados.append("FALLO [migrador] la API debe esperar a que sql este saludable")
    if (((servicios.get("migrador") or {}).get("depends_on") or {}).get("sql") or {}).get("condition") != "service_healthy":
        resultados.append("FALLO [migrador] el migrador debe esperar a que sql este saludable")
    if "cap_drop" not in (servicios.get("api") or {}):
        resultados.append("FALLO [privilegios] la API deberia quitar las capacidades (cap_drop: [ALL]) y agregar solo las que usa")
    if not compose.get("networks"):
        resultados.append("FALLO [compose] falta la red interna")
    for volumen in ("sql-datos", "almacen-api"):
        if volumen not in (compose.get("volumes") or {}):
            resultados.append(f"FALLO [compose] falta el volumen nombrado «{volumen}»")
    # Las variables obligatorias se declaran con ${VAR:?mensaje}: sin .env, compose se niega a arrancar y dice por que.
    for variable in ("MSSQL_SA_PASSWORD", "JWT_KEY", "DEMO_PASSWORD"):
        if f"${{{variable}:?" not in texto:
            resultados.append(f"FALLO [secretos] compose.yaml no exige {variable} con ${{{variable}:?...}}")


def revisar_env_y_gitignore(raiz, resultados):
    texto = leer(raiz, ".env.example")
    if texto is None:
        resultados.append("FALLO [secretos] falta .env.example")
    else:
        for linea in texto.splitlines():
            if linea.strip().startswith("#") or "=" not in linea:
                continue
            nombre, valor = linea.split("=", 1)
            if es_secreto(nombre) and valor.strip() != "":
                resultados.append(f"FALLO [secretos] .env.example: {nombre} trae un valor; solo el nombre")
    gitignore = (leer(raiz, ".gitignore") or "").splitlines()
    if ".env" not in [linea.strip() for linea in gitignore]:
        resultados.append("FALLO [gitignore] .gitignore no excluye .env")


def revisar_render(raiz, resultados):
    texto = leer(raiz, "render.yaml")
    if texto is None:
        resultados.append("FALLO [render] falta render.yaml")
        return
    try:
        render = yaml.safe_load(texto)
    except yaml.YAMLError as error:
        resultados.append(f"FALLO [yaml] render.yaml no se puede leer: {str(error).splitlines()[0]}")
        return
    servicios = render.get("services") or []
    api = next((s for s in servicios if s.get("name") == "synctime-api"), None)
    if not api:
        resultados.append("FALLO [render] falta el servicio synctime-api")
        return
    if api.get("runtime") != "docker":
        resultados.append("FALLO [render] la API debe ser runtime: docker")
    if api.get("healthCheckPath") != "/salud":
        resultados.append("FALLO [render] healthCheckPath debe ser /salud (no /salud/lista: consultaria la base cada pocos segundos)")
    # Fase 16C-1 (D2, costo $0): plan gratuito. Ese plan NO tiene disco persistente: un Blueprint con disco no se puede crear sin pagar, y los
    # archivos de los clientes van a Azure Blob Storage (D1).
    if str(api.get("plan")) != "free":
        resultados.append("FALLO [render] el plan debe ser free (D2: costo $0); un plan de pago se decide con la medicion de memoria de la 16C-3 (D16)")
    # Fase 16C-3 (D28): la region mas cercana a Azure SQL (Central US). Cada pagina hace varias idas y vueltas a la base y la region no se
    # puede cambiar despues de crear el servicio; sin region, Render usa oregon.
    if api.get("region") != "ohio":
        resultados.append("FALLO [render-region] region debe ser ohio (D28: la mas cercana a Azure SQL en Central US; no se cambia despues de crear)")
    # Fase 16C-3 (D32): Render rechaza el Blueprint entero si un servicio gratuito declara maxShutdownDelaySeconds (solo existe en los planes
    # de pago). Al apagar, Render espera su valor por omision (30 s), lo mismo que la API (HostOptions.ShutdownTimeout de .NET).
    if "maxShutdownDelaySeconds" in api:
        resultados.append("FALLO [render-apagado] quite maxShutdownDelaySeconds: el plan gratuito no lo admite y Render rechaza el Blueprint")
    if api.get("disk"):
        resultados.append("FALLO [render] el plan gratuito no tiene disco persistente: quite disk (los archivos van a Azure Blob Storage)")
    if str(api.get("autoDeployTrigger")) != "off":
        resultados.append("FALLO [render] autoDeployTrigger debe ser off: una version nueva puede exigir migraciones previas")
    variables_con_valor = {v.get("key", ""): str(v.get("value")) for v in api.get("envVars") or [] if "value" in v}
    # Los archivos NO pueden ir a disco (se pierde en cada reinicio) y el modo se declara siempre (la API no arranca sin el).
    if variables_con_valor.get("Almacen__Modo") != "Blob":
        resultados.append("FALLO [render] Almacen__Modo debe declararse con valor Blob: el disco de Render gratuito se borra en cada reinicio")
    # Render gratuito bloquea el SMTP (puertos 25, 465 y 587): el correo sale por HTTPS.
    if variables_con_valor.get("Correo__Modo") != "Api":
        resultados.append("FALLO [render] Correo__Modo debe ser Api: Render gratuito bloquea el SMTP (puertos 25, 465 y 587)")
    # Fase 16C-2b (D26): sondear la base cada 5 y 30 segundos es trafico innecesario hacia fuera de Render.
    for clave in ("Reportes__IntervaloSegundos", "Correo__Cola__IntervaloSegundos"):
        if variables_con_valor.get(clave) != "60":
            resultados.append(f"FALLO [render-intervalo] {clave} debe declararse con valor \"60\"")
    # Fase 16C-2b (D25): sin la clave del proxy, todos los visitantes del sitio compartirian el limite de intentos.
    if not any(v.get("key") == "Proxy__Clave" for v in api.get("envVars") or []):
        resultados.append("FALLO [render] falta Proxy__Clave: la IP del visitante llega del sitio protegida con esa clave")
    for variable in api.get("envVars") or []:
        clave = variable.get("key", "")
        if clave.startswith("Correo__Smtp__"):
            resultados.append(f"FALLO [render] {clave}: el correo de la nube sale por la API (Correo__Modo=Api); el SMTP esta bloqueado en Render gratuito")
        if es_secreto(clave) or clave.startswith("ConnectionStrings") or clave.startswith("Bootstrap__Admin"):
            if "value" in variable or variable.get("sync") is not False:
                resultados.append(f"FALLO [render-secretos] render.yaml: {clave} debe declararse con sync: false y sin valor")


def reglas_de_cloudflare(texto):
    """El formato de _headers: una linea sin sangria es la ruta; las sangradas, «Nombre: valor» (nombres en minusculas)."""
    reglas, actual = {}, None
    for linea in texto.splitlines():
        if not linea.strip() or linea.strip().startswith("#"):
            continue
        if not linea[0].isspace():
            actual = reglas.setdefault(linea.strip(), {})
        elif actual is not None and ":" in linea:
            nombre, valor = linea.split(":", 1)
            actual[nombre.strip().lower()] = valor.strip()
    return reglas


def revisar_proxy(raiz, funcion, resultados):
    """La Function que reenvia /api (D25): sin seguir redirecciones, sin cache, sin valores escritos y con las cabeceras que lee la API."""
    codigo = "\n".join(l for l in funcion.splitlines() if not l.lstrip().startswith("//"))
    for exigido, motivo in (("redirect: 'manual'", "no debe seguir redirecciones"), ("cache: 'no-store'", "no debe guardar en cache"),
                            ("env.API_ORIGEN", "la direccion de la API sale de la variable API_ORIGEN"),
                            ("env.PROXY_CLAVE", "la clave sale de la variable secreta PROXY_CLAVE"),
                            ("CF-Connecting-IP", "la IP del visitante sale de CF-Connecting-IP")):
        if exigido not in codigo:
            resultados.append(f"FALLO [proxy] functions/api: {motivo} (no aparece «{exigido}»)")
    api = leer(raiz, f"{API}/LetrerosHerreraSYNCTIMEapi/Api/ProxyDelSitio.cs") or ""
    for constante in ("CabeceraIp", "CabeceraClave"):
        m = re.search(rf'const string {constante} = "([^"]+)"', api)
        if not m or f"'{m.group(1)}'" not in codigo:
            resultados.append(f"FALLO [proxy] la Function y la API (ProxyDelSitio.{constante}) deben usar la misma cabecera")


def revisar_sitio(raiz, resultados):
    """Fase 16C-2b: el sitio en la nube es Cloudflare Pages (public/_headers y functions/api) y en compose, nginx: deben coincidir."""
    if (raiz / WEB / "vercel.json").exists():
        resultados.append("FALLO [vercel] vercel.json ya no se usa (D27): dos configuraciones del sitio se desincronizan")
    cloudflare_texto = leer(raiz, f"{WEB}/public/_headers")
    funcion = leer(raiz, f"{WEB}/functions/api/[[path]].js")
    cabeceras = leer(raiz, f"{WEB}/nginx/cabeceras-seguridad.conf")
    plantilla = leer(raiz, f"{WEB}/nginx/default.conf.template")
    if cloudflare_texto is None or funcion is None:
        resultados.append("FALLO [cloudflare] faltan public/_headers o functions/api/[[path]].js")
        return
    if cabeceras is None or plantilla is None:
        resultados.append("FALLO [nginx] faltan los archivos de nginx")
        return
    # Cloudflare entrega index.html en cualquier ruta solo si NO hay 404.html en la raiz; el de /assets/ evita que un archivo que falta sea HTML.
    if (raiz / WEB / "public/404.html").exists():
        resultados.append("FALLO [cloudflare] public/404.html en la raiz apaga el modo de una sola pagina: las rutas de la aplicacion darian 404")
    if not (raiz / WEB / "public/assets/404.html").exists():
        resultados.append("FALLO [cloudflare] falta public/assets/404.html: un archivo de /assets/ que no existe devolveria index.html")
    if any(len(linea) > 2000 for linea in cloudflare_texto.splitlines()):
        resultados.append("FALLO [cloudflare] _headers tiene una linea de mas de 2.000 caracteres (limite de Cloudflare)")
    revisar_proxy(raiz, funcion, resultados)

    reglas = reglas_de_cloudflare(cloudflare_texto)
    sitio = reglas.get("/*", {})
    if any("cross-origin-opener-policy" in regla for regla in reglas.values()):
        resultados.append("FALLO [coop] _headers envia Cross-Origin-Opener-Policy: bloquearia la ventana de Google")
    if re.search(r"add_header\s+Cross-Origin-Opener-Policy", cabeceras, re.IGNORECASE):
        resultados.append("FALLO [coop] nginx envia Cross-Origin-Opener-Policy: bloquearia la ventana de Google")
    for nombre in ("X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"):
        m = re.search(rf'add_header {nombre} "([^"]*)"', cabeceras)
        if not m or sitio.get(nombre.lower()) != m.group(1):
            resultados.append(f"FALLO [cabeceras-igual] {nombre} debe ser igual en _headers y en nginx")
    if "max-age=" not in sitio.get("strict-transport-security", ""):
        resultados.append("FALLO [cabeceras-igual] _headers debe enviar Strict-Transport-Security")
    inmutable = "public, max-age=31536000, immutable"
    if reglas.get("/assets/*", {}).get("cache-control") != inmutable:
        resultados.append("FALLO [cache] _headers no guarda /assets/ un ano (immutable)")
    if any(ruta != "/assets/*" and "immutable" in regla.get("cache-control", "") for ruta, regla in reglas.items()):
        resultados.append("FALLO [cache] _headers usa la cache larga fuera de /assets/")
    if inmutable not in plantilla:
        resultados.append("FALLO [cache] nginx no guarda /assets/ un ano (immutable)")
    if not re.search(r"location = /index\.html \{[^}]*no-cache", plantilla):
        resultados.append("FALLO [cache] nginx debe servir index.html con no-cache")
    for exigido in ("gzip on;", "try_files $uri /index.html;", "location ^~ /api/", "proxy_pass"):
        if exigido not in plantilla:
            resultados.append(f"FALLO [nginx] la plantilla no contiene «{exigido}»")
    csp_sitio, csp_nginx = sitio.get("content-security-policy"), csp_de(cabeceras)
    if not csp_sitio or not csp_nginx:
        resultados.append("FALLO [csp-igual] falta la politica de contenido en _headers o en nginx")
    elif csp_sitio != csp_nginx:
        resultados.append("FALLO [csp-igual] la politica de contenido de nginx y la de _headers no coinciden")
    elif "frame-ancestors 'none'" not in csp_sitio or "object-src 'none'" not in csp_sitio:
        resultados.append("FALLO [csp-igual] la politica de contenido debe llevar frame-ancestors 'none' y object-src 'none'")


def revisar_despertador(raiz, resultados):
    """Fase 16C-3 (D33): el Worker que despierta a Render. cron-job.org no lo despertaba (evidencia 16c3, seccion 9)."""
    config_texto = leer(raiz, f"{WEB}/despertador/wrangler.toml")
    js = leer(raiz, f"{WEB}/despertador/index.js")
    if config_texto is None or js is None:
        resultados.append("FALLO [despertador] faltan despertador/wrangler.toml o despertador/index.js")
        return
    try:
        config = tomllib.loads(config_texto)
    except tomllib.TOMLDecodeError as error:
        resultados.append(f"FALLO [despertador] wrangler.toml no se puede leer: {error}")
        return
    if config.get("main") != "index.js" or not config.get("name") or not config.get("compatibility_date"):
        resultados.append("FALLO [despertador] wrangler.toml debe tener name, compatibility_date y main = \"index.js\"")
    # Render Free se duerme a los 15 minutos sin visitas: cada 10 minutos lo mantiene despierto (la pausa de la madrugada va en el codigo).
    triggers = config.get("triggers")
    if not isinstance(triggers, dict) or triggers.get("crons") != ["*/10 * * * *"]:
        resultados.append("FALLO [despertador] el cron debe ser exactamente [\"*/10 * * * *\"]")
    if config.get("workers_dev") is not False or config.get("preview_urls") is not False:
        resultados.append("FALLO [despertador] sin direccion publica: workers_dev = false y preview_urls = false")
    if "vars" in config:
        resultados.append("FALLO [despertador] el Worker no lleva variables: la direccion de /salud es publica y va en el codigo")

    codigo = "\n".join(l for l in js.splitlines() if not l.lstrip().startswith("//"))
    render_texto = leer(raiz, "render.yaml")
    try:
        render = yaml.safe_load(render_texto) if render_texto else None
    except yaml.YAMLError:
        render = None
    servicios = render.get("services") if isinstance(render, dict) else None
    servicio = servicios[0].get("name") if isinstance(servicios, list) and servicios and isinstance(servicios[0], dict) else None
    if not isinstance(servicio, str) or not servicio:
        resultados.append("FALLO [despertador] no se pudo leer el nombre del servicio en render.yaml: el Worker debe llamar a su /salud")
        return
    for exigido, motivo in ((f"'https://{servicio}.onrender.com/salud'", f"debe llamar a /salud del servicio {servicio} de render.yaml"),
                            ("'America/Santiago'", "la pausa se decide con la hora de Chile"),
                            ("HORAS_DE_PAUSA = [2, 3, 4]", "debe conservar la pausa de 02:00 a 04:59"),
                            ("AbortSignal.timeout(", "debe tener un limite de espera"),
                            ("redirect: 'manual'", "no debe seguir redirecciones"),
                            ("cache: 'no-store'", "no debe guardar en cache"),
                            ("respuesta.status !== 200", "debe lanzar un error si /salud no responde 200 (asi el fallo se ve en Cloudflare)")):
        if exigido not in codigo:
            resultados.append(f"FALLO [despertador] index.js {motivo} (no aparece «{exigido}»)")


def revisar_secretos(raiz, resultados):
    """Busca secretos evidentes en los archivos nuevos de esta fase."""
    patrones = [
        (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "una clave privada"),
        (re.compile(r"AKIA[0-9A-Z]{16}"), "una clave de acceso de AWS"),
        (re.compile(r"(?i)password\s*=\s*(?!\$\{|\$\$|\{|<|\"?\s*;|[\s;]|$)[^;\s'\"$]{6,}"), "una contrasena escrita en una cadena de conexion"),
        (re.compile(r"(?i)\b(GOCSPX-[A-Za-z0-9_-]{10,})"), "un secreto de cliente de Google"),
        (re.compile(r"\b[0-9]{6,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com\b"), "un ID de cliente de Google"),
    ]
    archivos = ["compose.yaml", "render.yaml", ".env.example", f"{API}/Dockerfile", f"{API}/entrada.sh", f"{API}/construir-bundle.sh", f"{WEB}/Dockerfile",
                f"{WEB}/public/_headers", f"{WEB}/functions/api/[[path]].js", f"{WEB}/nginx/default.conf.template", f"{WEB}/nginx/cabeceras-seguridad.conf",
                f"{WEB}/despertador/wrangler.toml", f"{WEB}/despertador/index.js"]
    for relativo in archivos:
        texto = leer(raiz, relativo)
        if texto is None:
            continue
        for patron, descripcion in patrones:
            if patron.search(texto):
                resultados.append(f"FALLO [secretos] {relativo} contiene {descripcion}")


def validar(raiz):
    raiz = Path(raiz)
    resultados = []
    revisar_dockerfile(raiz, f"{API}/Dockerfile", resultados, es_api=True)
    revisar_dockerfile(raiz, f"{WEB}/Dockerfile", resultados, es_api=False)
    revisar_dockerignore(raiz, f"{API}/.dockerignore", [".env", "bin/", "obj/", "almacen"], resultados)
    revisar_dockerignore(raiz, f"{WEB}/.dockerignore", [".env", "node_modules"], resultados)
    revisar_compose(raiz, resultados)
    revisar_env_y_gitignore(raiz, resultados)
    revisar_render(raiz, resultados)
    revisar_sitio(raiz, resultados)
    revisar_despertador(raiz, resultados)
    revisar_secretos(raiz, resultados)
    if not resultados:
        resultados.append("OK todas las reglas de contenedores y de nube se cumplen")
    return resultados


if __name__ == "__main__":
    raiz_argumento = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
    salida = validar(raiz_argumento)
    for linea in salida:
        print(linea)
    sys.exit(1 if any(linea.startswith("FALLO") for linea in salida) else 0)
