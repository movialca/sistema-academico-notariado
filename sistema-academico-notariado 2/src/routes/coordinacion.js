'use strict';

const express = require('express');
const ExcelJS = require('exceljs');
const { filas, unaFila, consultar } = require('../db');
const { requiereRol, hashear } = require('../auth');
const { deCurso } = require('../calificaciones');
const router = express.Router();
const maestro = requiereRol('maestro');
router.use(requiereRol('maestro','coordinador'));

const categorias = ['Suspensión de clases','Solicitud de documentos','Comunicado institucional'];

function volver(req,res,aviso) {
  req.session.aviso = aviso;
  return res.redirect(303,'/coordinacion');
}

router.get('/', async (req,res) => {
  const esMaestro = req.session.usuario.rol === 'maestro';
  const [avisos,secciones,cuentas] = await Promise.all([
    filas(`SELECT a.*, s.nombre AS seccion FROM aviso_institucional a
      LEFT JOIN seccion s ON s.id=a.seccion_id ORDER BY a.publicado_en DESC,a.id DESC`),
    filas('SELECT id,nombre FROM seccion WHERE activo ORDER BY nombre'),
    esMaestro ? filas("SELECT id,cedula,nombre,activo FROM usuario WHERE rol='coordinador' ORDER BY nombre") : []
  ]);
  return res.render('coordinacion',{titulo:'Coordinación',avisos,secciones,cuentas,esMaestro,categorias});
});

router.post('/avisos',async (req,res) => {
  const {categoria}=req.body;
  const titulo=String(req.body.titulo||'').trim();
  const mensaje=String(req.body.mensaje||'').trim();
  const seccion=String(req.body.seccion||'');
  if (!categorias.includes(categoria)||!titulo||titulo.length>150||!mensaje||mensaje.length>4000||
      (seccion&&(!/^[1-9]\d{0,9}$/.test(seccion)||Number(seccion)>2147483647))) {
    return volver(req,res,'Revisá el asunto, el destinatario y el texto del aviso.');
  }
  const r=await consultar(`INSERT INTO aviso_institucional(autor_id,seccion_id,categoria,titulo,mensaje)
     SELECT $1,$2::integer,$3,$4,$5 WHERE $2::integer IS NULL OR EXISTS(SELECT 1 FROM seccion WHERE id=$2 AND activo)`,
     [req.session.usuario.id,seccion||null,categoria,titulo,mensaje]);
  return volver(req,res,r.rowCount?'Aviso institucional publicado.':'La sección elegida no está disponible.');
});

router.post('/avisos/:id/archivar',async (req,res) => {
  if (/^[1-9]\d{0,9}$/.test(req.params.id)&&Number(req.params.id)<=2147483647) {
    await consultar('UPDATE aviso_institucional SET archivado_en=now() WHERE id=$1 AND archivado_en IS NULL',[req.params.id]);
  }
  return volver(req,res,'El aviso ya no se muestra en el inicio.');
});

router.post('/cuentas',maestro,async (req,res) => {
  const nombre=String(req.body.nombre||'').trim();
  const usuario=String(req.body.usuario||'').trim().toLowerCase();
  const clave=String(req.body.clave||'');
  if (!nombre||nombre.length>160||!/^coord\.[a-z][a-z0-9.-]{2,40}$/.test(usuario)||clave.length<12||
      Buffer.byteLength(clave)>72||!clave.trim()) {
    return volver(req,res,'Usá un usuario que comience con coord. y una contraseña de 12 caracteres como mínimo y hasta 72 bytes.');
  }
  const r=await consultar(`INSERT INTO usuario(cedula,nombre,rol,password_hash)
     VALUES($1,$2,'coordinador',$3) ON CONFLICT(cedula) DO NOTHING`,[usuario,nombre,hashear(clave)]);
  return volver(req,res,r.rowCount?'Cuenta de Coordinación creada.':'Ese usuario ya existe.');
});

router.post('/cuentas/:id/estado',maestro,async(req,res)=>{
  const {id}=req.params;
  if (!/^[1-9]\d{0,9}$/.test(id)||Number(id)>2147483647||!['si','no'].includes(req.body.activo)) {
    return volver(req,res,'Revisá la cuenta y su estado.');
  }
  const r=await consultar("UPDATE usuario SET activo=$1 WHERE id=$2 AND rol='coordinador'",[req.body.activo==='si',id]);
  return volver(req,res,r.rowCount?'Estado actualizado.':'La cuenta no existe.');
});

