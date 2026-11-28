'use strict';

const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('Falta la variable de entorno DATABASE_URL');
}

// Railway entrega Postgres con TLS; en local no hace falta.
const necesitaSsl = /[?&]sslmode=require/.test(connectionString)
  || (process.env.PGSSL || '').toLowerCase() === 'true';

const pool = new Pool({
  connectionString,
  ssl: necesitaSsl ? { rejectUnauthorized: false } : false,
  max: Number(process.env.PG_POOL_MAX || 10)
});

async function consultar(texto, parametros) {
  const resultado = await pool.query(texto, parametros);
  return resultado;
}

async function unaFila(texto, parametros) {
  const { rows } = await pool.query(texto, parametros);
  return rows[0] || null;
}

async function filas(texto, parametros) {
  const { rows } = await pool.query(texto, parametros);
  return rows;
}

async function enTransaccion(trabajo) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}

module.exports = { pool, consultar, unaFila, filas, enTransaccion };
