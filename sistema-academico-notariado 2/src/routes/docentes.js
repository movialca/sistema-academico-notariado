'use strict';

const express = require('express');
const { filas, unaFila, consultar } = require('../db');
const { requiereRol, normalizarCedula, hashear } = require('../auth');

const router = express.Router();
router.use(requiereRol('maestro'));

router.get('/', async (req, res) => {
  const [docentes, cursos, asignaciones] = await Promise.all([
    filas("SELECT id, nombre, cedula, activo FROM usuario WHERE rol = 'docente' ORDER BY nombre"),
    filas(`SELECT c.id, m.nombre AS materia, s.nombre AS seccion, c.periodo
             FROM curso c JOIN materia m ON m.id = c.materia_id JOIN seccion s ON s.id = c.seccion_id
            ORDER BY c.periodo DESC, m.nombre, s.nombre`),
    filas('SELECT usuario_id, curso_id FROM curso_docente')
  ]);
  return res.render('docentes', { titulo: 'Docentes', docentes, cursos, asignaciones });
});

router.post('/', async (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  const cedula = normalizarCedula(req.body.cedula);
  const clave = String(req.body.clave || '');
  if (!nombre || !cedula || !claveValida(clave)) {
    return volver(req, res, 'Completá nombre, cédula y una contraseña de al menos 12 caracteres (hasta 72 bytes).');
  }

  const docente = await unaFila(
    `INSERT INTO usuario (nombre, cedula, rol, password_hash) VALUES ($1, $2, 'docente', $3)
     ON CONFLICT (cedula) DO NOTHING RETURNING id`,
    [nombre, cedula, hashear(clave)]
  );
  return volver(req, res, docente ? 'Docente creado.' : 'Ya existe una cuenta con esa cédula.');
});

router.post('/:id/editar', async (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  if (!nombre) return volver(req, res, 'Ingresá el nombre del docente.');
  const resultado = await consultar(
    "UPDATE usuario SET nombre = $1, activo = $2 WHERE id = $3 AND rol = 'docente'",
    [nombre, req.body.activo === 'si', req.params.id]
  );
  return volver(req, res, resultado.rowCount ? 'Datos actualizados.' : 'No se encontró el docente.');
});

router.post('/:id/clave', async (req, res) => {
  const clave = String(req.body.clave || '');
  if (!claveValida(clave)) return volver(req, res, 'Ingresá una contraseña de al menos 12 caracteres (hasta 72 bytes).');
  const resultado = await consultar(
    "UPDATE usuario SET password_hash = $1 WHERE id = $2 AND rol = 'docente'",
    [hashear(clave), req.params.id]
  );
  return volver(req, res, resultado.rowCount ? 'Contraseña actualizada.' : 'No se encontró el docente.');
});

router.post('/:id/cursos', async (req, res) => {
  if (req.body.accion === 'quitar') {
    await consultar(
      `DELETE FROM curso_docente cd USING usuario u
        WHERE cd.usuario_id = u.id AND u.rol = 'docente' AND u.id = $1 AND cd.curso_id = $2`,
      [req.params.id, req.body.curso]
    );
    return volver(req, res, 'Asignación retirada.');
  }

  await consultar(
    `INSERT INTO curso_docente (usuario_id, curso_id)
     SELECT u.id, c.id FROM usuario u CROSS JOIN curso c
      WHERE u.id = $1 AND u.rol = 'docente' AND u.activo AND c.id = $2
     ON CONFLICT DO NOTHING`,
    [req.params.id, req.body.curso]
  );
  return volver(req, res, 'Asignaciones actualizadas.');
});

function claveValida(clave) {
  return clave.length >= 12 && Buffer.byteLength(clave) <= 72;
}

function volver(req, res, aviso) {
  req.session.aviso = aviso;
  return res.redirect('/docentes');
}

module.exports = router;
