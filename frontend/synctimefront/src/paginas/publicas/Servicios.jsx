import { useMemo } from 'react';
import { publico } from '../../api/publico';
import { useConsulta } from '../../utilidades/useConsulta';
import estilos from './Servicios.module.css';

// Fase 19 (pedido del usuario, con una referencia de diseño): los servicios del taller, en dos columnas.
export const SERVICIOS = [
  { titulo: 'Letreros luminosos', texto: 'Para que tu negocio se vea de día y de noche, con luz LED de bajo consumo.' },
  { titulo: 'Letras corpóreas', texto: 'Letras en volumen para fachadas, recepciones y oficinas.' },
  { titulo: 'Rotulación de vehículos', texto: 'Tu marca en autos, camionetas y camiones, a la vista en cada recorrido.' },
  { titulo: 'Señalética', texto: 'Señales indicativas y de seguridad para orientar a tus clientes.' },
  { titulo: 'Gráfica para vitrinas', texto: 'Vinilos y adhesivos para decorar locales y oficinas.' },
  { titulo: 'Pendones y gran formato', texto: 'Impresión de lienzos y pendones para ferias, eventos y promociones.' },
  { titulo: 'Diseño de logos y marcas', texto: 'Creamos o ajustamos tu identidad para que se lea bien en un letrero.' },
  { titulo: 'Instalación', texto: 'Instalamos en fachada y en altura, con el equipo del taller.' },
];

/** La foto de portada de un trabajo publicado en la vitrina (llega de la API; no hay archivos nuevos en el sitio). */
function fotoDeVitrina(trabajos) {
  const conFoto = (trabajos ?? []).filter((t) => t.imagen?.urlGrande || t.imagen?.urlMiniatura);
  return conFoto.find((t) => !t.imagen.esEjemplo) ?? conFoto[0] ?? null;
}

export function Servicios() {
  // La misma consulta que la vitrina: no se pide dos veces.
  const catalogo = useConsulta('catalogo-completo', publico.catalogoCompleto);
  const trabajo = useMemo(() => fotoDeVitrina(catalogo.datos), [catalogo.datos]);

  return (
    <section id="servicios" className={estilos.seccion} aria-labelledby="titulo-servicios">
      <div className={estilos.contenedor}>
        <header className={estilos.cabecera}>
          <p className={estilos.lema}>Diseñamos y fabricamos letreros en Los Ángeles</p>
          <p className={estilos.bajada}>
            Diseñamos, fabricamos e instalamos letreros luminosos, letras corpóreas, rotulación de vehículos y gráfica
            para tu negocio.
          </p>
        </header>
        <div className={estilos.cuerpo}>
          <div>
            <h2 id="titulo-servicios" className={estilos.titulo}>Nuestros <strong>servicios</strong></h2>
            <ul className={estilos.lista}>
              {SERVICIOS.map((s) => (
                <li key={s.titulo} className={estilos.servicio}>
                  <h3 className={estilos.nombre}>{s.titulo}</h3>
                  <p className={estilos.texto}>{s.texto}</p>
                </li>
              ))}
            </ul>
          </div>
          {trabajo && (
            <figure className={estilos.foto}>
              <img
                src={trabajo.imagen.urlGrande || trabajo.imagen.urlMiniatura}
                alt={trabajo.titulo ? `Trabajo del taller: ${trabajo.titulo}` : 'Trabajo del taller'}
                loading="lazy"
                decoding="async"
                width={trabajo.imagen.ancho}
                height={trabajo.imagen.alto}
              />
              {trabajo.imagen.esEjemplo && <figcaption className={estilos.marca}>Imagen de ejemplo</figcaption>}
            </figure>
          )}
        </div>
      </div>
    </section>
  );
}
