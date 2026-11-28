-- Usuarios de prueba: sirven para revisar las vistas desde el rol alumno,
-- pero quedan fuera de planillas, actas, conteos y cualquier reporte.

ALTER TABLE usuario
  ADD COLUMN IF NOT EXISTS es_prueba BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS usuario_es_prueba_idx ON usuario (es_prueba) WHERE es_prueba;
