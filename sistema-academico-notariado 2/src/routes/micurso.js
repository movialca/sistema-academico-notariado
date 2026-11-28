'use strict';

const express = require('express');
const { filas, unaFila } = require('../db');
const progreso = require('../progreso');

const router = express.Router();

/** Vista del alumno para un curso: progreso arriba, y tres pestañas. */
router.get('/:cursoId', async (req, res, next) => {
  try {
    const usuario = req.session.usuario;

    const curso = await unaFila(
      `SELECT c.id, c.periodo, m.nombre AS materia, s.nombre AS seccion
         FROM curso c JOIN materia m ON m.id = c.materia_id JOIN seccion s ON s.id = c.seccion_id
        WHERE c.id = $1`,
      [req.params.cursoId]
    );
    if (!curso) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese curso no existe.' });

    const matricula = await unaFila(
      "SELECT id FROM matricula WHERE alumno_id = $1 AND curso_id = $2 AND estado = 'activa'",
      [usuario.id, curso.id]
    );
    if (!matricula) {
      return res.status(403).render('error', { titulo: 'Sin permiso', mensaje: 'No estás matriculado en ese curso.' });
    }

    const pestana = ['materiales', 'tareas', 'final'].includes(req.query.p) ? req.query.p : 'materiales';

    const avance = await progreso.deMatricula(matricula.id, curso.id);

    const materiales = pestana === 'materiales'
      ? await filas(
        `SELECT id, titulo, descripcion, tipo, url, archivo_nombre, archivo_bytes
           FROM material WHERE curso_id = $1 ORDER BY creado_en DESC`,
        [curso.id]
      )
      : [];

    return res.render('mi_curso', { titulo: curso.materia, curso, pestana, avance, materiales });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
