// Fase 20: buscar, crear y mostrar al cliente de un registro presencial. Vive aparte de la pantalla para que el pedido
// directo lo use sin cargar todo el registro presencial (presupuesto de peso por ruta).
import { useEffect, useRef, useState } from 'react';
import { Check, Search, UserPlus, UserRound } from 'lucide-react';
import { Aviso, Boton, Campo } from '../../../componentes/ui';
import { clientes } from '../../../api/solicitudes';
import { MAXIMO_CARACTERES } from '../../../utilidades/reglaNombre';
import { formatearRut } from '../../../utilidades/rut';
import { useFormulario } from '../../cuenta/useFormulario';
import { nombreCompleto, telefonoVisible } from '../reglasSolicitud';
import {
  clienteParaApi, ORDEN_CLIENTE, rutNormalizado, telefonoNormalizado, validarBusqueda, validarCliente,
} from './reglasClientes';
import estilosPanel from '../../panel/Panel.module.css';
import estilos from '../Solicitudes.module.css';
import { CampoRut } from '../../compartidos/CampoRut';

/** Busca al cliente por teléfono o RUT antes de crearlo (así no se duplica). También lo usa el pedido directo. */
export function BuscarCliente({ alEncontrar, alNoEncontrar, primario }) {
  const {
    comprobar, datos, propiedades, refFormulario,
  } = useFormulario({ inicial: { telefono: '', rut: '' }, validar: validarBusqueda, orden: ['telefono', 'rut'] });
  const [estado, setEstado] = useState({ buscando: false, error: null });

  async function buscar(evento) {
    evento.preventDefault();
    if (!comprobar()) return;
    setEstado({ buscando: true, error: null });
    const criterio = {
      telefono: datos.telefono.trim() ? telefonoNormalizado(datos.telefono) : undefined,
      rut: datos.rut.trim() ? rutNormalizado(datos.rut) : undefined,
    };
    try {
      const encontrado = await clientes.buscar(criterio);
      setEstado({ buscando: false, error: null });
      if (encontrado) alEncontrar(encontrado);
      else alNoEncontrar(datos);
    } catch (error) {
      setEstado({ buscando: false, error: error?.message || 'No pudimos buscar al cliente. Inténtalo de nuevo.' });
    }
  }

  return (
    <form ref={refFormulario} className={estilosPanel.formulario} onSubmit={buscar} noValidate>
      {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
      <div className={estilosPanel.dosColumnas}>
        <Campo etiqueta="Teléfono" type="tel" inputMode="tel" autoComplete="off" ayuda="9 dígitos, por ejemplo 912345678."
          disabled={estado.buscando} {...propiedades('telefono')} />
        <Campo etiqueta="RUT" maxLength={10} autoComplete="off" ayuda="Con dígito verificador, por ejemplo 12345678-5."
          disabled={estado.buscando} {...propiedades('rut')} />
      </div>
      <div>
        <Boton type="submit" variante={primario ? 'primario' : 'secundario'} iconoInicio={Search} cargando={estado.buscando} textoCargando="Buscando…">
          Buscar cliente
        </Boton>
      </div>
    </form>
  );
}

/** Crea el cliente que no existía, con lo que ya se escribió al buscar. */
export function CrearCliente({ inicial, alCrear, alCancelar, paraQue = 'la solicitud' }) {
  const {
    aplicarErroresApi, comprobar, datos, propiedades, refFormulario,
  } = useFormulario({
    inicial: { nombre: '', apellido: '', telefono: inicial.telefono ?? '', rut: inicial.rut ?? '', email: '', direccion: '' },
    validar: validarCliente,
    orden: ORDEN_CLIENTE,
  });
  const [estado, setEstado] = useState({ guardando: false, error: null });
  const refTitulo = useRef(null);
  useEffect(() => {
    refTitulo.current?.focus();
  }, []);

  async function crear(evento) {
    evento.preventDefault();
    if (!comprobar()) return;
    setEstado({ guardando: true, error: null });
    try {
      alCrear(await clientes.crear(clienteParaApi(datos)));
    } catch (error) {
      if (aplicarErroresApi(error)) setEstado({ guardando: false, error: null });
      else setEstado({ guardando: false, error: error?.message || 'No pudimos crear al cliente. Inténtalo de nuevo.' });
    }
  }

  const campo = (nombre) => ({ ...propiedades(nombre), disabled: estado.guardando });
  return (
    <form ref={refFormulario} className={estilosPanel.formulario} onSubmit={crear} noValidate aria-labelledby="titulo-crear-cliente">
      <h3 ref={refTitulo} tabIndex={-1} id="titulo-crear-cliente" className={estilos.subtituloBloque}>Nuevo cliente</h3>
      <Aviso tono="info" titulo="No hay un cliente con esos datos">Regístralo para seguir con {paraQue}.</Aviso>
      {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
      <div className={estilosPanel.dosColumnas}>
        <Campo etiqueta="Nombre" soloLetras requerido autoComplete="off" maxLength={MAXIMO_CARACTERES} {...campo('nombre')} />
        <Campo etiqueta="Apellido" soloLetras requerido autoComplete="off" maxLength={MAXIMO_CARACTERES} {...campo('apellido')} />
        <Campo etiqueta="Teléfono" requerido type="tel" inputMode="tel" autoComplete="off" {...campo('telefono')} />
        <CampoRut opcional {...campo('rut')} />
      </div>
      <Campo etiqueta="Correo" type="email" inputMode="email" autoComplete="off" maxLength={100}
        ayuda="Opcional. Si lo escribes, le llegará el comprobante." {...campo('email')} />
      <div className={estilosPanel.pieFormulario}>
        <Boton variante="secundario" onClick={alCancelar} disabled={estado.guardando}>Buscar otra vez</Boton>
        <Boton variante="crear" type="submit" iconoInicio={UserPlus} cargando={estado.guardando} textoCargando="Creando…">Crear cliente</Boton>
      </div>
    </form>
  );
}

/**
 * Fase 19: el cliente nuevo de una solicitud rápida. Solo nombre, apellido y teléfono son obligatorios; el correo, la
 * dirección y el RUT se pueden completar después en su ficha.
 */
export function ClienteNuevo({ alCrear }) {
  const {
    aplicarErroresApi, comprobar, datos, propiedades, refFormulario,
  } = useFormulario({
    inicial: { nombre: '', apellido: '', telefono: '', email: '', direccion: '', rut: '' },
    validar: validarCliente,
    orden: ORDEN_CLIENTE,
  });
  const [estado, setEstado] = useState({ guardando: false, error: null });

  async function guardar(evento) {
    evento.preventDefault();
    if (estado.guardando || !comprobar()) return;
    setEstado({ guardando: true, error: null });
    try {
      const creado = await clientes.crear(clienteParaApi(datos));
      setEstado({ guardando: false, error: null });
      alCrear(creado);
    } catch (error) {
      if (aplicarErroresApi(error)) setEstado({ guardando: false, error: null });
      else setEstado({ guardando: false, error: error?.message || 'No pudimos guardar al cliente. Inténtalo de nuevo.' });
    }
  }

  const campo = (nombre) => ({ ...propiedades(nombre), disabled: estado.guardando });
  return (
    <form ref={refFormulario} className={estilosPanel.formulario} onSubmit={guardar} noValidate>
      {estado.error && <Aviso tono="peligro" titulo={estado.error} />}
      <div className={estilos.camposCliente}>
        <Campo etiqueta="Nombre" soloLetras requerido autoComplete="off" maxLength={MAXIMO_CARACTERES} {...campo('nombre')} />
        <Campo etiqueta="Apellido" soloLetras requerido autoComplete="off" maxLength={MAXIMO_CARACTERES} {...campo('apellido')} />
        <Campo etiqueta="Teléfono" requerido type="tel" inputMode="tel" autoComplete="off" ayuda="9 dígitos, por ejemplo 912345678." {...campo('telefono')} />
        <Campo etiqueta="Correo" type="email" inputMode="email" autoComplete="off" maxLength={100}
          ayuda="Opcional. Si lo escribes, le llegará el comprobante." {...campo('email')} />
        <Campo etiqueta="Dirección" autoComplete="off" maxLength={200} ayuda="Opcional." {...campo('direccion')} />
        <CampoRut opcional {...campo('rut')} />
      </div>
      <div>
        <Boton type="submit" iconoInicio={UserPlus} cargando={estado.guardando} textoCargando="Guardando…">Guardar datos</Boton>
      </div>
    </form>
  );
}

/** Fase 19: busca entre los clientes activos por nombre, apellido o teléfono, y muestra a quiénes elegir. */
export function BuscarClienteExistente({ alElegir }) {
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState({ buscando: false, error: null, resultados: null, buscado: '' });

  async function buscar(evento) {
    evento.preventDefault();
    const q = texto.trim();
    if (!q) {
      setEstado({ buscando: false, error: 'Escribe un nombre, un apellido o un teléfono para buscar.', resultados: null, buscado: '' });
      return;
    }
    setEstado((e) => ({ ...e, buscando: true, error: null }));
    try {
      const pagina = await clientes.listar({ q, activo: true, pagina: 1, tamano: 10 });
      setEstado({ buscando: false, error: null, resultados: pagina?.elementos ?? [], buscado: q });
    } catch (error) {
      setEstado({ buscando: false, error: error?.message || 'No pudimos buscar. Inténtalo de nuevo.', resultados: null, buscado: '' });
    }
  }

  return (
    <form className={estilosPanel.formulario} onSubmit={buscar} noValidate>
      <Campo etiqueta="Nombre, apellido o teléfono" type="search" autoComplete="off" value={texto}
        error={estado.error && !estado.resultados ? estado.error : undefined}
        disabled={estado.buscando} onChange={(e) => setTexto(e.target.value)} />
      <div>
        <Boton type="submit" variante="secundario" iconoInicio={Search} cargando={estado.buscando} textoCargando="Buscando…">Buscar cliente</Boton>
      </div>
      {estado.resultados && (
        <div role="status">
          {estado.resultados.length ? (
            <ul className={estilos.listaClientes}>
              {estado.resultados.map((c) => (
                <li key={c.idCliente} className={estilos.filaCliente}>
                  <div className={estilos.datosCliente}>
                    <p className={estilos.nombreCliente}>{nombreCompleto(c)}</p>
                    <p className={estilos.detalleLetrero}>{[telefonoVisible(c.telefono), c.rut && formatearRut(c.rut)].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Boton variante="secundario" tamano="compacto" iconoInicio={Check} onClick={() => alElegir(c)}
                    aria-label={`Elegir a ${nombreCompleto(c)}`}>Elegir</Boton>
                </li>
              ))}
            </ul>
          ) : (
            <p className={estilos.explicacion}>No encontramos clientes con «{estado.buscado}». Regístralo arriba como cliente nuevo.</p>
          )}
        </div>
      )}
    </form>
  );
}

export function ClienteElegido({ cliente, alCambiar }) {
  return (
    <div className={estilos.clienteElegido}>
      <UserRound size={22} strokeWidth={1.5} aria-hidden="true" className={estilos.iconoCliente} />
      <div className={estilos.datosCliente}>
        <p className={estilos.nombreCliente}>{nombreCompleto(cliente)}</p>
        <p className={estilos.detalleLetrero}>
          {[telefonoVisible(cliente.telefono), cliente.rut && formatearRut(cliente.rut), cliente.email ?? cliente.correo].filter(Boolean).join(' · ')}
        </p>
      </div>
      <Boton variante="fantasma" tamano="compacto" onClick={alCambiar}>Cambiar cliente</Boton>
    </div>
  );
}

