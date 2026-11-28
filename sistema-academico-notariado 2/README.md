# Sistema académico — Notariado y Escribanía Pública

Sistema propio para reemplazar Classroom en lo que más trabajo manual genera: padrón de
alumnos, asistencia, exámenes y el cálculo de notas hasta la planilla y el acta.

La identidad del alumno es su **cédula**, no una cuenta de correo. Eso evita los cruces de
nombres, las cuentas con alias, los apellidos invertidos y los alumnos repetidos entre
secciones.

## Estado

**Etapa 1 terminada:** padrón, materias, secciones, cursos, matrículas, los tres roles y la
importación de las planillas de Excel existentes.

Etapas siguientes, en orden: rubros y notas con exportación de planilla y acta · vista del
alumno · asistencia por código en clase · exámenes en línea con comprobante imprimible.

## Roles

| Rol | Puede |
| --- | --- |
| `maestro` | Todo: crear materias, secciones y cursos, administrar el padrón, matricular, importar planillas, reponer contraseñas |
| `docente` | Ver cursos, padrón y matriculados. No modifica el padrón ni crea cursos |
| `alumno` | Ver solo sus propios cursos |

Usuario y contraseña son la cédula. La contraseña se guarda con hash (bcrypt), así que una
vez cambiada no se puede leer. El maestro puede devolverla a la cédula desde la ficha del
alumno.

## Desplegar en Railway

1. En Railway, **New Project → Deploy from GitHub repo** y elegí este repositorio.
2. En el mismo proyecto, **New → Database → Add PostgreSQL**. Railway crea la variable
   `DATABASE_URL` y la comparte con el servicio web.
3. En el servicio web, **Variables**, agregá:
   - `SESSION_SECRET`: una cadena larga y aleatoria.
   - `NODE_ENV`: `production`.
   - `PGSSL`: `true` si la `DATABASE_URL` de Railway no incluye `sslmode=require`.
4. Railway ejecuta `npm start`, que aplica las migraciones pendientes y después levanta el
   servidor. No hay paso manual de migración.
5. Creá tu usuario maestro una sola vez, desde la pestaña de terminal del servicio:

   ```
   node scripts/seed.js "<tu cédula>" "<tus apellidos y nombres>"
   ```

   Eso también crea las secciones RP-A, RP-B y RP-C.

## Cómo entran los alumnos

Railway le da al servicio una dirección pública (algo como
`sistema-academico-notariado.up.railway.app`). Esa dirección es el sistema: el alumno la abre
en el navegador del celular o de la computadora, escribe su cédula como usuario y su cédula
como contraseña, y ve sus cursos. No hay nada que instalar.

La dirección se encuentra en Railway, en el servicio web, dentro de **Settings → Networking →
Generate Domain**. Si querés algo más corto y propio, ahí mismo se agrega un dominio propio.

Los alumnos no se registran solos: existen porque vos los importaste desde la planilla o los
cargaste a mano. Quien no esté en el padrón no puede entrar.

## Usuarios de prueba

En el alta de un alumno hay una casilla **"Usuario de prueba"**. Un usuario así entra y navega
como cualquier alumno, pero queda fuera de los conteos, de las validaciones de cédulas
repetidas y de las planillas y actas. Sirve para revisar cómo se ve el sistema del lado del
alumno sin ensuciar los reportes. Aparece marcado con una etiqueta violeta en el padrón y en
la lista de matriculados.

## Correr en tu computadora

```
npm install
cp .env.example .env        # completá DATABASE_URL y SESSION_SECRET
npm run migrate
node scripts/seed.js "<tu cédula>" "<tus apellidos y nombres>"
npm run dev                 # http://localhost:3000
```

## Importar las planillas

En **Importar**, elegís el curso y subís el `.xlsx`. Lee el nombre de la columna C y la
cédula de la columna D, crea los alumnos que falten y los matricula.

Antes de guardar avisa de tres cosas, que son los errores reales que aparecieron en las
planillas de este año:

- **Cédulas repetidas dentro del archivo** — la misma persona cargada dos veces en la sección.
- **Mismo nombre con distinta cédula** — casi siempre un dígito mal tipeado.
- **Misma cédula con otro nombre** — apellidos invertidos, o dos personas distintas con un
  número mal copiado.

El tablero de inicio repite la primera comprobación sobre todo el padrón, y la ficha de cada
curso muestra qué alumnos figuran además en otro curso.

## Estructura

```
db/migrations/   esquema, en orden; se aplican solas al arrancar
src/db.js        conexión y transacciones
src/auth.js      cédula, hash, sesión y permisos por rol
src/routes/      una ruta por pantalla
views/           plantillas EJS
scripts/         migrate y seed
```

Las personas (maestro, docentes y alumnos) viven en una sola tabla `usuario`, diferenciadas
por `rol`, porque las tres ingresan igual: con su cédula.

Todo lo que se registra cuelga de la **matrícula**, no del alumno. Así un alumno que cursa en
dos secciones tiene dos matrículas, cada una con sus propias notas, y nada se mezcla.
