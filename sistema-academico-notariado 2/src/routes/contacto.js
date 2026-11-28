'use strict';

const express = require('express');
const { randomBytes } = require('node:crypto');
const { unaFila } = require('../db');
const { requiereRol } = require('../auth');
const { numeroWhatsApp, correoValido } = require('../contacto');

const router = express.Router();
router.use(requiereRol('alumno'));
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/', async (req, res) => {
  const datos = await unaFila("SELECT correo, telefono FROM usuario WHERE id=$1 AND rol='alumno' AND activo",
    [req.session.usuario.id]);
  if (!datos) return res.status(403).render('error', { titulo: 'Mis datos de contacto', mensaje: 'Cuenta no disponible.' });
  req.session.tokenContacto ??= randomBytes(24).toString('hex');
  return mostrar(req, res, datos);
});

router.post('/', async (req, res) => {
  if (!req.session.tokenContacto || req.body.token !== req.session.tokenContacto) {
    return res.status(403).render('error', { titulo: 'Mis datos de contacto', mensaje: 'Volvé a abrir Mis datos de contacto e intentá de nuevo.' });
  }
  const correo = typeof req.body.correo === 'string' ? req.body.correo.trim() : '';
  const telefono = typeof req.body.telefono === 'string' ? req.body.telefono.trim() : '';
  const numero = numeroWhatsApp(telefono);
  if (!correoValido(correo) || !numero) {
    return mostrar(req, res.status(400), { correo, telefono }, 'Ingresá un correo válido y un WhatsApp como 0981 123456 o +595 981 123456.');
  }
  const cuenta = await unaFila(
    "UPDATE usuario SET correo=$1, telefono=$2 WHERE id=$3 AND rol='alumno' AND activo RETURNING id",
    [correo, '+' + numero, req.session.usuario.id]);
  if (!cuenta) return res.status(403).render('error', { titulo: 'Mis datos de contacto', mensaje: 'Cuenta no disponible.' });
  req.session.aviso = 'Datos de contacto guardados.';
  return res.redirect(303, '/contacto');
});

function mostrar(req, res, datos, error = null) {
  return res.render('contacto', { titulo: 'Mis datos de contacto', datos, error, token: req.session.tokenContacto });
}

module.exports = router;
