'use strict';

const express = require('express');
const multer = require('multer');
const ExcelJS = require('exceljs');
const { filas, unaFila } = require('../db');
const { requiereRol, requiereCurso } = require('../auth');
const { calificacion, enLetras } = require('../escala');

const router = express.Router();
const subir = multer({ storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 4, fieldSize: 64 } }).single('plantilla');
const firma = 'Mg. Miguel Cano y Mg. Mónica Oviedo';
const personal = [requiereRol('maestro', 'docente'), requiereCurso('cursoId')];
const maxima = [10, 20, 60];

function error(res, estado, mensaje) {
  return res.status(estado).render('error', { titulo: 'Exportar planilla', mensaje });
}

router.param('cursoId', async (req, res, next, id) => {
  if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) return error(res, 404, 'Ese curso no existe.');
  const curso = await unaFila(
    `SELECT c.id, m.nombre AS materia, s.nombre AS seccion
     FROM curso c JOIN materia m ON m.id=c.materia_id JOIN seccion s ON s.id=c.seccion_id WHERE c.id=$1`, [id]);
  if (!curso) return error(res, 404, 'Ese curso no existe.');
  req.curso = curso;
  return next();
});

router.get('/:cursoId', ...personal, async (req, res) => {
  const [evaluaciones, fechas] = await Promise.all([
    filas('SELECT id, titulo, puntaje FROM evaluacion WHERE curso_id=$1 AND publicada ORDER BY creado_en, id', [req.curso.id]),
    filas('SELECT fecha::text FROM agenda_clase WHERE curso_id=$1 ORDER BY fecha', [req.curso.id])
  ]);
  return res.render('planillas', { titulo: 'Exportar planilla institucional', curso: req.curso, evaluaciones, fechas, maxima });
});

function recibir(req, res, next) {
  subir(req, res, fallo => {
    if (fallo instanceof multer.MulterError) return error(res, 400, 'Adjuntá un solo archivo Excel de hasta 5 MB.');
    return next(fallo);
  });
}

