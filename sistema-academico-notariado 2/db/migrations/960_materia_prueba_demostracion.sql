-- Materia y curso de prueba para mostrar a los alumnos cómo se rinde un examen final.
-- Alumna: Romina Sotelo, C.I. 4618925 (usuario y contraseña: su cédula).
DO $$
DECLARE
  autor INTEGER;
  v_materia INTEGER;
  v_seccion INTEGER;
  v_curso INTEGER;
  v_alumna INTEGER;
  v_ev INTEGER;
  v_preg INTEGER;
BEGIN
  SELECT id INTO autor FROM usuario WHERE rol='maestro' AND activo ORDER BY id LIMIT 1;
  IF autor IS NULL THEN RAISE EXCEPTION 'No hay usuario maestro'; END IF;

  INSERT INTO materia (nombre) VALUES ('Materia Prueba') ON CONFLICT (nombre) DO NOTHING;
  SELECT id INTO v_materia FROM materia WHERE nombre='Materia Prueba';

  INSERT INTO seccion (nombre) VALUES ('Curso Prueba') ON CONFLICT (nombre) DO NOTHING;
  SELECT id INTO v_seccion FROM seccion WHERE nombre='Curso Prueba';

  INSERT INTO curso (materia_id, seccion_id, periodo) VALUES (v_materia, v_seccion, '2026')
    ON CONFLICT (materia_id, seccion_id, periodo) DO NOTHING;
  SELECT id INTO v_curso FROM curso WHERE materia_id=v_materia AND seccion_id=v_seccion AND periodo='2026';

  -- Si la cédula ya existe en el padrón, se respeta su nombre, rol y contraseña actuales.
  INSERT INTO usuario (cedula, nombre, rol, password_hash)
  VALUES ('4618925', 'Romina Sotelo', 'alumno', '$2b$10$ffS8zCUqaceHGwOU5UrgR.fjFZzo.i/rMC.fdoz8QBliAr57P4pEq')
  ON CONFLICT (cedula) DO NOTHING;
  SELECT id INTO v_alumna FROM usuario WHERE cedula='4618925';

  INSERT INTO matricula (curso_id, alumno_id) VALUES (v_curso, v_alumna)
    ON CONFLICT (curso_id, alumno_id) DO UPDATE SET estado='activa';

  -- Los docentes de Derecho Registral II también ven el curso de prueba.
  INSERT INTO curso_docente (curso_id, usuario_id)
  SELECT DISTINCT v_curso, cd.usuario_id
    FROM curso_docente cd JOIN curso c ON c.id=cd.curso_id JOIN materia m ON m.id=c.materia_id
   WHERE m.nombre ILIKE 'derecho registral ii'
  ON CONFLICT DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM evaluacion WHERE curso_id=v_curso AND titulo='Examen final de prueba') THEN
    INSERT INTO evaluacion (curso_id, tipo, titulo, instrucciones, puntaje, abre_en, cierra_en, publicada, creado_por)
    VALUES (v_curso, 'final', 'Examen final de prueba',
      'Examen de demostración, con una sola pregunta, para practicar cómo se rinde en el Sistema Académico. Elegí una opción, enviá el examen e imprimí el comprobante: la primera hoja es la carátula institucional de EDUPCA, ya completada con tus datos.',
      60, now(), NULL, true, autor)
    RETURNING id INTO v_ev;

    INSERT INTO pregunta (evaluacion_id, orden, enunciado)
    VALUES (v_ev, 1, '¿Qué ley crea el Sistema Nacional Unificado Registral y Catastral y el Registro Unificado Nacional (RUN)?')
    RETURNING id INTO v_preg;

    INSERT INTO opcion (pregunta_id, orden, texto, es_correcta) VALUES
      (v_preg, 1, 'Ley N° 608/95', false),
      (v_preg, 2, 'Ley N° 7.424/25', true),
      (v_preg, 3, 'Ley N° 1.034/83', false),
      (v_preg, 4, 'Ley N° 6.446/2019', false);
  END IF;
END $$;
