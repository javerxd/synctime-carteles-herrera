import { useEffect, useRef, useState } from 'react';

// Reglas de los diseños adjuntos (fase 7). El servidor vuelve a comprobarlas por el contenido: esto solo evita subir en vano.
// Fase 20 (revisión): JPEG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP, AVIF y PDF. JPG, PNG, GIF, BMP, WebP y PDF hasta 10 MB;
// TIFF, SVG, EPS, RAW y AVIF («originales», se guardan tal cual y solo se descargan) hasta 25 MB.
const MB = 1024 * 1024;
const EXTENSIONES_IMAGEN = ['jpg', 'jpeg', 'jfif', 'png', 'gif', 'bmp', 'webp'];
/** RAW de cámara: Adobe DNG, Canon CR2/CR3/CRW, Nikon NEF/NRW, Sony ARW/SRF/SR2, Olympus ORF, Panasonic RW2/RAW, Fujifilm RAF… */
export const EXTENSIONES_RAW = [
  'raw', 'dng', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'orf', 'rw2', 'raf', 'pef', 'srw', '3fr', 'erf',
  'kdc', 'mos', 'mef', 'mrw', 'iiq', 'rwl', 'x3f',
];
const EXTENSIONES_ORIGINAL = ['tif', 'tiff', 'svg', 'eps', 'epsf', 'epsi', 'avif', ...EXTENSIONES_RAW];
const TIPOS_IMAGEN = ['image/jpeg', 'image/pjpeg', 'image/png', 'image/gif', 'image/bmp', 'image/x-ms-bmp', 'image/webp'];
const TIPOS_ORIGINAL = [
  'image/tiff', 'image/svg+xml', 'application/postscript', 'application/eps', 'application/x-eps', 'image/eps', 'image/x-eps',
  'image/avif', 'image/x-adobe-dng', 'image/x-canon-cr2', 'image/x-canon-cr3', 'image/x-canon-crw', 'image/x-nikon-nef',
  'image/x-nikon-nrw', 'image/x-sony-arw', 'image/x-sony-srf', 'image/x-sony-sr2', 'image/x-olympus-orf', 'image/x-panasonic-rw2',
  'image/x-panasonic-raw', 'image/x-fuji-raf', 'image/x-pentax-pef', 'image/x-samsung-srw', 'image/x-dcraw',
];

export const REGLAS_ADJUNTOS = {
  maximo: 5,
  bytesMaximos: 10 * MB,
  bytesMaximosOriginal: 25 * MB,
  tipos: [...TIPOS_IMAGEN, ...TIPOS_ORIGINAL, 'application/pdf'],
  extensiones: [...EXTENSIONES_IMAGEN, ...EXTENSIONES_ORIGINAL, 'pdf'],
};
/** Tipos y extensiones: los RAW suelen llegar sin tipo, así que el selector también filtra por extensión. */
export const ACEPTA_ADJUNTOS = [...REGLAS_ADJUNTOS.tipos, ...REGLAS_ADJUNTOS.extensiones.map((e) => `.${e}`)].join(',');
/** Lo que se dice junto al campo. */
export const FORMATOS_LEGIBLES = 'JPG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP, AVIF o PDF';
const LIMITES_LEGIBLES = 'hasta 10 MB cada uno (25 MB en TIFF, SVG, EPS, RAW y AVIF)';
export const DESCRIPCION_ADJUNTOS = `Opcional. ${FORMATOS_LEGIBLES}; ${LIMITES_LEGIBLES}.`;
/** La descripción con un máximo de archivos (el formulario sin cuenta acepta 3). */
export const descripcionAdjuntos = (maximo) => `Opcional, hasta ${maximo}. ${FORMATOS_LEGIBLES}; ${LIMITES_LEGIBLES}.`;
/** El texto que se muestra junto al archivo cuando la subida falla. */
export function mensajeSubida(falla) {
  switch (falla?.codigo) {
    case 'correo_sin_confirmar':
      return 'Confirma tu correo para adjuntar archivos: abre el enlace que te enviamos y vuelve a intentarlo.';
    case 'demasiados_intentos':
      return 'Subiste muchos archivos seguidos. Espera un minuto y vuelve a intentarlo.';
    case 'tope_adjuntos':
      return 'Ya tienes 5 archivos guardados, contando los que subiste antes y no enviaste. Quita uno de la lista para adjuntar este.';
    case 'tiempo_agotado':
      return 'La subida tardó demasiado. Revisa tu conexión e inténtalo de nuevo.';
    default:
      if (falla?.estado === 429) return 'Subiste muchos archivos seguidos. Espera un minuto y vuelve a intentarlo.';
      return falla?.message || 'No pudimos subirlo. Inténtalo de nuevo.';
  }
}

