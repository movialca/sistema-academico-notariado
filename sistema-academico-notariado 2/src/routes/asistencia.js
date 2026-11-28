'use strict';

const express = require('express');
const multer = require('multer');
const ExcelJS = require('exceljs');
const { randomInt } = require('node:crypto');
const { filas, unaFila, consultar, enTransaccion } = require('../db');
const { requiereRol, requiereCurso } = require('../auth');

const router = express.Router();
const docente = requiereRol('maestro', 'docente');
const alumno = requiereRol('alumno');
const cursoAsignado = requiereCurso('cursoId');
const subirArchivo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 2, fieldSize: 4096 }
}).single('archivo');

router.param('cursoId', async (req, res, next, id) => {
  if (!idValido(id)) return error(res, 404, 'Ese curso no existe.');
  const curso = await unaFila(
    `SELECT c.id, c.periodo, m.nombre AS materia, s.nombre AS seccion
       FROM curso c JOIN materia m ON m.id = c.materia_id JOIN seccion s ON s.id = c.seccion_id
      WHERE c.id = $1`, [id]
  );
  if (!curso) return error(res, 404, 'Ese curso no existe.');
  req.curso = curso;
  return next();
});

async function alumnoMatriculado(req, res, next) {
  const matricula = await unaFila(
    `SELECT mt.id FROM matricula mt JOIN usuario u ON u.id = mt.alumno_id
      WHERE mt.curso_id = $1 AND mt.alumno_id = $2 AND mt.estado = 'activa' AND u.activo`,
    [req.curso.id, req.session.usuario.id]
  );
  if (!matricula) return error(res, 403, 'Necesitás una matrícula activa en este curso.');
  req.matricula = matricula;
  return next();
}

function idValido(valor) {
  return /^\d{1,10}$/.test(valor) && Number(valor) > 0 && Number(valor) <= 2147483647;
}

