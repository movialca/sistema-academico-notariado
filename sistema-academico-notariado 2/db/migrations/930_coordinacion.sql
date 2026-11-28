ALTER TABLE usuario DROP CONSTRAINT usuario_rol_check;
ALTER TABLE usuario ADD CONSTRAINT usuario_roles_permitidos
  CHECK (rol IN ('maestro','docente','alumno','coordinador'));
ALTER TABLE aviso_curso ADD COLUMN destacado BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE aviso_institucional (
  id SERIAL PRIMARY KEY,
  autor_id INTEGER NOT NULL REFERENCES usuario(id),
  seccion_id INTEGER REFERENCES seccion(id),
  categoria TEXT NOT NULL CHECK (categoria IN ('Suspensión de clases','Solicitud de documentos','Comunicado institucional')),
  titulo TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  publicado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  archivado_en TIMESTAMPTZ
);

UPDATE aviso_curso SET destacado=true
WHERE titulo='Derecho Registral II · Clases virtuales, asistencia y Trabajo Final'
  AND publicado_en='2026-12-15 00:00:00-03'::timestamptz;
