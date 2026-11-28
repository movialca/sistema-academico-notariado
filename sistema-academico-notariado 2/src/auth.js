'use strict';

const bcrypt = require('bcryptjs');
const { unaFila } = require('./db');

const RONDAS = 10;

function hashear(clave) {
  return bcrypt.hashSync(String(clave), RONDAS);
}

function verificar(clave, hash) {
  return bcrypt.compareSync(String(clave), hash);
}

/** Deja solo dígitos: "1.234.567" y "1234567" son la misma cédula. */
function normalizarCedula(valor) {
  return String(valor || '').replace(/\D/g, '');
}

async function autenticar(cedula, clave) {
  const limpia = normalizarCedula(cedula);
  if (!limpia) return null;

  const usuario = await unaFila(
    'SELECT id, cedula, nombre, rol, password_hash, activo FROM usuario WHERE cedula = $1',
    [limpia]
  );

  if (!usuario || !usuario.activo) return null;
  if (!verificar(clave, usuario.password_hash)) return null;

  return { id: usuario.id, cedula: usuario.cedula, nombre: usuario.nombre, rol: usuario.rol };
}

function requiereIngreso(req, res, next) {
  if (!req.session.usuario) {
    return res.redirect('/ingresar');
  }
  return next();
}

/** requiereRol('maestro') o requiereRol('maestro', 'docente') */
function requiereRol(...roles) {
  return (req, res, next) => {
    const usuario = req.session.usuario;
    if (!usuario) return res.redirect('/ingresar');
    if (!roles.includes(usuario.rol)) {
      return res.status(403).render('error', {
        usuario,
        titulo: 'Sin permiso',
        mensaje: 'Tu usuario no tiene permiso para esta pantalla.'
      });
    }
    return next();
  };
}

module.exports = { hashear, verificar, normalizarCedula, autenticar, requiereIngreso, requiereRol };
