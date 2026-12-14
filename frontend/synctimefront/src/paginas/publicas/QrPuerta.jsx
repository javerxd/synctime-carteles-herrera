import { Link, Navigate, useParams } from 'react-router-dom';
import { Aviso, Boton, Esqueleto, Tarjeta } from '../../componentes/ui';
import { publico } from '../../api/publico';
import { useConsulta } from '../../utilidades/useConsulta';
import estilos from './Consultas.module.css';

/**
 * /qr/:codigo (fase 20, Personal): lo abre el QR de la puerta. Si el código sigue vigente lleva a la portada, que
 * dice si estamos abiertos; si el taller lo regeneró, lo dice y ofrece la portada igual.
 */
export default function QrPuerta() {
  const { codigo } = useParams();
  const consulta = useConsulta(`qr-${codigo}`, (senal) => publico.qr(codigo, { senal }));

  if (consulta.datos?.vigente) return <Navigate to="/" replace />;
  return (
    <div className={estilos.pagina}>
      <Tarjeta como="section" aria-labelledby="titulo-qr">
        <h1 id="titulo-qr">Código QR del local</h1>
        {consulta.cargando && <Esqueleto lineas={2} />}
        {consulta.error && (
          <Aviso tono="aviso" titulo={consulta.error.estado === 404 ? 'Este código QR ya no está vigente' : 'No pudimos revisar el código QR'}
            accion={<Boton como={Link} to="/">Ir a la portada</Boton>}>
            {consulta.error.estado === 404
              ? 'El taller cambió su código QR. Pide el nuevo en el local; mientras tanto, en la portada ves si estamos abiertos.'
              : 'En la portada ves si estamos abiertos y nuestro horario.'}
          </Aviso>
        )}
      </Tarjeta>
    </div>
  );
}
