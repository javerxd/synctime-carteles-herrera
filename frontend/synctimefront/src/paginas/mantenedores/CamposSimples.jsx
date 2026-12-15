import { Campo, CampoNumerico, Insignia } from '../../componentes/ui';
import { LIMITES, OPCIONES_UNIDAD } from './reglasMantenedores';
import estilos from './Mantenedores.module.css';
import { SubidaImagen } from './CamposVitrina';

// Piezas pequeñas de los mantenedores: el estado de una fila y los formularios de categoría y material.

export function Tenue({ valor }) {
  return valor || <span className={estilos.tenue}>—</span>;
}
export function EstadoActivo({ activo }) {
  return activo === false ? <Insignia tono="neutro">Inactivo</Insignia> : <Insignia tono="exito">Activo</Insignia>;
}

// Fase 20: cada categoría activa es un servicio de la portada, con su imagen y su descripción.
export function CamposCategoria({ campo, form, cambiar, errores, deshabilitado, alSubiendo }) {
  return (
    <>
      <Campo etiqueta="Nombre" requerido maxLength={LIMITES.nombreCategoria} autoComplete="off" {...campo('nombre')} />
      <Campo etiqueta="Descripción" como="textarea" rows={3} maxLength={LIMITES.descripcionCategoria} {...campo('descripcion')}
        ayuda="Se muestra en «Nuestros servicios» de la portada. Sin precios." />
      <SubidaImagen titulo="Imagen del servicio" ayuda="JPG, PNG o WebP. Una foto representativa del servicio, derecha y bien encuadrada."
        imagen={form.imagen} error={errores?.imagen} deshabilitado={deshabilitado} alSubiendo={alSubiendo}
        alCambiar={(imagen) => cambiar('imagen', imagen)} />
    </>
  );
}

export function CamposMaterial({ campo }) {
  return (
    <>
      <Campo etiqueta="Nombre" requerido maxLength={LIMITES.nombreMaterial} autoComplete="off" {...campo('nombre')} />
      <div className={estilos.dosColumnas}>
        <Campo etiqueta="Unidad de medida" como="select" requerido
          ayuda="Decide el cálculo en las cotizaciones: m² por área (ancho × alto), m por metro lineal (largo), L y g con hasta 2 decimales, y unidad por piezas enteras."
          {...campo('unidadMedida')}>
          <option value="">Elige una</option>
          {OPCIONES_UNIDAD.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
        </Campo>
        <CampoNumerico etiqueta="Costo unitario aproximado" enteros={9} maxLength={9} requerido ayuda="En pesos. El editor de cotizaciones lo sugiere."
          {...campo('costoUnitarioAprox')} />
      </div>
    </>
  );
}

