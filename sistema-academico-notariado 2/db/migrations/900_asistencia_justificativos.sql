CREATE TABLE clase_asistencia (
  id SERIAL PRIMARY KEY,
  curso_id INTEGER NOT NULL REFERENCES curso(id),
  fecha DATE NOT NULL,
  codigo_uno TEXT NOT NULL,
  vence_uno TIMESTAMPTZ NOT NULL,
  codigo_dos TEXT,
  vence_dos TIMESTAMPTZ,
  cerrada BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (curso_id, fecha)
);

CREATE TABLE asistencia_matricula (
  clase_id INTEGER NOT NULL REFERENCES clase_asistencia(id),
  matricula_id INTEGER NOT NULL REFERENCES matricula(id),
  marca_uno TIMESTAMPTZ,
  marca_dos TIMESTAMPTZ,
  intentos_uno INTEGER NOT NULL DEFAULT 0,
  intentos_dos INTEGER NOT NULL DEFAULT 0,
  estado_manual TEXT CHECK (estado_manual IN ('Presente', 'Ausente', 'Justificada')),
  motivo TEXT,
  revisado_por INTEGER REFERENCES usuario(id),
  revisado_en TIMESTAMPTZ,
  PRIMARY KEY (clase_id, matricula_id)
);

CREATE TABLE justificativo_ausencia (
  id SERIAL PRIMARY KEY,
  matricula_id INTEGER NOT NULL REFERENCES matricula(id),
  fecha DATE NOT NULL,
  motivo TEXT NOT NULL,
  archivo_nombre TEXT NOT NULL,
  archivo_datos BYTEA NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  estado TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente', 'Aceptado', 'Rechazado')),
  respuesta TEXT,
  respondido_por INTEGER REFERENCES usuario(id),
  respondido_en TIMESTAMPTZ,
  UNIQUE (matricula_id, fecha)
);
