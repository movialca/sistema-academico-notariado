'use strict';

const { filas } = require('./db');
const { calificacion, enLetras } = require('./escala');

async function deCurso(cursoId, evaluaciones, fechas, { incluirContacto = false } = {}) {
  const [alumnos, intentos, asistencia] = await Promise.all([
    filas(`SELECT mt.id, u.cedula, u.nombre${incluirContacto ? ', u.telefono, u.correo' : ''} FROM matricula mt JOIN usuario u ON u.id=mt.alumno_id
       WHERE mt.curso_id=$1 AND mt.estado='activa' AND NOT u.es_prueba ORDER BY u.nombre`, [cursoId]),
    filas(`SELECT i.matricula_id,i.evaluacion_id,i.puntaje FROM intento i JOIN matricula mt ON mt.id=i.matricula_id
       WHERE mt.curso_id=$1 AND i.evaluacion_id=ANY($2::int[]) AND i.enviado_en IS NOT NULL`, [cursoId,evaluaciones]),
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
      WHERE c.curso_id=$1 AND c.cerrada AND c.fecha=ANY($2::date[])`, [cursoId,fechas])
  ]);
  const notas = new Map(intentos.map(i => [i.matricula_id+':'+i.evaluacion_id, i.puntaje == null ? null : Number(i.puntaje)]));
  const presentes = new Map();
  for (const a of asistencia) {
    if (a.puntos == null) continue;
    const puntos = presentes.get(a.matricula_id) || [];
    puntos.push(Number(a.puntos));
    presentes.set(a.matricula_id,puntos);
  }
  return alumnos.map(a => {
    const [taller, examen, final] = evaluaciones.map(id => notas.get(a.id + ':' + id) ?? null);
    const marcas = presentes.get(a.id) || [];
    const puntos = marcas.length ? sumar(marcas) : null;
    const mitad = examen == null ? null : Math.round(examen * 50) / 100;
    const otraMitad = examen == null ? null : Math.round((examen - mitad) * 100) / 100;
    const tp = [taller, mitad, otraMitad, puntos];
    const rubros = [...tp, final];
    const total = rubros.some(p => p !== null) ? sumar(rubros) : null;
    const nota = marcas.length === 4 && rubros.every(p => p !== null) ? calificacion(total) : null;
    return { ...a, tp, rubros, total, nota, letra: nota == null ? null : enLetras(nota) };
  });
}

function sumar(puntos) {
  return Math.round(puntos.reduce((total, p) => total + (p ?? 0), 0) * 100) / 100;
}

module.exports = { deCurso, sumar };
