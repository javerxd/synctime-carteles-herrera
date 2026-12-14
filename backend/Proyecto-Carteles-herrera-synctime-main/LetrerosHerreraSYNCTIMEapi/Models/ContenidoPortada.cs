namespace LetrerosHerreraSYNCTIMEapi.Models;

// Fase 20 (Fase 3 del prompt): el contenido de la portada que el taller administra desde el panel. Nada de esto va escrito en el
// código, porque el repositorio es público y no lleva fotos ni datos personales: los textos de las tarjetas llegan con la migración
// (son los aprobados), y las fotos, la trayectoria y los testimonios los carga el taller.

// Una de las tres tarjetas de «Sobre nosotros» (Misión, Nuestra Historia y Visión), en el orden 1, 2 y 3.
public class TarjetaNosotros
{
    public int IdTarjeta { get; set; }
    public byte Orden { get; set; }
    public string Etiqueta { get; set; } = null!;
    public string Titulo { get; set; } = null!;
    public string Texto { get; set; } = null!;
    public int? IdImagen { get; set; }

    // Qué parte de la foto queda a la vista cuando se recorta: arriba, centro o abajo.
    public string Encuadre { get; set; } = EncuadresImagen.Centro;

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[] RowVersion { get; set; } = null!;

    [System.Text.Json.Serialization.JsonIgnore]
    public virtual Imagen? Imagen { get; set; }
}

// La trayectoria de Miguel Herrera: una sola fila (id 1). Los años de experiencia no se guardan: se calculan con el año de inicio.
public class TrayectoriaTaller
{
    public const int IdUnico = 1;

    public int IdTrayectoria { get; set; } = IdUnico;
    public string? Formacion { get; set; }
    public short? AnioInicioOficio { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[] RowVersion { get; set; } = null!;
}

// Un trabajo emblemático de la trayectoria, con su año, un título breve, una frase y, si hay, una foto pequeña.
public class HitoTrayectoria
{
    public int IdHito { get; set; }
    public short Anio { get; set; }
    public string Titulo { get; set; } = null!;
    public string Frase { get; set; } = null!;
    public int? IdImagen { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[] RowVersion { get; set; } = null!;

    [System.Text.Json.Serialization.JsonIgnore]
    public virtual Imagen? Imagen { get; set; }
}

// Fase 20 (Fase 10, Portada): una reseña de Google copiada a mano en el panel (sin Google Cloud). En Google se puede reseñar
// solo con estrellas, así que el texto es opcional. La clase conserva su nombre (y la tabla «testimonios») de la fase 3.
public class Testimonio
{
    public int IdTestimonio { get; set; }
    public string Autor { get; set; } = null!;
    public DateOnly Fecha { get; set; }
    public string? Texto { get; set; }
    public byte Estrellas { get; set; }
    public bool Publicado { get; set; }
    public DateTimeOffset FechaRegistro { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[] RowVersion { get; set; } = null!;
}

// La nota promedio y el total de reseñas que muestra Google, copiados a mano: una sola fila (id 1). Sin los dos, la portada
// muestra las reseñas sin el resumen.
public class ResumenResenasGoogle
{
    public const int IdUnico = 1;

    public int IdResumen { get; set; } = IdUnico;
    public decimal? NotaPromedio { get; set; }
    public int? TotalResenas { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[] RowVersion { get; set; } = null!;
}

public static class EncuadresImagen
{
    public const string Arriba = "arriba";
    public const string Centro = "centro";
    public const string Abajo = "abajo";

    public static readonly string[] Todos = [Arriba, Centro, Abajo];
}
