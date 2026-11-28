'use strict';

const { filas } = require('./db');
const { calificacion, enLetras } = require('./escala');

/**
 * Progreso de una matrícula: cada evaluación publicada del curso con su estado
 * y puntaje, más el acumulado y la calificación provisoria.
 */
async function deMatricula(matriculaId, cursoId) {
  const items = await filas(
    `SELECT e.id, e.tipo, e.titulo, e.puntaje AS maximo, e.abre_en, e.cierra_en,
            i.id AS intento_id, i.enviado_en, i.puntaje AS obtenido
       FROM evaluacion e
       LEFT JOIN intento i ON i.evaluacion_id = e.id AND i.matricula_id = $1
      WHERE e.curso_id = $2 AND e.publicada
      ORDER BY e.tipo DESC, e.creado_en`,
    [matriculaId, cursoId]
  );

  const ahora = new Date();
  const detalle = items.map((e) => {
    const abierta = (!e.abre_en || new Date(e.abre_en) <= ahora)
      && (!e.cierra_en || new Date(e.cierra_en) >= ahora);
    let estado = 'pendiente';
    if (e.enviado_en) estado = 'entregada';
    else if (e.intento_id) estado = 'empezada';
    else if (!abierta) estado = 'cerrada';
    return { ...e, abierta, estado, obtenido: e.obtenido === null ? null : Number(e.obtenido) };
  });

  const maximoTotal = detalle.reduce((s, e) => s + Number(e.maximo), 0);
  const obtenidoTotal = detalle.reduce((s, e) => s + (e.obtenido || 0), 0);
  const entregadas = detalle.filter((e) => e.estado === 'entregada').length;

  // La calificación se da recién cuando lo publicado cubre los 100 puntos del
  // curso. Antes de eso una nota sobre 100 engaña: 10 de 10 daría "uno".
  const completo = maximoTotal >= 100;
  const nota = completo ? calificacion(obtenidoTotal) : null;

  return {
    detalle,
    tareas: detalle.filter((e) => e.tipo === 'tarea'),
    finales: detalle.filter((e) => e.tipo === 'final'),
    maximoTotal,
    obtenidoTotal: Math.round(obtenidoTotal * 100) / 100,
    entregadas,
    totales: detalle.length,
    completo,
    rendimiento: maximoTotal ? Math.round((obtenidoTotal / maximoTotal) * 100) : null,
    calificacion: nota,
    enLetras: nota ? enLetras(nota) : null
  };
}

module.exports = { deMatricula };
