'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

const CARPETA = path.join(__dirname, '..', 'db', 'migrations');

async function principal() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS migracion (
      nombre      TEXT PRIMARY KEY,
      aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const { rows } = await pool.query('SELECT nombre FROM migracion');
  const yaAplicadas = new Set(rows.map((f) => f.nombre));

  const archivos = fs
    .readdirSync(CARPETA)
    .filter((n) => n.endsWith('.sql'))
    .sort();

  let aplicadas = 0;

  for (const archivo of archivos) {
    if (yaAplicadas.has(archivo)) continue;

    const sql = fs.readFileSync(path.join(CARPETA, archivo), 'utf8');
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query(sql);
      await cliente.query('INSERT INTO migracion (nombre) VALUES ($1)', [archivo]);
      await cliente.query('COMMIT');
      console.log(`aplicada: ${archivo}`);
      aplicadas += 1;
    } catch (error) {
      await cliente.query('ROLLBACK');
      console.error(`falló: ${archivo}`);
      throw error;
    } finally {
      cliente.release();
    }
  }

  console.log(aplicadas === 0 ? 'sin migraciones pendientes' : `${aplicadas} migración(es) aplicada(s)`);
  await pool.end();
}

principal().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
