ALTER TABLE agenda_clase ADD COLUMN visible_desde TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE agenda_clase ADD COLUMN medio_segundo_bloque BOOLEAN NOT NULL DEFAULT false;

DO $$
DECLARE 
  cantidad INTEGER;
  autor INTEGER;
BEGIN
  CREATE TEMP TABLE destino_registral ON COMMIT DROP AS
  SELECT DISTINCT ON (seccion) id, seccion FROM (
    SELECT c.id, c.periodo,
      regexp_replace(upper(btrim(s.nombre)), '^(RP[ -]?|SECCI[ÓO]N[ ]+)', '') AS seccion
      FROM curso c JOIN materia m ON m.id=c.materia_id JOIN seccion s ON s.id=c.seccion_id
      WHERE NOT c.cerrado AND regexp_replace(lower(btrim(m.nombre)), '[[:space:]]+', ' ', 'g')='derecho registral ii'
  ) candidatos
  WHERE seccion IN ('A','B','C')
  ORDER BY seccion, periodo DESC, id DESC;

  SELECT count(*) INTO cantidad FROM destino_registral;
  SELECT id INTO autor FROM usuario WHERE rol='maestro' AND activo ORDER BY id LIMIT 1;
  IF cantidad <> 3 OR autor IS NULL THEN
    RAISE EXCEPTION 'No se encontraron los tres cursos activos de Derecho Registral II y el usuario maestro';
  END IF;

  DELETE FROM agenda_clase a USING destino_registral d WHERE a.curso_id=d.id AND a.fecha='2026-12-08';

  INSERT INTO agenda_clase (curso_id, fecha, titulo, modalidad, lugar, detalle, meet_uno, meet_dos, visible_desde, medio_segundo_bloque)
  SELECT d.id, a.fecha, 'Derecho Registral II',
    CASE WHEN a.fecha='2026-12-01' AND d.seccion<>'C' THEN 'Presencial' ELSE 'Virtual' END,
    CASE WHEN a.fecha='2026-12-01' AND d.seccion<>'C' THEN 'Aula de posgrado de EDUPCA' ELSE '' END,
    CASE WHEN a.fecha='2026-12-01' THEN 'Presentación del sistema e inicio del módulo. Entrega en EDUPCA del comprobante impreso del examen anterior con las portadas institucionales.'
         WHEN a.fecha='2026-12-29' THEN 'Trabajo Final de 60 puntos: examen de selección múltiple en el Sistema Académico. Imprimí el comprobante y entregalo con las portadas institucionales al comenzar el próximo módulo.'
         ELSE 'Clase virtual para todas las secciones.' END,
    CASE WHEN a.fecha='2026-12-01' AND d.seccion<>'C' THEN '' ELSE 'https://meet.google.com/rhf-giwo-tbv' END,
    CASE WHEN a.fecha='2026-12-01' AND d.seccion<>'C' THEN '' ELSE 'https://meet.google.com/cjz-wfbo-ecr' END,
    '2026-12-15 00:00:00-03'::timestamptz, a.fecha >= DATE '2026-12-15'
  FROM destino_registral d CROSS JOIN (VALUES (DATE '2026-12-01'),(DATE '2026-12-15'),(DATE '2026-12-22'),(DATE '2026-12-29')) a(fecha)
  ON CONFLICT (curso_id,fecha) DO UPDATE SET
    titulo=EXCLUDED.titulo, modalidad=EXCLUDED.modalidad, lugar=EXCLUDED.lugar, detalle=EXCLUDED.detalle,
    meet_uno=EXCLUDED.meet_uno, meet_dos=EXCLUDED.meet_dos, visible_desde=EXCLUDED.visible_desde,
    medio_segundo_bloque=EXCLUDED.medio_segundo_bloque;

  INSERT INTO aviso_curso (curso_id, autor_id, titulo, mensaje, confirmar, publicado_en)
  SELECT id, autor, 'Derecho Registral II · Clases virtuales, asistencia y Trabajo Final',
    'Las próximas clases serán virtuales para todas las secciones los martes 15, 22 y 29 de diciembre de 2026. El martes 8 no habrá clase.'
    || E'\n\n' || 'Primer bloque: 18:00 a 18:55. Segundo bloque: 19:05 a 20:00 (hora de Paraguay). Los enlaces de Meet están en Agenda y avisos.'
    || E'\n\n' || 'Las admisiones al primer bloque se harán hasta las 18:15. Después de ese horario, ingresá al segundo bloque a las 19:05. Si solo registrás asistencia en el segundo bloque, te corresponde la mitad del puntaje de esa clase: 1,25 de 2,5 puntos. Una ausencia justificada y registrada vale 2,5 puntos.'
    || E'\n\n' || 'El 29 de diciembre se rendirá el Trabajo Final de 60 puntos en el Sistema Académico. Al terminar, imprimí el comprobante y entregalo en EDUPCA con las portadas institucionales al iniciar el siguiente módulo.',
    true, '2026-12-15 00:00:00-03'::timestamptz
  FROM destino_registral;
END $$;