const consultaCursos = `SELECT c.id,c.periodo,c.cerrado,m.nombre AS materia,s.nombre AS seccion
  FROM curso c JOIN materia m ON m.id=c.materia_id JOIN seccion s ON s.id=c.seccion_id`;

router.get('/cursos', async (req, res) => {
  const cursos = await filas(consultaCursos + ' ORDER BY c.cerrado,c.periodo DESC,m.nombre,s.nombre');
  res.set('Cache-Control','no-store');
  return res.render('coordinacion_cursos', { titulo:'Cursos de EDUPCA',cursos });
});

router.get('/cursos/:id', async (req, res) => {
  const { id } = req.params;
  const curso = /^[1-9]\d{0,9}$/.test(id) && Number(id)<=2147483647
    ? await unaFila(consultaCursos + ' WHERE c.id=$1',[id]) : null;
  if (!curso) return res.status(404).render('error',{titulo:'Cursos',mensaje:'Ese curso no existe.'});
  const [evaluaciones, agenda] = await Promise.all([
    filas('SELECT id,puntaje,titulo FROM evaluacion WHERE curso_id=$1 AND publicada AND puntaje IN (10,20,60) ORDER BY titulo,id',[id]),
    filas('SELECT fecha::text FROM agenda_clase WHERE curso_id=$1 ORDER BY fecha',[id])
  ]);
  const rubros = [['taller','Taller',10],['examen','Examen parcial',20],['final','Trabajo Final',60]].map(([campo,titulo,puntos]) => {
    const opciones = evaluaciones.filter(e=>Number(e.puntaje)===puntos);
    const seleccion = opciones.find(e=>String(e.id)===req.query[campo]) ?? (opciones.length===1 ? opciones[0] : null);
    return { campo,titulo,puntos,opciones,seleccion };
  });
  const inicio = typeof req.query.fecha==='string' ? agenda.findIndex(d=>d.fecha===req.query.fecha) : agenda.length===4 ? 0 : -1;
  const fechas = inicio===-1 ? [] : agenda.slice(inicio,inicio+4).map(d=>d.fecha);
  const listo = fechas.length===4 && rubros.every(r=>r.seleccion);
  const alumnos = listo
    ? await deCurso(curso.id,rubros.map(r=>r.seleccion.id),fechas,{ incluirContacto: true })
    : await filas(`SELECT u.nombre,u.cedula,u.telefono,u.correo FROM matricula mt JOIN usuario u ON u.id=mt.alumno_id
      WHERE mt.curso_id=$1 AND mt.estado='activa' AND NOT u.es_prueba ORDER BY u.nombre`,[id]);
  res.set('Cache-Control','no-store');
  if (req.query.descargar === 'xlsx') {
    if (!listo) return res.status(400).render('error', {
      titulo: 'Descargar calificaciones',
      mensaje: 'Seleccioná las tres evaluaciones publicadas y las cuatro fechas del módulo antes de descargar.'
    });
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Calificaciones finales');
    hoja.addRow([curso.materia + ' · ' + curso.seccion + ' · ' + curso.periodo]);
    hoja.addRow(['Inicio del módulo', fechas[0], 'Última clase', fechas[3]]);
    hoja.addRow(['Alumno','Cédula','TP 1','TP 2','TP 3','Asistencia','Trabajo Final','Total sobre 100','Calificación final','En letras','Estado']);
    hoja.getRow(3).font = { bold: true };
    [36, 17, 12, 12, 12, 15, 17, 18, 20, 15, 16].forEach((ancho, i) => { hoja.getColumn(i + 1).width = ancho; });
    hoja.views = [{ state: 'frozen', ySplit: 3 }];
    for (const a of alumnos) {
      hoja.addRow([a.nombre, String(a.cedula), ...a.rubros, a.total, a.nota, a.letra,
        a.nota == null ? 'Pendiente' : 'Completa']);
    }
    res.attachment('Calificaciones-curso-' + curso.id + '.xlsx');
    return res.send(Buffer.from(await libro.xlsx.writeBuffer()));
  }
  return res.render('coordinacion_curso',{titulo:curso.materia,curso,alumnos,rubros,agenda,fechas,listo});
});

module.exports=router;
