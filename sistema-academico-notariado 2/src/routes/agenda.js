'use strict';
const express = require('express');
const { filas, unaFila, consultar, enTransaccion } = require('../db');
const { requiereRol, docenteAsignado } = require('../auth');

const router = express.Router();
const firma = 'Mg. Miguel Cano y Mg. Mónica Oviedo';
const base = 'https://sistema-academico-notariado-production.up.railway.app';
const porCurso = `SELECT c.id, c.periodo, m.nombre AS materia, s.nombre AS seccion
  FROM curso c JOIN materia m ON m.id = c.materia_id JOIN seccion s ON s.id = c.seccion_id`;
const fechaLocal = "(now() AT TIME ZONE 'America/Asuncion')::date";
const inicial = {
  fecha: '2026-12-01', titulo: 'Derecho Registral II', lugar: 'Aula de posgrado de EDUPCA',
  meetUno: 'https://meet.google.com/rhf-giwo-tbv', meetDos: 'https://meet.google.com/cjz-wfbo-ecr'
};

function idValido(id) {
  return /^[1-9]\d{0,9}$/.test(String(id)) && Number(id) <= 2147483647;
}

function campo(valor, maximo) {
  return typeof valor === 'string' ? valor.trim().slice(0, maximo) : '';
}

function fechaValida(valor) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(valor + 'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === valor;
}

function meet(valor) {
  return /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(valor);
}

function error(res, codigo, mensaje) {
  return res.status(codigo).render('error', { titulo: 'Agenda', mensaje });
}

function volver(req, res, destino, aviso) {
  req.session.aviso = aviso;
  return res.redirect(303, destino);
}

async function cursosDocente(usuario) {
  return filas(porCurso + ` WHERE NOT c.cerrado AND
    ($1::integer IS NULL OR EXISTS (SELECT 1 FROM curso_docente cd WHERE cd.curso_id = c.id AND cd.usuario_id = $1))
    ORDER BY m.nombre, s.nombre, c.periodo DESC`, [usuario.rol === 'maestro' ? null : usuario.id]);
}

router.param('cursoId', async (req, res, next, id) => {
  if (!idValido(id)) return error(res, 404, 'Curso inválido.');
  const curso = await unaFila(porCurso + ' WHERE c.id = $1', [id]);
  if (!curso) return error(res, 404, 'Ese curso no existe.');
  const usuario = req.session.usuario;
  if (usuario.rol === 'alumno') {
    req.matricula = await unaFila(
      `SELECT id FROM matricula WHERE curso_id = $1 AND alumno_id = $2 AND estado = 'activa'`, [id, usuario.id]
    );
    if (!req.matricula) return error(res, 403, 'Necesitás estar matriculado en este curso.');
  } else if (!(await docenteAsignado(usuario, id))) {
    return error(res, 403, 'Ese curso no está entre tus asignaciones.');
  }
  req.curso = curso;
  return next();
});

const personal = requiereRol('maestro', 'docente');
router.get('/publicar', personal, async (req, res) => {
  const cursos = await cursosDocente(req.session.usuario);
  return res.render('agenda_publicar', { titulo: 'Publicar agenda del módulo', cursos, inicial });
});

