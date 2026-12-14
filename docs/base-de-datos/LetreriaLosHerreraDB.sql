-- =====================================================================================
-- SyncTime - Letreros Herrera (la base conserva el nombre LetreriaLosHerreraDB)
-- Script consolidado de la base de datos: tablas, restricciones, índices, datos iniciales,
-- vistas, procedimiento almacenado, triggers e historial de migraciones.
-- Estado: las 34 migraciones, hasta ExportacionesSoloDelDashboard (20261214030000, fase 20: la
-- exportación solo del dashboard, en Excel o PDF).
-- Generado el 14-12-2026 (cierre de la fase 20; antes, el 12-12-2026, y la primera versión es del
-- 6-12-2026, fase 17):
--   * Sección 1, desde el modelo de EF Core (dotnet ef dbcontext script), que es la fuente
--     única del esquema.
--   * Sección 2, con las definiciones que dejan las migraciones en una base nueva.
--   * Sección 3, con el historial, para que la API reconozca la base como actualizada.
-- Comprobado el 14-12-2026: una base creada con este script es igual a la base demo, que tiene
-- las 34 migraciones (columnas, tipos, valores por omisión, restricciones, índices, claves
-- foráneas, vistas, procedimiento, triggers e historial). La evidencia está en
-- docs/evidencias/20-script-sql-2026-12-14.md (las anteriores, del 12-12 y del 6-12).
--
-- Qué contiene, por fase:
--   * Pedidos con estado operativo y de pago independientes, abonos en la tabla pagos e
--     historial de cambios (revisión del 12-11 y fase 8).
--   * Cola de correo, consentimientos e imágenes (fase 4). Catálogo y contacto (fase 5).
--   * Cuentas y sesión (fase 6). Solicitudes y adjuntos (fase 7). Cotizaciones (fase 8).
--   * Mantenedores, horarios, disponibilidad y destinatarios de avisos (fase 9).
--   * Rostro con prueba de vida y calibración (fase 10). Auditoría inmutable, idempotencia
--     y privacidad (fase 11).
--   * Catálogo real del taller y vistas de indicadores (fase 12B).
--   * Exportaciones de reportes (fase 13A).
--   * Identidades de Google para clientes y personal (fases 14A y 14C).
--   * Fechas en hora de Chile (fase 16A).
--   * Instalación y traslado en las cotizaciones (fase 18).
--   * Cotización por medidas y descuento (fase 19).
--   * Fase 20: solicitud sin cuenta (con la clave del correo), adjuntos de imagen ampliados,
--     contenido de la portada (Sobre nosotros, trayectoria, servicios), reseñas de clientes
--     («Valóranos!») y su retiro por moderación, y las cinco unidades de material con cada
--     línea de la cotización redondeada al peso (CHECK y subtotal calculado).
--   * Cierre de la fase 20: adjuntos por letrero, descuento en porcentaje e instalación en la
--     cotización, un solo dueño (sin el rol diseñador) y el código QR del local, reseñas de
--     Google copiadas a mano (sin reseñas internas) y exportaciones solo del dashboard.
--   El detalle de cada tabla está en diccionario-de-datos.md y el modelo en
--   modelo-entidad-relacion.md.
--
-- Qué NO contiene:
--   * Los usuarios y permisos de producción (synctime_app con sus DENY): están en
--     permisos-synctime-app.sql.
--   * Los datos de demostración (clientes, solicitudes y pedidos de ejemplo): los crea la
--     API al arrancar en el entorno de desarrollo, nunca en producción.
--
-- Cómo ejecutarlo. Crea una base NUEVA y se detiene sin hacer nada si ya existe:
--   (si se detiene en SSMS, esa ventana queda con SET NOEXEC ON: escriba SET NOEXEC OFF o abra otra
--   ventana antes de ejecutar otra cosa en ella)
--   sqlcmd -S localhost\SQLEXPRESS -E -C -I -f 65001 -i LetreriaLosHerreraDB.sql
--   -f 65001 conserva tildes y eñes; -I activa QUOTED_IDENTIFIER, que exigen los índices filtrados.
--   En SQL Server Management Studio basta con abrirlo y ejecutarlo (F5).
-- =====================================================================================

IF DB_ID(N'LetreriaLosHerreraDB') IS NOT NULL
BEGIN
    RAISERROR(N'La base LetreriaLosHerreraDB ya existe. Este script solo crea una base nueva: no se ejecutó nada.', 16, 1);
    SET NOEXEC ON;
END
GO

CREATE DATABASE [LetreriaLosHerreraDB] COLLATE Modern_Spanish_CI_AS;
GO

USE [LetreriaLosHerreraDB];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- -------------------------------------------------------------------------------------
-- 1. Tablas, restricciones, índices y datos iniciales (modelo de EF Core)
-- -------------------------------------------------------------------------------------
CREATE TABLE [auditoria] (
    [id_auditoria] bigint NOT NULL IDENTITY,
    [fecha] datetimeoffset(0) NOT NULL DEFAULT (SYSDATETIMEOFFSET()),
    [id_empleado] int NULL,
    [id_cliente] int NULL,
    [rol] nvarchar(20) NULL,
    [entidad] varchar(40) NOT NULL,
    [id_entidad] varchar(40) NULL,
    [accion] varchar(30) NOT NULL,
    [detalle] nvarchar(2000) NULL,
    [ip] varchar(45) NULL,
    CONSTRAINT [pk_auditoria] PRIMARY KEY ([id_auditoria]),
    CONSTRAINT [ck_auditoria_quien] CHECK (id_empleado IS NULL OR id_cliente IS NULL)
);
GO


CREATE TABLE [claves_idempotencia] (
    [id_clave] bigint NOT NULL IDENTITY,
    [clave] char(36) NOT NULL,
    [ambito] varchar(100) NOT NULL,
    [id_usuario] int NOT NULL,
    [tipo_usuario] varchar(10) NOT NULL,
    [hash_cuerpo] char(64) NOT NULL,
    [estado_http] int NULL,
    [respuesta] nvarchar(max) NULL,
    [fecha] datetimeoffset(0) NOT NULL,
    [vence] datetimeoffset(0) NOT NULL,
    CONSTRAINT [pk_claves_idempotencia] PRIMARY KEY ([id_clave]),
    CONSTRAINT [ck_claves_idempotencia_tipo_usuario] CHECK (tipo_usuario IN ('cliente', 'empleado')),
    CONSTRAINT [ck_claves_idempotencia_vence] CHECK (vence > fecha)
);
GO


CREATE TABLE [clientes] (
    [id_cliente] int NOT NULL IDENTITY,
    [rut] varchar(12) NULL,
    [nombre] nvarchar(80) NOT NULL,
    [apellido] nvarchar(80) NOT NULL,
    [telefono] varchar(20) NOT NULL,
    [email] nvarchar(100) NULL,
    [direccion] nvarchar(255) NULL,
    [password_hash] varchar(100) NULL,
    [registrado] AS CONVERT(BIT, CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END) PERSISTED,
    [fecha_registro] datetime2(0) NOT NULL DEFAULT (CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time')),
    [activo] bit NOT NULL DEFAULT CAST(1 AS bit),
    [fecha_verificacion_correo] datetimeoffset(0) NULL,
    [row_version] rowversion NOT NULL,
    [recibe_avisos_estado] bit NOT NULL DEFAULT CAST(1 AS bit),
    [inhabilitado_en] datetimeoffset(0) NULL,
    CONSTRAINT [pk_clientes] PRIMARY KEY ([id_cliente]),
    CONSTRAINT [ck_clientes_cuenta_con_correo] CHECK (password_hash IS NULL OR email IS NOT NULL),
    CONSTRAINT [ck_clientes_email] CHECK (email IS NULL OR (email LIKE N'%_@_%._%' AND email NOT LIKE N'% %'))
);
GO


CREATE TABLE [consultas_contacto] (
    [id_consulta] int NOT NULL IDENTITY,
    [nombre] nvarchar(100) NOT NULL,
    [correo] nvarchar(254) NOT NULL,
    [telefono] nvarchar(20) NULL,
    [asunto] nvarchar(150) NOT NULL,
    [mensaje] nvarchar(2000) NOT NULL,
    [fecha_recepcion] datetimeoffset(0) NOT NULL DEFAULT (SYSDATETIMEOFFSET()),
    [revisada] bit NOT NULL DEFAULT CAST(0 AS bit),
    [fecha_revision] datetimeoffset(0) NULL,
    CONSTRAINT [pk_consultas_contacto] PRIMARY KEY ([id_consulta])
);
GO


CREATE TABLE [desafios_rostro] (
    [id_desafio] int NOT NULL IDENTITY,
    [token_hash] char(64) NOT NULL,
    [correo_hash] char(64) NOT NULL,
    [orden] varchar(17) NOT NULL,
    [emitido] datetimeoffset(0) NOT NULL,
    [vence] datetimeoffset(0) NOT NULL,
    [usado] datetimeoffset(0) NULL,
    CONSTRAINT [pk_desafios_rostro] PRIMARY KEY ([id_desafio]),
    CONSTRAINT [ck_desafios_rostro_orden] CHECK (orden IN ('izquierda_derecha', 'derecha_izquierda')),
    CONSTRAINT [ck_desafios_rostro_vigencia] CHECK (vence > emitido AND (usado IS NULL OR usado >= emitido))
);
GO


CREATE TABLE [empleados] (
    [id_empleado] int NOT NULL IDENTITY,
    [rut] varchar(12) NOT NULL,
    [nombre] nvarchar(80) NOT NULL,
    [apellido] nvarchar(80) NOT NULL,
    [telefono] varchar(20) NOT NULL,
    [email] nvarchar(100) NOT NULL,
    [password_hash] varchar(100) NOT NULL,
    [rol] nvarchar(20) NOT NULL DEFAULT N'administrador',
    [activo] bit NOT NULL DEFAULT CAST(1 AS bit),
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_empleados] PRIMARY KEY ([id_empleado]),
    CONSTRAINT [ck_empleados_email] CHECK (email LIKE N'%_@_%._%' AND email NOT LIKE N'% %'),
    CONSTRAINT [ck_empleados_rol] CHECK (rol IN (N'administrador', N'dueño', N'operario'))
);
GO


CREATE TABLE [materiales] (
    [id_material] int NOT NULL IDENTITY,
    [nombre] nvarchar(100) NOT NULL,
    [unidad_medida] nvarchar(30) NOT NULL,
    [costo_unitario_aprox] decimal(12,2) NOT NULL,
    [activo] bit NOT NULL DEFAULT CAST(1 AS bit),
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_materiales] PRIMARY KEY ([id_material]),
    CONSTRAINT [ck_materiales_costo] CHECK (costo_unitario_aprox >= 0),
    CONSTRAINT [ck_materiales_costo_entero] CHECK (costo_unitario_aprox = FLOOR(costo_unitario_aprox)),
    CONSTRAINT [ck_materiales_unidad] CHECK (unidad_medida COLLATE Latin1_General_BIN2 IN (N'm', N'm²', N'L', N'g', N'unidad') AND DATALENGTH(unidad_medida) = DATALENGTH(LTRIM(RTRIM(unidad_medida))))
);
GO


CREATE TABLE [resumen_resenas_google] (
    [id_resumen] int NOT NULL,
    [nota_promedio] decimal(2,1) NULL,
    [total_resenas] int NULL,
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_resumen_resenas_google] PRIMARY KEY ([id_resumen]),
    CONSTRAINT [ck_resumen_resenas_google_nota] CHECK ([nota_promedio] IS NULL OR [nota_promedio] BETWEEN 1.0 AND 5.0),
    CONSTRAINT [ck_resumen_resenas_google_total] CHECK ([total_resenas] IS NULL OR [total_resenas] > 0),
    CONSTRAINT [ck_resumen_resenas_google_unico] CHECK ([id_resumen] = 1)
);
GO


CREATE TABLE [testimonios] (
    [id_testimonio] int NOT NULL IDENTITY,
    [autor] nvarchar(80) NOT NULL,
    [fecha] date NOT NULL,
    [texto] nvarchar(600) NULL,
    [estrellas] tinyint NOT NULL,
    [publicado] bit NOT NULL,
    [fecha_registro] datetimeoffset(0) NOT NULL DEFAULT (SYSDATETIMEOFFSET()),
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_testimonios] PRIMARY KEY ([id_testimonio]),
    CONSTRAINT [ck_testimonios_estrellas] CHECK ([estrellas] BETWEEN 1 AND 5)
);
GO


CREATE TABLE [trayectoria_taller] (
    [id_trayectoria] int NOT NULL,
    [formacion] nvarchar(400) NULL,
    [anio_inicio_oficio] smallint NULL,
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_trayectoria_taller] PRIMARY KEY ([id_trayectoria]),
    CONSTRAINT [ck_trayectoria_unica] CHECK (id_trayectoria = 1)
);
GO


