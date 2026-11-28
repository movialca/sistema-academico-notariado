'use strict';

const express = require('express');
const { filas, unaFila } = require('../db');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const usuario = req.session.usuario;

    if (usuario.rol === 'alumno') {
      const misCursos = await filas(
        `SELECT c.id, m.nombre AS materia, s.nombre AS seccion, c.periodo, mat.estado
           FROM matricula mat
           JOIN curso c   ON c.id = mat.curso_id
           JOIN materia m ON m.id = c.materia_id
           JOIN seccion s ON s.id = c.seccion_id
          WHERE mat.alumno_id = $1
          ORDER BY c.periodo DESC, m.nombre`,
        [usuario.id]
      );
      const [proximas, avisos, justificativos] = await Promise.all([
        filas(`SELECT DISTINCT ON (c.id) c.id AS curso_id, m.nombre AS materia, s.nombre AS seccion,
                     a.fecha::text AS dia, a.modalidad,
                     a.fecha <= (now() AT TIME ZONE 'America/Asuncion')::date + 1 AS recordar
                FROM matricula mt JOIN curso c ON c.id = mt.curso_id
                JOIN materia m ON m.id = c.materia_id JOIN seccion s ON s.id = c.seccion_id
                JOIN agenda_clase a ON a.curso_id = c.id
               WHERE mt.alumno_id = $1 AND mt.estado = 'activa'
                 AND a.visible_desde <= now()
                 AND a.fecha >= (now() AT TIME ZONE 'America/Asuncion')::date
               ORDER BY c.id, a.fecha`, [usuario.id]),
        filas(`SELECT a.curso_id, a.titulo, s.nombre AS seccion, a.confirmar, l.confirmado_en
                FROM aviso_curso a JOIN matricula mt ON mt.curso_id = a.curso_id
                JOIN curso c ON c.id = a.curso_id JOIN seccion s ON s.id = c.seccion_id
                LEFT JOIN aviso_lectura l ON l.aviso_id = a.id AND l.matricula_id = mt.id
               WHERE mt.alumno_id = $1 AND mt.estado = 'activa'
               AND a.publicado_en <= now()
               ORDER BY (a.confirmar AND l.confirmado_en IS NULL) DESC, a.publicado_en DESC, a.id DESC
               LIMIT 8`, [usuario.id]),
        filas(`SELECT mt.curso_id, m.nombre AS materia, s.nombre AS seccion, j.fecha::text AS dia, j.estado
                FROM justificativo_ausencia j JOIN matricula mt ON mt.id=j.matricula_id
                JOIN curso c ON c.id=mt.curso_id JOIN materia m ON m.id=c.materia_id
                JOIN seccion s ON s.id=c.seccion_id
               WHERE mt.alumno_id=$1 AND mt.estado='activa' AND j.respondido_en IS NOT NULL
               ORDER BY j.respondido_en DESC, j.id DESC LIMIT 5`, [usuario.id])
      ]);
      proximas.sort((a, b) => a.dia.localeCompare(b.dia));
      return res.render('inicio_alumno', { titulo: 'Mis cursos', misCursos, proximas, avisos, justificativos });
    }

    if (usuario.rol === 'docente') return res.redirect('/cursos');

    // Los usuarios de prueba no entran en ningún conteo ni reporte.
    const resumen = await unaFila(`
      SELECT
        (SELECT count(*) FROM usuario WHERE rol = 'alumno' AND activo AND NOT es_prueba) AS alumnos,
        (SELECT count(*) FROM materia WHERE activo)                    AS materias,
        (SELECT count(*) FROM seccion WHERE activo)                    AS secciones,
        (SELECT count(*) FROM curso)                                   AS cursos
    `);

    const cursos = await filas(`
      SELECT c.id, m.nombre AS materia, s.nombre AS seccion, c.periodo, c.cerrado,
             (SELECT count(*) FROM matricula mt JOIN usuario au ON au.id = mt.alumno_id
                WHERE mt.curso_id = c.id AND mt.estado = 'activa' AND NOT au.es_prueba) AS matriculados
        FROM curso c
        JOIN materia m ON m.id = c.materia_id
        JOIN seccion s ON s.id = c.seccion_id
       ORDER BY c.periodo DESC, m.nombre, s.nombre
    `);

    // Cédulas repetidas: la validación que más problemas evitó en las planillas
    const duplicados = await filas(`
      SELECT cedula, count(*) AS veces, string_agg(nombre, ' / ') AS nombres
        FROM usuario
       WHERE rol = 'alumno' AND NOT es_prueba
       GROUP BY cedula
      HAVING count(*) > 1
    `);

    return res.render('inicio', { titulo: 'Inicio', resumen, cursos, duplicados });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