router.post('/:cursoId', ...personal, recibir, async (req, res) => {
  const evaluaciones = [req.body.taller, req.body.examen, req.body.final];
  if (evaluaciones.some(id => typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id) || Number(id)>2147483647)
      || new Set(evaluaciones).size !== 3 || !req.file || !req.file.originalname.toLowerCase().endsWith('.xlsx')) {
    return error(res, 400, 'Elegí las tres evaluaciones y adjuntá el modelo Excel de esta sección.');
  }
  const elegidas = await filas('SELECT id,puntaje FROM evaluacion WHERE curso_id=$1 AND publicada AND id=ANY($2::int[])',
    [req.curso.id,evaluaciones]);
  if (!evaluaciones.every((id,i)=>elegidas.some(e => String(e.id)===id && Number(e.puntaje)===maxima[i]))) {
    return error(res, 400, 'Las evaluaciones publicadas de este curso deben valer 10, 20 y 60 puntos.');
  }
  const fecha = req.body.fecha;
  const fechaReal = typeof fecha === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(fecha) ? new Date(fecha+'T00:00:00Z') : null;
  if (!fechaReal || !Number.isFinite(+fechaReal) || fechaReal.toISOString().slice(0,10)!==fecha) {
    return error(res, 400, 'Elegí una fecha inicial válida de la agenda.');
  }
  const agenda = await filas(`SELECT fecha::text FROM agenda_clase WHERE curso_id=$1 AND fecha >= $2::date
     ORDER BY fecha LIMIT 4`, [req.curso.id,fecha]);
  if (agenda.length !== 4 || agenda[0].fecha !== fecha) {
    return error(res, 400, 'Publicá primero las cuatro fechas del módulo en Agenda.');
  }

  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(req.file.buffer);
  } catch {
    return error(res, 400, 'El archivo no es un modelo Excel válido.');
  }
  const seccion = claveSeccion(req.curso.seccion);
  if (!seccion || libro.worksheets.length !== 2 || !libro.worksheets[0].name.startsWith('PLANILLA') ||
      !libro.worksheets[1].name.trim().startsWith('ACTA') ||
      libro.worksheets.some(h => claveSeccion(h.name) !== seccion || h.rowCount > 500 || h.columnCount > 30)) {
    return error(res, 400, 'Adjuntá el modelo institucional con la planilla y el acta de la sección ' + req.curso.seccion + '.');
  }

  const [alumnos, intentos, asistencia] = await Promise.all([
    filas(`SELECT mt.id, u.cedula, u.nombre FROM matricula mt JOIN usuario u ON u.id=mt.alumno_id
       WHERE mt.curso_id=$1 AND mt.estado='activa' AND NOT u.es_prueba ORDER BY u.nombre`, [req.curso.id]),
    filas(`SELECT i.matricula_id,i.evaluacion_id,i.puntaje FROM intento i JOIN matricula mt ON mt.id=i.matricula_id
       WHERE mt.curso_id=$1 AND i.evaluacion_id=ANY($2::int[]) AND i.enviado_en IS NOT NULL`, [req.curso.id,evaluaciones]),
    filas(`SELECT a.matricula_id,
      CASE WHEN a.estado_manual IN ('Presente','Justificada') THEN 2.5
           WHEN j.estado='Aceptado' THEN 2.5
           WHEN a.estado_manual='Ausente' THEN 0
           WHEN a.marca_uno IS NOT NULL AND a.marca_dos IS NOT NULL THEN 2.5
           WHEN j.estado='Pendiente' THEN NULL
           WHEN a.marca_uno IS NULL AND a.marca_dos IS NOT NULL AND EXISTS (SELECT 1 FROM agenda_clase ag WHERE ag.curso_id=c.curso_id AND ag.fecha=c.fecha AND ag.medio_segundo_bloque) THEN 1.25
           WHEN a.marca_uno IS NULL AND a.marca_dos IS NULL THEN 0 END AS puntos
      FROM clase_asistencia c JOIN asistencia_matricula a ON a.clase_id=c.id
      LEFT JOIN justificativo_ausencia j ON j.matricula_id=a.matricula_id AND j.fecha=c.fecha
      WHERE c.curso_id=$1 AND c.cerrada AND c.fecha=ANY($2::date[])`, [req.curso.id,agenda.map(d=>d.fecha)])
  ]);
  const porCedula = new Map(alumnos.map(a => [a.cedula,a]));
  const notas = new Map(intentos.map(i => [i.matricula_id+':'+i.evaluacion_id, i.puntaje == null ? null : Number(i.puntaje)]));
  const presentes = new Map();
  for (const a of asistencia) {
    if (a.puntos == null) continue;
    const puntos = presentes.get(a.matricula_id) || [];
    puntos.push(Number(a.puntos));
    presentes.set(a.matricula_id,puntos);
  }
  const observaciones = new Set();
  for (const hoja of libro.worksheets) {
    const actaCorta = /ACTA DE EXAMEN/i.test(hoja.name);
    if (!actaCorta) {
      hoja.getCell('B11').value = 'Módulo: ' + req.curso.materia;
      hoja.getCell('B12').value = 'Profesores: ' + firma;
    } else {
      const texto = hoja.getCell('B9').value;
      if (typeof texto === 'string') {
        hoja.getCell('B9').value = texto.replace(/(de la materia\s+)[.…]+/i, (_, prefijo) => prefijo + req.curso.materia);
      }
      const evaluador = hoja.getCell('B63');
      if (typeof evaluador.value === 'string' && evaluador.value.includes('Nombre y Apellido')) {
        evaluador.value = 'Nombre y Apellido de los Evaluadores: ' + firma;
      }
    }
    const padron = new Map();
    for (let i=actaCorta ? 13 : 14; i<=hoja.rowCount; i++) {
      const fila = hoja.getRow(i);
      if (typeof fila.getCell(2).value !== 'number' || !fila.getCell(3).value) continue;
      const cedula = String(fila.getCell(4).value ?? '').replace(/\D/g,'');
      const lista = padron.get(cedula) || [];
      lista.push(fila);
      padron.set(cedula,lista);
    }
    for (const [cedula, lista] of padron) {
      for (const fila of lista) {
        for (let col=5; col<=(actaCorta ? 7 : 12); col++) fila.getCell(col).value=null;
      }
      if (!cedula || lista.length > 1 || !porCedula.has(cedula)) {
        observaciones.add((cedula || 'Sin cédula') + ' · ' + (!cedula ? 'Fila sin cédula válida' : lista.length > 1 ? 'Cédula repetida en el modelo' : 'Sin matrícula activa en este curso'));
        continue;
      }
      const fila = lista[0];
      const a = porCedula.get(cedula);
      const [taller, examen, final] = evaluaciones.map(id=>notas.get(a.id+':'+id) ?? null);
      const marcas = presentes.get(a.id) || [];
      const puntos = marcas.length ? sumar(marcas) : null;
      const mitad = examen == null ? null : Math.round(examen*50)/100;
      const otraMitad = examen == null ? null : Math.round((examen-mitad)*100)/100;
      const tp = [taller,mitad,otraMitad,puntos];
      const rubros = [...tp,final];
      const total = rubros.some(p=>p!==null) ? sumar(rubros) : null;
      const nota = marcas.length===4 && rubros.every(p=>p!==null) ? calificacion(total) : null;
      const valores = actaCorta
        ? [tp.some(p=>p!==null) ? sumar(tp) : null,nota,nota ? enLetras(nota) : null]
        : [...rubros,total,nota,nota ? enLetras(nota) : null];
      valores.forEach((v,i)=>{fila.getCell(i+5).value=v;});
    }
    for (const a of alumnos) if (!padron.has(a.cedula)) observaciones.add(a.cedula + ' · Matrícula activa sin fila en el modelo');
  }
  if (observaciones.size) {
    const control = libro.addWorksheet('Control de padrón');
    control.getColumn(1).width=64;
    control.addRow(['Revisar antes de cerrar la planilla']);
    for (const item of observaciones) control.addRow([item]);
  }
  res.set('Cache-Control','no-store');
  res.attachment('Calificaciones-RP-' + seccion + '.xlsx');
  return res.send(Buffer.from(await libro.xlsx.writeBuffer()));
});

function sumar(puntos) {
  return Math.round(puntos.reduce((total,p)=>total+(p ?? 0),0)*100)/100;
}
function claveSeccion(nombre) {
  const s=String(nombre).trim().toUpperCase();
  return s.match(/RP[- ]?([ABC])$/)?.[1] || s.match(/^[ABC]$/)?.[0] || '';
}

module.exports = router;
