'use strict';

const express = require('express');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const { enTransaccion } = require('../db');
const { filas, unaFila, consultar } = require('../db');
const { requiereRol, hashear, normalizarCedula } = require('../auth');

const router = express.Router();

// Maestro y docente ven el padrón; solo el maestro lo modifica.
router.get('/', requiereRol('maestro'), async (req, res, next) => {
  try {
    const busqueda = (req.query.q || '').trim();
    const parametros = [];
    let filtro = "WHERE u.rol = 'alumno'";

    if (busqueda) {
      parametros.push(`%${busqueda.toLowerCase()}%`);
      filtro += ` AND (lower(u.nombre) LIKE $1 OR u.cedula LIKE $1)`;
    }

    const alumnos = await filas(
      `SELECT u.id, u.cedula, u.nombre, u.correo, u.activo, u.es_prueba,
              (SELECT count(*) FROM matricula m WHERE m.alumno_id = u.id AND m.estado = 'activa') AS cursos
         FROM usuario u
         ${filtro}
         ORDER BY u.nombre
         LIMIT 500`,
      parametros
    );

    return res.render('alumnos', { titulo: 'Padrón de alumnos', alumnos, busqueda });
  } catch (error) {
    return next(error);
  }
});

router.get('/nuevo', requiereRol('maestro'), (req, res) => {
  res.render('alumno_form', { titulo: 'Nuevo alumno', alumno: null, error: null });
});

router.post('/nuevo', requiereRol('maestro'), async (req, res, next) => {
  try {
    const cedula = normalizarCedula(req.body.cedula);
    const nombre = (req.body.nombre || '').trim();

    if (!cedula || !nombre) {
      return res.status(400).render('alumno_form', {
        titulo: 'Nuevo alumno',
        alumno: req.body,
        error: 'La cédula y el nombre son obligatorios.'
      });
    }

    const existente = await unaFila('SELECT id, nombre, rol FROM usuario WHERE cedula = $1', [cedula]);
    if (existente) {
      return res.status(400).render('alumno_form', {
        titulo: 'Nuevo alumno',
        alumno: req.body,
        error: `Esa cédula ya está registrada a nombre de ${existente.nombre}.`
      });
    }

    await consultar(
      `INSERT INTO usuario (cedula, nombre, rol, password_hash, correo, telefono, es_prueba)
       VALUES ($1, $2, 'alumno', $3, $4, $5, $6)`,
      [
        cedula,
        nombre,
        hashear(cedula),
        (req.body.correo || '').trim() || null,
        (req.body.telefono || '').trim() || null,
        req.body.es_prueba === 'si'
      ]
    );

    req.session.aviso = `Alumno ${nombre} agregado. Su contraseña inicial es su cédula.`;
    return res.redirect('/alumnos');
  } catch (error) {
    return next(error);
  }
});

router.get('/credenciales', requiereRol('maestro'), (req, res) => {
  res.render('credenciales_alumnos', { titulo: 'Credenciales de alumnos' });
});

router.post('/credenciales', requiereRol('maestro'), async (req, res) => {
  if (req.body.confirmacion !== 'RENOVAR') {
    req.session.aviso = 'Escribí RENOVAR para confirmar el cambio de contraseñas.';
    return res.redirect('/alumnos/credenciales');
  }

  const archivo = await enTransaccion(async (cliente) => {
    const { rows: alumnos } = await cliente.query(
      "SELECT id, nombre, cedula FROM usuario WHERE rol = 'alumno' AND activo AND NOT es_prueba ORDER BY nombre FOR UPDATE"
    );
    if (!alumnos.length) return null;

    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Credenciales');
    hoja.addRow(['Alumno', 'Usuario', 'Contraseña']);
    for (const alumno of alumnos) {
      const clave = randomBytes(15).toString('base64url');
      const hash = await bcrypt.hash(clave, 10);
      await cliente.query('UPDATE usuario SET password_hash = $1 WHERE id = $2', [hash, alumno.id]);
      hoja.addRow([alumno.nombre, alumno.cedula, clave]);
    }
    return libro.xlsx.writeBuffer();
  });

  if (!archivo) {
    req.session.aviso = 'No hay alumnos activos para renovar.';
    return res.redirect('/alumnos/credenciales');
  }

  res.set('Cache-Control', 'no-store');
  res.attachment('Credenciales_alumnos.xlsx');
  return res.send(Buffer.from(archivo));
});

router.get('/:id', requiereRol('maestro'), async (req, res, next) => {
  try {
    const alumno = await unaFila(
      "SELECT id, cedula, nombre, correo, telefono, activo, es_prueba FROM usuario WHERE id = $1 AND rol = 'alumno'",
      [req.params.id]
    );
    if (!alumno) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese alumno no existe.' });

    const cursos = await filas(
      `SELECT c.id, m.nombre AS materia, s.nombre AS seccion, c.periodo, mt.estado
         FROM matricula mt
         JOIN curso c   ON c.id = mt.curso_id
         JOIN materia m ON m.id = c.materia_id
         JOIN seccion s ON s.id = c.seccion_id
        WHERE mt.alumno_id = $1
        ORDER BY c.periodo DESC, m.nombre`,
      [alumno.id]
    );

    return res.render('alumno_detalle', { titulo: alumno.nombre, alumno, cursos });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/editar', requiereRol('maestro'), async (req, res, next) => {
  try {
    const nombre = (req.body.nombre || '').trim();
    const cedula = normalizarCedula(req.body.cedula);
    if (!nombre || !cedula) {
      req.session.aviso = 'La cédula y el nombre son obligatorios.';
      return res.redirect(`/alumnos/${req.params.id}`);
    }

    await consultar(
      `UPDATE usuario SET nombre = $1, cedula = $2, correo = $3, telefono = $4
        WHERE id = $5 AND rol = 'alumno'`,
      [nombre, cedula, (req.body.correo || '').trim() || null, (req.body.telefono || '').trim() || null, req.params.id]
    );

    req.session.aviso = 'Datos actualizados.';
    return res.redirect(`/alumnos/${req.params.id}`);
  } catch (error) {
    if (error.code === '23505') {
      req.session.aviso = 'Esa cédula ya pertenece a otra persona.';
      return res.redirect(`/alumnos/${req.params.id}`);
    }
    return next(error);
  }
});

router.post('/:id/clave', requiereRol('maestro'), async (req, res, next) => {
  try {
    const alumno = await unaFila('SELECT cedula FROM usuario WHERE id = $1', [req.params.id]);
    if (!alumno) return res.redirect('/alumnos');
    await consultar('UPDATE usuario SET password_hash = $1 WHERE id = $2', [hashear(alumno.cedula), req.params.id]);
    req.session.aviso = 'Contraseña devuelta a la cédula.';
    return res.redirect(`/alumnos/${req.params.id}`);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
