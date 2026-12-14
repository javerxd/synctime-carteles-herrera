import { BotonSolicitar } from '../../estructuras/Solicitud';
import estilos from './PasosConsulta.module.css';

const PASOS = [
  {
    titulo: 'Comparte tu requerimiento',
    texto: 'Envíanos una referencia o descripción de lo que necesitas (diseño, medidas y materiales).',
    accion: true,
  },
  {
    titulo: 'Recibe tu cotización',
    texto: 'Revisamos tu solicitud y te enviamos una propuesta detallada a tu correo.',
  },
  {
    titulo: 'Fabricamos tu letrero',
    texto: 'Una vez aprobada la propuesta, iniciamos la producción (una vez terminada la elaboración, lo retiras en el local o a domicilio).',
  },
];

/**
 * Fase 20 (Fase 10): «Tu letrero es más fácil de lo que imaginas» en /consultas: tres pasos numerados, de la idea al letrero
 * terminado, con «Solicitar cotización» en el primero.
 */
export function PasosConsulta() {
  return (
    <section className={estilos.bloque} aria-labelledby="titulo-pasos">
      <div>
        <h2 id="titulo-pasos" className={estilos.titulo}>Tu letrero es más fácil <span>de lo que imaginas</span></h2>
        <p className={estilos.bajada}>Tres pasos, de tu idea al letrero terminado.</p>
      </div>
      <ol className={estilos.pasos} aria-label="Tres pasos">
        {PASOS.map((paso, i) => (
          <li key={paso.titulo} className={estilos.paso}>
            <span className={estilos.numero} aria-hidden="true">{i + 1}</span>
            <div className={estilos.cuerpo}>
              <h3 className={estilos.tituloPaso}>{paso.titulo}</h3>
              <p className={estilos.textoPaso}>{paso.texto}</p>
              {paso.accion && <BotonSolicitar tamano="compacto" className={estilos.accion}>Quiero cotizar</BotonSolicitar>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
