'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);

const { pool } = require('./db');
const { requiereIngreso } = require('./auth');

const app = express();
const { enlaceWhatsApp, correoValido } = require('./contacto');
app.locals.enlaceWhatsApp = enlaceWhatsApp;
app.locals.correoValido = correoValido;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('trust proxy', 1);

app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use(
  session({
    store: new PgSession({ pool, tableName: 'session' }),
    secret: process.env.SESSION_SECRET || 'secreto-inseguro-de-desarrollo',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 8
    }
  })
);

// Datos disponibles en todas las vistas
app.use((req, res, next) => {
  res.locals.usuario = req.session.usuario || null;
  res.locals.aviso = req.session.aviso || null;
  delete req.session.aviso;
  next();
});

app.use('/', require('./routes/ingreso'));
app.use('/coordinacion', requiereIngreso, require('./routes/coordinacion'));
app.use((req, res, next) => {
  if (req.session.usuario?.rol === 'coordinador') return res.redirect('/coordinacion');
  return next();
});
app.use('/', requiereIngreso, require('./routes/inicio'));
app.use('/docentes', requiereIngreso, require('./routes/docentes'));
app.use('/contacto', requiereIngreso, require('./routes/contacto'));
app.use('/alumnos', requiereIngreso, require('./routes/alumnos'));
app.use('/materias', requiereIngreso, require('./routes/materias'));
app.use('/secciones', requiereIngreso, require('./routes/secciones'));
app.use('/planillas', requiereIngreso, require('./routes/planillas'));
app.use('/agenda', requiereIngreso, require('./routes/agenda'));
app.use('/asistencia', requiereIngreso, require('./routes/asistencia'));
app.use('/cursos', requiereIngreso, require('./routes/cursos'));
app.use('/importar', requiereIngreso, require('./routes/importar'));
app.use('/materiales', requiereIngreso, require('./routes/materiales'));
app.use('/evaluaciones', requiereIngreso, require('./routes/evaluaciones'));
app.use('/mi-curso', requiereIngreso, require('./routes/micurso'));

app.use((req, res) => {
  res.status(404).render('error', {
    titulo: 'No encontrado',
    mensaje: 'Esa pantalla no existe.'
  });
});

// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).render('error', {
    titulo: 'Error',
    mensaje: process.env.NODE_ENV === 'production'
      ? 'Ocurrió un error inesperado.'
      : error.message
  });
});

const puerto = process.env.PORT || 3000;

if (require.main === module) {
  app.listen(puerto, () => {
    console.log(`Sistema académico escuchando en el puerto ${puerto}`);
  });
}

module.exports = app;
