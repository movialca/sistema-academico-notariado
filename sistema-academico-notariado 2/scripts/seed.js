'use strict';

/**
 * Crea el usuario maestro y los datos mínimos para empezar.
 * Uso:  node scripts/seed.js "1234567" "Mónica Oviedo"
 * La contraseña inicial es la cédula.
 */

require('dotenv').config();

const { pool } = require('../src/db');
const { hashear, normalizarCedula } = require('../src/auth');

async function principal() {
  const cedula = normalizarCedula(process.argv[2]);
  const nombre = (process.argv[3] || '').trim();

  if (!cedula || !nombre) {
    console.error('Uso: node scripts/seed.js "<cedula>" "<apellidos y nombres>"');
    process.exit(1);
  }

  await pool.query(
    `INSERT INTO usuario (cedula, nombre, rol, password_hash)
     VALUES ($1, $2, 'maestro', $3)
     ON CONFLICT (cedula) DO UPDATE SET rol = 'maestro', nombre = EXCLUDED.nombre`,
    [cedula, nombre, hashear(cedula)]
  );

  for (const seccion of ['RP-A', 'RP-B', 'RP-C']) {
    await pool.query('INSERT INTO seccion (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING', [seccion]);
  }

  console.log(`Usuario maestro listo: ${nombre} (cédula ${cedula}).`);
  console.log('Secciones RP-A, RP-B y RP-C creadas.');
  console.log('Ingresá con tu cédula como usuario y como contraseña.');

  await pool.end();
}

principal().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
