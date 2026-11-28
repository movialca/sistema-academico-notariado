'use strict';

const express = require('express');
const { filas, consultar } = require('../db');
const { requiereRol } = require('../auth');

const router = express.Router();

router.get('/', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const lista = await filas(
      `SELECT s.id, s.nombre, s.activo,
              (SELECT count(*) FROM curso c WHERE c.seccion_id = s.id) AS cursos
         FROM seccion s ORDER BY s.nombre`
    );
    return res.render('secciones', { titulo: 'Secciones', lista });
  } catch (error) {
    return next(error);
  }
});

router.post('/', requiereRol('maestro'), async (req, res, next) => {
  try {
    const nombre = (req.body.nombre || '').trim();
    if (!nombre) {
      req.session.aviso = 'El nombre de la sección es obligatorio.';
      return res.redirect('/secciones');
    }
    await consultar('INSERT INTO seccion (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING', [nombre]);
    req.session.aviso = `Sección "${nombre}" guardada.`;
    return res.redirect('/secciones');
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
