'use strict';

const express = require('express');
const { filas, consultar } = require('../db');
const { requiereRol } = require('../auth');

const router = express.Router();

router.get('/', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const lista = await filas(
      `SELECT m.id, m.nombre, m.programa, m.activo,
              (SELECT count(*) FROM curso c WHERE c.materia_id = m.id) AS cursos
         FROM materia m ORDER BY m.nombre`
    );
    return res.render('materias', { titulo: 'Materias', lista });
  } catch (error) {
    return next(error);
  }
});

router.post('/', requiereRol('maestro'), async (req, res, next) => {
  try {
    const nombre = (req.body.nombre || '').trim();
    if (!nombre) {
      req.session.aviso = 'El nombre de la materia es obligatorio.';
      return res.redirect('/materias');
    }
    await consultar('INSERT INTO materia (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING', [nombre]);
    req.session.aviso = `Materia "${nombre}" guardada.`;
    return res.redirect('/materias');
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