CREATE TABLE [calibracion_rostro] (
    [id_medicion] int NOT NULL IDENTITY,
    [id_empleado] int NOT NULL,
    [etiqueta] varchar(12) NOT NULL,
    [distancia_frente] float NOT NULL,
    [distancia_primer_giro] float NOT NULL,
    [distancia_segundo_giro] float NOT NULL,
    [distancia_max_entre_capturas] float NOT NULL,
    [giro_frente] float NOT NULL,
    [giro_primero] float NOT NULL,
    [giro_segundo] float NOT NULL,
    [umbral_vigente] float NOT NULL,
    [id_empleado_registra] int NOT NULL,
    [fecha] datetimeoffset(0) NOT NULL,
    CONSTRAINT [pk_calibracion_rostro] PRIMARY KEY ([id_medicion]),
    CONSTRAINT [ck_calibracion_rostro_etiqueta] CHECK (etiqueta IN ('propio', 'otra_persona')),
    CONSTRAINT [fk_calibracion_rostro_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_calibracion_rostro_registra] FOREIGN KEY ([id_empleado_registra]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [cartel_digital] (
    [id_cartel] int NOT NULL,
    [abierto_en_local] bit NOT NULL DEFAULT CAST(1 AS bit),
    [mensaje_estado] nvarchar(250) NOT NULL DEFAULT N'Local abierto y atendiendo',
    [tiempo_estimado_regreso] nvarchar(100) NULL,
    [fecha_ultima_modificacion] datetime2(0) NOT NULL DEFAULT (CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time')),
    [id_empleado_modifica] int NULL,
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_cartel_digital] PRIMARY KEY ([id_cartel]),
    CONSTRAINT [ck_cartel_unico] CHECK (id_cartel = 1),
    CONSTRAINT [fk_cartel_digital_empleado] FOREIGN KEY ([id_empleado_modifica]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [codigo_qr_local] (
    [id_qr] int NOT NULL,
    [codigo] nvarchar(32) NOT NULL,
    [fecha_generacion] datetime2(0) NOT NULL,
    [id_empleado_genera] int NULL,
    CONSTRAINT [pk_codigo_qr_local] PRIMARY KEY ([id_qr]),
    CONSTRAINT [fk_codigo_qr_local_empleado] FOREIGN KEY ([id_empleado_genera]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [codigos_cuenta] (
    [id_codigo] bigint NOT NULL IDENTITY,
    [id_cliente] int NULL,
    [id_empleado] int NULL,
    [proposito] varchar(20) NOT NULL,
    [hash_codigo] char(64) NOT NULL,
    [correo] nvarchar(254) NOT NULL,
    [fecha_creacion] datetimeoffset(0) NOT NULL,
    [fecha_expiracion] datetimeoffset(0) NOT NULL,
    [fecha_uso] datetimeoffset(0) NULL,
    [intentos] int NOT NULL DEFAULT 0,
    CONSTRAINT [pk_codigos_cuenta] PRIMARY KEY ([id_codigo]),
    CONSTRAINT [ck_codigos_cuenta_intentos] CHECK (intentos >= 0),
    CONSTRAINT [ck_codigos_cuenta_proposito] CHECK (proposito IN ('verificacion_correo', 'recuperacion')),
    CONSTRAINT [ck_codigos_cuenta_titular] CHECK ((CASE WHEN id_cliente IS NULL THEN 0 ELSE 1 END) + (CASE WHEN id_empleado IS NULL THEN 0 ELSE 1 END) = 1),
    CONSTRAINT [fk_codigos_cuenta_cliente] FOREIGN KEY ([id_cliente]) REFERENCES [clientes] ([id_cliente]) ON DELETE CASCADE,
    CONSTRAINT [fk_codigos_cuenta_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]) ON DELETE CASCADE
);
GO


CREATE TABLE [consentimientos] (
    [id_consentimiento] int NOT NULL IDENTITY,
    [id_cliente] int NULL,
    [id_empleado] int NULL,
    [referencia_envio] varchar(64) NULL,
    [tipo] varchar(20) NOT NULL,
    [version_documento] varchar(20) NOT NULL,
    [fecha_aceptacion] datetimeoffset(0) NOT NULL DEFAULT (SYSDATETIMEOFFSET()),
    [fecha_revocacion] datetimeoffset(0) NULL,
    CONSTRAINT [pk_consentimientos] PRIMARY KEY ([id_consentimiento]),
    CONSTRAINT [ck_consentimientos_revocacion] CHECK (fecha_revocacion IS NULL OR fecha_revocacion >= fecha_aceptacion),
    CONSTRAINT [ck_consentimientos_tipo] CHECK (tipo IN ('privacidad', 'terminos', 'marketing', 'cookies', 'avisos_estado')),
    CONSTRAINT [ck_consentimientos_titular] CHECK ((CASE WHEN id_cliente IS NULL THEN 0 ELSE 1 END) + (CASE WHEN id_empleado IS NULL THEN 0 ELSE 1 END) + (CASE WHEN referencia_envio IS NULL THEN 0 ELSE 1 END) = 1),
    CONSTRAINT [fk_consentimientos_cliente] FOREIGN KEY ([id_cliente]) REFERENCES [clientes] ([id_cliente]),
    CONSTRAINT [fk_consentimientos_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [correos_salientes] (
    [id_correo] bigint NOT NULL IDENTITY,
    [tipo] varchar(40) NOT NULL,
    [referencia] varchar(64) NULL,
    [destinatarios] nvarchar(1000) NOT NULL,
    [responder_a] nvarchar(254) NULL,
    [asunto] nvarchar(200) NOT NULL,
    [cuerpo_html] nvarchar(max) NOT NULL,
    [cuerpo_texto] nvarchar(max) NOT NULL,
    [estado] varchar(10) NOT NULL DEFAULT 'pendiente',
    [intentos] int NOT NULL,
    [proximo_intento] datetimeoffset(0) NOT NULL,
    [bloqueado_hasta] datetimeoffset(0) NULL,
    [ultimo_error] nvarchar(200) NULL,
    [fecha_creacion] datetimeoffset(0) NOT NULL DEFAULT (SYSDATETIMEOFFSET()),
    [fecha_envio] datetimeoffset(0) NULL,
    [enlace_baja] varchar(400) NULL,
    [revisado] bit NOT NULL DEFAULT CAST(0 AS bit),
    [reenviado_como] bigint NULL,
    [id_empleado_reenvia] int NULL,
    [fecha_reenvio] datetimeoffset(0) NULL,
    CONSTRAINT [pk_correos_salientes] PRIMARY KEY ([id_correo]),
    CONSTRAINT [ck_correos_salientes_estado] CHECK (estado IN ('pendiente', 'enviando', 'enviado', 'fallido')),
    CONSTRAINT [ck_correos_salientes_intentos] CHECK (intentos >= 0),
    CONSTRAINT [fk_correos_salientes_empleado_reenvia] FOREIGN KEY ([id_empleado_reenvia]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [destinatarios_avisos] (
    [id_destinatario] int NOT NULL IDENTITY,
    [correo] nvarchar(254) NOT NULL,
    [estado] varchar(10) NOT NULL,
    [id_reemplaza] int NULL,
    [token_hash] char(64) NULL,
    [vence] datetimeoffset(0) NULL,
    [id_empleado_solicita] int NOT NULL,
    [fecha_solicitud] datetimeoffset(0) NOT NULL,
    [fecha_confirmacion] datetimeoffset(0) NULL,
    [fecha_retiro] datetimeoffset(0) NULL,
    [recibe_en_linea] bit NOT NULL DEFAULT CAST(1 AS bit),
    [recibe_presenciales] bit NOT NULL DEFAULT CAST(0 AS bit),
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_destinatarios_avisos] PRIMARY KEY ([id_destinatario]),
    CONSTRAINT [ck_destinatarios_avisos_correo] CHECK (correo COLLATE Latin1_General_100_BIN2 = LOWER(correo) COLLATE Latin1_General_100_BIN2 AND correo LIKE N'%_@_%._%' AND correo NOT LIKE N'% %'),
    CONSTRAINT [ck_destinatarios_avisos_enlace] CHECK ((estado = 'pendiente' AND token_hash IS NOT NULL AND vence IS NOT NULL) OR (estado <> 'pendiente' AND token_hash IS NULL AND vence IS NULL)),
    CONSTRAINT [ck_destinatarios_avisos_estado] CHECK (estado IN ('pendiente', 'activo', 'retirado', 'cancelado')),
    CONSTRAINT [ck_destinatarios_avisos_preferencia] CHECK (recibe_en_linea = 1 OR recibe_presenciales = 1),
    CONSTRAINT [fk_destinatarios_avisos_empleado] FOREIGN KEY ([id_empleado_solicita]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_destinatarios_avisos_reemplaza] FOREIGN KEY ([id_reemplaza]) REFERENCES [destinatarios_avisos] ([id_destinatario])
);
GO


CREATE TABLE [disponibilidad_empleados] (
    [id_disponibilidad] int NOT NULL IDENTITY,
    [id_empleado] int NOT NULL,
    [dia_semana] tinyint NOT NULL,
    [hora_inicio] time(0) NOT NULL,
    [hora_fin] time(0) NOT NULL,
    CONSTRAINT [pk_disponibilidad_empleados] PRIMARY KEY ([id_disponibilidad]),
    CONSTRAINT [ck_disponibilidad_dia] CHECK (dia_semana BETWEEN 1 AND 7),
    CONSTRAINT [ck_disponibilidad_rango] CHECK (hora_inicio < hora_fin),
    CONSTRAINT [fk_disponibilidad_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [horarios_atencion] (
    [id_horario] int NOT NULL IDENTITY,
    [dia_semana] tinyint NOT NULL,
    [nombre_dia] nvarchar(15) NOT NULL,
    [hora_inicio] time(0) NULL,
    [hora_fin] time(0) NULL,
    [abierto] bit NOT NULL DEFAULT CAST(1 AS bit),
    [id_empleado_modifica] int NULL,
    [fecha_modificacion] datetimeoffset(0) NULL,
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_horarios_atencion] PRIMARY KEY ([id_horario]),
    CONSTRAINT [ck_horarios_cerrado] CHECK (abierto = 1 OR (hora_inicio IS NULL AND hora_fin IS NULL)),
    CONSTRAINT [ck_horarios_dia] CHECK (dia_semana BETWEEN 1 AND 7),
    CONSTRAINT [ck_horarios_rango] CHECK (abierto = 0 OR (hora_inicio IS NOT NULL AND hora_fin IS NOT NULL AND hora_fin > hora_inicio)),
    CONSTRAINT [fk_horarios_empleado_modifica] FOREIGN KEY ([id_empleado_modifica]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [identidades_externas] (
    [id_identidad] int NOT NULL IDENTITY,
    [id_cliente] int NULL,
    [id_empleado] int NULL,
    [proveedor] varchar(20) NOT NULL,
    [sub] varchar(255) COLLATE Latin1_General_BIN2 NOT NULL,
    [correo] nvarchar(254) NOT NULL,
    [fecha_vinculacion] datetimeoffset(0) NOT NULL,
    [fecha_ultimo_ingreso] datetimeoffset(0) NULL,
    CONSTRAINT [pk_identidades_externas] PRIMARY KEY ([id_identidad]),
    CONSTRAINT [ck_identidades_externas_destino] CHECK ((CASE WHEN id_cliente IS NULL THEN 0 ELSE 1 END) + (CASE WHEN id_empleado IS NULL THEN 0 ELSE 1 END) = 1),
    CONSTRAINT [ck_identidades_externas_proveedor] CHECK (proveedor IN ('google')),
    CONSTRAINT [fk_identidades_externas_cliente] FOREIGN KEY ([id_cliente]) REFERENCES [clientes] ([id_cliente]) ON DELETE CASCADE,
    CONSTRAINT [fk_identidades_externas_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]) ON DELETE CASCADE
);
GO


CREATE TABLE [imagenes] (
    [id_imagen] int NOT NULL IDENTITY,
    [clave] char(32) NOT NULL,
    [ancho] int NOT NULL,
    [alto] int NOT NULL,
    [bytes_grande] int NOT NULL,
    [bytes_miniatura] int NOT NULL,
    [es_ejemplo] bit NOT NULL DEFAULT CAST(0 AS bit),
    [id_empleado_sube] int NOT NULL,
    [fecha_subida] datetimeoffset(0) NOT NULL DEFAULT (SYSDATETIMEOFFSET()),
    CONSTRAINT [pk_imagenes] PRIMARY KEY ([id_imagen]),
    CONSTRAINT [ck_imagenes_medidas] CHECK (ancho > 0 AND alto > 0 AND bytes_grande > 0 AND bytes_miniatura > 0),
    CONSTRAINT [fk_imagenes_empleado] FOREIGN KEY ([id_empleado_sube]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [rostros_empleado] (
    [id_rostro] int NOT NULL IDENTITY,
    [id_empleado] int NOT NULL,
    [descriptor_cifrado] varbinary(1024) NULL,
    [fecha_consentimiento] datetimeoffset(0) NOT NULL,
    [version_consentimiento] varchar(20) NOT NULL,
    [fecha_revocacion] datetimeoffset(0) NULL,
    [intentos_fallidos] int NOT NULL,
    [bloqueado_hasta] datetimeoffset(0) NULL,
    [token_equipo_hash] varbinary(32) NULL,
    [fecha_autorizacion_equipo] datetimeoffset(0) NULL,
    [descriptor_frente] varbinary(1024) NULL,
    [descriptor_izquierda] varbinary(1024) NULL,
    [descriptor_derecha] varbinary(1024) NULL,
    [id_empleado_registra] int NULL,
    [formato_muestras] tinyint NULL,
    CONSTRAINT [pk_rostros_empleado] PRIMARY KEY ([id_rostro]),
    CONSTRAINT [ck_rostros_empleado_muestras] CHECK ((formato_muestras IS NULL AND descriptor_frente IS NULL AND descriptor_izquierda IS NULL AND descriptor_derecha IS NULL) OR (formato_muestras IN (2, 3) AND ((fecha_revocacion IS NULL AND descriptor_frente IS NOT NULL AND descriptor_izquierda IS NOT NULL AND descriptor_derecha IS NOT NULL) OR (fecha_revocacion IS NOT NULL AND descriptor_frente IS NULL AND descriptor_izquierda IS NULL AND descriptor_derecha IS NULL)))),
    CONSTRAINT [fk_rostros_empleado_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_rostros_empleado_registra] FOREIGN KEY ([id_empleado_registra]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [solicitudes] (
    [id_solicitud] int NOT NULL IDENTITY,
    [id_cliente] int NOT NULL,
    [id_empleado_registra] int NULL,
    [origen] AS CASE WHEN id_empleado_registra IS NULL THEN N'online' ELSE N'presencial' END PERSISTED,
    [descripcion_general] nvarchar(2000) NULL,
    [fecha_solicitud] datetime2(0) NOT NULL DEFAULT (CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time')),
    [estado] nvarchar(15) NOT NULL DEFAULT N'solicitado',
    [motivo_rechazo] nvarchar(500) NULL,
    [eliminado_logico] bit NOT NULL DEFAULT CAST(0 AS bit),
    [fecha_eliminacion_logica] datetime2(0) NULL,
    [row_version] rowversion NOT NULL,
    [huella_ip] char(64) NULL,
    [solicitante_nombre] nvarchar(201) NULL,
    [solicitante_correo] nvarchar(100) NULL,
    [solicitante_correo_clave] nvarchar(100) NULL,
    [solicitante_telefono] varchar(20) NULL,
    [correo_distinto] bit NOT NULL DEFAULT CAST(0 AS bit),
    [telefono_distinto] bit NOT NULL DEFAULT CAST(0 AS bit),
    CONSTRAINT [pk_solicitudes] PRIMARY KEY ([id_solicitud]),
    CONSTRAINT [ck_solicitudes_estado] CHECK (estado IN (N'solicitado', N'cotizado', N'aceptado', N'rechazado')),
    CONSTRAINT [fk_solicitudes_cliente] FOREIGN KEY ([id_cliente]) REFERENCES [clientes] ([id_cliente]) ON DELETE NO ACTION,
    CONSTRAINT [fk_solicitudes_empleado] FOREIGN KEY ([id_empleado_registra]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [tokens_renovacion] (
    [id_token] bigint NOT NULL IDENTITY,
    [id_cliente] int NULL,
    [id_empleado] int NULL,
    [hash_token] char(64) NOT NULL,
    [familia] uniqueidentifier NOT NULL,
    [fecha_creacion] datetimeoffset(0) NOT NULL,
    [fecha_expiracion] datetimeoffset(0) NOT NULL,
    [fecha_uso] datetimeoffset(3) NULL,
    [fecha_revocacion] datetimeoffset(0) NULL,
    CONSTRAINT [pk_tokens_renovacion] PRIMARY KEY ([id_token]),
    CONSTRAINT [ck_tokens_renovacion_titular] CHECK ((CASE WHEN id_cliente IS NULL THEN 0 ELSE 1 END) + (CASE WHEN id_empleado IS NULL THEN 0 ELSE 1 END) = 1),
    CONSTRAINT [fk_tokens_renovacion_cliente] FOREIGN KEY ([id_cliente]) REFERENCES [clientes] ([id_cliente]) ON DELETE CASCADE,
    CONSTRAINT [fk_tokens_renovacion_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]) ON DELETE CASCADE
);
GO


CREATE TABLE [trabajos_exportacion] (
    [id_trabajo] uniqueidentifier NOT NULL,
    [reporte] varchar(20) NOT NULL,
    [formato] varchar(5) NOT NULL,
    [filtros] varchar(1000) NOT NULL,
    [estado] varchar(12) NOT NULL DEFAULT 'pendiente',
    [id_empleado] int NOT NULL,
    [rol_solicitante] nvarchar(20) NOT NULL,
    [fecha_pedido] datetimeoffset(0) NOT NULL,
    [fecha_inicio] datetimeoffset(0) NULL,
    [fecha_termino] datetimeoffset(0) NULL,
    [fecha_vencimiento] datetimeoffset(0) NULL,
    [bloqueado_hasta] datetimeoffset(0) NULL,
    [intentos] tinyint NOT NULL DEFAULT CAST(0 AS tinyint),
    [nombre_archivo] varchar(80) NULL,
    [tamano_bytes] int NULL,
    [filas] int NULL,
    [error] nvarchar(300) NULL,
    [archivo_borrado_en] datetimeoffset(0) NULL,
    CONSTRAINT [pk_trabajos_exportacion] PRIMARY KEY ([id_trabajo]),
    CONSTRAINT [ck_trabajos_exportacion_estado] CHECK (estado IN ('pendiente', 'procesando', 'listo', 'fallido')),
    CONSTRAINT [ck_trabajos_exportacion_fallido] CHECK (estado <> 'fallido' OR error IS NOT NULL),
    CONSTRAINT [ck_trabajos_exportacion_formato] CHECK (formato IN ('xlsx', 'pdf')),
    CONSTRAINT [ck_trabajos_exportacion_intentos] CHECK (intentos >= 0),
    CONSTRAINT [ck_trabajos_exportacion_listo] CHECK (estado <> 'listo' OR (fecha_termino IS NOT NULL AND fecha_vencimiento IS NOT NULL AND nombre_archivo IS NOT NULL AND filas IS NOT NULL)),
    CONSTRAINT [ck_trabajos_exportacion_reporte] CHECK (reporte IN ('dashboard')),
    CONSTRAINT [fk_trabajos_exportacion_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [destinatarios_avisos_historial] (
    [id_historial] int NOT NULL IDENTITY,
    [accion] varchar(12) NOT NULL,
    [correo_enmascarado] nvarchar(254) NOT NULL,
    [id_destinatario] int NULL,
    [id_empleado] int NULL,
    [fecha] datetimeoffset(0) NOT NULL,
    [detalle] nvarchar(300) NULL,
    CONSTRAINT [pk_destinatarios_avisos_historial] PRIMARY KEY ([id_historial]),
    CONSTRAINT [ck_destinatarios_avisos_historial_accion] CHECK (accion IN ('agregar', 'reemplazar', 'confirmar', 'cancelar', 'quitar', 'reenviar', 'probar', 'preferencia')),
    CONSTRAINT [fk_destinatarios_avisos_historial_destino] FOREIGN KEY ([id_destinatario]) REFERENCES [destinatarios_avisos] ([id_destinatario]),
    CONSTRAINT [fk_destinatarios_avisos_historial_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado])
);
GO


CREATE TABLE [categorias] (
    [id_categoria] int NOT NULL IDENTITY,
    [nombre] nvarchar(80) NOT NULL,
    [descripcion] nvarchar(300) NULL,
    [activo] bit NOT NULL DEFAULT CAST(1 AS bit),
    [id_imagen] int NULL,
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_categorias] PRIMARY KEY ([id_categoria]),
    CONSTRAINT [fk_categorias_imagen] FOREIGN KEY ([id_imagen]) REFERENCES [imagenes] ([id_imagen])
);
GO


CREATE TABLE [nosotros_tarjetas] (
    [id_tarjeta] int NOT NULL IDENTITY,
    [orden] tinyint NOT NULL,
    [etiqueta] nvarchar(40) NOT NULL,
    [titulo] nvarchar(60) NOT NULL,
    [texto] nvarchar(400) NOT NULL,
    [id_imagen] int NULL,
    [encuadre] varchar(10) NOT NULL DEFAULT 'centro',
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_nosotros_tarjetas] PRIMARY KEY ([id_tarjeta]),
    CONSTRAINT [ck_nosotros_tarjetas_encuadre] CHECK (encuadre IN ('arriba', 'centro', 'abajo')),
    CONSTRAINT [ck_nosotros_tarjetas_orden] CHECK (orden BETWEEN 1 AND 3),
    CONSTRAINT [fk_nosotros_tarjetas_imagen] FOREIGN KEY ([id_imagen]) REFERENCES [imagenes] ([id_imagen])
);
GO


CREATE TABLE [trayectoria_hitos] (
    [id_hito] int NOT NULL IDENTITY,
    [anio] smallint NOT NULL,
    [titulo] nvarchar(80) NOT NULL,
    [frase] nvarchar(200) NOT NULL,
    [id_imagen] int NULL,
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_trayectoria_hitos] PRIMARY KEY ([id_hito]),
    CONSTRAINT [fk_trayectoria_hitos_imagen] FOREIGN KEY ([id_imagen]) REFERENCES [imagenes] ([id_imagen])
);
GO


CREATE TABLE [adjuntos_solicitud] (
    [id_adjunto] int NOT NULL IDENTITY,
    [id_solicitud] int NULL,
    [id_cliente] int NULL,
    [id_empleado] int NULL,
    [clave] char(32) NOT NULL,
    [tipo] varchar(10) NOT NULL,
    [nombre_original] nvarchar(120) NOT NULL,
    [bytes] int NOT NULL,
    [ancho] int NULL,
    [alto] int NULL,
    [fecha_subida] datetimeoffset(0) NOT NULL,
    [fecha_vinculo] datetimeoffset(0) NULL,
    [numero_letrero] int NULL,
    CONSTRAINT [pk_adjuntos_solicitud] PRIMARY KEY ([id_adjunto]),
    CONSTRAINT [ck_adjuntos_solicitud_autor] CHECK ((CASE WHEN id_cliente IS NULL THEN 0 ELSE 1 END) + (CASE WHEN id_empleado IS NULL THEN 0 ELSE 1 END) = 1),
    CONSTRAINT [ck_adjuntos_solicitud_bytes] CHECK (bytes > 0),
    CONSTRAINT [ck_adjuntos_solicitud_letrero] CHECK (numero_letrero IS NULL OR numero_letrero BETWEEN 1 AND 10),
    CONSTRAINT [ck_adjuntos_solicitud_medidas] CHECK ((tipo = 'imagen' AND ancho > 0 AND alto > 0) OR (tipo <> 'imagen' AND ancho IS NULL AND alto IS NULL)),
    CONSTRAINT [ck_adjuntos_solicitud_tipo] CHECK (tipo IN ('imagen', 'pdf', 'tiff', 'svg', 'eps', 'raw', 'avif')),
    CONSTRAINT [ck_adjuntos_solicitud_vinculo] CHECK ((id_solicitud IS NULL AND fecha_vinculo IS NULL) OR (id_solicitud IS NOT NULL AND fecha_vinculo IS NOT NULL)),
    CONSTRAINT [fk_adjuntos_solicitud_cliente] FOREIGN KEY ([id_cliente]) REFERENCES [clientes] ([id_cliente]),
    CONSTRAINT [fk_adjuntos_solicitud_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_adjuntos_solicitud_solicitud] FOREIGN KEY ([id_solicitud]) REFERENCES [solicitudes] ([id_solicitud]) ON DELETE CASCADE
);
GO


CREATE TABLE [cotizaciones] (
    [id_cotizacion] int NOT NULL IDENTITY,
    [id_solicitud] int NOT NULL,
    [id_empleado] int NOT NULL,
    [fecha_cotizacion] datetime2(0) NOT NULL DEFAULT (CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time')),
    [observaciones] nvarchar(2000) NULL,
    [costo_materiales_total] decimal(12,2) NOT NULL DEFAULT 0.0,
    [costo_mano_obra] decimal(12,2) NOT NULL DEFAULT 0.0,
    [otros_costos] decimal(12,2) NOT NULL DEFAULT 0.0,
    [costo_instalacion] decimal(12,2) NOT NULL DEFAULT 0.0,
    [costo_traslado] decimal(12,2) NOT NULL DEFAULT 0.0,
    [descuento] decimal(12,2) NOT NULL DEFAULT 0.0,
    [descuento_porcentaje] decimal(5,2) NULL,
    [requiere_instalacion] bit NOT NULL DEFAULT CAST(0 AS bit),
    [total_cotizacion] AS CONVERT(DECIMAL(14,2), costo_materiales_total + costo_mano_obra + otros_costos + costo_instalacion + costo_traslado - descuento) PERSISTED,
    [estado] nvarchar(15) NOT NULL DEFAULT N'pendiente',
    [row_version] rowversion NOT NULL,
    [fecha_respuesta] datetimeoffset(0) NULL,
    [via_respuesta] nvarchar(15) NULL,
    [id_empleado_respuesta] int NULL,
    [motivo_rechazo] nvarchar(500) NULL,
    [eliminado_logico] bit NOT NULL DEFAULT CAST(0 AS bit),
    [fecha_eliminacion_logica] datetimeoffset(0) NULL,
    CONSTRAINT [pk_cotizaciones] PRIMARY KEY ([id_cotizacion]),
    CONSTRAINT [ck_cotizaciones_costos] CHECK (costo_materiales_total >= 0 AND costo_mano_obra >= 0 AND otros_costos >= 0 AND costo_instalacion >= 0 AND costo_traslado >= 0 AND descuento >= 0),
    CONSTRAINT [ck_cotizaciones_descuento_porcentaje] CHECK (descuento_porcentaje IS NULL OR (descuento_porcentaje > 0 AND descuento_porcentaje < 100)),
    CONSTRAINT [ck_cotizaciones_estado] CHECK (estado IN (N'pendiente', N'aprobada', N'rechazada')),
    CONSTRAINT [ck_cotizaciones_instalacion] CHECK (requiere_instalacion = 1 OR costo_instalacion = 0),
    CONSTRAINT [ck_cotizaciones_materiales_entero] CHECK (costo_materiales_total = FLOOR(costo_materiales_total)),
    CONSTRAINT [ck_cotizaciones_montos_enteros] CHECK (costo_mano_obra = FLOOR(costo_mano_obra) AND otros_costos = FLOOR(otros_costos) AND costo_instalacion = FLOOR(costo_instalacion) AND costo_traslado = FLOOR(costo_traslado) AND descuento = FLOOR(descuento)),
    CONSTRAINT [ck_cotizaciones_respuesta] CHECK ((CASE WHEN estado = N'pendiente' THEN 1 ELSE 0 END) = (CASE WHEN fecha_respuesta IS NULL THEN 1 ELSE 0 END) AND (CASE WHEN via_respuesta IS NULL THEN 0 ELSE 1 END) = (CASE WHEN fecha_respuesta IS NULL THEN 0 ELSE 1 END)),
    CONSTRAINT [ck_cotizaciones_via] CHECK (via_respuesta IS NULL OR via_respuesta IN (N'cliente_web', N'telefono', N'whatsapp', N'presencial')),
    CONSTRAINT [fk_cotizaciones_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]) ON DELETE NO ACTION,
    CONSTRAINT [fk_cotizaciones_empleado_respuesta] FOREIGN KEY ([id_empleado_respuesta]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_cotizaciones_solicitud] FOREIGN KEY ([id_solicitud]) REFERENCES [solicitudes] ([id_solicitud]) ON DELETE CASCADE
);
GO


CREATE TABLE [solicitudes_historial] (
    [id_historial] int NOT NULL IDENTITY,
    [id_solicitud] int NOT NULL,
    [estado_anterior] nvarchar(15) NULL,
    [estado_nuevo] nvarchar(15) NOT NULL,
    [motivo] nvarchar(500) NULL,
    [id_empleado] int NULL,
    [id_cliente] int NULL,
    [fecha] datetimeoffset(0) NOT NULL,
    CONSTRAINT [pk_solicitudes_historial] PRIMARY KEY ([id_historial]),
    CONSTRAINT [ck_solicitudes_historial_actor] CHECK (id_cliente IS NULL OR id_empleado IS NULL),
    CONSTRAINT [ck_solicitudes_historial_estados] CHECK (estado_nuevo IN (N'solicitado', N'cotizado', N'aceptado', N'rechazado') AND (estado_anterior IS NULL OR estado_anterior IN (N'solicitado', N'cotizado', N'aceptado', N'rechazado'))),
    CONSTRAINT [fk_solicitudes_historial_cliente] FOREIGN KEY ([id_cliente]) REFERENCES [clientes] ([id_cliente]),
    CONSTRAINT [fk_solicitudes_historial_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_solicitudes_historial_solicitud] FOREIGN KEY ([id_solicitud]) REFERENCES [solicitudes] ([id_solicitud]) ON DELETE CASCADE
);
GO


CREATE TABLE [productos] (
    [id_producto] int NOT NULL IDENTITY,
    [id_categoria] int NOT NULL,
    [nombre] nvarchar(100) NOT NULL,
    [descripcion] nvarchar(500) NULL,
    [precio_base_ref] decimal(12,2) NULL,
    [activo] bit NOT NULL DEFAULT CAST(1 AS bit),
    [ancho_min_mm] int NULL,
    [ancho_max_mm] int NULL,
    [alto_min_mm] int NULL,
    [alto_max_mm] int NULL,
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_productos] PRIMARY KEY ([id_producto]),
    CONSTRAINT [ck_productos_medidas] CHECK ((ancho_min_mm IS NULL AND ancho_max_mm IS NULL AND alto_min_mm IS NULL AND alto_max_mm IS NULL) OR (ancho_min_mm > 0 AND ancho_max_mm >= ancho_min_mm AND alto_min_mm > 0 AND alto_max_mm >= alto_min_mm)),
    CONSTRAINT [ck_productos_precio] CHECK (precio_base_ref IS NULL OR precio_base_ref >= 0),
    CONSTRAINT [fk_productos_categoria] FOREIGN KEY ([id_categoria]) REFERENCES [categorias] ([id_categoria]) ON DELETE NO ACTION
);
GO


CREATE TABLE [cotizacion_materiales] (
    [id_cotizacion_material] int NOT NULL IDENTITY,
    [id_cotizacion] int NOT NULL,
    [id_material] int NOT NULL,
    [medida_aplicada] nvarchar(100) NULL,
    [cantidad] decimal(12,4) NOT NULL,
    [costo_unitario] decimal(12,2) NOT NULL,
    [ancho] decimal(10,2) NULL,
    [alto] decimal(10,2) NULL,
    [unidad_medidas] nvarchar(2) NULL,
    [piezas] decimal(10,2) NULL,
    [subtotal] AS CONVERT(DECIMAL(14,2), ROUND(cantidad * costo_unitario, 0)) PERSISTED,
    CONSTRAINT [pk_cotizacion_materiales] PRIMARY KEY ([id_cotizacion_material]),
    CONSTRAINT [ck_cot_mat_cantidad] CHECK (cantidad > 0),
    CONSTRAINT [ck_cot_mat_costo] CHECK (costo_unitario >= 0),
    CONSTRAINT [ck_cot_mat_costo_entero] CHECK (costo_unitario = FLOOR(costo_unitario)),
    CONSTRAINT [ck_cot_mat_medidas] CHECK ((ancho IS NULL OR ancho > 0) AND (alto IS NULL OR alto > 0) AND (piezas IS NULL OR piezas > 0) AND (unidad_medidas IS NULL OR unidad_medidas IN (N'cm', N'm'))),
    CONSTRAINT [fk_cot_mat_cotizacion] FOREIGN KEY ([id_cotizacion]) REFERENCES [cotizaciones] ([id_cotizacion]) ON DELETE CASCADE,
    CONSTRAINT [fk_cot_mat_material] FOREIGN KEY ([id_material]) REFERENCES [materiales] ([id_material]) ON DELETE NO ACTION
);
GO


CREATE TABLE [pedidos] (
    [id_pedido] int NOT NULL IDENTITY,
    [id_solicitud] int NOT NULL,
    [id_cotizacion] int NULL,
    [origen] nvarchar(15) NOT NULL DEFAULT N'cotizacion',
    [id_empleado_responsable] int NOT NULL,
    [fecha_pedido] datetime2(0) NOT NULL DEFAULT (CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time')),
    [fecha_entrega_estimada] datetime2(0) NOT NULL,
    [fecha_entrega_real] datetime2(0) NULL,
    [modalidad_entrega] nvarchar(25) NOT NULL DEFAULT N'retiro_local',
    [requiere_instalacion] bit NOT NULL DEFAULT CAST(0 AS bit),
    [direccion_instalacion] nvarchar(300) NULL,
    [costo_instalacion_adicional] decimal(12,2) NOT NULL DEFAULT 0.0,
    [monto_base_trabajo] decimal(12,2) NOT NULL DEFAULT 0.0,
    [monto_total_final] AS CONVERT(DECIMAL(14,2), monto_base_trabajo + costo_instalacion_adicional) PERSISTED,
    [estado_pedido] nvarchar(15) NOT NULL DEFAULT N'aceptado',
    [monto_abonado] int NOT NULL DEFAULT 0,
    [saldo_pendiente] AS CONVERT(INT, monto_base_trabajo + costo_instalacion_adicional) - monto_abonado PERSISTED,
    [estado_pago] AS CONVERT(NVARCHAR(12), CASE WHEN monto_abonado = 0 THEN N'no_pagado' WHEN monto_abonado >= monto_base_trabajo + costo_instalacion_adicional THEN N'pagado_total' ELSE N'abonado' END) PERSISTED,
    [numero_factura] nvarchar(30) NULL,
    [row_version] rowversion NOT NULL,
    [motivo_anulacion] nvarchar(500) NULL,
    [fecha_anulacion] datetimeoffset(0) NULL,
    [eliminado_logico] bit NOT NULL DEFAULT CAST(0 AS bit),
    [fecha_eliminacion_logica] datetimeoffset(0) NULL,
    CONSTRAINT [pk_pedidos] PRIMARY KEY ([id_pedido]),
    CONSTRAINT [ck_pedidos_anulacion] CHECK ((estado_pedido = N'anulado' AND motivo_anulacion IS NOT NULL AND fecha_anulacion IS NOT NULL) OR (estado_pedido <> N'anulado' AND motivo_anulacion IS NULL AND fecha_anulacion IS NULL)),
    CONSTRAINT [ck_pedidos_costos] CHECK (costo_instalacion_adicional >= 0 AND monto_base_trabajo >= 0),
    CONSTRAINT [ck_pedidos_estado_pedido] CHECK (estado_pedido IN (N'aceptado', N'en_proceso', N'terminado', N'entregado', N'anulado')),
    CONSTRAINT [ck_pedidos_modalidad] CHECK (modalidad_entrega IN (N'retiro_local', N'entrega_domicilio', N'instalacion_terreno')),
    CONSTRAINT [ck_pedidos_monto_abonado] CHECK (monto_abonado >= 0 AND monto_abonado <= monto_base_trabajo + costo_instalacion_adicional),
    CONSTRAINT [ck_pedidos_montos_enteros] CHECK (monto_base_trabajo = FLOOR(monto_base_trabajo) AND costo_instalacion_adicional = FLOOR(costo_instalacion_adicional) AND monto_base_trabajo + costo_instalacion_adicional <= 2000000000),
    CONSTRAINT [ck_pedidos_origen] CHECK (origen IN (N'cotizacion', N'directo')),
    CONSTRAINT [fk_pedidos_cotizacion] FOREIGN KEY ([id_cotizacion]) REFERENCES [cotizaciones] ([id_cotizacion]),
    CONSTRAINT [fk_pedidos_empleado] FOREIGN KEY ([id_empleado_responsable]) REFERENCES [empleados] ([id_empleado]) ON DELETE NO ACTION,
    CONSTRAINT [fk_pedidos_solicitud] FOREIGN KEY ([id_solicitud]) REFERENCES [solicitudes] ([id_solicitud]) ON DELETE NO ACTION
);
GO


CREATE TABLE [catalogo] (
    [id_catalogo] int NOT NULL IDENTITY,
    [id_producto] int NOT NULL,
    [id_empleado_creador] int NULL,
    [titulo] nvarchar(120) NOT NULL,
    [descripcion] nvarchar(500) NOT NULL,
    [imagen_url] nvarchar(500) NULL,
    [id_imagen] int NULL,
    [ancho_mm] int NULL,
    [alto_mm] int NULL,
    [precio_referencial] decimal(12,2) NULL,
    [fecha_publicacion] datetime2(0) NOT NULL DEFAULT (CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time')),
    [visible] bit NOT NULL DEFAULT CAST(1 AS bit),
    [incluye_logo_cliente] bit NOT NULL DEFAULT CAST(0 AS bit),
    [id_empleado_autoriza_logo] int NULL,
    [fecha_autorizacion_logo] datetimeoffset(0) NULL,
    [row_version] rowversion NOT NULL,
    CONSTRAINT [pk_catalogo] PRIMARY KEY ([id_catalogo]),
    CONSTRAINT [ck_catalogo_autorizacion_logo] CHECK ((id_empleado_autoriza_logo IS NULL AND fecha_autorizacion_logo IS NULL) OR (id_empleado_autoriza_logo IS NOT NULL AND fecha_autorizacion_logo IS NOT NULL)),
    CONSTRAINT [ck_catalogo_logo] CHECK (visible = 0 OR incluye_logo_cliente = 0 OR fecha_autorizacion_logo IS NOT NULL),
    CONSTRAINT [ck_catalogo_medidas] CHECK ((ancho_mm IS NULL AND alto_mm IS NULL) OR (ancho_mm > 0 AND alto_mm > 0)),
    CONSTRAINT [ck_catalogo_precio] CHECK (precio_referencial IS NULL OR precio_referencial >= 0),
    CONSTRAINT [fk_catalogo_empleado] FOREIGN KEY ([id_empleado_creador]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_catalogo_empleado_autoriza_logo] FOREIGN KEY ([id_empleado_autoriza_logo]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_catalogo_imagen] FOREIGN KEY ([id_imagen]) REFERENCES [imagenes] ([id_imagen]),
    CONSTRAINT [fk_catalogo_producto] FOREIGN KEY ([id_producto]) REFERENCES [productos] ([id_producto]) ON DELETE NO ACTION
);
GO


CREATE TABLE [producto_medidas_fijas] (
    [id_medida] int NOT NULL IDENTITY,
    [id_producto] int NOT NULL,
    [ancho_mm] int NOT NULL,
    [alto_mm] int NOT NULL,
    CONSTRAINT [pk_producto_medidas_fijas] PRIMARY KEY ([id_medida]),
    CONSTRAINT [ck_producto_medidas_fijas] CHECK (ancho_mm > 0 AND alto_mm > 0),
    CONSTRAINT [fk_producto_medidas_fijas_producto] FOREIGN KEY ([id_producto]) REFERENCES [productos] ([id_producto]) ON DELETE CASCADE
);
GO


CREATE TABLE [producto_opciones] (
    [id_opcion] int NOT NULL IDENTITY,
    [id_producto] int NOT NULL,
    [grupo] nvarchar(60) NOT NULL,
    [valor] nvarchar(80) NOT NULL,
    [orden] int NOT NULL,
    CONSTRAINT [pk_producto_opciones] PRIMARY KEY ([id_opcion]),
    CONSTRAINT [fk_producto_opciones_producto] FOREIGN KEY ([id_producto]) REFERENCES [productos] ([id_producto]) ON DELETE CASCADE
);
GO


CREATE TABLE [solicitud_detalles] (
    [id_solicitud_detalle] int NOT NULL IDENTITY,
    [id_solicitud] int NOT NULL,
    [id_producto] int NOT NULL,
    [descripcion] nvarchar(500) NOT NULL,
    [ancho_mm] int NULL,
    [alto_mm] int NULL,
    [cantidad] int NOT NULL DEFAULT 1,
    [area_m2] AS CONVERT(DECIMAL(12,4), CONVERT(BIGINT, ancho_mm) * alto_mm / 1000000.0) PERSISTED,
    [opciones] nvarchar(500) NULL,
    CONSTRAINT [pk_solicitud_detalles] PRIMARY KEY ([id_solicitud_detalle]),
    CONSTRAINT [ck_sol_detalles_cantidad] CHECK (cantidad > 0),
    CONSTRAINT [ck_sol_detalles_medidas] CHECK ((ancho_mm IS NULL AND alto_mm IS NULL) OR (ancho_mm > 0 AND alto_mm > 0)),
    CONSTRAINT [fk_sol_detalles_producto] FOREIGN KEY ([id_producto]) REFERENCES [productos] ([id_producto]) ON DELETE NO ACTION,
    CONSTRAINT [fk_sol_detalles_solicitud] FOREIGN KEY ([id_solicitud]) REFERENCES [solicitudes] ([id_solicitud]) ON DELETE CASCADE
);
GO


CREATE TABLE [pagos] (
    [id_pago] int NOT NULL IDENTITY,
    [id_pedido] int NOT NULL,
    [monto] int NOT NULL,
    [fecha_pago] date NOT NULL DEFAULT (CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time')),
    [medio_pago] nvarchar(15) NOT NULL,
    [observacion] nvarchar(300) NULL,
    [id_empleado_registra] int NOT NULL,
    [fecha_registro] datetime2(0) NOT NULL DEFAULT (CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time')),
    [anulado] bit NOT NULL DEFAULT CAST(0 AS bit),
    [motivo_anulacion] nvarchar(300) NULL,
    [id_empleado_anula] int NULL,
    [fecha_anulacion] datetimeoffset(0) NULL,
    CONSTRAINT [pk_pagos] PRIMARY KEY ([id_pago]),
    CONSTRAINT [ck_pagos_anulacion] CHECK ((anulado = 1 AND motivo_anulacion IS NOT NULL AND id_empleado_anula IS NOT NULL AND fecha_anulacion IS NOT NULL) OR (anulado = 0 AND motivo_anulacion IS NULL AND id_empleado_anula IS NULL AND fecha_anulacion IS NULL)),
    CONSTRAINT [ck_pagos_medio_pago] CHECK (medio_pago IN (N'efectivo', N'transferencia', N'tarjeta_debito', N'tarjeta_credito', N'cheque', N'otro')),
    CONSTRAINT [ck_pagos_monto] CHECK (monto > 0),
    CONSTRAINT [fk_pagos_empleado] FOREIGN KEY ([id_empleado_registra]) REFERENCES [empleados] ([id_empleado]) ON DELETE NO ACTION,
    CONSTRAINT [fk_pagos_empleado_anula] FOREIGN KEY ([id_empleado_anula]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_pagos_pedido] FOREIGN KEY ([id_pedido]) REFERENCES [pedidos] ([id_pedido]) ON DELETE NO ACTION
);
GO


CREATE TABLE [pedidos_historial] (
    [id_historial] int NOT NULL IDENTITY,
    [id_pedido] int NOT NULL,
    [estado_anterior] nvarchar(15) NULL,
    [estado_nuevo] nvarchar(15) NOT NULL,
    [nota] nvarchar(500) NULL,
    [id_empleado] int NOT NULL,
    [fecha] datetimeoffset(0) NOT NULL,
    CONSTRAINT [pk_pedidos_historial] PRIMARY KEY ([id_historial]),
    CONSTRAINT [ck_pedidos_historial_estados] CHECK (estado_nuevo IN (N'aceptado', N'en_proceso', N'terminado', N'entregado', N'anulado') AND (estado_anterior IS NULL OR estado_anterior IN (N'aceptado', N'en_proceso', N'terminado', N'entregado', N'anulado'))),
    CONSTRAINT [fk_pedidos_historial_empleado] FOREIGN KEY ([id_empleado]) REFERENCES [empleados] ([id_empleado]),
    CONSTRAINT [fk_pedidos_historial_pedido] FOREIGN KEY ([id_pedido]) REFERENCES [pedidos] ([id_pedido])
);
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_cartel', N'abierto_en_local', N'id_empleado_modifica', N'mensaje_estado', N'tiempo_estimado_regreso') AND [object_id] = OBJECT_ID(N'[cartel_digital]'))
    SET IDENTITY_INSERT [cartel_digital] ON;
INSERT INTO [cartel_digital] ([id_cartel], [abierto_en_local], [id_empleado_modifica], [mensaje_estado], [tiempo_estimado_regreso])
VALUES (1, CAST(1 AS bit), NULL, N'Local abierto y atendiendo', NULL);
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_cartel', N'abierto_en_local', N'id_empleado_modifica', N'mensaje_estado', N'tiempo_estimado_regreso') AND [object_id] = OBJECT_ID(N'[cartel_digital]'))
    SET IDENTITY_INSERT [cartel_digital] OFF;
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_categoria', N'activo', N'descripcion', N'id_imagen', N'nombre') AND [object_id] = OBJECT_ID(N'[categorias]'))
    SET IDENTITY_INSERT [categorias] ON;
INSERT INTO [categorias] ([id_categoria], [activo], [descripcion], [id_imagen], [nombre])
VALUES (1, CAST(1 AS bit), N'Gigantografías, banners, posteras, pendones, roll up, X banner, demo stand, adhesivos y vinilos', NULL, N'Impresión y publicidad gráfica'),
(2, CAST(1 AS bit), N'Letreros luminosos, letras corpóreas, señalizaciones, caballetes y rotulación vehicular', NULL, N'Letreros y estructuras'),
(3, CAST(1 AS bit), N'Tarjetas de presentación y folletería', NULL, N'Papelería e impresión pequeña'),
(4, CAST(1 AS bit), N'Tazas, poleras, bufandas y llaveros', NULL, N'Estampados y personalización');
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_categoria', N'activo', N'descripcion', N'id_imagen', N'nombre') AND [object_id] = OBJECT_ID(N'[categorias]'))
    SET IDENTITY_INSERT [categorias] OFF;
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_horario', N'abierto', N'dia_semana', N'fecha_modificacion', N'hora_fin', N'hora_inicio', N'id_empleado_modifica', N'nombre_dia') AND [object_id] = OBJECT_ID(N'[horarios_atencion]'))
    SET IDENTITY_INSERT [horarios_atencion] ON;
INSERT INTO [horarios_atencion] ([id_horario], [abierto], [dia_semana], [fecha_modificacion], [hora_fin], [hora_inicio], [id_empleado_modifica], [nombre_dia])
VALUES (1, CAST(1 AS bit), CAST(1 AS tinyint), NULL, '18:30:00', '09:00:00', NULL, N'Lunes'),
(2, CAST(1 AS bit), CAST(2 AS tinyint), NULL, '18:30:00', '09:00:00', NULL, N'Martes'),
(3, CAST(1 AS bit), CAST(3 AS tinyint), NULL, '18:30:00', '09:00:00', NULL, N'Miércoles'),
(4, CAST(1 AS bit), CAST(4 AS tinyint), NULL, '18:30:00', '09:00:00', NULL, N'Jueves'),
(5, CAST(1 AS bit), CAST(5 AS tinyint), NULL, '18:30:00', '09:00:00', NULL, N'Viernes'),
(6, CAST(1 AS bit), CAST(6 AS tinyint), NULL, '14:00:00', '09:00:00', NULL, N'Sábado');
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_horario', N'abierto', N'dia_semana', N'fecha_modificacion', N'hora_fin', N'hora_inicio', N'id_empleado_modifica', N'nombre_dia') AND [object_id] = OBJECT_ID(N'[horarios_atencion]'))
    SET IDENTITY_INSERT [horarios_atencion] OFF;
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_material', N'activo', N'costo_unitario_aprox', N'nombre', N'unidad_medida') AND [object_id] = OBJECT_ID(N'[materiales]'))
    SET IDENTITY_INSERT [materiales] ON;
INSERT INTO [materiales] ([id_material], [activo], [costo_unitario_aprox], [nombre], [unidad_medida])
VALUES (1, CAST(1 AS bit), 12500.0, N'Madera', N'm²'),
(2, CAST(1 AS bit), 8900.0, N'Pintura', N'L'),
(3, CAST(1 AS bit), 6500.0, N'Lienzo PVC', N'm²'),
(4, CAST(1 AS bit), 7200.0, N'Vinilo Adhesivo', N'm²'),
(5, CAST(1 AS bit), 18000.0, N'Plancha Metálica', N'm²');
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_material', N'activo', N'costo_unitario_aprox', N'nombre', N'unidad_medida') AND [object_id] = OBJECT_ID(N'[materiales]'))
    SET IDENTITY_INSERT [materiales] OFF;
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_tarjeta', N'encuadre', N'etiqueta', N'id_imagen', N'orden', N'texto', N'titulo') AND [object_id] = OBJECT_ID(N'[nosotros_tarjetas]'))
    SET IDENTITY_INSERT [nosotros_tarjetas] ON;
INSERT INTO [nosotros_tarjetas] ([id_tarjeta], [encuadre], [etiqueta], [id_imagen], [orden], [texto], [titulo])
VALUES (1, 'centro', N'01 / PROPÓSITO', NULL, CAST(1 AS tinyint), N'Diseñamos y fabricamos publicidad gráfica, letreros, carteles metálicos y lienzos personalizados de alta calidad para empresas y particulares. Ofrecemos soluciones visuales duraderas con una atención directa, cercana y confiable en Los Ángeles.', N'Misión'),
(2, 'centro', N'02 / EL TALLER', NULL, CAST(2 AS tinyint), N'Detrás de Letreros Herrera está Miguel Herrera, su fundador y maestro a cargo. Desde nuestros inicios en Los Ángeles, supervisa personalmente cada etapa: desde la cotización y el diseño hasta la fabricación en taller, asegurando un trato directo y resultados a la medida de cada cliente.', N'Nuestra Historia'),
(3, 'centro', N'03 / FUTURO', NULL, CAST(3 AS tinyint), N'Consolidarnos como el taller de publicidad gráfica referente en la zona, impulsando nuestro crecimiento mediante herramientas digitales que agilicen la gestión y garanticen una atención continua, rápida y sin límites para cada proyecto.', N'Visión');
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_tarjeta', N'encuadre', N'etiqueta', N'id_imagen', N'orden', N'texto', N'titulo') AND [object_id] = OBJECT_ID(N'[nosotros_tarjetas]'))
    SET IDENTITY_INSERT [nosotros_tarjetas] OFF;
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_trayectoria', N'anio_inicio_oficio', N'formacion') AND [object_id] = OBJECT_ID(N'[trayectoria_taller]'))
    SET IDENTITY_INSERT [trayectoria_taller] ON;
INSERT INTO [trayectoria_taller] ([id_trayectoria], [anio_inicio_oficio], [formacion])
VALUES (1, NULL, NULL);
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_trayectoria', N'anio_inicio_oficio', N'formacion') AND [object_id] = OBJECT_ID(N'[trayectoria_taller]'))
    SET IDENTITY_INSERT [trayectoria_taller] OFF;
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_producto', N'activo', N'alto_max_mm', N'alto_min_mm', N'ancho_max_mm', N'ancho_min_mm', N'descripcion', N'id_categoria', N'nombre', N'precio_base_ref') AND [object_id] = OBJECT_ID(N'[productos]'))
    SET IDENTITY_INSERT [productos] ON;
INSERT INTO [productos] ([id_producto], [activo], [alto_max_mm], [alto_min_mm], [ancho_max_mm], [ancho_min_mm], [descripcion], [id_categoria], [nombre], [precio_base_ref])
VALUES (1, CAST(1 AS bit), 50000, 10, 50000, 10, N'Impresión en tela PVC, brillante o mate. Ancho y alto de 1 a 5000 cm', 1, N'Impresión en tela PVC / Gigantografías', NULL),
(2, CAST(1 AS bit), 50000, 10, 50000, 10, N'Tela PVC de 13 onzas o papel vinílico de una micra. Ancho y alto de 1 a 5000 cm', 1, N'Banners', NULL),
(3, CAST(1 AS bit), 2000, 300, 2000, 300, N'Impresión en tela PVC con bastidor. Ancho y alto de 30 a 200 cm', 1, N'Posteras', NULL),
(4, CAST(1 AS bit), 50000, 10, 50000, 10, N'Tela PVC. Ancho y alto de 1 a 5000 cm', 1, N'Pendones', NULL),
(5, CAST(1 AS bit), 3000, 2000, 1500, 800, N'Estructura de aluminio con bolso de transporte. Ancho de 80 a 150 cm y alto de 200 a 300 cm', 1, N'Roll Up / Pendones Roller', NULL),
(6, CAST(1 AS bit), NULL, NULL, NULL, NULL, N'Estructura de aluminio con bolso de transporte. Medida única: 80 x 200 cm', 1, N'X Banner / banner araña', NULL),
(7, CAST(1 AS bit), NULL, NULL, NULL, NULL, N'Marco de aluminio con gráfica en tela PVC. Medida única: 300 x 300 cm', 1, N'Demo Stand', NULL),
(8, CAST(1 AS bit), 50000, 10, 50000, 10, N'Material según la variante elegida. Ancho y alto de 1 a 5000 cm', 1, N'Adhesivos y vinilos', NULL),
(9, CAST(1 AS bit), 2000, 10, 2000, 10, N'Plancha galvanizada con iluminación LED y estructura metálica. Ancho y alto de 1 a 200 cm', 2, N'Letreros luminosos', NULL),
(10, CAST(1 AS bit), 2000, 10, 2000, 10, N'Con iluminación LED. Ancho y alto de 1 a 200 cm', 2, N'Letras corpóreas', NULL),
(11, CAST(1 AS bit), NULL, NULL, NULL, NULL, N'Material y soporte en zincalum, diseño predeterminado', 2, N'Señalizaciones', NULL),
(12, CAST(1 AS bit), NULL, NULL, NULL, NULL, N'Gráfica en tela PVC sobre estructura de madera. Medidas disponibles: 100 x 50, 120 x 60 y 150 x 80 cm', 2, N'Caballete publicitario / Paloma', NULL),
(13, CAST(1 AS bit), 50000, 10, 50000, 10, N'Diseño del cliente. Ancho y alto de 1 a 5000 cm', 2, N'Rotulación vehicular y general', NULL),
(14, CAST(1 AS bit), NULL, NULL, NULL, NULL, N'Opalina lisa, una cara. Medida única: 9 x 5,5 cm', 3, N'Tarjetas de presentación', NULL),
(15, CAST(1 AS bit), NULL, NULL, NULL, NULL, N'Couché de 130 gramos, una cara. Tamaños: 10 x 15, 21 x 15 y 21 x 29,7 cm', 3, N'Flyers / Folletería', NULL),
(16, CAST(1 AS bit), NULL, NULL, NULL, NULL, N'Material según el producto. Indica la ubicación del estampado en la descripción', 4, N'Estampados', NULL);
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_producto', N'activo', N'alto_max_mm', N'alto_min_mm', N'ancho_max_mm', N'ancho_min_mm', N'descripcion', N'id_categoria', N'nombre', N'precio_base_ref') AND [object_id] = OBJECT_ID(N'[productos]'))
    SET IDENTITY_INSERT [productos] OFF;
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_medida', N'alto_mm', N'ancho_mm', N'id_producto') AND [object_id] = OBJECT_ID(N'[producto_medidas_fijas]'))
    SET IDENTITY_INSERT [producto_medidas_fijas] ON;
INSERT INTO [producto_medidas_fijas] ([id_medida], [alto_mm], [ancho_mm], [id_producto])
VALUES (1, 2000, 800, 6),
(2, 3000, 3000, 7),
(3, 500, 1000, 12),
(4, 600, 1200, 12),
(5, 800, 1500, 12),
(6, 55, 90, 14),
(7, 150, 100, 15),
(8, 150, 210, 15),
(9, 297, 210, 15);
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_medida', N'alto_mm', N'ancho_mm', N'id_producto') AND [object_id] = OBJECT_ID(N'[producto_medidas_fijas]'))
    SET IDENTITY_INSERT [producto_medidas_fijas] OFF;
GO


IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_opcion', N'grupo', N'id_producto', N'orden', N'valor') AND [object_id] = OBJECT_ID(N'[producto_opciones]'))
    SET IDENTITY_INSERT [producto_opciones] ON;
INSERT INTO [producto_opciones] ([id_opcion], [grupo], [id_producto], [orden], [valor])
VALUES (1, N'Acabado', 1, 1, N'Brillante'),
(2, N'Acabado', 1, 2, N'Mate'),
(3, N'Diseño', 1, 1, N'Del cliente'),
(4, N'Diseño', 1, 2, N'Desarrollado por la oficina'),
(5, N'Material', 2, 1, N'Tela PVC de 13 onzas'),
(6, N'Material', 2, 2, N'Papel vinílico de una micra'),
(7, N'Terminaciones', 2, 1, N'Ojetillos con refuerzo perimetral'),
(8, N'Terminaciones', 2, 2, N'Solo tela impresa'),
(9, N'Diseño', 2, 1, N'Del cliente'),
(10, N'Diseño', 2, 2, N'Desarrollado por la oficina'),
(11, N'Bastidor', 3, 1, N'Madera'),
(12, N'Bastidor', 3, 2, N'Metálico'),
(13, N'Diseño', 3, 1, N'Del cliente'),
(14, N'Diseño', 3, 2, N'Desarrollado por la oficina'),
(15, N'Terminaciones', 4, 1, N'Ojetillos'),
(16, N'Terminaciones', 4, 2, N'Bolsillos'),
(17, N'Diseño', 4, 1, N'Del cliente'),
(18, N'Diseño', 4, 2, N'Desarrollado por la oficina'),
(19, N'Diseño', 5, 1, N'Del cliente'),
(20, N'Diseño', 5, 2, N'Desarrollado por la oficina'),
(21, N'Diseño', 6, 1, N'Del cliente'),
(22, N'Diseño', 6, 2, N'Desarrollado por la oficina'),
(23, N'Diseño', 7, 1, N'Del cliente'),
(24, N'Diseño', 7, 2, N'Desarrollado por la oficina'),
(25, N'Variante', 8, 1, N'Stickers'),
(26, N'Variante', 8, 2, N'Vinilo transparente'),
(27, N'Variante', 8, 3, N'Vinilo adhesivo'),
(28, N'Variante', 8, 4, N'Vinilo de recorte'),
(29, N'Variante', 8, 5, N'Vinilo microperforado'),
(30, N'Variante', 8, 6, N'Floor Graphic'),
(31, N'Diseño', 8, 1, N'Del cliente'),
(32, N'Diseño', 8, 2, N'Desarrollado por la oficina'),
(33, N'Diseño', 9, 1, N'Del cliente'),
(34, N'Diseño', 9, 2, N'Desarrollado por la oficina'),
(35, N'Material', 10, 1, N'Acrílico'),
(36, N'Material', 10, 2, N'Aluminio'),
(37, N'Material', 10, 3, N'Madera'),
(38, N'Espesor', 10, 1, N'2 mm'),
(39, N'Espesor', 10, 2, N'3 mm'),
(40, N'Espesor', 10, 3, N'4 mm'),
(41, N'Espesor', 10, 4, N'5 mm'),
(42, N'Espesor', 10, 5, N'6 mm');
INSERT INTO [producto_opciones] ([id_opcion], [grupo], [id_producto], [orden], [valor])
VALUES (43, N'Espesor', 10, 6, N'7 mm'),
(44, N'Espesor', 10, 7, N'8 mm'),
(45, N'Espesor', 10, 8, N'9 mm'),
(46, N'Espesor', 10, 9, N'10 mm'),
(47, N'Diseño', 10, 1, N'Personalizado'),
(48, N'Diseño', 10, 2, N'Tipografía del cliente'),
(49, N'Tipo', 11, 1, N'Vial'),
(50, N'Tipo', 11, 2, N'Industrial'),
(51, N'Diseño', 12, 1, N'Del cliente'),
(52, N'Diseño', 12, 2, N'Desarrollado por la oficina'),
(53, N'Material', 13, 1, N'Vinilo adhesivo'),
(54, N'Material', 13, 2, N'Vinilo de corte'),
(55, N'Material', 13, 3, N'Vinilo microperforado'),
(56, N'Material', 13, 4, N'Vinilo reflectante'),
(57, N'Material', 13, 5, N'Otro (especificar en la descripción)'),
(58, N'Acabado', 14, 1, N'Mate'),
(59, N'Acabado', 14, 2, N'Brillante'),
(60, N'Diseño', 14, 1, N'Del cliente'),
(61, N'Diseño', 14, 2, N'Desarrollado por la oficina'),
(62, N'Diseño', 15, 1, N'Del cliente'),
(63, N'Diseño', 15, 2, N'Desarrollado por la oficina'),
(64, N'Producto', 16, 1, N'Tazas'),
(65, N'Producto', 16, 2, N'Poleras'),
(66, N'Producto', 16, 3, N'Bufandas'),
(67, N'Producto', 16, 4, N'Llaveros'),
(68, N'Técnica de estampado', 16, 1, N'Sublimación'),
(69, N'Técnica de estampado', 16, 2, N'Termotransferencia'),
(70, N'Técnica de estampado', 16, 3, N'DTF'),
(71, N'Diseño', 16, 1, N'Del cliente'),
(72, N'Diseño', 16, 2, N'Desarrollado por la oficina');
IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'id_opcion', N'grupo', N'id_producto', N'orden', N'valor') AND [object_id] = OBJECT_ID(N'[producto_opciones]'))
    SET IDENTITY_INSERT [producto_opciones] OFF;
GO


CREATE INDEX [ix_adjuntos_solicitud_borrador] ON [adjuntos_solicitud] ([id_cliente], [fecha_subida]) WHERE [id_solicitud] IS NULL;
GO


CREATE INDEX [IX_adjuntos_solicitud_id_empleado] ON [adjuntos_solicitud] ([id_empleado]);
GO


CREATE INDEX [ix_adjuntos_solicitud_solicitud] ON [adjuntos_solicitud] ([id_solicitud]) WHERE [id_solicitud] IS NOT NULL;
GO


CREATE UNIQUE INDEX [uq_adjuntos_solicitud_clave] ON [adjuntos_solicitud] ([clave]);
GO


CREATE INDEX [ix_auditoria_cliente] ON [auditoria] ([id_cliente], [fecha] DESC) WHERE [id_cliente] IS NOT NULL;
GO


CREATE INDEX [ix_auditoria_empleado] ON [auditoria] ([id_empleado], [fecha] DESC, [id_auditoria] DESC) WHERE [id_empleado] IS NOT NULL;
GO


CREATE INDEX [ix_auditoria_entidad] ON [auditoria] ([entidad], [id_entidad]);
GO


CREATE INDEX [ix_auditoria_fecha] ON [auditoria] ([fecha] DESC, [id_auditoria] DESC);
GO


CREATE INDEX [ix_auditoria_ip_vigente] ON [auditoria] ([fecha]) WHERE [ip] IS NOT NULL;
GO


CREATE INDEX [ix_calibracion_rostro_empleado] ON [calibracion_rostro] ([id_empleado]);
GO


CREATE INDEX [ix_calibracion_rostro_registra] ON [calibracion_rostro] ([id_empleado_registra]);
GO


CREATE INDEX [IX_cartel_digital_id_empleado_modifica] ON [cartel_digital] ([id_empleado_modifica]);
GO


CREATE INDEX [ix_catalogo_autoriza_logo] ON [catalogo] ([id_empleado_autoriza_logo]);
GO


CREATE INDEX [IX_catalogo_id_empleado_creador] ON [catalogo] ([id_empleado_creador]);
GO


CREATE INDEX [IX_catalogo_id_producto] ON [catalogo] ([id_producto]);
GO


CREATE INDEX [ix_catalogo_imagen] ON [catalogo] ([id_imagen]);
GO


CREATE INDEX [ix_catalogo_visible_producto] ON [catalogo] ([visible], [id_producto]);
GO


CREATE INDEX [ix_categorias_imagen] ON [categorias] ([id_imagen]);
GO


CREATE UNIQUE INDEX [uq_categorias_nombre] ON [categorias] ([nombre]);
GO


CREATE INDEX [ix_claves_idempotencia_vence] ON [claves_idempotencia] ([vence]);
GO


CREATE UNIQUE INDEX [uq_claves_idempotencia] ON [claves_idempotencia] ([clave], [ambito], [tipo_usuario], [id_usuario]);
GO


CREATE UNIQUE INDEX [uq_clientes_email] ON [clientes] ([email]) WHERE [email] IS NOT NULL;
GO


CREATE UNIQUE INDEX [uq_clientes_rut] ON [clientes] ([rut]) WHERE [rut] IS NOT NULL;
GO


CREATE UNIQUE INDEX [uq_clientes_telefono] ON [clientes] ([telefono]);
GO


CREATE INDEX [IX_codigo_qr_local_id_empleado_genera] ON [codigo_qr_local] ([id_empleado_genera]);
GO


CREATE UNIQUE INDEX [ux_codigo_qr_local_codigo] ON [codigo_qr_local] ([codigo]);
GO


CREATE INDEX [ix_codigos_cuenta_cliente] ON [codigos_cuenta] ([id_cliente], [proposito]) WHERE [id_cliente] IS NOT NULL;
GO


CREATE INDEX [ix_codigos_cuenta_empleado] ON [codigos_cuenta] ([id_empleado], [proposito]) WHERE [id_empleado] IS NOT NULL;
GO


CREATE INDEX [ix_codigos_cuenta_expiracion] ON [codigos_cuenta] ([fecha_expiracion]);
GO


CREATE INDEX [ix_codigos_cuenta_hash] ON [codigos_cuenta] ([hash_codigo]);
GO


CREATE INDEX [ix_consentimientos_cliente] ON [consentimientos] ([id_cliente], [tipo]) WHERE [id_cliente] IS NOT NULL;
GO


CREATE INDEX [ix_consentimientos_empleado] ON [consentimientos] ([id_empleado], [tipo]) WHERE [id_empleado] IS NOT NULL;
GO


CREATE INDEX [ix_consentimientos_envio] ON [consentimientos] ([referencia_envio], [tipo]) WHERE [referencia_envio] IS NOT NULL;
GO


CREATE UNIQUE INDEX [uq_consentimientos_cliente_vigente] ON [consentimientos] ([id_cliente], [tipo], [version_documento]) WHERE [id_cliente] IS NOT NULL AND [fecha_revocacion] IS NULL;
GO


CREATE UNIQUE INDEX [uq_consentimientos_empleado_vigente] ON [consentimientos] ([id_empleado], [tipo], [version_documento]) WHERE [id_empleado] IS NOT NULL AND [fecha_revocacion] IS NULL;
GO


CREATE UNIQUE INDEX [uq_consentimientos_envio_vigente] ON [consentimientos] ([referencia_envio], [tipo], [version_documento]) WHERE [referencia_envio] IS NOT NULL AND [fecha_revocacion] IS NULL;
GO


CREATE INDEX [ix_consultas_contacto_bandeja] ON [consultas_contacto] ([revisada], [fecha_recepcion]);
GO


CREATE INDEX [ix_correos_salientes_empleado_reenvia] ON [correos_salientes] ([id_empleado_reenvia]) WHERE [id_empleado_reenvia] IS NOT NULL;
GO


CREATE INDEX [ix_correos_salientes_fallidos] ON [correos_salientes] ([proximo_intento], [revisado]) WHERE [estado] = 'fallido';
GO


CREATE INDEX [ix_correos_salientes_fecha] ON [correos_salientes] ([fecha_creacion]);
GO


CREATE INDEX [ix_correos_salientes_pendientes] ON [correos_salientes] ([estado], [proximo_intento]) WHERE [estado] IN ('pendiente', 'enviando');
GO


CREATE INDEX [ix_correos_salientes_referencia] ON [correos_salientes] ([referencia]) WHERE [referencia] IS NOT NULL;
GO


CREATE INDEX [ix_cot_mat_cotizacion] ON [cotizacion_materiales] ([id_cotizacion]);
GO


CREATE INDEX [IX_cotizacion_materiales_id_material] ON [cotizacion_materiales] ([id_material]);
GO


CREATE INDEX [ix_cotizaciones_empleado_respuesta] ON [cotizaciones] ([id_empleado_respuesta]);
GO


CREATE INDEX [IX_cotizaciones_id_empleado] ON [cotizaciones] ([id_empleado]);
GO


CREATE INDEX [ix_cotizaciones_solicitud] ON [cotizaciones] ([id_solicitud], [estado]);
GO


CREATE UNIQUE INDEX [uq_cotizaciones_una_pendiente] ON [cotizaciones] ([id_solicitud]) WHERE [estado] = N'pendiente' AND [eliminado_logico] = 0;
GO


CREATE INDEX [ix_desafios_rostro_emitido] ON [desafios_rostro] ([emitido]);
GO


CREATE UNIQUE INDEX [uq_desafios_rostro_token] ON [desafios_rostro] ([token_hash]);
GO


CREATE INDEX [ix_destinatarios_avisos_empleado] ON [destinatarios_avisos] ([id_empleado_solicita]);
GO


CREATE INDEX [ix_destinatarios_avisos_reemplaza] ON [destinatarios_avisos] ([id_reemplaza]);
GO


CREATE UNIQUE INDEX [uq_destinatarios_avisos_token] ON [destinatarios_avisos] ([token_hash]) WHERE [token_hash] IS NOT NULL;
GO


CREATE UNIQUE INDEX [uq_destinatarios_avisos_vigente] ON [destinatarios_avisos] ([correo]) WHERE [estado] IN ('activo', 'pendiente');
GO


CREATE INDEX [ix_destinatarios_avisos_historial_destino] ON [destinatarios_avisos_historial] ([id_destinatario], [accion], [fecha]);
GO


CREATE INDEX [ix_destinatarios_avisos_historial_empleado] ON [destinatarios_avisos_historial] ([id_empleado]);
GO


CREATE INDEX [ix_destinatarios_avisos_historial_fecha] ON [destinatarios_avisos_historial] ([fecha]);
GO


CREATE INDEX [ix_disponibilidad_empleado_dia] ON [disponibilidad_empleados] ([id_empleado], [dia_semana]);
GO


CREATE UNIQUE INDEX [uq_empleados_email] ON [empleados] ([email]);
GO


CREATE UNIQUE INDEX [uq_empleados_rut] ON [empleados] ([rut]);
GO


CREATE UNIQUE INDEX [ux_empleados_un_dueno] ON [empleados] ([rol]) WHERE [rol] = N'dueño';
GO


CREATE INDEX [ix_horarios_empleado_modifica] ON [horarios_atencion] ([id_empleado_modifica]);
GO


CREATE UNIQUE INDEX [uq_horarios_dia] ON [horarios_atencion] ([dia_semana]);
GO


CREATE UNIQUE INDEX [uq_identidades_externas_cliente] ON [identidades_externas] ([id_cliente], [proveedor]) WHERE [id_cliente] IS NOT NULL;
GO


CREATE UNIQUE INDEX [uq_identidades_externas_empleado] ON [identidades_externas] ([id_empleado], [proveedor]) WHERE [id_empleado] IS NOT NULL;
GO


CREATE UNIQUE INDEX [uq_identidades_externas_sub] ON [identidades_externas] ([proveedor], [sub]);
GO


CREATE INDEX [ix_imagenes_empleado] ON [imagenes] ([id_empleado_sube]);
GO


CREATE UNIQUE INDEX [uq_imagenes_clave] ON [imagenes] ([clave]);
GO


CREATE UNIQUE INDEX [uq_materiales_nombre] ON [materiales] ([nombre]);
GO


CREATE INDEX [ix_nosotros_tarjetas_imagen] ON [nosotros_tarjetas] ([id_imagen]);
GO


CREATE UNIQUE INDEX [uq_nosotros_tarjetas_orden] ON [nosotros_tarjetas] ([orden]);
GO


CREATE INDEX [ix_pagos_empleado_anula] ON [pagos] ([id_empleado_anula]);
GO


CREATE INDEX [IX_pagos_id_empleado_registra] ON [pagos] ([id_empleado_registra]);
GO


CREATE INDEX [ix_pagos_pedido_fecha] ON [pagos] ([id_pedido], [fecha_pago]);
GO


CREATE INDEX [ix_pedidos_calendario_entrega] ON [pedidos] ([fecha_entrega_estimada], [estado_pedido]);
GO


CREATE INDEX [ix_pedidos_cobranza] ON [pedidos] ([estado_pago], [estado_pedido]) INCLUDE ([saldo_pendiente]);
GO


CREATE INDEX [ix_pedidos_entrega_real] ON [pedidos] ([fecha_entrega_real]) INCLUDE ([fecha_entrega_estimada], [monto_total_final], [id_solicitud]) WHERE [estado_pedido] = N'entregado' AND [eliminado_logico] = 0;
GO


CREATE INDEX [ix_pedidos_fecha_estado] ON [pedidos] ([fecha_pedido], [estado_pedido]);
GO


CREATE INDEX [IX_pedidos_id_empleado_responsable] ON [pedidos] ([id_empleado_responsable]);
GO


CREATE INDEX [ix_pedidos_indicadores_fecha] ON [pedidos] ([fecha_pedido]) INCLUDE ([estado_pedido], [estado_pago], [monto_total_final], [monto_abonado], [saldo_pendiente], [id_solicitud]) WHERE [eliminado_logico] = 0;
GO


CREATE UNIQUE INDEX [uq_pedidos_cotizacion] ON [pedidos] ([id_cotizacion]) WHERE [id_cotizacion] IS NOT NULL;
GO


CREATE UNIQUE INDEX [uq_pedidos_solicitud] ON [pedidos] ([id_solicitud]);
GO


CREATE INDEX [ix_pedidos_historial_empleado] ON [pedidos_historial] ([id_empleado]);
GO


CREATE INDEX [ix_pedidos_historial_pedido] ON [pedidos_historial] ([id_pedido], [fecha]);
GO


CREATE UNIQUE INDEX [uq_producto_medidas_fijas] ON [producto_medidas_fijas] ([id_producto], [ancho_mm], [alto_mm]);
GO


CREATE UNIQUE INDEX [uq_producto_opciones] ON [producto_opciones] ([id_producto], [grupo], [valor]);
GO


CREATE INDEX [ix_productos_categoria] ON [productos] ([id_categoria], [activo]);
GO


CREATE UNIQUE INDEX [uq_productos_nombre] ON [productos] ([nombre]);
GO


CREATE INDEX [ix_rostros_empleado_registra] ON [rostros_empleado] ([id_empleado_registra]);
GO


CREATE UNIQUE INDEX [uq_rostros_empleado_vigente] ON [rostros_empleado] ([id_empleado]) WHERE [fecha_revocacion] IS NULL;
GO


CREATE INDEX [ix_sol_detalles_producto] ON [solicitud_detalles] ([id_producto]);
GO


CREATE INDEX [ix_sol_detalles_solicitud] ON [solicitud_detalles] ([id_solicitud]) INCLUDE ([id_producto], [cantidad]);
GO


CREATE INDEX [ix_solicitudes_cliente] ON [solicitudes] ([id_cliente], [eliminado_logico]);
GO


CREATE INDEX [ix_solicitudes_huella_ip] ON [solicitudes] ([huella_ip], [fecha_solicitud]) WHERE [huella_ip] IS NOT NULL;
GO


CREATE INDEX [IX_solicitudes_id_empleado_registra] ON [solicitudes] ([id_empleado_registra]);
GO


CREATE INDEX [ix_solicitudes_metricas] ON [solicitudes] ([fecha_solicitud], [origen], [estado], [eliminado_logico]);
GO


CREATE INDEX [ix_solicitudes_solicitante_correo_clave] ON [solicitudes] ([solicitante_correo_clave], [fecha_solicitud]) WHERE [solicitante_correo_clave] IS NOT NULL;
GO


CREATE INDEX [IX_solicitudes_historial_id_cliente] ON [solicitudes_historial] ([id_cliente]);
GO


CREATE INDEX [IX_solicitudes_historial_id_empleado] ON [solicitudes_historial] ([id_empleado]);
GO


CREATE INDEX [ix_solicitudes_historial_solicitud] ON [solicitudes_historial] ([id_solicitud], [fecha]);
GO


CREATE INDEX [ix_testimonios_publicado] ON [testimonios] ([publicado], [fecha]);
GO


CREATE INDEX [ix_tokens_renovacion_cliente] ON [tokens_renovacion] ([id_cliente]) WHERE [id_cliente] IS NOT NULL;
GO


CREATE INDEX [ix_tokens_renovacion_empleado] ON [tokens_renovacion] ([id_empleado]) WHERE [id_empleado] IS NOT NULL;
GO


CREATE INDEX [ix_tokens_renovacion_expiracion] ON [tokens_renovacion] ([fecha_expiracion]);
GO


CREATE INDEX [ix_tokens_renovacion_familia] ON [tokens_renovacion] ([familia]);
GO


CREATE UNIQUE INDEX [uq_tokens_renovacion_hash] ON [tokens_renovacion] ([hash_token]);
GO


CREATE INDEX [ix_trabajos_exportacion_empleado] ON [trabajos_exportacion] ([id_empleado], [fecha_pedido]);
GO


CREATE INDEX [ix_trabajos_exportacion_estado] ON [trabajos_exportacion] ([estado], [fecha_pedido]);
GO


CREATE INDEX [ix_trabajos_exportacion_vencimiento] ON [trabajos_exportacion] ([fecha_vencimiento]) WHERE [estado] = 'listo' AND [archivo_borrado_en] IS NULL;
GO


CREATE UNIQUE INDEX [ux_trabajos_exportacion_activo] ON [trabajos_exportacion] ([id_empleado]) WHERE [estado] IN ('pendiente', 'procesando');
GO


CREATE INDEX [ix_trayectoria_hitos_imagen] ON [trayectoria_hitos] ([id_imagen]);
GO


-- -------------------------------------------------------------------------------------
-- 2. Vistas, procedimiento almacenado y triggers (los crean las migraciones; el modelo no los expresa)
-- -------------------------------------------------------------------------------------
-- Lo que el modelo tampoco expresa (migración ObjetosProgramablesV6): el cartel único se crea con
-- id 1 por omisión, y el domingo, cerrado, porque HasData omite los valores false.
ALTER TABLE dbo.cartel_digital ADD CONSTRAINT df_cartel_id DEFAULT (1) FOR id_cartel;
INSERT INTO dbo.horarios_atencion (dia_semana, nombre_dia, hora_inicio, hora_fin, abierto)
VALUES (7, N'Domingo', NULL, NULL, 0);
GO

-- Fase 20 (migraciones PersonalUnDuenoYQr y ResenasDeGoogle): el primer código del QR del local
-- (16 letras y números al azar, en hora de Chile) y la fila única del resumen de reseñas de Google.
INSERT INTO dbo.codigo_qr_local (id_qr, codigo, fecha_generacion)
VALUES (1, LEFT(REPLACE(CONVERT(nvarchar(36), NEWID()), N'-', N''), 16), CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time'));
INSERT INTO dbo.resumen_resenas_google (id_resumen) VALUES (1);
GO

CREATE   VIEW dbo.vw_metricas_conversion_online
AS
SELECT
    YEAR(s.fecha_solicitud)  AS anio,
    MONTH(s.fecha_solicitud) AS mes,
    COUNT(s.id_solicitud)    AS total_solicitudes_online,
    COUNT(p.id_pedido)       AS solicitudes_concretadas_en_pedido,
    CAST(
        CASE WHEN COUNT(s.id_solicitud) = 0 THEN 0
             ELSE (COUNT(p.id_pedido) * 100.0) / COUNT(s.id_solicitud)
        END AS DECIMAL(5,2)
    ) AS porcentaje_conversion
FROM dbo.solicitudes s
LEFT JOIN dbo.pedidos p ON p.id_solicitud = s.id_solicitud AND p.estado_pedido <> N'anulado'
WHERE s.origen = N'online'
GROUP BY YEAR(s.fecha_solicitud), MONTH(s.fecha_solicitud);
GO

CREATE   VIEW dbo.vw_indicadores_pedidos
AS
SELECT
    p.id_pedido,
    p.id_solicitud,
    s.id_cliente,
    s.origen                                  AS origen_solicitud,
    CONVERT(date, p.fecha_pedido)             AS fecha_pedido,
    CONVERT(date, p.fecha_entrega_estimada)   AS fecha_entrega_estimada,
    CONVERT(date, p.fecha_entrega_real)       AS fecha_entrega_real,
    p.estado_pedido,
    p.estado_pago,
    CONVERT(int, p.monto_total_final)         AS monto_total_final,
    p.monto_abonado,
    p.saldo_pendiente
FROM dbo.pedidos p
JOIN dbo.solicitudes s ON s.id_solicitud = p.id_solicitud
WHERE p.eliminado_logico = 0;
GO

CREATE   VIEW dbo.vw_indicadores_solicitudes
AS
SELECT
    s.id_solicitud,
    s.id_cliente,
    s.origen,
    CONVERT(date, s.fecha_solicitud) AS fecha_solicitud,
    (SELECT TOP (1) pr.id_categoria
       FROM dbo.solicitud_detalles d
       JOIN dbo.productos pr ON pr.id_producto = d.id_producto
      WHERE d.id_solicitud = s.id_solicitud
      ORDER BY d.id_solicitud_detalle)         AS id_categoria_principal,
    CONVERT(bit, CASE WHEN EXISTS (SELECT 1 FROM dbo.cotizaciones c
                                    WHERE c.id_solicitud = s.id_solicitud AND c.eliminado_logico = 0)
                      THEN 1 ELSE 0 END)       AS cotizada,
    CONVERT(bit, CASE WHEN EXISTS (SELECT 1 FROM dbo.cotizaciones c
                                    WHERE c.id_solicitud = s.id_solicitud AND c.eliminado_logico = 0
                                      AND c.estado = N'aprobada')
                      THEN 1 ELSE 0 END)       AS aprobada,
    CONVERT(bit, CASE WHEN EXISTS (SELECT 1 FROM dbo.pedidos p
                                    WHERE p.id_solicitud = s.id_solicitud AND p.eliminado_logico = 0
                                      AND p.estado_pedido <> N'anulado')
                      THEN 1 ELSE 0 END)       AS concretada
FROM dbo.solicitudes s
WHERE s.eliminado_logico = 0;
GO

CREATE   VIEW dbo.vw_indicadores_items
AS
SELECT
    d.id_solicitud_detalle,
    p.id_pedido,
    d.id_producto,
    pr.id_categoria,
    d.cantidad,
    CONVERT(decimal(19, 4), p.monto_total_final) * d.cantidad
        / NULLIF(SUM(d.cantidad) OVER (PARTITION BY p.id_pedido), 0) AS monto_asignado
FROM dbo.pedidos p
JOIN dbo.solicitud_detalles d ON d.id_solicitud = p.id_solicitud
JOIN dbo.productos pr ON pr.id_producto = d.id_producto
WHERE p.eliminado_logico = 0;
GO

CREATE   PROCEDURE dbo.sp_depurar_solicitudes_no_concretadas
    @meses_antiguedad INT = 12
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DELETE s
    FROM dbo.solicitudes s
    LEFT JOIN dbo.pedidos p ON p.id_solicitud = s.id_solicitud
    WHERE p.id_pedido IS NULL
      AND (s.eliminado_logico = 1 OR s.estado = N'rechazado')
      AND s.fecha_solicitud < DATEADD(MONTH, -@meses_antiguedad, CONVERT(datetime2(0), SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific SA Standard Time'));
END
GO

CREATE   TRIGGER dbo.trg_cotizacion_materiales_recalcular_total
ON dbo.cotizacion_materiales
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    -- Fase 20 (Fase 5): subtotal ya viene redondeado al peso (ROUND(cantidad * costo_unitario, 0)),
    -- asi que la suma es entera y coincide con la que muestran la ficha, la vista previa y el correo.
    ;WITH cotizaciones_afectadas AS (
        SELECT id_cotizacion FROM inserted
        UNION
        SELECT id_cotizacion FROM deleted
    )
    UPDATE c
       SET costo_materiales_total = ISNULL((
               SELECT SUM(cm.subtotal)
               FROM dbo.cotizacion_materiales cm
               WHERE cm.id_cotizacion = c.id_cotizacion
           ), 0)
      FROM dbo.cotizaciones c
      JOIN cotizaciones_afectadas ca ON ca.id_cotizacion = c.id_cotizacion;
END
GO

CREATE   TRIGGER dbo.trg_auditoria_inmutable ON dbo.auditoria
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    -- Una sentencia que no alcanza ninguna fila no cambia nada: no hay nada que rechazar.
    IF NOT EXISTS (SELECT 1 FROM deleted) RETURN;
    -- Unica excepcion (RNFE01, fase 12B): poner en NULL la IP de filas de mas de 90 dias. Todo lo demas, rechazado.
    IF EXISTS (SELECT 1 FROM inserted)
       AND (SELECT COUNT(*) FROM inserted) = (SELECT COUNT(*) FROM deleted)
       AND NOT EXISTS (SELECT 1 FROM inserted WHERE ip IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM deleted WHERE ip IS NULL OR fecha > DATEADD(DAY, -90, SYSDATETIMEOFFSET()))
       AND NOT EXISTS (SELECT i.id_auditoria, i.fecha, i.id_empleado, i.id_cliente, i.rol, i.entidad, i.id_entidad, i.accion, i.detalle
                         FROM inserted i
                       EXCEPT
                       SELECT d.id_auditoria, d.fecha, d.id_empleado, d.id_cliente, d.rol, d.entidad, d.id_entidad, d.accion, d.detalle
                         FROM deleted d)
    BEGIN
        UPDATE a SET ip = NULL FROM dbo.auditoria a JOIN inserted i ON i.id_auditoria = a.id_auditoria;
        RETURN;
    END;
    THROW 50125, N'La bitácora de auditoría no se modifica ni se borra.', 1;
END
GO

CREATE   TRIGGER dbo.trg_pagos_recalcular_monto_abonado
ON dbo.pagos
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM inserted i JOIN deleted d ON d.id_pago = i.id_pago WHERE d.anulado = 1 AND i.anulado = 0)
        THROW 50080, N'Un abono anulado no se puede reactivar.', 1;

    ;WITH cambios AS (
        SELECT id_pedido, monto FROM inserted WHERE anulado = 0
        UNION ALL
        SELECT id_pedido, -monto FROM deleted WHERE anulado = 0
    ),
    diferencias AS (
        SELECT id_pedido, SUM(monto) AS diferencia
        FROM cambios
        GROUP BY id_pedido
    )
    UPDATE p
       SET monto_abonado = p.monto_abonado + d.diferencia
      FROM dbo.pedidos p
      JOIN diferencias d ON d.id_pedido = p.id_pedido
     WHERE d.diferencia <> 0;
END
GO


-- -------------------------------------------------------------------------------------
-- 3. Historial de migraciones: la API reconoce la base como actualizada
-- -------------------------------------------------------------------------------------
CREATE TABLE [__EFMigrationsHistory] (
    [MigrationId] nvarchar(150) NOT NULL,
    [ProductVersion] nvarchar(32) NOT NULL,
    CONSTRAINT [PK___EFMigrationsHistory] PRIMARY KEY ([MigrationId])
);
GO

INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261106031123_InitialCreateV6', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261106031126_ObjetosProgramablesV6', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261106094459_AgregarRostrosEmpleado', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261112224624_SepararEstadoPedidoYPago', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261113010201_HistorialDePagos', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261113111453_ServiciosComunes', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261113154234_PortadaPublica', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261114002321_CuentasYSesion', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261114035839_SolicitudesYAdjuntos', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261114220104_CotizacionesYPedidos', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261115021638_MantenedoresYAvisos', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261115131307_RostroConPruebaDeVida', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261115151730_RostroMuestrasPorLado', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261116002312_NotificacionesYAuditoria', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261117043056_CatalogoRealDelTaller', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261117044730_IndicadoresDashboard', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261120231956_ExportacionesDeReportes', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261121083930_IngresoConGoogle', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261121161200_GoogleParaPersonal', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261122073024_HoraDeChileEnLaBase', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261210022945_CotizacionInstalacionYTraslado', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261210144152_CotizacionMedidasYDescuento', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261211195710_SolicitanteSinCuenta', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261211215313_SolicitanteCorreoClave', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261211230902_AdjuntosFormatosAmpliados', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261212035654_ContenidoPortada', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261212111839_ResenasDeClientes', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261212140205_UnidadesMaterialesYRedondeoClp', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261212183510_ResenasRetiradas', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261213074836_AdjuntosPorLetrero', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261213084521_CotizacionDescuentoPorcentajeEInstalacion', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261213111734_PersonalUnDuenoYQr', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261213182653_ResenasDeGoogle', N'10.0.11');
INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion]) VALUES (N'20261214030000_ExportacionesSoloDelDashboard', N'10.0.11');
GO
