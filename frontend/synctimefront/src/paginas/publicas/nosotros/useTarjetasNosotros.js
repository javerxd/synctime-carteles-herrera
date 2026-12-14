import { publico } from '../../../api/publico';
import { useConsulta } from '../../../utilidades/useConsulta';

/**
 * Los textos aprobados de las tres tarjetas, los mismos que siembra la migración (ReglasNosotros.TarjetasIniciales).
 * Se usan mientras carga la API o si falla: la sección nunca queda vacía. Sin foto, la tarjeta usa los colores del taller.
 */
export const TARJETAS_POR_DEFECTO = [
  {
    orden: 1, etiqueta: '01 / PROPÓSITO', titulo: 'Misión', encuadre: 'centro', imagen: null,
    texto: 'Diseñamos y fabricamos publicidad gráfica, letreros, carteles metálicos y lienzos personalizados de alta calidad para empresas y particulares. Ofrecemos soluciones visuales duraderas con una atención directa, cercana y confiable en Los Ángeles.',
  },
  {
    orden: 2, etiqueta: '02 / EL TALLER', titulo: 'Nuestra Historia', encuadre: 'centro', imagen: null,
    texto: 'Detrás de Letreros Herrera está Miguel Herrera, su fundador y maestro a cargo. Desde nuestros inicios en Los Ángeles, supervisa personalmente cada etapa: desde la cotización y el diseño hasta la fabricación en taller, asegurando un trato directo y resultados a la medida de cada cliente.',
  },
  {
    orden: 3, etiqueta: '03 / FUTURO', titulo: 'Visión', encuadre: 'centro', imagen: null,
    texto: 'Consolidarnos como el taller de publicidad gráfica referente en la zona, impulsando nuestro crecimiento mediante herramientas digitales que agilicen la gestión y garanticen una atención continua, rápida y sin límites para cada proyecto.',
  },
];

/**
 * Fase 20: «Sobre nosotros» desde la API (GET /portada/nosotros): { tarjetas, trayectoria, cargando, error }.
 * `tarjetas` nunca está vacío (usa los textos por defecto); `trayectoria` es null mientras no esté completa.
 */
export function useTarjetasNosotros() {
  const consulta = useConsulta('portada-nosotros', publico.nosotros);
  const tarjetas = consulta.datos?.tarjetas?.length ? consulta.datos.tarjetas : TARJETAS_POR_DEFECTO;
  return {
    tarjetas,
    trayectoria: consulta.datos?.trayectoria ?? null,
    cargando: consulta.cargando,
    error: consulta.error,
  };
}
