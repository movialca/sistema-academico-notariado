'use strict';

const express = require('express');
const multer = require('multer');
const ExcelJS = require('exceljs');

const { filas, unaFila, enTransaccion } = require('../db');
const { requiereRol, hashear, normalizarCedula } = require('../auth');

const router = express.Router();
const subida = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

/**
 * Lee una planilla de calificación: nombre en la columna C y cédula en la D,
 * a partir de la fila de encabezado. Tolera que la fila inicial varíe.
 */
async function leerPlanilla(buffer) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(buffer);
  const hoja = libro.worksheets[0];
  if (!hoja) throw new Error('El archivo no tiene ninguna hoja.');

  const alumnos = [];

  hoja.eachRow((fila, numero) => {
    const nombre = String(fila.getCell(3).value || '').trim();
    const cedulaCruda = fila.getCell(4).value;
    const cedula = normalizarCedula(
      cedulaCruda && typeof cedulaCruda === 'object' && 'result' in cedulaCruda
        ? cedulaCruda.result
        : cedulaCruda
    );

    if (!nombre || !cedula) return;
    if (/apellidos|nombres/i.test(nombre)) return; // encabezado
    if (cedula.length < 5) return;

    alumnos.push({ fila: numero, nombre, cedula });
  });

  return alumnos;
}

router.get('/', requiereRol('maestro'), async (req, res, next) => {
  try {
    const cursos = await filas(`
      SELECT c.id, m.nombre AS materia, s.nombre AS seccion, c.periodo
        FROM curso c
        JOIN materia m ON m.id = c.materia_id
        JOIN seccion s ON s.id = c.seccion_id
       ORDER BY c.periodo DESC, m.nombre, s.nombre
    `);
    return res.render('importar', { titulo: 'Importar planilla', cursos, resultado: null });
  } catch (error) {
    return next(error);
  }
});

router.post('/', requiereRol('maestro'), subida.single('planilla'), async (req, res, next) => {
  try {
    const cursos = await filas(`
      SELECT c.id, m.nombre AS materia, s.nombre AS seccion, c.periodo
        FROM curso c
        JOIN materia m ON m.id = c.materia_id
        JOIN seccion s ON s.id = c.seccion_id
       ORDER BY c.periodo DESC, m.nombre, s.nombre
    `);

    if (!req.file) {
      return res.status(400).render('importar', {
        titulo: 'Importar planilla',
        cursos,
        resultado: { error: 'Elegí un archivo .xlsx.' }
      });
    }

    const curso = await unaFila('SELECT id FROM curso WHERE id = $1', [req.body.curso_id]);
    if (!curso) {
      return res.status(400).render('importar', {
        titulo: 'Importar planilla',
        cursos,
        resultado: { error: 'Elegí a qué curso se matriculan estos alumnos.' }
      });
    }

    const leidos = await leerPlanilla(req.file.buffer);

    // Cédulas repetidas dentro del mismo archivo
    const conteo = new Map();
    leidos.forEach((a) => conteo.set(a.cedula, (conteo.get(a.cedula) || 0) + 1));
    const repetidasEnArchivo = [...conteo.entries()]
      .filter(([, veces]) => veces > 1)
      .map(([cedula]) => ({
        cedula,
        nombres: leidos.filter((a) => a.cedula === cedula).map((a) => `${a.nombre} (fila ${a.fila})`)
      }));

    // Mismo nombre con distinta cédula: suele ser un dígito mal tipeado
    const porNombre = new Map();
    leidos.forEach((a) => {
      const clave = a.nombre.toLowerCase().replace(/\s+/g, ' ').trim();
      if (!porNombre.has(clave)) porNombre.set(clave, []);
      porNombre.get(clave).push(a);
    });
    const mismoNombreOtraCedula = [...porNombre.values()]
      .filter((grupo) => grupo.length > 1 && new Set(grupo.map((a) => a.cedula)).size > 1)
      .map((grupo) => ({
        nombre: grupo[0].nombre,
        cedulas: grupo.map((a) => `${a.cedula} (fila ${a.fila})`)
      }));

    const resumen = await enTransaccion(async (cliente) => {
      const creados = [];
      const yaExistian = [];
      const nombreDistinto = [];
      let matriculados = 0;

      for (const alumno of leidos) {
        const { rows } = await cliente.query('SELECT id, nombre, rol FROM usuario WHERE cedula = $1', [alumno.cedula]);
        let usuarioId;

        if (rows.length === 0) {
          const insercion = await cliente.query(
            `INSERT INTO usuario (cedula, nombre, rol, password_hash)
             VALUES ($1, $2, 'alumno', $3) RETURNING id`,
            [alumno.cedula, alumno.nombre, hashear(alumno.cedula)]
          );
          usuarioId = insercion.rows[0].id;
          creados.push(alumno);
        } else {
          usuarioId = rows[0].id;
          yaExistian.push(alumno);
          if (rows[0].nombre.toLowerCase() !== alumno.nombre.toLowerCase()) {
            nombreDistinto.push({ cedula: alumno.cedula, enSistema: rows[0].nombre, enPlanilla: alumno.nombre });
          }
        }

        const matricula = await cliente.query(
          `INSERT INTO matricula (curso_id, alumno_id) VALUES ($1, $2)
           ON CONFLICT (curso_id, alumno_id) DO NOTHING RETURNING id`,
          [curso.id, usuarioId]
        );
        if (matricula.rows.length > 0) matriculados += 1;
      }

      return { leidos: leidos.length, creados, yaExistian, nombreDistinto, matriculados };
    });

    return res.render('importar', {
      titulo: 'Importar planilla',
      cursos,
      resultado: { ...resumen, repetidasEnArchivo, mismoNombreOtraCedula, error: null }
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
module.exports.leerPlanilla = leerPlanilla;
