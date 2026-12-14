import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Signpost } from 'lucide-react';
import { Aviso, Esqueleto } from '../../componentes/ui';
import { publico } from '../../api/publico';
import { destinoSolicitud } from '../../estructuras/navegacion';
import { useSesion } from '../../sesion/sesion';
import { useConsulta } from '../../utilidades/useConsulta';
import estilos from './Servicios.module.css';

/**
 * Fase 20 (decisión C): «Nuestros servicios» son las categorías activas, con la imagen y la descripción que el taller
 * administra en el panel (Catálogo y mantenedores → Categorías). Cada tarjeta lleva a /cotizar con el servicio elegido
 * y, si la categoría tiene un solo tipo de letrero, con ese tipo ya marcado. Sin precios.
 */
export function Servicios() {
  const { esPersonal } = useSesion();
  const categorias = useConsulta('servicios-categorias', publico.categorias);
  const productos = useConsulta('servicios-productos', publico.productos);
  const servicios = useMemo(() => conDestino(categorias.datos, productos.datos), [categorias.datos, productos.datos]);

  return (
    <section id="servicios" className={estilos.seccion} aria-labelledby="titulo-servicios">
      <div className={estilos.contenedor}>
        <header className={estilos.cabecera}>
          <h2 id="titulo-servicios" className={estilos.titulo}>Nuestros <strong>servicios</strong></h2>
          <p className={estilos.bajada}>
            Diseñamos, fabricamos e instalamos letreros para tu negocio en Los Ángeles. Elige un servicio y cuéntanos qué necesitas.
          </p>
        </header>
        {categorias.cargando && !categorias.datos && (
          <ul className={estilos.lista} aria-busy="true" aria-label="Cargando los servicios">
            {[1, 2, 3].map((n) => <li key={n}><Esqueleto alto="20rem" /></li>)}
          </ul>
        )}
        {categorias.error && !categorias.datos && (
          <Aviso tono="aviso" titulo="No pudimos cargar los servicios">
            Puedes <Link to={destinoSolicitud({ esPersonal })}>solicitar una cotización</Link> igual y contarnos qué necesitas.
          </Aviso>
        )}
        {categorias.datos && servicios.length === 0 && (
          <p className={estilos.vacio}>
            Cuéntanos qué letrero necesitas y te ayudamos: <Link to={destinoSolicitud({ esPersonal })}>solicitar una cotización</Link>.
          </p>
        )}
        {servicios.length > 0 && (
          <ul className={estilos.lista}>
            {servicios.map((s) => (
              <li key={s.idCategoria} className={estilos.servicio}>
                <div className={estilos.foto}>
                  {s.imagen?.urlGrande || s.imagen?.urlMiniatura
                    ? (
                      <img src={s.imagen.urlGrande || s.imagen.urlMiniatura} alt="" loading="lazy" decoding="async"
                        width={s.imagen.ancho} height={s.imagen.alto} />
                    )
                    : <Signpost size={40} strokeWidth={1.5} aria-hidden="true" className={estilos.iconoSinFoto} />}
                </div>
                <div className={estilos.cuerpo}>
                  <h3 className={estilos.nombre}>{s.nombre}</h3>
                  {s.descripcion && <p className={estilos.texto}>{s.descripcion}</p>}
                  <Link className={estilos.cotizar} to={destinoSolicitud({ esPersonal, trabajo: s.destino })}>
                    Cotizar este servicio<span className="solo-lectores">: {s.nombre}</span>
                    <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Cada categoría con su destino: el nombre del servicio y, si tiene un único tipo de letrero activo, ese tipo. */
function conDestino(categorias, productos) {
  return (categorias ?? []).map((c) => {
    const suyos = (productos ?? []).filter((p) => Number(p.idCategoria) === Number(c.idCategoria));
    return { ...c, destino: { servicio: c.nombre, idProducto: suyos.length === 1 ? suyos[0].idProducto : null } };
  });
}
