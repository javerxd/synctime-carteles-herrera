import estilos from './PieDesarrollo.module.css';

// Fase 19: el logo institucional y el equipo que desarrolló SyncTime. Fase 20: el logo oficial del IP Virginio Gómez
// (1613 × 306). Fase 10: va al final de «Contacto directo» del pie, como en Protea: logo, «Desarrollado por:» y los LinkedIn.
const EQUIPO = [
  { nombre: 'Javier Morales', url: 'https://www.linkedin.com/in/javier-morales-387038254/' },
  { nombre: 'Luis García', url: 'https://www.linkedin.com/in/luis-felipe-garc%C3%ADa-torres-2404a9455/' },
  { nombre: 'Benjamín León', url: 'https://www.linkedin.com/in/benjam%C3%ADn-le%C3%B3n-rivera-5bb85434a/' },
];

function IconoLinkedin() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.45 1.45 0 0 0 1.45-1.45c0-.8-.65-1.45-1.45-1.45a1.45 1.45 0 0 0-1.45 1.45c0 .8.65 1.45 1.45 1.45m1.39 9.74v-8.37H5.07v8.37h2.78Z" />
    </svg>
  );
}

export function PieDesarrollo() {
  return (
    <div className={estilos.desarrollo}>
      <img src="/imagenes/virginio-gomez.webp" width="211" height="40" loading="lazy" decoding="async" className={estilos.logo}
        alt="Instituto Profesional Virginio Gómez, Universidad de Concepción" />
      <span className={`footer-fine ${estilos.fino}`}>Desarrollado por:</span>
      <ul className={estilos.lista} aria-label="Equipo de desarrollo">
        {EQUIPO.map(({ nombre, url }) => (
          <li key={nombre}>
            <a href={url} target="_blank" rel="noopener noreferrer" className={estilos.enlace}
              aria-label={`LinkedIn de ${nombre} (se abre en una pestaña nueva)`}>
              <IconoLinkedin />
              <span>{nombre}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
