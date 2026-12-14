import { useState } from 'react';
import { RotateCw } from 'lucide-react';
import { Aviso, Boton } from '../../componentes/ui';
import { correos } from '../../api/correos';
import { useAvisos } from '../../avisos/Avisos';
import { useConsulta } from '../../utilidades/useConsulta';

/**
 * Fase 20 (Fase 8): inicio del panel (gestión). Si la cola de correos está detenida (la clave del proveedor rechazada, la IP no
 * autorizada, el servidor caído o el correo sin configurar), lo dice en rojo con el motivo y un botón «Reintentar ahora», que
 * vuelve a intentar enseguida los que esperan. Si la consulta falla no muestra nada: no es lo principal del inicio.
 */
export function AvisoCorreosEnPausa() {
  const { anunciar } = useAvisos();
  const consulta = useConsulta('correos-estado-cola', (senal) => correos.estadoCola({ senal }));
  const [reintentando, setReintentando] = useState(false);
  const estado = consulta.datos;
  if (!estado?.enPausa) return null;

  async function reintentar() {
    setReintentando(true);
    try {
      const { reprogramados = 0 } = (await correos.reintentarAhora()) ?? {};
      anunciar({ tono: 'exito', titulo: reprogramados > 0 ? `Se reintentarán ${reprogramados} correo(s) ahora.` : 'No había correos esperando.' });
      consulta.recargar?.();
    } catch (falla) {
      anunciar({ tono: 'peligro', titulo: falla?.message || 'No pudimos reintentar los correos.' });
    } finally {
      setReintentando(false);
    }
  }

  const pendientes = Number(estado.pendientes ?? 0);
  return (
    <Aviso tono="peligro" titulo="Correos en pausa"
      accion={(
        <Boton variante="secundario" tamano="compacto" iconoInicio={RotateCw} onClick={reintentar} cargando={reintentando} textoCargando="Reintentando…">
          Reintentar ahora
        </Boton>
      )}>
      {estado.motivo}
      {pendientes > 0 ? ` Hay ${pendientes} correo(s) esperando.` : ''}
    </Aviso>
  );
}
