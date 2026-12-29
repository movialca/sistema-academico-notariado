'use strict';

const express = require('express');
const { filas, unaFila, consultar, enTransaccion } = require('../db');
const { requiereRol, requiereCurso, autorizarCurso } = require('../auth');

const router = express.Router();

function mezclar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function traerEvaluacion(id) {
  return unaFila(
    `SELECT e.*, c.id AS curso_id, c.periodo, m.nombre AS materia, s.nombre AS seccion
       FROM evaluacion e
       JOIN curso c   ON c.id = e.curso_id
       JOIN materia m ON m.id = c.materia_id
       JOIN seccion s ON s.id = c.seccion_id
      WHERE e.id = $1`,
    [id]
  );
}

async function matriculaDe(usuarioId, cursoId) {
  return unaFila(
    "SELECT id FROM matricula WHERE alumno_id = $1 AND curso_id = $2 AND estado = 'activa'",
    [usuarioId, cursoId]
  );
}

function estaAbierta(ev) {
  const ahora = new Date();
  if (!ev.publicada) return false;
  if (ev.abre_en && new Date(ev.abre_en) > ahora) return false;
  if (ev.cierra_en && new Date(ev.cierra_en) < ahora) return false;
  return true;
}

/* ============ Docente: crear y editar ============ */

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
      `SELECT e.id, e.tipo, e.titulo, e.puntaje, e.publicada, e.abre_en, e.cierra_en,
              (SELECT count(*) FROM pregunta p WHERE p.evaluacion_id = e.id) AS preguntas,
              (SELECT count(*) FROM intento i WHERE i.evaluacion_id = e.id AND i.enviado_en IS NOT NULL) AS entregas
         FROM evaluacion e WHERE e.curso_id = $1 ORDER BY e.tipo DESC, e.creado_en`,
      [curso.id]
    );

    return res.render('evaluaciones', { titulo: `Evaluaciones · ${curso.materia}`, curso, lista });
  } catch (error) {
    return next(error);
  }
});

