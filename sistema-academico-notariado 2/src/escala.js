'use strict';

/** Escala institucional: 91-100 cinco, 81-90 cuatro, 71-80 tres, 60-70 dos, menos de 60 uno. */
const LETRA = { 5: 'Cinco', 4: 'Cuatro', 3: 'Tres', 2: 'Dos', 1: 'Uno' };

function calificacion(total) {
  if (total >= 91) return 5;
  if (total >= 81) return 4;
  if (total >= 71) return 3;
  if (total >= 60) return 2;
  return 1;
}

function enLetras(nota) {
  return LETRA[nota] || '';
}

module.exports = { calificacion, enLetras, LETRA };
