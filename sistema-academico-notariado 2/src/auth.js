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
  const entrada = typeof cedula === 'string' ? cedula.trim().toLowerCase() : '';
  const limpia = /^coord\.[a-z][a-z0-9.-]{2,40}$/.test(entrada) ? entrada : normalizarCedula(entrada);
  if (!limpia) return null;

  const usuario = await unaFila(
    'SELECT id, cedula, nombre, rol, password_hash, activo FROM usuario WHERE cedula = $1',
    [limpia]
  );

  if (!usuario || !usuario.activo) return null;
  if (!verificar(clave, usuario.password_hash)) return null;

  return { id: usuario.id, cedula: usuario.cedula, nombre: usuario.nombre, rol: usuario.rol };
}

async function requiereIngreso(req, res, next) {
  if (!req.session.usuario) {
    return res.redirect('/ingresar');
  }
  if (['docente', 'coordinador'].includes(req.session.usuario.rol) && !res.locals.personalVerificado) {
    const actual = await unaFila(
      'SELECT nombre, cedula FROM usuario WHERE id = $1 AND activo AND rol = $2',
      [req.session.usuario.id, req.session.usuario.rol]
    );
    if (!actual) {
      delete req.session.usuario;
      return res.redirect('/ingresar');
    }
    res.locals.usuario = { ...req.session.usuario, ...actual };
    res.locals.personalVerificado = true;
  }
  return next();
}

async function docenteAsignado(usuario, cursoId) {
  if (usuario.rol === 'maestro') return true;
  if (usuario.rol !== 'docente' || !/^\d{1,10}$/.test(String(cursoId)) || Number(cursoId) > 2147483647) return false;
  return Boolean(await unaFila(
    'SELECT 1 FROM curso_docente WHERE curso_id = $1 AND usuario_id = $2',
    [cursoId, usuario.id]
  ));
}

async function autorizarCurso(req, res, cursoId) {
  if (await docenteAsignado(req.session.usuario, cursoId)) return true;
  res.status(403).render('error', { titulo: 'Sin permiso', mensaje: 'Ese curso no está entre tus asignaciones.' });
  return false;
}

function requiereCurso(parametro) {
  return async (req, res, next) => {
    if (await autorizarCurso(req, res, req.params[parametro])) next();
  };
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

module.exports = { docenteAsignado, autorizarCurso, requiereCurso, hashear, verificar, normalizarCedula, autenticar, requiereIngreso, requiereRol };