export const MENSAJE_FORMATO = 'Formato no aceptado. Sube una imagen JPG, PNG, GIF, BMP, TIFF, SVG, EPS, RAW, WebP o AVIF, o un PDF.';

const megas = (bytes) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(bytes / (1024 * 1024));

/** Peso legible: «850 KB» o «2,4 MB». */
export function pesoLegible(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${megas(bytes)} MB`;
}

// Solo cuenta como extensión lo que lo parece (1 a 5 letras o números): «Logo v2.0 final» o «foto.2024» no tienen, y decide el tipo.
const extension = (nombre) => {
  const partes = String(nombre ?? '').split('.');
  const ultima = partes.length > 1 ? partes.pop().toLowerCase() : '';
  return /^[a-z0-9]{1,5}$/.test(ultima) && !/^\d+$/.test(ultima) ? ultima : '';
};

/** Un original (TIFF, SVG, EPS, RAW o AVIF): se guarda tal cual, solo se descarga y llega a 25 MB. */
export const esOriginal = (archivo) => {
  const ext = extension(archivo.name);
  return ext ? EXTENSIONES_ORIGINAL.includes(ext) : TIPOS_ORIGINAL.includes(archivo.type);
};

/** El máximo de bytes de ese archivo según su formato. */
export const maximoPara = (archivo) => (esOriginal(archivo) ? REGLAS_ADJUNTOS.bytesMaximosOriginal : REGLAS_ADJUNTOS.bytesMaximos);

/** El motivo por el que un archivo no se puede adjuntar, o null si sirve. */
export function validarArchivo(archivo) {
  // Decide la extensión: algunos teléfonos no informan el tipo, los RAW suelen llegar como «application/octet-stream» y un
  // «.ai» llega como «application/postscript», igual que un EPS. Sin extensión, decide el tipo.
  const ext = extension(archivo.name);
  const tipoValido = ext ? REGLAS_ADJUNTOS.extensiones.includes(ext) : REGLAS_ADJUNTOS.tipos.includes(archivo.type);
  if (!tipoValido) return MENSAJE_FORMATO;
  if (archivo.size === 0) return 'El archivo está vacío. Elige otro.';
  const maximo = maximoPara(archivo);
  if (archivo.size > maximo) {
    return `Es demasiado grande (${megas(archivo.size)} MB). El máximo es ${maximo / MB} MB para este formato.`;
  }
  return null;
}

export const esPdf = (archivo) => {
  const ext = extension(archivo.name);
  return ext ? ext === 'pdf' : archivo.type === 'application/pdf';
};

/** Cómo se muestra mientras sube: «imagen» (con vista previa), «pdf» o «archivo» (un original: solo su nombre). */
export function tipoLocal(archivo) {
  if (esPdf(archivo)) return 'pdf';
  if (esOriginal(archivo)) return 'archivo';
  return 'imagen';
}

/** Lo que llega del servidor: solo «imagen» tiene miniatura; lo demás (PDF y originales) se descarga. */
export const seDescarga = (adjunto) => adjunto?.tipo !== 'imagen';

export function movimientoReducido() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const crearUrl = (blob) => (typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null);
export const liberarUrl = (url) => {
  if (url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
};

/**
 * Un archivo privado (adjunto) descargado con la sesión y mostrado con URL.createObjectURL. La URL se
 * libera al desmontar o al cambiar de archivo. `cargar(senal)` devuelve una promesa de Blob; la señal se cancela en esos casos.
 */
export function useArchivoPrivado(cargar, clave) {
  const [estado, setEstado] = useState({ clave: null, url: null, error: null });
  const refCargar = useRef(cargar);
  useEffect(() => {
    refCargar.current = cargar;
  });

  useEffect(() => {
    if (clave === null || clave === undefined) return undefined;
    let vigente = true;
    let url = null;
    // La descarga recibe una señal que se cancela al cambiar de archivo o al desmontar (RNFP23): con StrictMode en desarrollo
    // el montaje doble ya no deja dos descargas completas de la misma miniatura.
    const control = new AbortController();
    Promise.resolve()
      .then(() => refCargar.current(control.signal))
      .then((blob) => {
        if (!vigente) return;
        url = crearUrl(blob);
        setEstado({ clave, url, error: null });
      }, (error) => vigente && setEstado({ clave, url: null, error }));
    return () => {
      vigente = false;
      control.abort();
      liberarUrl(url);
    };
  }, [clave]);

  return estado.clave === clave ? estado : { clave, url: null, error: null };
}
