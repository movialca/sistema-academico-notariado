'use strict';

const express = require('express');
const multer = require('multer');
const { filas, unaFila, consultar } = require('../db');
const { requiereRol, requiereCurso, autorizarCurso, docenteAsignado } = require('../auth');

const router = express.Router();
const LIMITE_MB = 8;
const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITE_MB * 1024 * 1024 } });

async function puedeVerCurso(req, cursoId) {
  const usuario = req.session.usuario;
  if (usuario.rol !== 'alumno') return docenteAsignado(usuario, cursoId);
  const m = await unaFila(
    "SELECT id FROM matricula WHERE curso_id = $1 AND alumno_id = $2 AND estado = 'activa'",
    [cursoId, usuario.id]
  );
  return Boolean(m);
}

/** Descarga de un archivo: la usan tanto docentes como alumnos del curso. */
router.get('/:id/archivo', async (req, res, next) => {
  try {
    const m = await unaFila(
      'SELECT curso_id, archivo_nombre, archivo_mime, archivo_datos FROM material WHERE id = $1',
      [req.params.id]
    );
    if (!m || !m.archivo_datos) {
      return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese archivo no existe.' });
    }
    if (!(await puedeVerCurso(req, m.curso_id))) {
      return res.status(403).render('error', { titulo: 'Sin permiso', mensaje: 'Ese material no es de un curso tuyo.' });
    }
    res.setHeader('Content-Type', m.archivo_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(m.archivo_nombre || 'archivo')}"`);
    return res.send(m.archivo_datos);
  } catch (error) {
    return next(error);
  }
});

/** Administración de materiales de un curso (docente y maestro). */
router.get('/curso/:cursoId', requiereRol('maestro', 'docente'), requiereCurso('cursoId'), async (req, res, next) => {
  try {
    const curso = await unaFila(
      `SELECT c.id, c.periodo, m.nombre AS materia, s.nombre AS seccion
         FROM curso c JOIN materia m ON m.id = c.materia_id JOIN seccion s ON s.id = c.seccion_id
        WHERE c.id = $1`,
      [req.params.cursoId]
    );
    if (!curso) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese curso no existe.' });

    const lista = await filas(
      `SELECT id, titulo, descripcion, tipo, url, archivo_nombre, archivo_bytes, creado_en
         FROM material WHERE curso_id = $1 ORDER BY creado_en DESC`,
      [curso.id]
    );

    return res.render('materiales', { titulo: `Materiales · ${curso.materia}`, curso, lista, limiteMb: LIMITE_MB });
  } catch (error) {
    return next(error);
  }
});

router.post('/curso/:cursoId', requiereRol('maestro', 'docente'), requiereCurso('cursoId'), subida.single('archivo'), async (req, res, next) => {
  try {
    const cursoId = req.params.cursoId;
    const titulo = (req.body.titulo || '').trim();
    const descripcion = (req.body.descripcion || '').trim() || null;
    const url = (req.body.url || '').trim();

    if (!titulo) {
      req.session.aviso = 'Poné un título al material.';
      return res.redirect(`/materiales/curso/${cursoId}`);
    }

    if (req.file) {
      await consultar(
        `INSERT INTO material (curso_id, titulo, descripcion, tipo, archivo_nombre, archivo_mime, archivo_bytes, archivo_datos, creado_por)
         VALUES ($1, $2, $3, 'archivo', $4, $5, $6, $7, $8)`,
        [cursoId, titulo, descripcion, req.file.originalname, req.file.mimetype, req.file.size, req.file.buffer, req.session.usuario.id]
      );
      req.session.aviso = 'Archivo subido.';
    } else if (url) {
      await consultar(
        `INSERT INTO material (curso_id, titulo, descripcion, tipo, url, creado_por)
         VALUES ($1, $2, $3, 'enlace', $4, $5)`,
        [cursoId, titulo, descripcion, url, req.session.usuario.id]
      );
      req.session.aviso = 'Enlace agregado.';
    } else {
      req.session.aviso = 'Subí un archivo o pegá un enlace.';
    }

    return res.redirect(`/materiales/curso/${cursoId}`);
  } catch (error) {
    if (error && error.code === 'LIMIT_FILE_SIZE') {
      req.session.aviso = `El archivo pasa de ${LIMITE_MB} MB. Subilo a Drive y pegá el enlace.`;
      return res.redirect(`/materiales/curso/${req.params.cursoId}`);
    }
    return next(error);
  }
});

router.post('/:id/borrar', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const m = await unaFila('SELECT curso_id FROM material WHERE id = $1', [req.params.id]);
    if (!m) return res.redirect('/cursos');
    if (!(await autorizarCurso(req, res, m.curso_id))) return;
    await consultar('DELETE FROM material WHERE id = $1', [req.params.id]);
    req.session.aviso = 'Material eliminado.';
    return res.redirect(`/materiales/curso/${m.curso_id}`);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