function fechaValida(valor) {
  if (typeof valor !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(valor + 'T00:00:00Z');
  return Number.isFinite(+fecha) && fecha.toISOString().slice(0, 10) === valor;
}

function hoy() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function codigo() {
  return String(randomInt(100000, 1000000));
}

function error(res, status, mensaje) {
  return res.status(status).render('error', { titulo: 'Asistencia', mensaje });
}

function volver(req, res, pagina, mensaje, query = '') {
  req.session.aviso = mensaje;
  return res.redirect(303, '/asistencia/' + req.curso.id + pagina + query);
}

const consultaPlanilla = `
  SELECT c.fecha::text AS fecha, u.nombre, u.cedula, u.correo, u.telefono, a.matricula_id, a.marca_uno, a.marca_dos,
         a.motivo, a.revisado_en, responsable.nombre AS revisado_por,
         CASE
           WHEN c.cerrada AND j.estado = 'Aceptado' AND COALESCE(a.estado_manual, '') <> 'Presente'
                AND (a.estado_manual = 'Ausente' OR a.marca_uno IS NULL OR a.marca_dos IS NULL) THEN 'Justificada'
           WHEN a.estado_manual IS NOT NULL THEN a.estado_manual
           WHEN a.marca_uno IS NOT NULL AND a.marca_dos IS NOT NULL THEN 'Presente'
           WHEN NOT c.cerrada THEN 'En curso'
           WHEN a.marca_uno IS NOT NULL THEN 'Revisar posible salida anticipada'
           WHEN a.marca_dos IS NOT NULL AND EXISTS (SELECT 1 FROM agenda_clase ag WHERE ag.curso_id=c.curso_id AND ag.fecha=c.fecha AND ag.medio_segundo_bloque) THEN 'Solo segundo bloque · 1,25 puntos'
           WHEN a.marca_dos IS NOT NULL THEN 'Revisar posible llegada tardía'
           ELSE 'Ausente' END AS estado,
         CASE WHEN j.estado = 'Aceptado' THEN 'Registrado' ELSE j.estado END AS justificativo
    FROM clase_asistencia c
    JOIN asistencia_matricula a ON a.clase_id = c.id
    JOIN matricula mt ON mt.id = a.matricula_id
    JOIN usuario u ON u.id = mt.alumno_id
    LEFT JOIN usuario responsable ON responsable.id = a.revisado_por
    LEFT JOIN justificativo_ausencia j ON j.matricula_id = mt.id AND j.fecha = c.fecha
   WHERE c.curso_id = $1 AND NOT u.es_prueba
`;

router.get('/:cursoId', docente, cursoAsignado, async (req, res) => {
  const clases = await filas(
    `SELECT id, fecha::text, cerrada, codigo_uno, codigo_dos,
            vence_uno > now() AND codigo_dos IS NULL AS activo_uno,
            vence_dos > now() AS activo_dos
       FROM clase_asistencia WHERE curso_id = $1 ORDER BY fecha DESC`, [req.curso.id]
  );
  const clase = clases.find(c => String(c.id) === req.query.clase) || clases[0];
  const planilla = clase ? await filas(consultaPlanilla + ' AND c.id = $2 ORDER BY u.nombre, u.id', [req.curso.id, clase.id]) : [];
  res.set('Cache-Control', 'no-store');
  return res.render('asistencia_docente', { titulo: 'Asistencia', curso: req.curso, clases, clase, planilla, hoy: hoy() });
});

router.post('/:cursoId/abrir', docente, cursoAsignado, async (req, res) => {
  const fecha = hoy();
  const id = await enTransaccion(async cliente => {
    const { rows: [clase] } = await cliente.query(
      `INSERT INTO clase_asistencia (curso_id, fecha, codigo_uno, vence_uno)
       VALUES ($1, $2, $3, now() + interval '5 minutes')
       ON CONFLICT (curso_id, fecha) DO NOTHING RETURNING id`, [req.curso.id, fecha, codigo()]
    );
    if (!clase) return null;
    await cliente.query(
      `INSERT INTO asistencia_matricula (clase_id, matricula_id)
       SELECT $1, mt.id FROM matricula mt JOIN usuario u ON u.id = mt.alumno_id
        WHERE mt.curso_id = $2 AND mt.estado = 'activa' AND u.activo`, [clase.id, req.curso.id]
    );
    return clase.id;
  });
  return volver(req, res, '', id ? 'Primer control abierto por cinco minutos.' : 'Ya hay un registro para la clase de hoy.', id ? '?clase=' + id : '');
});

router.post('/:cursoId/clases/:claseId/:accion', docente, cursoAsignado, async (req, res) => {
  const { claseId, accion } = req.params;
  if (!idValido(claseId)) return error(res, 404, 'Esa clase no existe.');
  let resultado;
  if (accion === 'segundo') {
    const nuevoCodigo = codigo();
    const alternativo = nuevoCodigo === '999999' ? '100000' : String(Number(nuevoCodigo) + 1);
    resultado = await consultar(
      `UPDATE clase_asistencia SET codigo_dos = CASE WHEN codigo_uno = $3 THEN $5::text ELSE $3 END,
              vence_dos = now() + interval '5 minutes'
        WHERE id = $1 AND curso_id = $2 AND NOT cerrada AND codigo_dos IS NULL
          AND vence_uno <= now() AND fecha = $4`,
      [claseId, req.curso.id, nuevoCodigo, hoy(), alternativo]
    );
  } else if (accion === 'cerrar') {
    resultado = await consultar(
      'UPDATE clase_asistencia SET cerrada = true WHERE id = $1 AND curso_id = $2 AND NOT cerrada',
      [claseId, req.curso.id]
    );
  } else {
    return error(res, 404, 'Esa acción no existe.');
  }
  const mensaje = !resultado.rowCount ? 'Esa acción ya no está disponible.' : accion === 'segundo' ? 'Segundo control abierto por cinco minutos.' : 'Asistencia cerrada.';
  return volver(req, res, '', mensaje, '?clase=' + claseId);
});

router.post('/:cursoId/clases/:claseId/corregir/:matriculaId', docente, cursoAsignado, async (req, res) => {
  const { claseId, matriculaId } = req.params;
  if (!idValido(claseId) || !idValido(matriculaId)) return error(res, 404, 'Ese registro no existe.');
  const motivo = String(req.body.motivo || '').trim();
  if (!motivo || motivo.length > 1000 || !['Presente', 'Ausente', 'Justificada'].includes(req.body.estado)) {
    return volver(req, res, '', 'Indicá el estado y el motivo de la corrección.', '?clase=' + claseId);
  }
  const resultado = await consultar(
    `UPDATE asistencia_matricula a SET estado_manual = $1, motivo = $2, revisado_por = $3, revisado_en = now()
       FROM clase_asistencia c
      WHERE a.clase_id = c.id AND c.id = $4 AND c.curso_id = $5 AND c.cerrada AND a.matricula_id = $6`,
    [req.body.estado, motivo, req.session.usuario.id, claseId, req.curso.id, matriculaId]
  );
  return volver(req, res, '', resultado.rowCount ? 'Asistencia corregida.' : 'Cerrá la asistencia antes de corregir.', '?clase=' + claseId);
});

router.get('/:cursoId/exportar', docente, cursoAsignado, async (req, res) => {
  const mes = req.query.mes;
  if (typeof mes !== 'string' || !fechaValida(mes + '-01')) return error(res, 400, 'Elegí un mes válido.');
  const registros = await filas(consultaPlanilla + `
      AND c.cerrada AND c.fecha >= $2::date AND c.fecha < $2::date + interval '1 month'
      ORDER BY c.fecha, u.nombre, u.id`, [req.curso.id, mes + '-01']);
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('Asistencia');
  hoja.addRow(['Fecha', 'Alumno', 'Cédula', 'Primer control', 'Segundo control', 'Estado', 'Justificativo', 'Motivo de corrección', 'Revisado por', 'Fecha de revisión']);
  const hora = new Intl.DateTimeFormat('es-PY', { timeZone: 'America/Asuncion', dateStyle: 'short', timeStyle: 'medium' });
  for (const r of registros) {
    hoja.addRow([r.fecha, r.nombre, r.cedula, r.marca_uno && hora.format(r.marca_uno),
      r.marca_dos && hora.format(r.marca_dos), r.estado, r.justificativo, r.motivo, r.revisado_por,
      r.revisado_en && hora.format(r.revisado_en)]);
  }
  res.set('Cache-Control', 'no-store');
  res.attachment('Asistencia-' + mes + '.xlsx');
  return res.send(Buffer.from(await libro.xlsx.writeBuffer()));
});

router.get('/:cursoId/alumno', alumno, alumnoMatriculado, async (req, res) => {
  const clase = await unaFila(
    `SELECT a.marca_uno, a.marca_dos, c.cerrada,
            CASE WHEN c.codigo_dos IS NULL AND c.vence_uno > now() THEN 1
                 WHEN c.vence_dos > now() THEN 2 END AS control
       FROM asistencia_matricula a JOIN clase_asistencia c ON c.id = a.clase_id
      WHERE c.curso_id = $1 AND c.fecha = $2 AND a.matricula_id = $3`,
    [req.curso.id, hoy(), req.matricula.id]
  );
  return res.render('asistencia_alumno', { titulo: 'Asistencia', curso: req.curso, clase });
});

router.post('/:cursoId/alumno', alumno, alumnoMatriculado, async (req, res) => {
  const valor = String(req.body.codigo || '').trim();
  if (!/^\d{6}$/.test(valor)) return volver(req, res, '/alumno', 'Ingresá el código de seis dígitos.');
  const registrado = await enTransaccion(async cliente => {
    const { rows: [clase] } = await cliente.query(
      `SELECT id, codigo_uno, codigo_dos, vence_uno > clock_timestamp() AS primero,
              vence_dos > clock_timestamp() AS segundo
         FROM clase_asistencia WHERE curso_id = $1 AND fecha = $2 AND NOT cerrada FOR UPDATE`,
      [req.curso.id, hoy()]
    );
    if (!clase) return false;
    if (!clase.segundo && (clase.codigo_dos || !clase.primero)) return false;
    const primero = !clase.codigo_dos;
    const marca = primero ? 'marca_uno' : 'marca_dos';
    const intentos = primero ? 'intentos_uno' : 'intentos_dos';
    const coincide = valor === (primero ? clase.codigo_uno : clase.codigo_dos);
    const { rowCount } = await cliente.query(
      `UPDATE asistencia_matricula
          SET ${marca} = CASE WHEN $3 THEN COALESCE(${marca}, now()) ELSE ${marca} END,
              ${intentos} = ${intentos} + CASE WHEN $3 THEN 0 ELSE 1 END
        WHERE clase_id = $1 AND matricula_id = $2 AND ${intentos} < 8`,
      [clase.id, req.matricula.id, coincide]
    );
    return coincide && rowCount > 0;
  });
  return volver(req, res, '/alumno', registrado ? 'Presencia registrada.' : 'Código inválido, control cerrado o límite de intentos alcanzado.');
});

function recibirDocumento(req, res, next) {
  return subirArchivo(req, res, fallo => {
    if (fallo instanceof multer.MulterError) {
      return volver(req, res, '/mis-justificativos', 'Adjuntá un solo documento de hasta 8 MB y revisá los campos del formulario.');
    }
    return next(fallo);
  });
}

function extensionDocumento(datos) {
  if (datos.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  if (datos.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (datos.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpg';
  return null;
}

router.get('/:cursoId/mis-justificativos', alumno, alumnoMatriculado, async (req, res) => {
  const lista = await filas(
    `SELECT id, fecha::text, motivo, archivo_nombre, estado, respuesta, respondido_en
       FROM justificativo_ausencia WHERE matricula_id = $1 ORDER BY fecha DESC`, [req.matricula.id]
  );
  res.set('Cache-Control', 'no-store');
  return res.render('justificativos_alumno', { titulo: 'Mis justificativos', curso: req.curso, lista, hoy: hoy() });
});

router.post('/:cursoId/mis-justificativos', alumno, alumnoMatriculado, recibirDocumento, async (req, res) => {
  const fecha = req.body.fecha;
  const motivo = String(req.body.motivo || '').trim();
  const extension = req.file && extensionDocumento(req.file.buffer);
  if (!fechaValida(fecha) || fecha > hoy() || !motivo || motivo.length > 1000 || !extension) {
    return volver(req, res, '/mis-justificativos', 'Indicá una fecha de hoy o anterior, el motivo y un archivo PDF, JPG o PNG.');
  }
  const nombre = 'Justificativo-' + fecha + '.' + extension;
  const resultado = await consultar(
    `INSERT INTO justificativo_ausencia (matricula_id, fecha, motivo, archivo_nombre, archivo_datos)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (matricula_id, fecha) DO NOTHING`,
    [req.matricula.id, fecha, motivo, nombre, req.file.buffer]
  );
  return volver(req, res, '/mis-justificativos', resultado.rowCount ? 'Justificativo enviado.' : 'Ya enviaste un justificativo para esa fecha.');
});

router.get('/:cursoId/justificativos', docente, cursoAsignado, async (req, res) => {
  const lista = await filas(
    `SELECT j.id, j.fecha::text, j.motivo, j.archivo_nombre, j.estado, j.respuesta, j.respondido_en,
            u.nombre, u.cedula, u.correo, u.telefono, responsable.nombre AS respondido_por
       FROM justificativo_ausencia j JOIN matricula mt ON mt.id = j.matricula_id
       JOIN usuario u ON u.id = mt.alumno_id
       LEFT JOIN usuario responsable ON responsable.id = j.respondido_por
      WHERE mt.curso_id = $1
      ORDER BY (j.estado = 'Pendiente') DESC, j.creado_en DESC`, [req.curso.id]
  );
  res.set('Cache-Control', 'no-store');
  return res.render('justificativos_docente', { titulo: 'Justificativos', curso: req.curso, lista });
});

router.post('/:cursoId/justificativos/:id/responder', docente, cursoAsignado, async (req, res) => {
  if (!idValido(req.params.id)) return error(res, 404, 'Ese justificativo no existe.');
  const estado = req.body.estado;
  const texto = String(req.body.respuesta || '').trim();
  const respuesta = texto || (estado === 'Aceptado' ? 'Recibimos y registramos tu justificativo. La clase cuenta para tu puntaje de asistencia.' : '');
  if (!respuesta || respuesta.length > 2000 || !['Aceptado', 'Rechazado'].includes(estado)) {
    return volver(req, res, '/justificativos', 'Elegí un estado y escribí una respuesta de hasta 2000 caracteres.');
  }
  const resultado = await consultar(
    `UPDATE justificativo_ausencia j SET estado = $1, respuesta = $2, respondido_por = $3, respondido_en = now()
       FROM matricula mt WHERE j.matricula_id = mt.id AND mt.curso_id = $4 AND j.id = $5 AND j.estado = 'Pendiente'`,
    [estado, respuesta, req.session.usuario.id, req.curso.id, req.params.id]
  );
  return volver(req, res, '/justificativos', resultado.rowCount ? (estado === 'Aceptado' ? 'Justificativo registrado. El alumno verá la confirmación al ingresar.' : 'Respuesta disponible para el alumno.') : 'El justificativo ya fue atendido o no está disponible.');
});

async function puedeDescargar(req, res, next) {
  if (req.session.usuario.rol === 'alumno') return alumnoMatriculado(req, res, next);
  return cursoAsignado(req, res, next);
}

router.get('/:cursoId/justificativos/:id/archivo', puedeDescargar, async (req, res) => {
  if (!idValido(req.params.id)) return error(res, 404, 'Ese archivo no existe.');
  const archivo = await unaFila(
    `SELECT j.archivo_nombre, j.archivo_datos
       FROM justificativo_ausencia j JOIN matricula mt ON mt.id = j.matricula_id
      WHERE j.id = $1 AND mt.curso_id = $2 AND ($3::integer IS NULL OR mt.id = $3)`,
    [req.params.id, req.curso.id, req.matricula?.id ?? null]
  );
  if (!archivo) return error(res, 404, 'Ese archivo no está disponible.');
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.attachment(archivo.archivo_nombre);
  return res.type('application/octet-stream').send(archivo.archivo_datos);
});

module.exports = router;
