import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import { Boton } from '../componentes/ui';
import { unirClases } from '../componentes/ui/clases';
import { useSesion } from '../sesion/sesion';
import { destinoSolicitud } from './navegacion';
import estilos from './Solicitud.module.css';

/**
 * «Solicitar cotización»: lleva a /cotizar, sin pedir sesión (fase 20), o, al personal, al registro presencial.
 * Fase 20 (revisión): `iconoEnAngosto` lo deja en una sola línea y, en anchos muy estrechos, solo con el icono; su
 * nombre accesible sigue siendo el texto (aria-label), así que el lector de pantalla y el control por voz lo encuentran.
 */
export function BotonSolicitar({ trabajo, children = 'Solicitar cotización', iconoInicio = Send, iconoEnAngosto = false, className, ...resto }) {
  const { esPersonal } = useSesion();
  const angosto = iconoEnAngosto && typeof children === 'string';
  return (
    <Boton como={Link} to={destinoSolicitud({ esPersonal, trabajo })} iconoInicio={iconoInicio}
      className={unirClases(angosto && estilos.unaLinea, className)} {...(angosto ? { 'aria-label': children } : {})} {...resto}>
      {angosto ? <span className={estilos.etiqueta}>{children}</span> : children}
    </Boton>
  );
}
