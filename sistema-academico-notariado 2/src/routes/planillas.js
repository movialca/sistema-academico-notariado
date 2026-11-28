'use strict';

const express = require('express');
const ExcelJS = require('exceljs');
const { filas, unaFila } = require('../db');
const { requiereRol, requiereCurso } = require('../auth');
const { deCurso, sumar } = require('../calificaciones');

const router = express.Router();
const firma = 'Mg. Miguel Cano y Mg. Mónica Oviedo';
const autorizarCurso = requiereCurso('cursoId');
const personal = [
  requiereRol('maestro', 'docente', 'coordinador'),
  (req, res, next) => req.session.usuario.rol === 'coordinador' ? next() : autorizarCurso(req, res, next)
];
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

const formatos = require('../../formatos/planillas.json');
const campos = ['taller', 'examen', 'final'];

router.get('/:cursoId', ...personal, async (req, res) => {
  const seccion = claveSeccion(req.curso.seccion);
  const formato = formatos[seccion];
  if (!formato) return error(res, 400, 'No hay un formato institucional disponible para esta sección.');

  const [evaluaciones, agenda] = await Promise.all([
    filas('SELECT id, titulo, puntaje FROM evaluacion WHERE curso_id=$1 AND publicada ORDER BY creado_en, id', [req.curso.id]),
    filas('SELECT fecha::text FROM agenda_clase WHERE curso_id=$1 ORDER BY fecha', [req.curso.id])
  ]);
  const rubros = campos.map((campo, i) => {
    const opciones = evaluaciones.filter(e => Number(e.puntaje) === maxima[i]);
    const elegida = opciones.find(e => String(e.id) === req.query[campo]) ?? (opciones.length === 1 ? opciones[0] : null);
    return { campo, puntos: maxima[i], opciones, elegida };
  });
  const seleccion = typeof req.query.fecha === 'string' ? agenda.findIndex(a => a.fecha === req.query.fecha) : -1;
  const inicio = seleccion >= 0 ? seleccion : 0;
  const fechas = agenda.slice(inicio, inicio + 4).map(a => a.fecha);
  const requiereSeleccion = rubros.some(r => r.opciones.length > 1 && !r.elegida) || (agenda.length > 4 && seleccion < 0);
  res.set('Cache-Control', 'no-store');
  if (req.query.descargar !== 'xlsx' || requiereSeleccion) {
    return res.render('planillas', { titulo: 'Planilla y acta de calificaciones', curso: req.curso,
      rubros, agenda, fechas, requiereSeleccion });
  }

  const alumnos = await deCurso(req.curso.id, rubros.map(r => r.elegida?.id ?? null), fechas);
  if (formato.capacidad.some(maximo => alumnos.length > maximo)) {
    return error(res, 409, 'El curso tiene más alumnos que filas disponibles en el modelo institucional. Contactá a administración para ampliar el formato.');
  }

  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(Buffer.from(formato.base64, 'base64'));
  for (const hoja of libro.worksheets) {
    const actaCorta = /ACTA DE EXAMEN/i.test(hoja.name);
    if (actaCorta) {
      const texto = hoja.getCell('B9');
      texto.value = texto.value.replace(/(de la materia\s+)[.…]+/i, (_, prefijo) => prefijo + req.curso.materia);
      hoja.getCell('B63').value = 'Nombre y Apellido de los Evaluadores: ' + firma;
    } else {
      hoja.getCell('B11').value = 'Módulo: ' + req.curso.materia;
      hoja.getCell('B12').value = 'Profesores: ' + firma;
    }
    alumnos.forEach((a, i) => {
      const fila = hoja.getRow(i + (actaCorta ? 13 : 14));
      const valores = actaCorta
        ? [a.tp.some(p => p !== null) ? sumar(a.tp) : null, a.nota, a.letra]
        : [...a.rubros, a.total, a.nota, a.letra];
      [i + 1, a.nombre, String(a.cedula), ...valores].forEach((v, col) => { fila.getCell(col + 2).value = v; });
    });
  }
  const materia = req.curso.materia.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 90);
  res.attachment('Calificaciones-' + materia + '-RP-' + seccion + '.xlsx');
  return res.send(Buffer.from(await libro.xlsx.writeBuffer()));
});

function claveSeccion(nombre) {
  const s = String(nombre).trim().toUpperCase();
  return s.match(/^(?:RP[- ]?|SECCI[ÓO]N\s+)?([ABC])$/)?.[1] || '';
}

module.exports = router;
