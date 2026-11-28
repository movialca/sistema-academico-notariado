-- Etapa 1: padrón, cursos y usuarios
-- Todas las personas (maestro, docentes y alumnos) viven en `usuario`,
-- diferenciadas por `rol`, porque las tres ingresan con su cédula.

CREATE TABLE IF NOT EXISTS usuario (
  id              SERIAL PRIMARY KEY,
  cedula          TEXT NOT NULL UNIQUE,
  nombre          TEXT NOT NULL,
  rol             TEXT NOT NULL CHECK (rol IN ('maestro', 'docente', 'alumno')),
  password_hash   TEXT NOT NULL,
  correo          TEXT,
  telefono        TEXT,
  activo          BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS usuario_rol_idx ON usuario (rol);

CREATE TABLE IF NOT EXISTS materia (
  id        SERIAL PRIMARY KEY,
  nombre    TEXT NOT NULL UNIQUE,
  programa  TEXT NOT NULL DEFAULT 'Notariado y Escribanía Pública',
  activo    BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS seccion (
  id      SERIAL PRIMARY KEY,
  nombre  TEXT NOT NULL UNIQUE,
  activo  BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS curso (
  id          SERIAL PRIMARY KEY,
  materia_id  INTEGER NOT NULL REFERENCES materia (id) ON DELETE RESTRICT,
  seccion_id  INTEGER NOT NULL REFERENCES seccion (id) ON DELETE RESTRICT,
  periodo     TEXT NOT NULL,
  cerrado     BOOLEAN NOT NULL DEFAULT FALSE,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (materia_id, seccion_id, periodo)
);

CREATE TABLE IF NOT EXISTS curso_docente (
  curso_id    INTEGER NOT NULL REFERENCES curso (id) ON DELETE CASCADE,
  usuario_id  INTEGER NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
  PRIMARY KEY (curso_id, usuario_id)
);

CREATE TABLE IF NOT EXISTS matricula (
  id          SERIAL PRIMARY KEY,
  curso_id    INTEGER NOT NULL REFERENCES curso (id) ON DELETE CASCADE,
  alumno_id   INTEGER NOT NULL REFERENCES usuario (id) ON DELETE RESTRICT,
  estado      TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'baja')),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (curso_id, alumno_id)
);

CREATE INDEX IF NOT EXISTS matricula_curso_idx ON matricula (curso_id);

-- Sesiones de ingreso (connect-pg-simple)
CREATE TABLE IF NOT EXISTS session (
  sid     VARCHAR NOT NULL COLLATE "default" PRIMARY KEY,
  sess    JSON NOT NULL,
  expire  TIMESTAMP(6) NOT NULL
);

CREATE INDEX IF NOT EXISTS session_expire_idx ON session (expire);
