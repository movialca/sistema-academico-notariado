'use strict';

const express = require('express');
const { filas, unaFila, consultar } = require('../db');
const { requiereRol, requiereCurso, normalizarCedula } = require('../auth');

const router = express.Router();

router.get('/', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const esDocente = req.session.usuario.rol === 'docente';
    const lista = await filas(`
      SELECT c.id, m.nombre AS materia, s.nombre AS seccion, c.periodo, c.cerrado,
             (SELECT count(*) FROM matricula mt JOIN usuario au ON au.id = mt.alumno_id
              WHERE mt.curso_id = c.id AND mt.estado = 'activa' AND NOT au.es_prueba) AS matriculados,
             (SELECT string_agg(u.nombre, ', ') FROM curso_docente cd
                JOIN usuario u ON u.id = cd.usuario_id WHERE cd.curso_id = c.id) AS docentes
        FROM curso c
        JOIN materia m ON m.id = c.materia_id
        JOIN seccion s ON s.id = c.seccion_id
       WHERE ($1::integer IS NULL OR EXISTS (
         SELECT 1 FROM curso_docente cd WHERE cd.curso_id = c.id AND cd.usuario_id = $1
       ))
       ORDER BY c.periodo DESC, m.nombre, s.nombre
    `, [esDocente ? req.session.usuario.id : null]);

    const materias = await filas('SELECT id, nombre FROM materia WHERE activo ORDER BY nombre');
    const secciones = await filas('SELECT id, nombre FROM seccion WHERE activo ORDER BY nombre');

    return res.render('cursos', { titulo: esDocente ? 'Mis cursos' : 'Cursos', lista, materias, secciones });
  } catch (error) {
    return next(error);
  }
});

router.post('/', requiereRol('maestro'), async (req, res, next) => {
  try {
    const { materia_id: materiaId, seccion_id: seccionId } = req.body;
    const periodo = (req.body.periodo || '').trim();

    if (!materiaId || !seccionId || !periodo) {
      req.session.aviso = 'Elegí materia, sección y período.';
      return res.redirect('/cursos');
    }

    const curso = await unaFila(
      `INSERT INTO curso (materia_id, seccion_id, periodo) VALUES ($1, $2, $3)
       ON CONFLICT (materia_id, seccion_id, periodo) DO NOTHING RETURNING id`,
      [materiaId, seccionId, periodo]
    );

    if (!curso) {
      req.session.aviso = 'Ese curso ya existe.';
      return res.redirect('/cursos');
    }

    // Quien lo crea queda a cargo
    await consultar('INSERT INTO curso_docente (curso_id, usuario_id) VALUES ($1, $2)', [
      curso.id,
      req.session.usuario.id
    ]);

    req.session.aviso = 'Curso creado.';
    return res.redirect(`/cursos/${curso.id}`);
  } catch (error) {
    return next(error);
  }
});

router.get('/:id', requiereRol('maestro', 'docente'), requiereCurso('id'), async (req, res, next) => {
  try {
    const curso = await unaFila(
      `SELECT c.id, c.periodo, c.cerrado, m.nombre AS materia, s.nombre AS seccion
         FROM curso c
         JOIN materia m ON m.id = c.materia_id
         JOIN seccion s ON s.id = c.seccion_id
        WHERE c.id = $1`,
      [req.params.id]
    );
    if (!curso) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese curso no existe.' });

    const matriculados = await filas(
      `SELECT mt.id AS matricula_id, mt.estado, u.id AS alumno_id, u.cedula, u.nombre, u.es_prueba, u.telefono, u.correo
         FROM matricula mt
         JOIN usuario u ON u.id = mt.alumno_id
        WHERE mt.curso_id = $1
        ORDER BY u.nombre`,
      [curso.id]
    );

    const docentes = await filas(
      `SELECT u.id, u.nombre, u.rol FROM curso_docente cd
         JOIN usuario u ON u.id = cd.usuario_id
        WHERE cd.curso_id = $1 ORDER BY u.nombre`,
      [curso.id]
    );

    const posiblesDocentes = await filas(
      `SELECT id, nombre FROM usuario
        WHERE rol IN ('maestro', 'docente') AND activo
          AND id NOT IN (SELECT usuario_id FROM curso_docente WHERE curso_id = $1)
        ORDER BY nombre`,
      [curso.id]
    );

    // Cédulas que aparecen en más de un curso: el caso de los alumnos repetidos entre secciones
    const enVariosCursos = req.session.usuario.rol === 'maestro' ? await filas(
      `SELECT u.cedula, u.nombre, count(*) AS cursos
         FROM matricula mt
         JOIN usuario u ON u.id = mt.alumno_id
        WHERE mt.alumno_id IN (SELECT alumno_id FROM matricula WHERE curso_id = $1)
          AND NOT u.es_prueba
        GROUP BY u.cedula, u.nombre
       HAVING count(*) > 1
        ORDER BY u.nombre`,
      [curso.id]
    ) : [];

    return res.render('curso_detalle', {
      titulo: `${curso.materia} · ${curso.seccion}`,
      curso,
      matriculados,
      docentes,
      posiblesDocentes,
      enVariosCursos
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/matricular', requiereRol('maestro'), async (req, res, next) => {
  try {
    const cedula = normalizarCedula(req.body.cedula);
    const alumno = await unaFila("SELECT id, nombre FROM usuario WHERE cedula = $1 AND rol = 'alumno'", [cedula]);

    if (!alumno) {
      req.session.aviso = `No hay ningún alumno con cédula ${cedula || '(vacía)'}.`;
      return res.redirect(`/cursos/${req.params.id}`);
    }

    await consultar(
      `INSERT INTO matricula (curso_id, alumno_id) VALUES ($1, $2)
       ON CONFLICT (curso_id, alumno_id) DO UPDATE SET estado = 'activa'`,
      [req.params.id, alumno.id]
    );

    req.session.aviso = `${alumno.nombre} matriculado.`;
    return res.redirect(`/cursos/${req.params.id}`);
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/baja/:matriculaId', requiereRol('maestro'), async (req, res, next) => {
  try {
    await consultar("UPDATE matricula SET estado = 'baja' WHERE id = $1 AND curso_id = $2", [
      req.params.matriculaId,
      req.params.id
    ]);
    req.session.aviso = 'Matrícula dada de baja.';
    return res.redirect(`/cursos/${req.params.id}`);
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/docente', requiereRol('maestro'), async (req, res, next) => {
  try {
    if (req.body.usuario_id) {
      await consultar(
        "INSERT INTO curso_docente (curso_id, usuario_id) SELECT $1, id FROM usuario WHERE id = $2 AND activo AND rol IN ('docente', 'maestro') ON CONFLICT DO NOTHING",
        [req.params.id, req.body.usuario_id]
      );
      req.session.aviso = 'Docente agregado al curso.';
    }
    return res.redirect(`/cursos/${req.params.id}`);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