router.post('/curso/:cursoId', requiereRol('maestro', 'docente'), requiereCurso('cursoId'), async (req, res, next) => {
  try {
    const titulo = (req.body.titulo || '').trim();
    const tipo = req.body.tipo === 'final' ? 'final' : 'tarea';
    const puntaje = Number(req.body.puntaje) || (tipo === 'final' ? 60 : 10);

    if (!titulo) {
      req.session.aviso = 'Poné un título.';
      return res.redirect(`/evaluaciones/curso/${req.params.cursoId}`);
    }

    const ev = await unaFila(
      `INSERT INTO evaluacion (curso_id, tipo, titulo, instrucciones, puntaje, minutos, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        req.params.cursoId, tipo, titulo,
        (req.body.instrucciones || '').trim() || null,
        puntaje,
        Number(req.body.minutos) || null,
        req.session.usuario.id
      ]
    );

    return res.redirect(`/evaluaciones/${ev.id}/preguntas`);
  } catch (error) {
    return next(error);
  }
});

router.get('/:id/preguntas', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const ev = await traerEvaluacion(req.params.id);
    if (!ev) return res.status(404).render('error', { titulo: 'No encontrada', mensaje: 'Esa evaluación no existe.' });
    if (!(await autorizarCurso(req, res, ev.curso_id))) return;

    const preguntas = await filas('SELECT id, orden, enunciado FROM pregunta WHERE evaluacion_id = $1 ORDER BY orden, id', [ev.id]);
    for (const p of preguntas) {
      p.opciones = await filas('SELECT id, texto, es_correcta FROM opcion WHERE pregunta_id = $1 ORDER BY orden, id', [p.id]);
    }

    return res.render('evaluacion_preguntas', { titulo: ev.titulo, ev, preguntas });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/preguntas', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const ev = await traerEvaluacion(req.params.id);
    if (!ev) return res.redirect('/cursos');
    if (!(await autorizarCurso(req, res, ev.curso_id))) return;

    const enunciado = (req.body.enunciado || '').trim();
    const textos = [req.body.op1, req.body.op2, req.body.op3, req.body.op4].map((t) => (t || '').trim());
    const correcta = Number(req.body.correcta);

    if (!enunciado || textos.filter(Boolean).length < 2 || !correcta || !textos[correcta - 1]) {
      req.session.aviso = 'Hacen falta el enunciado, al menos dos opciones y marcar cuál es la correcta.';
      return res.redirect(`/evaluaciones/${ev.id}/preguntas`);
    }

    await enTransaccion(async (cliente) => {
      const { rows } = await cliente.query(
        'INSERT INTO pregunta (evaluacion_id, orden, enunciado) VALUES ($1, (SELECT coalesce(max(orden), 0) + 1 FROM pregunta WHERE evaluacion_id = $1), $2) RETURNING id',
        [ev.id, enunciado]
      );
      const preguntaId = rows[0].id;
      for (let i = 0; i < textos.length; i += 1) {
        if (!textos[i]) continue;
        await cliente.query(
          'INSERT INTO opcion (pregunta_id, orden, texto, es_correcta) VALUES ($1, $2, $3, $4)',
          [preguntaId, i + 1, textos[i], correcta === i + 1]
        );
      }
    });

    req.session.aviso = 'Pregunta agregada.';
    return res.redirect(`/evaluaciones/${ev.id}/preguntas`);
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/pregunta/:preguntaId/borrar', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const ev = await traerEvaluacion(req.params.id);
    if (!ev) return res.redirect('/cursos');
    if (!(await autorizarCurso(req, res, ev.curso_id))) return;
    await consultar('DELETE FROM pregunta WHERE id = $1 AND evaluacion_id = $2', [req.params.preguntaId, req.params.id]);
    req.session.aviso = 'Pregunta eliminada.';
    return res.redirect(`/evaluaciones/${req.params.id}/preguntas`);
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/publicar', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const ev = await traerEvaluacion(req.params.id);
    if (!ev) return res.redirect('/cursos');
    if (!(await autorizarCurso(req, res, ev.curso_id))) return;

    const { count } = await unaFila('SELECT count(*)::int AS count FROM pregunta WHERE evaluacion_id = $1', [ev.id]);
    if (!ev.publicada && count === 0) {
      req.session.aviso = 'Agregá al menos una pregunta antes de publicar.';
      return res.redirect(`/evaluaciones/${ev.id}/preguntas`);
    }

    await consultar('UPDATE evaluacion SET publicada = NOT publicada WHERE id = $1', [ev.id]);
    req.session.aviso = ev.publicada ? 'Evaluación oculta para los alumnos.' : 'Evaluación publicada.';
    return res.redirect(`/evaluaciones/curso/${ev.curso_id}`);
  } catch (error) {
    return next(error);
  }
});

router.get('/:id/resultados', requiereRol('maestro', 'docente'), async (req, res, next) => {
  try {
    const ev = await traerEvaluacion(req.params.id);
    if (!ev) return res.status(404).render('error', { titulo: 'No encontrada', mensaje: 'Esa evaluación no existe.' });
    if (!(await autorizarCurso(req, res, ev.curso_id))) return;

    const resultados = await filas(
      `SELECT u.nombre, u.cedula, u.es_prueba, u.correo, u.telefono, i.enviado_en, i.puntaje, i.aciertos
         FROM matricula mt
         JOIN usuario u ON u.id = mt.alumno_id
         LEFT JOIN intento i ON i.matricula_id = mt.id AND i.evaluacion_id = $1
        WHERE mt.curso_id = $2 AND mt.estado = 'activa'
        ORDER BY u.nombre`,
      [ev.id, ev.curso_id]
    );

    const porPregunta = await filas(
      `SELECT p.enunciado,
              count(r.id) FILTER (WHERE r.correcta) AS aciertos,
              count(r.id) AS respondidas
         FROM pregunta p
         LEFT JOIN respuesta r ON r.pregunta_id = p.id
        WHERE p.evaluacion_id = $1
        GROUP BY p.id, p.enunciado, p.orden ORDER BY p.orden`,
      [ev.id]
    );

    return res.render('evaluacion_resultados', { titulo: `Resultados · ${ev.titulo}`, ev, resultados, porPregunta });
  } catch (error) {
    return next(error);
  }
});

/* ============ Alumno: rendir ============ */

router.get('/:id/rendir', async (req, res, next) => {
  try {
    const usuario = req.session.usuario;
    const ev = await traerEvaluacion(req.params.id);
    if (!ev) return res.status(404).render('error', { titulo: 'No encontrada', mensaje: 'Esa evaluación no existe.' });

    const matricula = await matriculaDe(usuario.id, ev.curso_id);
    if (!matricula) {
      return res.status(403).render('error', { titulo: 'Sin permiso', mensaje: 'No estás matriculado en ese curso.' });
    }

    let intento = await unaFila('SELECT * FROM intento WHERE evaluacion_id = $1 AND matricula_id = $2', [ev.id, matricula.id]);
    if (intento && intento.enviado_en) return res.redirect(`/evaluaciones/${ev.id}/comprobante`);

    if (!estaAbierta(ev)) {
      return res.render('evaluacion_cerrada', { titulo: ev.titulo, ev });
    }

    if (!intento) {
      const ids = (await filas('SELECT id FROM pregunta WHERE evaluacion_id = $1', [ev.id])).map((p) => p.id);
      if (ids.length === 0) {
        return res.render('evaluacion_cerrada', { titulo: ev.titulo, ev });
      }
      intento = await unaFila(
        'INSERT INTO intento (evaluacion_id, matricula_id, orden) VALUES ($1, $2, $3) RETURNING *',
        [ev.id, matricula.id, mezclar(ids)]
      );
    }

    const preguntas = [];
    for (const pid of intento.orden) {
      const p = await unaFila('SELECT id, enunciado FROM pregunta WHERE id = $1', [pid]);
      if (!p) continue;
      p.opciones = mezclar(await filas('SELECT id, texto FROM opcion WHERE pregunta_id = $1', [pid]));
      preguntas.push(p);
    }

    return res.render('evaluacion_rendir', { titulo: ev.titulo, ev, preguntas, intento });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/rendir', async (req, res, next) => {
  try {
    const usuario = req.session.usuario;
    const ev = await traerEvaluacion(req.params.id);
    if (!ev) return res.redirect('/');

    const matricula = await matriculaDe(usuario.id, ev.curso_id);
    if (!matricula) return res.status(403).render('error', { titulo: 'Sin permiso', mensaje: 'No estás matriculado en ese curso.' });

    const intento = await unaFila('SELECT * FROM intento WHERE evaluacion_id = $1 AND matricula_id = $2', [ev.id, matricula.id]);
    if (!intento) return res.redirect(`/evaluaciones/${ev.id}/rendir`);
    if (intento.enviado_en) return res.redirect(`/evaluaciones/${ev.id}/comprobante`);

    await enTransaccion(async (cliente) => {
      const { rows: preguntas } = await cliente.query('SELECT id FROM pregunta WHERE evaluacion_id = $1', [ev.id]);
      let aciertos = 0;

      for (const p of preguntas) {
        const elegida = Number(req.body[`p${p.id}`]) || null;
        let correcta = false;
        if (elegida) {
          const { rows } = await cliente.query('SELECT es_correcta FROM opcion WHERE id = $1 AND pregunta_id = $2', [elegida, p.id]);
          correcta = Boolean(rows[0] && rows[0].es_correcta);
        }
        if (correcta) aciertos += 1;
        await cliente.query(
          `INSERT INTO respuesta (intento_id, pregunta_id, opcion_id, correcta) VALUES ($1, $2, $3, $4)
           ON CONFLICT (intento_id, pregunta_id) DO UPDATE SET opcion_id = EXCLUDED.opcion_id, correcta = EXCLUDED.correcta`,
          [intento.id, p.id, elegida, correcta]
        );
      }

      const puntaje = preguntas.length ? Math.round((aciertos * ev.puntaje / preguntas.length) * 100) / 100 : 0;
      await cliente.query('UPDATE intento SET enviado_en = now(), puntaje = $1, aciertos = $2 WHERE id = $3', [puntaje, aciertos, intento.id]);
    });

    return res.redirect(`/evaluaciones/${ev.id}/comprobante`);
  } catch (error) {
    return next(error);
  }
});

router.get('/:id/comprobante', async (req, res, next) => {
  try {
    const usuario = req.session.usuario;
    const ev = await traerEvaluacion(req.params.id);
    if (!ev) return res.status(404).render('error', { titulo: 'No encontrada', mensaje: 'Esa evaluación no existe.' });

    let alumnoId = usuario.id;
    if (usuario.rol !== 'alumno' && req.query.alumno) alumnoId = Number(req.query.alumno);

    if (usuario.rol === 'docente' && !(await autorizarCurso(req, res, ev.curso_id))) return;
    const matricula = await matriculaDe(alumnoId, ev.curso_id);
    if (!matricula) return res.status(403).render('error', { titulo: 'Sin permiso', mensaje: 'No hay matrícula en ese curso.' });

    const alumno = await unaFila('SELECT nombre, cedula FROM usuario WHERE id = $1', [alumnoId]);
    const intento = await unaFila('SELECT * FROM intento WHERE evaluacion_id = $1 AND matricula_id = $2', [ev.id, matricula.id]);
    if (!intento || !intento.enviado_en) return res.redirect(`/evaluaciones/${ev.id}/rendir`);

    const detalle = [];
    for (const pid of intento.orden.length ? intento.orden : []) {
      const p = await unaFila('SELECT id, enunciado FROM pregunta WHERE id = $1', [pid]);
      if (!p) continue;
      const r = await unaFila(
        `SELECT r.correcta, o.texto AS elegida FROM respuesta r
           LEFT JOIN opcion o ON o.id = r.opcion_id
          WHERE r.intento_id = $1 AND r.pregunta_id = $2`,
        [intento.id, p.id]
      );
      detalle.push({ enunciado: p.enunciado, elegida: r && r.elegida, correcta: Boolean(r && r.correcta) });
    }

    const caratula = await unaFila(
      `SELECT m.programa,
              (SELECT string_agg(u.nombre, ' · ' ORDER BY u.rol DESC, u.nombre)
                 FROM usuario u
                WHERE u.activo AND u.rol IN ('maestro', 'docente')
                  AND (u.rol = 'maestro' OR EXISTS (
                        SELECT 1 FROM curso_docente cd WHERE cd.curso_id = c.id AND cd.usuario_id = u.id))) AS docentes
         FROM curso c JOIN materia m ON m.id = c.materia_id
        WHERE c.id = $1`,
      [ev.curso_id]
    );

    return res.render('comprobante', { titulo: `Comprobante · ${ev.titulo}`, ev, alumno, intento, detalle, caratula });
  } catch (error) {
    return next(error);
  }
});


const maestro = requiereRol('maestro');

router.get('/importar-parcial', maestro, async (req, res) => {
  const cursos = await filas(`SELECT c.id, m.nombre AS materia, s.nombre AS seccion, c.periodo
    FROM curso c JOIN materia m ON m.id=c.materia_id JOIN seccion s ON s.id=c.seccion_id
    WHERE NOT c.cerrado ORDER BY m.nombre,s.nombre,c.periodo`);
  req.session.tokenImportarParcial ??= require('node:crypto').randomBytes(24).toString('hex');
  res.set('Cache-Control','no-store');
  return res.render('importar_parcial',{titulo:'Cargar evaluación parcial',cursos,token:req.session.tokenImportarParcial});
});

router.post('/importar-parcial', maestro, async (req, res) => {
  const b=req.body;
  const rechazar=mensaje=>res.status(400).render('error',{titulo:'Cargar evaluación parcial',mensaje});
  if (!req.session.tokenImportarParcial || b.token!==req.session.tokenImportarParcial) return rechazar('Volvé a abrir el formulario.');
  const ids=[...new Set([b.cursos].flat())];
  if (!ids.length || ids.some(id=>typeof id!=='string'||!/^\d{1,9}$/.test(id))) return rechazar('Elegí los cursos.');
  const titulo=typeof b.titulo==='string'?b.titulo.trim():'';
  const instrucciones=typeof b.instrucciones==='string'?b.instrucciones.trim():'';
  const aviso=typeof b.mensaje==='string'?b.mensaje.trim():'';
  const puntaje=Number(b.puntaje);
  const apertura=typeof b.apertura==='string' && /^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(b.apertura)
    ? new Date(b.apertura+':00-03:00') : null;
  if (!titulo||titulo.length>150||instrucciones.length>4000||!aviso||aviso.length>4000||
      !Number.isInteger(puntaje)||puntaje<1||puntaje>100||!apertura||!Number.isFinite(+apertura)) return rechazar('Revisá el título, puntaje, horario y aviso.');
  const cierre=new Date(+apertura+72*60*60*1000);
  let preguntas;
  try { preguntas=JSON.parse(b.preguntas); } catch { return rechazar('El banco de preguntas no tiene formato JSON válido.'); }
  const textoValido=t=>typeof t==='string'&&t.trim().length>0&&t.length<=2000;
  if (!Array.isArray(preguntas)||preguntas.length!==30||preguntas.some(p=>!p||!textoValido(p.enunciado)||
      !Array.isArray(p.opciones)||p.opciones.length!==4||!p.opciones.every(textoValido)||
      !Number.isInteger(p.correcta)||p.correcta<0||p.correcta>3)) return rechazar('Se requieren 30 preguntas, con cuatro opciones y una respuesta correcta cada una.');
  const autor=req.session.usuario.id;
  const resultado=await enTransaccion(async cliente=>{
    const {rows:cursos}=await cliente.query('SELECT id FROM curso WHERE id=ANY($1::int[]) AND NOT cerrado ORDER BY id FOR UPDATE',[ids]);
    if (cursos.length!==ids.length) return 'Alguno de los cursos seleccionados ya no está disponible.';
    const duplicados=await cliente.query('SELECT id FROM evaluacion WHERE curso_id=ANY($1::int[]) AND titulo=$2 LIMIT 1',[ids,titulo]);
    if (duplicados.rowCount) return 'Ya existe una evaluación con ese título en uno de los cursos seleccionados.';
    for (const curso of cursos) {
      const {rows:[ev]}=await cliente.query(`INSERT INTO evaluacion
        (curso_id,tipo,titulo,instrucciones,puntaje,creado_por,publicada,abre_en,cierra_en)
        VALUES ($1,'tarea',$2,$3,$4,$5,true,$6,$7) RETURNING id`,
        [curso.id,titulo,instrucciones,puntaje,autor,apertura,cierre]);
      for (const [i,p] of preguntas.entries()) {
        const {rows:[pregunta]}=await cliente.query(
          'INSERT INTO pregunta(evaluacion_id,orden,enunciado) VALUES($1,$2,$3) RETURNING id',[ev.id,i+1,p.enunciado]);
        await cliente.query(`INSERT INTO opcion(pregunta_id,orden,texto,es_correcta)
          SELECT $1, n::integer, texto, n=$3 FROM unnest($2::text[]) WITH ORDINALITY AS a(texto,n)`,
          [pregunta.id,p.opciones,p.correcta+1]);
      }
      await cliente.query(`INSERT INTO aviso_curso(curso_id,autor_id,titulo,mensaje,destacado)
        VALUES($1,$2,$3,$4,true)`,[curso.id,autor,titulo,aviso]);
    }
    return null;
  });
  if (resultado) return rechazar(resultado);
  req.session.aviso='Evaluación programada y aviso destacado publicado en '+ids.length+' cursos.';
  return res.redirect(303,'/evaluaciones/importar-parcial');
});


router.post('/:id/abrir-ahora', requiereRol('maestro'), async (req, res) => {
  if (!/^[1-9]\d{0,8}$/.test(req.params.id)) return res.sendStatus(404);
  const ev = await traerEvaluacion(req.params.id);
  if (!ev) return res.sendStatus(404);
  const abierto = await enTransaccion(async cliente => {
    const {rowCount} = await cliente.query(
      'UPDATE evaluacion SET abre_en=now() WHERE id=$1 AND publicada AND abre_en>now() AND (cierra_en IS NULL OR cierra_en>now())',
      [ev.id]
    );
    if (!rowCount) return false;
    if (ev.titulo === 'Evaluación parcial – Unidades II y III') {
      await cliente.query(
        `UPDATE aviso_curso SET mensaje=replace(replace(mensaje,$3,$4),$5,$6)
           WHERE curso_id=$1 AND titulo=$2 AND destacado`,
        [ev.curso_id,ev.titulo,
          'estará disponible desde el martes 22 de diciembre de 2026 a las 19:00, hora de Paraguay.',
          'ya está disponible en el Sistema Académico.',
          'Tendrán 72 horas para completarla y enviarla, hasta el viernes 25 de diciembre a las 19:00.',
          'Pueden completarla y enviarla hasta el viernes 25 de diciembre a las 19:00, hora de Paraguay.']
      );
    }
    return true;
  });
  req.session.aviso = abierto ? 'Evaluación habilitada desde ahora.' : 'La evaluación no tiene una apertura futura vigente.';
  return res.redirect(303, '/evaluaciones/curso/'+ev.curso_id);
});

module.exports = router;
