-- Extiende la Evaluación parcial – Unidades II y III de Derecho Registral II (secciones A, B y C)
-- hasta el lunes 04/01/2027 23:59 (hora de Paraguay), el mismo cierre del Trabajo Final.
DO $$
DECLARE
  cantidad INTEGER;
  autor INTEGER;
BEGIN
  SELECT id INTO autor FROM usuario WHERE rol='maestro' AND activo ORDER BY id LIMIT 1;

  CREATE TEMP TABLE parcial_registral ON COMMIT DROP AS
  SELECT e.id, e.curso_id
    FROM evaluacion e
    JOIN curso c ON c.id=e.curso_id
    JOIN materia m ON m.id=c.materia_id
   WHERE e.titulo='Evaluación parcial – Unidades II y III'
     AND e.tipo='tarea' AND NOT c.cerrado
     AND regexp_replace(lower(btrim(m.nombre)), '[[:space:]]+', ' ', 'g')='derecho registral ii';

  SELECT count(*) INTO cantidad FROM parcial_registral;
  IF cantidad = 0 OR autor IS NULL THEN
    RAISE EXCEPTION 'No se encontró la evaluación parcial de Derecho Registral II o el usuario maestro';
  END IF;

  UPDATE evaluacion e SET cierra_en='2027-01-04 23:59:59-03'::timestamptz, publicada=true
    FROM parcial_registral p WHERE e.id=p.id;

  INSERT INTO aviso_curso (curso_id, autor_id, titulo, mensaje, confirmar, destacado)
  SELECT DISTINCT curso_id, autor, 'Evaluación parcial – Unidades II y III: plazo extendido',
    'Se extendió el plazo de la Evaluación parcial – Unidades II y III. Pueden completarla y enviarla en el Sistema Académico hasta el lunes 4 de enero de 2027 a las 23:59, hora de Paraguay, el mismo día de cierre del Trabajo Final. Quienes ya la enviaron no necesitan hacer nada.',
    true, true
  FROM parcial_registral;
END $$;
