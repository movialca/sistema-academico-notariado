-- Materiales del curso y evaluaciones de selección múltiple.
-- Las tareas y el examen final usan el mismo motor; cambian el tipo y el puntaje.

CREATE TABLE IF NOT EXISTS material (
  id              SERIAL PRIMARY KEY,
  curso_id        INTEGER NOT NULL REFERENCES curso (id) ON DELETE CASCADE,
  titulo          TEXT NOT NULL,
  descripcion     TEXT,
  tipo            TEXT NOT NULL CHECK (tipo IN ('archivo', 'enlace')),
  url             TEXT,
  archivo_nombre  TEXT,
  archivo_mime    TEXT,
  archivo_bytes   INTEGER,
  archivo_datos   BYTEA,
  creado_por      INTEGER REFERENCES usuario (id),
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS material_curso_idx ON material (curso_id);

CREATE TABLE IF NOT EXISTS evaluacion (
  id            SERIAL PRIMARY KEY,
  curso_id      INTEGER NOT NULL REFERENCES curso (id) ON DELETE CASCADE,
  tipo          TEXT NOT NULL CHECK (tipo IN ('tarea', 'final')),
  titulo        TEXT NOT NULL,
  instrucciones TEXT,
  puntaje       INTEGER NOT NULL DEFAULT 10,
  abre_en       TIMESTAMPTZ,
  cierra_en     TIMESTAMPTZ,
  minutos       INTEGER,
  publicada     BOOLEAN NOT NULL DEFAULT FALSE,
  creado_por    INTEGER REFERENCES usuario (id),
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS evaluacion_curso_idx ON evaluacion (curso_id);

CREATE TABLE IF NOT EXISTS pregunta (
  id            SERIAL PRIMARY KEY,
  evaluacion_id INTEGER NOT NULL REFERENCES evaluacion (id) ON DELETE CASCADE,
  orden         INTEGER NOT NULL DEFAULT 0,
  enunciado     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS pregunta_evaluacion_idx ON pregunta (evaluacion_id);

CREATE TABLE IF NOT EXISTS opcion (
  id          SERIAL PRIMARY KEY,
  pregunta_id INTEGER NOT NULL REFERENCES pregunta (id) ON DELETE CASCADE,
  orden       INTEGER NOT NULL DEFAULT 0,
  texto       TEXT NOT NULL,
  es_correcta BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS opcion_pregunta_idx ON opcion (pregunta_id);

CREATE TABLE IF NOT EXISTS intento (
  id            SERIAL PRIMARY KEY,
  evaluacion_id INTEGER NOT NULL REFERENCES evaluacion (id) ON DELETE CASCADE,
  matricula_id  INTEGER NOT NULL REFERENCES matricula (id) ON DELETE CASCADE,
  orden         INTEGER[] NOT NULL DEFAULT '{}',
  iniciado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  enviado_en    TIMESTAMPTZ,
  puntaje       NUMERIC(6,2),
  aciertos      INTEGER,
  UNIQUE (evaluacion_id, matricula_id)
);

CREATE TABLE IF NOT EXISTS respuesta (
  id          SERIAL PRIMARY KEY,
  intento_id  INTEGER NOT NULL REFERENCES intento (id) ON DELETE CASCADE,
  pregunta_id INTEGER NOT NULL REFERENCES pregunta (id) ON DELETE CASCADE,
  opcion_id   INTEGER REFERENCES opcion (id) ON DELETE SET NULL,
  correcta    BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (intento_id, pregunta_id)
);
