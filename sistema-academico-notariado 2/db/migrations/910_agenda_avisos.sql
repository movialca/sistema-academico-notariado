CREATE TABLE agenda_clase (
  id SERIAL PRIMARY KEY,
  curso_id INTEGER NOT NULL REFERENCES curso(id),
  fecha DATE NOT NULL,
  titulo TEXT NOT NULL,
  modalidad TEXT NOT NULL CHECK (modalidad IN ('Presencial', 'Virtual')),
  lugar TEXT NOT NULL DEFAULT '',
  detalle TEXT NOT NULL DEFAULT '',
  meet_uno TEXT NOT NULL DEFAULT '',
  meet_dos TEXT NOT NULL DEFAULT '',
  UNIQUE (curso_id, fecha)
);
CREATE TABLE aviso_curso (
  id SERIAL PRIMARY KEY,
  curso_id INTEGER NOT NULL REFERENCES curso(id),
  autor_id INTEGER NOT NULL REFERENCES usuario(id),
  titulo TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  confirmar BOOLEAN NOT NULL DEFAULT false,
  publicado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX aviso_curso_fecha_idx ON aviso_curso (curso_id, publicado_en DESC);
CREATE TABLE aviso_lectura (
  aviso_id INTEGER NOT NULL REFERENCES aviso_curso(id),
  matricula_id INTEGER NOT NULL REFERENCES matricula(id),
  confirmado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (aviso_id, matricula_id)
);
