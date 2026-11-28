'use strict';

const express = require('express');
const { autenticar } = require('../auth');

const router = express.Router();

router.get('/ingresar', (req, res) => {
  if (req.session.usuario) return res.redirect('/');
  return res.render('ingresar', { error: null, titulo: 'Ingresar' });
});

router.post('/ingresar', async (req, res, next) => {
  try {
    const usuario = await autenticar(req.body.cedula, req.body.clave);
    if (!usuario) {
      return res.status(401).render('ingresar', {
        titulo: 'Ingresar',
        error: 'Cédula o contraseña incorrecta.'
      });
    }
    req.session.usuario = usuario;
    return req.session.save(() => res.redirect('/'));
  } catch (error) {
    return next(error);
  }
});

router.post('/salir', (req, res) => {
  req.session.destroy(() => res.redirect('/ingresar'));
});

module.exports = router;
