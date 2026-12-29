-- Trabajo Final de Derecho Registral II (secciones A, B y C): 50 preguntas, 60 puntos.
-- Visible desde ya; se puede rendir del martes 29/12/2026 18:30 al lunes 04/01/2027 23:59 (hora de Paraguay).
DO $$
DECLARE
  cantidad INTEGER;
  autor INTEGER;
  curso RECORD;
  ev_id INTEGER;
  p RECORD;
  p_id INTEGER;
BEGIN
  CREATE TEMP TABLE destino_final ON COMMIT DROP AS
  SELECT DISTINCT ON (seccion) id, seccion FROM (
    SELECT c.id, c.periodo,
      regexp_replace(upper(btrim(s.nombre)), '^(RP[ -]?|SECCI[ÓO]N[ ]+)', '') AS seccion
      FROM curso c JOIN materia m ON m.id=c.materia_id JOIN seccion s ON s.id=c.seccion_id
      WHERE NOT c.cerrado AND regexp_replace(lower(btrim(m.nombre)), '[[:space:]]+', ' ', 'g')='derecho registral ii'
  ) candidatos
  WHERE seccion IN ('A','B','C')
  ORDER BY seccion, periodo DESC, id DESC;

  SELECT count(*) INTO cantidad FROM destino_final;
  SELECT id INTO autor FROM usuario WHERE rol='maestro' AND activo ORDER BY id LIMIT 1;
  IF cantidad <> 3 OR autor IS NULL THEN
    RAISE EXCEPTION 'No se encontraron los tres cursos activos de Derecho Registral II y el usuario maestro';
  END IF;

  IF EXISTS (SELECT 1 FROM evaluacion e JOIN destino_final d ON d.id=e.curso_id
              WHERE e.titulo='Trabajo Final – Derecho Registral II') THEN
    RAISE EXCEPTION 'El Trabajo Final ya está cargado en alguno de los cursos';
  END IF;

  CREATE TEMP TABLE banco_final (orden INTEGER, enunciado TEXT, o1 TEXT, o2 TEXT, o3 TEXT, o4 TEXT, correcta INTEGER) ON COMMIT DROP;
  INSERT INTO banco_final VALUES
    (1,$q$Según el art. 82 de la Ley N° 7.424/25, ¿qué fecha se considera como fecha de la inscripción?$q$,$q$La fecha de la firma de la escritura$q$,$q$La fecha del asiento de presentación del título$q$,$q$La fecha en que el registrador firma el asiento$q$,$q$La fecha del pago de los impuestos$q$,2),
    (2,$q$¿Qué técnica de registración utiliza el RUN para los registros, según el art. 60 de la Ley N° 7.424/25?$q$,$q$Folio personal$q$,$q$Libros por orden alfabético de titulares$q$,$q$Folio real$q$,$q$Protocolo notarial$q$,3),
    (3,$q$Según el art. 110 de la Ley N° 7.424/25, la calificación registral es:$q$,$q$El estudio y verificación del acto o contrato contenido en un instrumento público o privado con fecha cierta y firmas auténticas$q$,$q$La tasación del inmueble para el cobro de impuestos$q$,$q$La revisión de la mensura por el agrimensor$q$,$q$La aprobación del precio por el registrador$q$,1),
    (4,$q$Entre los alcances de la calificación registral (art. 111 de la Ley N° 7.424/25), el registrador verifica que el notario:$q$,$q$Haya cobrado sus honorarios$q$,$q$Haya solicitado y consignado en la escritura los certificados previos exigidos por ley$q$,$q$Sea miembro del Colegio de Escribanos$q$,$q$Haya inscripto antes el poder del comprador$q$,2),
    (5,$q$¿Cuál es el plazo máximo que fija la Ley N° 7.424/25 para que el RUN resuelva una solicitud de inscripción de títulos (notarial, judicial o administrativo)?$q$,$q$Ocho días corridos$q$,$q$Quince días hábiles$q$,$q$Diez días hábiles$q$,$q$Treinta días hábiles$q$,4),
    (6,$q$Para conservar la reserva de prioridad, ¿en qué plazo debe reingresarse un título observado, una vez subsanado (art. 113 de la Ley N° 7.424/25)?$q$,$q$Treinta y cinco días hábiles desde el día siguiente al retiro del documento$q$,$q$Veinte días corridos desde la presentación$q$,$q$Cinco días hábiles desde la observación$q$,$q$Noventa días desde la firma de la escritura$q$,1),
    (7,$q$Agotada la instancia administrativa, ¿ante quién se recurre la nota negativa del RUN y en qué plazo?$q$,$q$Ante la Corte Suprema, en 30 días$q$,$q$Ante el Tribunal de Apelación en lo Civil y Comercial de la Capital, en 5 días hábiles de notificada la decisión confirmatoria$q$,$q$Ante el Juzgado de Paz, en 10 días$q$,$q$Ante el Colegio de Escribanos, en 15 días$q$,2),
    (8,$q$Bajo la Ley N° 7.424/25, el certificado de condiciones de dominio expedido con resultado favorable:$q$,$q$Puede pedirlo cualquier persona y no tiene vencimiento$q$,$q$Lo pide el comprador y vale 20 días$q$,$q$Lo solicita el notario y reserva la prioridad durante 30 días corridos para formalizar el acto$q$,$q$Solo lo pide un juez$q$,3),
    (9,$q$Según la Ley N° 7.424/25, el pedido y la expedición de un informe registral:$q$,$q$Producen reserva de prioridad por 30 días$q$,$q$Producen cierre registral$q$,$q$Equivalen a una anotación preventiva$q$,$q$No producen reserva de prioridad ni cierre registral$q$,4),
    (10,$q$¿Qué ley crea el Sistema Nacional Unificado Registral y Catastral y el Registro Unificado Nacional (RUN)?$q$,$q$Ley N° 608/95$q$,$q$Ley N° 7.424/25$q$,$q$Ley N° 1.034/83$q$,$q$Ley N° 6.446/2019$q$,2),
    (11,$q$Dentro del RUN, ¿qué Dirección General tiene a su cargo la inscripción de las transferencias de vehículos?$q$,$q$Dirección General de Registros Especiales$q$,$q$Dirección General de Catastro y Registro de Inmuebles$q$,$q$Dirección General del Registro de Automotores$q$,$q$Ministerio de Justicia$q$,3),
    (12,$q$Según el art. 5° de la Ley N° 608/95, ¿qué documento identifica al propietario o poseedor y al automotor, y habilita su libre circulación?$q$,$q$La factura de compra$q$,$q$El certificado de nacionalización$q$,$q$El registro de conducir$q$,$q$La Cédula del Automotor$q$,4),
    (13,$q$¿Qué norma exige escritura pública para la transferencia de un automotor?$q$,$q$El art. 700 inc. a) del Código Civil$q$,$q$El art. 18 de la Ley N° 1.034/83$q$,$q$El art. 262 del Código de Organización Judicial$q$,$q$La Ley N° 6.446/2019$q$,1),
    (14,$q$Según el art. 12 de la Ley N° 2.405/04 (ampliatoria de la Ley N° 608/95), la transferencia de dominio de una motocicleta puede hacerse:$q$,$q$Solo por resolución judicial$q$,$q$Solo por escritura pública$q$,$q$Con la sola entrega de la motocicleta$q$,$q$Por escritura pública o por contrato privado$q$,4),
    (15,$q$A vende su automóvil a B, pero B no inscribe la transferencia. Luego un acreedor de A embarga el vehículo. ¿Qué ocurre?$q$,$q$El embargo es nulo porque el contrato ya transmitió la propiedad$q$,$q$B no podrá oponer eficazmente su derecho al acreedor, porque no estaba inscripto$q$,$q$B puede oponer su derecho sin problema$q$,$q$El contrato entre A y B queda anulado de pleno derecho$q$,2),
    (16,$q$Según el art. 2.327 del Código Civil (texto según la Ley N° 3.120), una prenda con registro sobre un vehículo se constituye:$q$,$q$Con la entrega del vehículo al acreedor$q$,$q$Con la sola firma de un documento privado$q$,$q$Con la inscripción de la prenda en el registro correspondiente al vehículo, que queda en poder del deudor$q$,$q$Con la notificación a la Policía Nacional$q$,3),
    (17,$q$El art. 262 del COJ, modificado por la Ley N° 7.424/25, enumera los registros que comprende el RUN. ¿Cuál de estos registros NO figura en esa enumeración?$q$,$q$Registro de buques$q$,$q$Registro de marcas y señales de ganado$q$,$q$Registro de prenda sin desplazamiento$q$,$q$Registro de aeronaves$q$,4),
    (18,$q$Un juez ordena la prohibición de enajenar un vehículo. ¿Dónde se inscribe la orden para que surta efecto frente a terceros?$q$,$q$En la Dirección General del Registro de Automotores del RUN$q$,$q$En la Policía Nacional$q$,$q$En el Registro de Personas Jurídicas y Comercio$q$,$q$No necesita inscribirse$q$,1),
    (19,$q$Desde agosto de 2021, la Corte Suprema unificó el Registro de Personas Jurídicas y Asociaciones y el Registro Público de Comercio en:$q$,$q$El Registro Administrativo de Personas y Estructuras Jurídicas$q$,$q$La Dirección General de Catastro$q$,$q$El Registro de Personas Jurídicas y Comercio$q$,$q$El Registro de Poderes$q$,3),
    (20,$q$¿Qué divisiones tiene el Registro de Personas Jurídicas y Comercio?$q$,$q$"Personas Jurídicas" y "Actos y Contratos Mercantiles"$q$,$q$"Sociedades" y "Asociaciones"$q$,$q$"Inmuebles" y "Muebles"$q$,$q$"Poderes" y "Quiebras"$q$,1),
    (21,$q$¿Desde cuándo adquieren personalidad jurídica las sociedades (S.A., S.R.L.)?$q$,$q$Desde la sola firma del contrato entre los socios$q$,$q$Desde la obtención del RUC$q$,$q$Desde la inscripción en el registro correspondiente (art. 967 del Código Civil, texto según la Ley N° 388/94)$q$,$q$Desde la primera asamblea$q$,3),
    (22,$q$¿Qué ley se denomina "Del Comerciante"?$q$,$q$Ley N° 879/81$q$,$q$Ley N° 1.034/83$q$,$q$Ley N° 608/95$q$,$q$Ley N° 7.424/25$q$,2),
    (23,$q$La constitución de una sociedad comercial se inscribe:$q$,$q$Una sola vez, en el Registro de Poderes$q$,$q$Solo en la División Actos y Contratos Mercantiles$q$,$q$No se inscribe: basta la escritura pública$q$,$q$Dos veces: en Personas Jurídicas (personería) y en Actos Mercantiles (matrícula de comerciante)$q$,4),
    (24,$q$Según el art. 18 de la Ley N° 1.034/83, ¿quién no puede iniciar sus actividades antes de su inscripción en el Registro Público de Comercio?$q$,$q$La empresa individual de responsabilidad limitada (E.I.R.L.)$q$,$q$Un vendedor ambulante$q$,$q$Una asociación civil sin fines de lucro$q$,$q$Una cooperativa$q$,1),
    (25,$q$En el RUN, la Sección Registro de Poderes y Registro Público de Comercio pertenece a:$q$,$q$La Dirección General del Registro de Automotores$q$,$q$La Dirección General de Registros Especiales$q$,$q$La Dirección General de Catastro y Registro de Inmuebles$q$,$q$El Colegio de Escribanos$q$,2),
    (26,$q$¿Qué ley crea el Registro Administrativo de Personas y Estructuras Jurídicas y el Registro Administrativo de Beneficiarios Finales?$q$,$q$Ley N° 1.034/83$q$,$q$Ley N° 608/95$q$,$q$Ley N° 7.424/25$q$,$q$Ley N° 6.446/2019$q$,4),
    (27,$q$Según el art. 5° de la Ley N° 6.446/2019, ¿quiénes deben registrar a sus beneficiarios finales?$q$,$q$Solo los bancos$q$,$q$Solo las sociedades anónimas$q$,$q$Las personas jurídicas constituidas en Paraguay (S.A., S.R.L., asociaciones y otras) y las estructuras jurídicas (fideicomisos, consorcios y otras)$q$,$q$Solo las personas físicas comerciantes$q$,3),
    (28,$q$La publicidad registral es material cuando:$q$,$q$Los asientos inscriptos se presumen conocidos por los terceros y les son oponibles$q$,$q$El registro está en un edificio público$q$,$q$Los certificados se entregan en papel$q$,$q$El escribano lee la escritura en voz alta$q$,1),
    (29,$q$La Ley N° 7.424/25 consagra el tracto sucesivo así: ninguna inscripción, salvo que publicite un título originario de adquisición, podrá hacerse:$q$,$q$Sin el pago previo del impuesto inmobiliario$q$,$q$Sin que esté inscripto o se inscriba el derecho de donde emane$q$,$q$Sin la firma de dos testigos$q$,$q$Sin una resolución judicial$q$,2),
    (30,$q$¿En cuál de estos casos la Ley N° 7.424/25 no exige inscribir previamente todos los actos traslativos intermedios (tracto abreviado)?$q$,$q$Cuando las partes lo pactan en la escritura$q$,$q$Cuando el vendedor es extranjero$q$,$q$Cuando el acto traslativo es otorgado por órganos jurisdiccionales en ejecución de sentencia firme y media oficio judicial que ordena la inscripción$q$,$q$Cuando el inmueble es rural$q$,3),
    (31,$q$En el sistema del Código Civil paraguayo, los derechos reales sobre inmuebles nacen fuera del registro. Entonces, la inscripción sirve principalmente para:$q$,$q$Hacerlos oponibles a terceros$q$,$q$Darles validez entre las partes$q$,$q$Fijar el precio del inmueble$q$,$q$Reemplazar la escritura pública$q$,1),
    (32,$q$X vende un inmueble a Y y luego a Z. Y no inscribe; Z, de buena fe, inscribe primero. ¿Quién prevalece frente a terceros?$q$,$q$Y, porque su contrato es anterior$q$,$q$Ninguno: ambas ventas son nulas$q$,$q$El vendedor X, que conserva el dominio$q$,$q$Z, porque inscribió primero de buena fe (principio de prioridad)$q$,4),
    (33,$q$La publicidad registral formal consiste en:$q$,$q$La presunción de que todos conocen lo inscripto$q$,$q$Poner el contenido de los asientos a disposición de los interesados mediante informes y certificados$q$,$q$La publicación de las escrituras en un diario$q$,$q$La entrega de la escritura al comprador$q$,2),
    (34,$q$Fallece el titular registral de un inmueble y sus herederos quieren venderlo. Para respetar el tracto sucesivo, antes de la venta debe inscribirse:$q$,$q$Un certificado de antecedentes policiales$q$,$q$La declaratoria de herederos o la transmisión por causa de muerte$q$,$q$Solo el certificado de defunción$q$,$q$Nada: los herederos pueden vender directamente$q$,2),
    (35,$q$La Guía de tasas del RUN prevé anotar preventivamente, con orden judicial, los contratos de promesa de transferir inmuebles. ¿Para qué?$q$,$q$Para cobrar una tasa mayor$q$,$q$Para cancelar la hipoteca$q$,$q$Para precautelar los derechos de los adquirentes mediante la oponibilidad a terceros$q$,$q$Para transferir el dominio sin escritura$q$,3),
    (36,$q$En el sistema registral paraguayo, si un contrato nulo llega a inscribirse:$q$,$q$La inscripción no lo convalida: sigue siendo nulo$q$,$q$La inscripción lo convalida automáticamente$q$,$q$Se convierte en anulable$q$,$q$Queda válido si pasan 30 días$q$,1),
    (37,$q$Se inscribió una venta con la firma falsificada del vendedor y el comprador se opone a la cancelación. ¿Quién puede ordenar la cancelación del asiento?$q$,$q$El escribano autorizante$q$,$q$El registrador de oficio$q$,$q$La autoridad judicial competente$q$,$q$El Colegio de Escribanos$q$,3),
    (38,$q$Mientras no se declare su nulidad, un asiento registral:$q$,$q$No produce ningún efecto$q$,$q$Se presume válido y exacto y es eficaz$q$,$q$Solo vale entre las partes$q$,$q$Debe renovarse cada año$q$,2),
    (39,$q$Para advertir a terceros que una inscripción está impugnada en juicio, se pide al juez:$q$,$q$Una inhibición del escribano$q$,$q$La clausura del registro$q$,$q$La anotación preventiva de la litis$q$,$q$Una nueva escritura$q$,3),
    (40,$q$Se anula la adquisición de X, que luego había hipotecado el inmueble. Como regla general, la hipoteca:$q$,$q$Se mantiene siempre$q$,$q$Sigue la suerte de lo principal y deviene ineficaz, salvo la protección que corresponda al tercero de buena fe$q$,$q$Se convierte en prenda$q$,$q$Pasa automáticamente al Estado$q$,2),
    (41,$q$Un error material en un nombre, sin oposición de nadie y sin afectar derechos de terceros, puede corregirse:$q$,$q$Solo por ley del Congreso$q$,$q$Por la vía administrativa, mediante una rectificación ante el registro$q$,$q$Solo por la Corte Suprema$q$,$q$No puede corregirse nunca$q$,2),
    (42,$q$¿Qué artículo de la Ley N° 7.424/25 regula la nulidad de la cancelación?$q$,$q$Art. 60$q$,$q$Art. 82$q$,$q$Art. 110$q$,$q$Art. 71$q$,4),
    (43,$q$Según el art. 66 de la Ley N° 7.424/25 (efectos no excluyentes de la anotación), la existencia de una anotación:$q$,$q$Impide siempre cualquier otro asiento sobre el bien$q$,$q$Anula los asientos anteriores$q$,$q$No impide extender otros asientos, salvo que la anotación o la norma que la regula disponga expresamente lo contrario$q$,$q$Convierte el dominio en condominio$q$,3),
    (44,$q$En la doble venta de un inmueble, el comprador defraudado que no inscribió puede, por lo general:$q$,$q$Anular siempre la segunda venta, sin probar nada$q$,$q$Reclamar daños y perjuicios al vendedor, o probar la mala fe del segundo adquirente$q$,$q$Pedir al registrador que inscriba su título con fecha anterior$q$,$q$Nada: pierde todo derecho$q$,2),
    (45,$q$Un inmueble tiene dos hipotecas inscriptas. ¿Qué determina el rango o preferencia entre los acreedores?$q$,$q$El monto de cada crédito$q$,$q$La nacionalidad de los acreedores$q$,$q$El orden de inscripción en el registro$q$,$q$La fecha de vencimiento de cada deuda$q$,3),
    (46,$q$Un acreedor hipotecario no inscribió su hipoteca a tiempo y otro acreedor anotó antes un embargo. En principio:$q$,$q$El embargo anotado primero puede primar en rango$q$,$q$La hipoteca prevalece siempre$q$,$q$Ambos se anulan$q$,$q$Decide el registrador según su criterio$q$,1),
    (47,$q$El RUN deniega reiteradamente una inscripción por un criterio discutible. El interesado, agotada la instancia administrativa, puede:$q$,$q$Inscribir el título por su cuenta$q$,$q$Pedir la intervención de la Policía$q$,$q$Esperar que el título caduque$q$,$q$Apelar ante el Tribunal de Apelación en lo Civil y Comercial de la Capital$q$,4),
    (48,$q$Un error del registro (por ejemplo, un índice mal llevado) causa un perjuicio a un particular. Según el programa, puede plantearse:$q$,$q$La responsabilidad patrimonial del Estado por el funcionamiento anormal del registro$q$,$q$La nulidad de todos los asientos del registro$q$,$q$La responsabilidad penal del comprador$q$,$q$Nada, porque el registro nunca responde$q$,1),
    (49,$q$¿Qué herramienta de la Ley N° 7.424/25 ayuda al notario a prevenir una doble venta entre el certificado y la escritura?$q$,$q$El informe registral, que bloquea el inmueble$q$,$q$La reserva de prioridad de 30 días corridos que produce el certificado de condiciones de dominio$q$,$q$El folio personal del vendedor$q$,$q$La inscripción del poder del comprador$q$,2),
    (50,$q$Para conservar la prelación de una garantía, ¿qué debe aconsejar el notario a un acreedor?$q$,$q$Guardar la escritura sin presentarla$q$,$q$Esperar el vencimiento del crédito para inscribir$q$,$q$Presentar la garantía a inscripción de inmediato$q$,$q$Inscribirla solo si hay un juicio$q$,3);

  IF (SELECT count(*) FROM banco_final) <> 50 THEN
    RAISE EXCEPTION 'El banco debe tener 50 preguntas';
  END IF;

  FOR curso IN SELECT id FROM destino_final ORDER BY seccion LOOP
    INSERT INTO evaluacion (curso_id, tipo, titulo, instrucciones, puntaje, abre_en, cierra_en, minutos, publicada, creado_por)
    VALUES (curso.id, 'final', 'Trabajo Final – Derecho Registral II', $q$Examen final de selección múltiple: 50 preguntas sobre las Unidades I a VI. Cada pregunta tiene una sola respuesta correcta. Podés consultar la legislación: Ley N° 7.424/25 (RUN); Código Civil (Ley N° 1.183/85, con las modificaciones de las Leyes N° 388/94 y N° 3.120); Código de Organización Judicial (Ley N° 879/81), con las modificaciones y derogaciones de la Ley N° 7.424/25; Ley N° 608/95 y su ampliatoria Ley N° 2.405/04; Ley N° 1.034/83 "Del Comerciante"; Ley N° 6.446/2019. Vale 60 puntos. Tenés un solo intento: revisá todas tus respuestas antes de enviar. Al terminar, imprimí el comprobante y entregalo en EDUPCA con las portadas institucionales al iniciar el siguiente módulo.$q$, 60,
            '2026-12-29 18:30:00-03'::timestamptz, '2027-01-04 23:59:59-03'::timestamptz, NULL, true, autor)
    RETURNING id INTO ev_id;

    FOR p IN SELECT * FROM banco_final ORDER BY orden LOOP
      INSERT INTO pregunta (evaluacion_id, orden, enunciado) VALUES (ev_id, p.orden, p.enunciado) RETURNING id INTO p_id;
      INSERT INTO opcion (pregunta_id, orden, texto, es_correcta) VALUES
        (p_id, 1, p.o1, p.correcta=1), (p_id, 2, p.o2, p.correcta=2),
        (p_id, 3, p.o3, p.correcta=3), (p_id, 4, p.o4, p.correcta=4);
    END LOOP;

    INSERT INTO aviso_curso (curso_id, autor_id, titulo, mensaje, confirmar, destacado)
    VALUES (curso.id, autor, 'Trabajo Final – Derecho Registral II', $q$El Trabajo Final de Derecho Registral II ya está cargado en el Sistema Académico, en la pestaña Final de tu curso. Estará disponible desde hoy, martes 29 de diciembre de 2026, a las 18:30 hasta el lunes 4 de enero de 2027 a las 23:59, hora de Paraguay. Son 50 preguntas de selección múltiple sobre las Unidades I a VI y vale 60 puntos. Podés tener las leyes a mano. Tenés un solo intento. Al terminar, imprimí el comprobante y entregalo en EDUPCA con las portadas institucionales al iniciar el siguiente módulo.$q$, true, true);
  END LOOP;
END $$;
