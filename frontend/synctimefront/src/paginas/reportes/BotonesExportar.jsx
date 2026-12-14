import { useEffect, useId, useRef } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Aviso, Boton } from '../../componentes/ui';
import { unirClases } from '../../componentes/ui/clases';
import { IconoArchivo } from './IconosExportar';
import { anuncioExportacion, estaOcupada, FORMATOS, nombreDelReporte } from './reglasReportes';
import estilos from './Exportar.module.css';

/**
 * Los botones de exportación del dashboard (RFU26; fase 20, Fase 11: sin CSV ni «Imprimir»): Excel en verde y PDF en rojo,
 * con su texto completo («Exportar a Excel»). Bajan lo mismo que muestra el dashboard, del período elegido. Mientras se prepara un
 * archivo, el pulsado dice «Preparando…» y los dos quedan inactivos (un trabajo por persona), pero siguen enfocables
 * (aria-disabled): el foco no se pierde. No bloquean la pantalla: el período y el resto del dashboard siguen funcionando. Un
 * fallo es una alerta con su motivo (y «Reintentar» si reintentar sirve).
 */
export function BotonesExportar({ estado, alPedir, alReintentar, alDescargar, alCerrar }) {
  const id = useId();
  const ocupada = estaOcupada(estado);
  const anuncio = anuncioExportacion(estado);
  const botones = useRef({});
  const etiquetaDe = (formato) => FORMATOS.find((f) => f.id === formato)?.etiqueta;

  // El foco no se pierde: si el botón que se pulsó desaparece (Reintentar, Cerrar, Cerrar aviso, o el aviso de «listo» que pasa a un
  // fallo) y el foco cae al documento, vuelve al botón de ese formato (enfocable aunque esté inactivo).
  // Solo cuando la fase CAMBIA: al abrir la pantalla no se le roba el foco a nadie.
  const faseAnterior = useRef(null);
  useEffect(() => {
    const cambio = faseAnterior.current !== null && faseAnterior.current !== estado.fase;
    faseAnterior.current = estado.fase;
    if (!cambio || (document.activeElement && document.activeElement !== document.body)) return;
    (botones.current[estado.formato] ?? botones.current.xlsx)?.focus();
  }, [estado.fase, estado.formato]);

  return (
    <section aria-labelledby={`${id}-titulo`} className={estilos.exportar}>
      <div className={estilos.filaExportar}>
        <h2 id={`${id}-titulo`} className={estilos.rotuloExportar}>Exportar</h2>
        <div className={estilos.botonesExportar}>
          {FORMATOS.map(({ id: formato, etiqueta }) => {
            const pulsado = ocupada && estado.formato === formato;
            return (
              <button key={formato} ref={(nodo) => { botones.current[formato] = nodo; }} type="button" aria-disabled={ocupada ? 'true' : undefined} aria-busy={pulsado ? 'true' : undefined}
                className={unirClases(estilos.botonExportar, estilos[`exportar-${formato}`])}
                onClick={() => !ocupada && alPedir(formato)}>
                {pulsado ? <LoaderCircle size={22} strokeWidth={2} aria-hidden="true" className={estilos.giro} /> : <IconoArchivo formato={formato} />}
                <span>{pulsado ? `Preparando ${etiqueta}…` : `Exportar a ${etiqueta}`}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* La región de estado existe siempre y solo cambia su texto: así el lector de pantalla la anuncia. */}
      <p role="status" className={anuncio ? estilos.anuncio : 'solo-lectores'}>{anuncio}</p>
      {estado.fase === 'lista' && (
        <div className={estilos.listo}>
          <span>{estado.nombreArchivo}</span>
          <Boton variante="fantasma" tamano="compacto" onClick={alDescargar}>Descargar de nuevo</Boton>
          <Boton variante="fantasma" tamano="compacto" onClick={alCerrar}>Cerrar aviso</Boton>
        </div>
      )}
      {estado.fase === 'fallida' && (
        <Aviso tono="peligro" titulo="No pudimos preparar tu archivo"
          accion={(
            <>
              {estado.reintentable && <Boton variante="secundario" tamano="compacto" onClick={alReintentar}>Reintentar</Boton>}
              <Boton variante="fantasma" tamano="compacto" onClick={alCerrar}>Cerrar</Boton>
            </>
          )}>
          {estado.reporte && <span className={estilos.deQue}>{nombreDelReporte(estado.reporte)} en {etiquetaDe(estado.formato)}. </span>}
          {estado.mensaje}
        </Aviso>
      )}

      <p className={estilos.leyenda}>El archivo lleva lo mismo que muestra el dashboard, del período elegido.</p>
    </section>
  );
}