router.post('/publicar', personal, async (req, res) => {
  const destinos = [...new Set([req.body.cursos].flat())];
  const disponibles = await cursosDocente(req.session.usuario);
  const cursos = disponibles.filter(c => destinos.includes(String(c.id)));
  const fecha = campo(req.body.fecha, 10);
  const titulo = campo(req.body.titulo, 150);
  const lugar = campo(req.body.lugar, 250);
  const uno = campo(req.body.meet_uno, 200);
  const dos = campo(req.body.meet_dos, 200);
  const esC = c => /^(?:SECCI[ÓO]N\s+|RP[- ]?)?C$/i.test(c.seccion.trim());
  if (!cursos.length || cursos.length !== destinos.length || !fechaValida(fecha) ||
      new Date(fecha + 'T00:00:00Z').getUTCDay() !== 2 || !titulo || !meet(uno) || !meet(dos) || uno === dos ||
      (cursos.some(c => !esC(c)) && !lugar)) {
    return volver(req, res, '/agenda/publicar', 'Elegí los cursos, un martes, dos enlaces distintos y completá la sede cuando haya clase presencial.');
  }
  const confirmar = req.body.confirmar === 'si';
  try {
    await enTransaccion(async cliente => {
      for (const curso of cursos) {
        for (let i = 0; i < 4; i++) {
          const dia = new Date(fecha + 'T00:00:00Z');
          dia.setUTCDate(dia.getUTCDate() + i * 7);
          const virtual = i > 0 || esC(curso);
          const detalle = i === 0
            ? 'Inicio del nuevo módulo. Todas las secciones entregan en EDUPCA el comprobante impreso del examen final anterior con las portadas institucionales.'
            : i === 3 ? 'Trabajo Final de 60 puntos: examen de selección múltiple en el Sistema Académico. Al terminar, guardá en PDF o imprimí el comprobante con tus respuestas y puntaje. Entregá el comprobante impreso en EDUPCA, con las portadas institucionales, al inicio del módulo siguiente.' : '';
          await cliente.query(
            `INSERT INTO agenda_clase (curso_id, fecha, titulo, modalidad, lugar, detalle, meet_uno, meet_dos)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [curso.id, dia.toISOString().slice(0, 10), titulo, virtual ? 'Virtual' : 'Presencial',
              virtual ? '' : lugar, detalle, virtual ? uno : '', virtual ? dos : '']
          );
        }
        await cliente.query(
          `INSERT INTO aviso_curso (curso_id, autor_id, titulo, mensaje, confirmar) VALUES ($1,$2,$3,$4,$5)`,
          [curso.id, req.session.usuario.id, 'Agenda publicada · ' + titulo,
            'Ya podés consultar las cuatro fechas, la modalidad, la fecha del examen final y las instrucciones para entregar el comprobante en Agenda.', confirmar]
        );
      }
    });
  } catch (e) {
    if (e.code !== '23505') throw e;
    return volver(req, res, '/agenda/publicar', 'Alguno de los cursos ya tiene una clase en esas fechas. Editá la clase desde su agenda.');
  }
  return volver(req, res, '/agenda/' + cursos[0].id, 'Agenda publicada para los cursos elegidos.');
});

router.get('/:cursoId', async (req, res) => {
  const alumno = Boolean(req.matricula);
  const [clases, avisos] = await Promise.all([
    filas(`SELECT *, fecha::text AS dia,
      fecha = ${fechaLocal} OR fecha = ${fechaLocal} + 1 AS recordar
      FROM agenda_clase WHERE curso_id = $1 AND (NOT $2::boolean OR visible_desde <= now()) ORDER BY fecha`, [req.curso.id, alumno]),
    filas(`SELECT a.*, l.confirmado_en,
      (SELECT count(*) FROM matricula mt JOIN usuario u ON u.id = mt.alumno_id
        WHERE mt.curso_id = a.curso_id AND mt.estado = 'activa' AND NOT u.es_prueba) AS total,
      (SELECT count(*) FROM aviso_lectura al JOIN matricula mt ON mt.id = al.matricula_id JOIN usuario u ON u.id = mt.alumno_id
        WHERE al.aviso_id = a.id AND mt.estado = 'activa' AND NOT u.es_prueba) AS confirmados
      FROM aviso_curso a LEFT JOIN aviso_lectura l ON l.aviso_id = a.id AND l.matricula_id = $2
      WHERE a.curso_id = $1 AND ($2::integer IS NULL OR publicado_en <= now()) ORDER BY publicado_en DESC, a.id DESC`,
      [req.curso.id, req.matricula?.id ?? null])
  ]);
  return res.render('agenda', { titulo: 'Agenda y avisos', curso: req.curso, clases, avisos, alumno, firma, base });
});

router.post('/:cursoId/avisos', personal, async (req, res) => {
  const titulo = campo(req.body.titulo, 150);
  const mensaje = campo(req.body.mensaje, 4000);
  if (!titulo || !mensaje) return volver(req, res, '/agenda/' + req.curso.id, 'Completá el título y el mensaje.');
  await consultar('INSERT INTO aviso_curso (curso_id, autor_id, titulo, mensaje, confirmar, destacado) VALUES ($1,$2,$3,$4,$5,$6)',
    [req.curso.id, req.session.usuario.id, titulo, mensaje, req.body.confirmar === 'si', req.body.destacado === 'si']);
  return volver(req, res, '/agenda/' + req.curso.id, 'Aviso publicado.');
});

router.post('/:cursoId/clases/:id', personal, async (req, res) => {
  if (!idValido(req.params.id)) return error(res, 404, 'Esa clase no existe.');
  const fecha = campo(req.body.fecha, 10);
  const modalidad = req.body.modalidad;
  const lugar = campo(req.body.lugar, 250);
  const detalle = campo(req.body.detalle, 2000);
  const uno = campo(req.body.meet_uno, 200);
  const dos = campo(req.body.meet_dos, 200);
  const destino = '/agenda/' + req.curso.id;
  if (!fechaValida(fecha) || !['Presencial','Virtual'].includes(modalidad) ||
      (modalidad === 'Presencial' ? !lugar : !meet(uno) || !meet(dos) || uno === dos)) {
    return volver(req, res, destino, 'Revisá la fecha, la modalidad y los datos de acceso.');
  }
  try {
    const cambio = await enTransaccion(async cliente => {
      const { rows: [clase] } = await cliente.query(
        `UPDATE agenda_clase SET fecha=$1, modalidad=$2, lugar=$3, detalle=$4, meet_uno=$5, meet_dos=$6
         WHERE curso_id=$7 AND id=$8 RETURNING titulo`,
        [fecha, modalidad, modalidad === 'Presencial' ? lugar : '', detalle,
          modalidad === 'Virtual' ? uno : '', modalidad === 'Virtual' ? dos : '', req.curso.id, req.params.id]
      );
      if (!clase) return false;
      await cliente.query(
        'INSERT INTO aviso_curso (curso_id, autor_id, titulo, mensaje, confirmar) VALUES ($1,$2,$3,$4,$5)',
        [req.curso.id, req.session.usuario.id, 'Cambio de clase · ' + clase.titulo,
          'La clase quedó programada para el ' + fecha + ', modalidad ' + modalidad.toLowerCase() + '. Consultá los detalles actualizados en Agenda.', req.body.confirmar === 'si']
      );
      return true;
    });
    return volver(req, res, destino, cambio ? 'Clase actualizada y aviso publicado.' : 'Esa clase no está disponible.');
  } catch (e) {
    if (e.code !== '23505') throw e;
    return volver(req, res, destino, 'El curso ya tiene una clase en esa fecha.');
  }
});

router.post('/:cursoId/avisos/:id/confirmar', requiereRol('alumno'), async (req, res) => {
  if (!idValido(req.params.id)) return error(res, 404, 'Ese aviso no existe.');
  await consultar(`INSERT INTO aviso_lectura (aviso_id, matricula_id)
    SELECT id, $1 FROM aviso_curso WHERE id = $2 AND curso_id = $3 AND confirmar AND publicado_en <= now()
    ON CONFLICT DO NOTHING`, [req.matricula.id, req.params.id, req.curso.id]);
  return volver(req, res, '/agenda/' + req.curso.id, 'Confirmación registrada.');
});

router.get('/:cursoId/avisos/:id/lecturas', personal, async (req, res) => {
  if (!idValido(req.params.id)) return error(res, 404, 'Ese aviso no existe.');
  const aviso = await unaFila('SELECT id,titulo FROM aviso_curso WHERE id=$1 AND curso_id=$2 AND confirmar', [req.params.id,req.curso.id]);
  if (!aviso) return error(res, 404, 'Ese aviso no está disponible.');
  const lista = await filas(`SELECT u.nombre, l.confirmado_en FROM matricula mt JOIN usuario u ON u.id=mt.alumno_id
    LEFT JOIN aviso_lectura l ON l.aviso_id=$1 AND l.matricula_id=mt.id
    WHERE mt.curso_id=$2 AND mt.estado='activa' AND NOT u.es_prueba ORDER BY l.confirmado_en NULLS FIRST,u.nombre`, [aviso.id,req.curso.id]);
  return res.render('agenda_lecturas', { titulo: aviso.titulo, curso: req.curso, lista });
});

module.exports = router;
