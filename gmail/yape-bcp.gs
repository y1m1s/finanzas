/**
 * Mis Finanzas · Yape desde Gmail
 *
 * Lee los correos que te manda el BCP cuando yapeas, te yapean o compras con tu
 * tarjeta de débito, y se los pasa a la app para que los anotes con un toque.
 * Solo lee: no borra, no mueve ni manda correos. Corre en tu propia cuenta de Google.
 *
 * Instalación paso a paso: gmail/LEEME.md
 */

const REMITENTE = 'notificaciones@notificacionesbcp.com.pe';
const DIAS_MAX = 45;            // nunca busca más atrás que esto
const ZONA = 'America/Lima';

/* La app llama aquí con { clave, desde: "AAAA-MM-DD" } y recibe { ok, movs:[...] } */
function doPost(e) {
  let pide = {};
  try { pide = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!clave || pide.clave !== clave) return json_({ ok: false, error: 'clave' });
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(pide.desde || '') ? pide.desde : null;
  return json_({ ok: true, movs: buscar_(desde) });
}

/* Si alguien abre la dirección en el navegador no ve nada tuyo */
function doGet() {
  return json_({ ok: true, app: 'Mis Finanzas · Yape desde Gmail' });
}

/* Ejecútalo UNA vez: crea tu clave y la muestra en el registro de ejecución */
function crearClave() {
  const clave = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
  PropertiesService.getScriptProperties().setProperty('CLAVE', clave);
  Logger.log('Tu clave (cópiala en la app, Ajustes → Yape desde Gmail):\n' + clave);
}

/* Para revisar que lee bien tus correos: cuántos encontró, cuántos entendió y los últimos 5.
   Si alguno no lo entiende, muestra su texto para poder arreglar el lector */
function probar() {
  const st = {};
  const movs = buscar_(null, st);
  Logger.log('Encontré ' + st.correos + ' correos del BCP (en ' + st.hilos + ' conversaciones). Entendí ' + movs.length +
             ': ' + st.yapeos + ' yapeos y ' + st.tarjeta + ' compras con tarjeta de débito.');
  if (!st.correos) {
    ['from:' + REMITENTE + ' newer_than:45d', 'from:notificacionesbcp.com.pe newer_than:45d', 'yapeo newer_than:45d']
      .forEach(function (q) { Logger.log('Búsqueda «' + q + '»: ' + GmailApp.search(q, 0, 50).length + ' conversaciones'); });
  }
  if (st.otros.length) Logger.log('Correos que no son yapeos ni compras (no se traen): ' + st.otros.join(' | '));
  if (st.noEntendido) Logger.log('Este parece un yapeo o una compra, pero no lo entendí:\nASUNTO: ' + st.noEntendido.asunto + '\nTEXTO:\n' + st.noEntendido.texto);
  Logger.log(JSON.stringify(movs.slice(0, 5), null, 2));
}

function buscar_(desde, st) {
  st = st || {};
  st.hilos = 0; st.correos = 0; st.yapeos = 0; st.tarjeta = 0; st.otros = [];
  const lim = new Date(Date.now() - DIAS_MAX * 864e5);
  let d = desde ? new Date(desde + 'T00:00:00') : lim;
  if (isNaN(d) || d < lim) d = lim;
  d = new Date(d.getTime() - 864e5);   // un día antes, por la zona horaria
  // «yapeo» o «consumo» en el asunto o en el texto: yapeos y compras con tarjeta
  const q = 'from:' + REMITENTE + ' (yapeo OR consumo) after:' + Utilities.formatDate(d, ZONA, 'yyyy/MM/dd');
  const out = [];
  const hilos = GmailApp.search(q, 0, 200);
  st.hilos = hilos.length;
  hilos.forEach(function (hilo) {
    hilo.getMessages().forEach(function (m) {
      if (String(m.getFrom()).indexOf(REMITENTE) < 0) return;
      st.correos++;
      const asunto = m.getSubject(), plano = m.getPlainBody();
      // primero el texto que da Gmail; si no se entiende, el HTML del correo pasado a texto
      const r = leerYapeo(asunto, plano) || leerYapeo(asunto, textoDeHtml_(m.getBody()));
      if (!r) {
        const texto = String(plano || textoDeHtml_(m.getBody()));
        // si dice «Realizaste / Recibiste un yapeo / consumo» debió entenderse: se muestra para arreglar el lector
        if (/(Realizaste|Recibiste)\s+un\s+(yapeo|consumo)/i.test(texto)) {
          if (!st.noEntendido) st.noEntendido = { asunto: asunto, texto: texto.slice(0, 900) };
        } else if (st.otros.length < 6 && st.otros.indexOf(asunto) < 0) st.otros.push(asunto);
        return;
      }
      if (r.via === 'tarjeta') st.tarjeta++; else st.yapeos++;
      r.id = m.getId();
      if (!r.fecha) r.fecha = Utilities.formatDate(m.getDate(), ZONA, "yyyy-MM-dd'T'HH:mm");
      out.push(r);
    });
  });
  return out.sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
}

/* ---------- lector del correo (se prueba también fuera de Google) ---------- */
const MESES_ = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
                 septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };

/* Devuelve { tipo: "in"|"out", monto, nombre, fecha: "AAAA-MM-DDTHH:mm", op, via } o null si no es un yapeo
   ni una compra con tarjeta de débito. via: "tarjeta" en las compras; en los yapeos no va.
   Las frases pueden venir partidas en varias líneas: entre palabras se acepta cualquier espacio */
function leerYapeo(asunto, cuerpo) {
  const t = String(cuerpo || '').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/[\u200b\u200c\u200d\ufeff]/g, '').replace(/\r/g, '');
  const num = function (s) { return Math.round(parseFloat(String(s).replace(/,/g, '')) * 100) / 100; };
  const S_ = 'S\\/\\.?\\s*([\\d.,]+)';
  let tipo, monto, nombre, via, m;
  if ((m = t.match(new RegExp('Recibiste\\s+un\\s+yapeo\\s+de\\s+' + S_, 'i')))) {
    tipo = 'in'; monto = num(m[1]);
    nombre = campo_(t, 'Enviado por') ||
      ((t.match(/Recibiste\s+un\s+yapeo\s+de\s+S\/\.?\s*[\d.,]+\s+de\s+([^\n\t]+?)\s*\.?\s*(?:\n|\t|$)/i) || [])[1]);
  } else if ((m = t.match(new RegExp('Realizaste\\s+un\\s+yapeo[^.]{0,60}?\\s+de\\s+' + S_, 'i')))) {
    tipo = 'out'; monto = num(m[1]);
    nombre = campo_(t, 'Enviado a');
  } else if ((m = t.match(new RegExp('Realizaste\\s+un\\s+consumo\\s+de\\s+' + S_ + '\\s+con\\s+tu\\s+Tarjeta\\s+de\\s+D[ée]bito', 'i')))) {
    // compra con tarjeta de débito: sale de la misma cuenta. Las de crédito o en dólares no se traen
    tipo = 'out'; via = 'tarjeta'; monto = num(m[1]);
    nombre = campo_(t, 'Empresa', true) ||
      ((t.match(/Tarjeta\s+de\s+D[ée]bito[^\n]*?\s+en\s+([^\n\t]+?)\s*\.?\s*(?:\n|\t|$)/i) || [])[1]);
  } else {
    return null;
  }
  if (!(monto > 0)) {   // por si la frase no trae el monto: «Monto recibido / enviado»
    const mm = t.match(new RegExp('(?:Monto\\s+(?:recibido|enviado)|Total\\s+del\\s+consumo)\\s*:?\\s*' + S_, 'i'));
    monto = mm ? num(mm[1]) : 0;
  }
  if (!(monto > 0)) return null;
  const r = { tipo: tipo, monto: monto, nombre: limpia_(nombre) };
  if (via) r.via = via;
  const f = t.match(/Fecha\s+y\s+hora\s*:?\s*(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})\s*[-–—,]?\s*(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?/i);
  if (f && MESES_[f[2].toLowerCase()]) {
    let h = +f[4] % 12; if (f[6].toLowerCase() === 'p') h += 12;
    const dos = function (n) { return (n < 10 ? '0' : '') + n; };
    r.fecha = f[3] + '-' + dos(MESES_[f[2].toLowerCase()]) + '-' + dos(+f[1]) + 'T' + dos(h) + ':' + f[5];
  }
  const op = t.match(/N[úu]mero\s+de\s+operaci[óo]n\s*:?\s*[\[<(]?\s*(\d{4,})/i);
  if (op) r.op = op[1];
  return r;
}

/* valor que va después de una etiqueta ("Enviado a    Nombre"), en la misma línea o en las siguientes.
   alInicio: la etiqueta debe empezar la línea (para palabras comunes como «Empresa») */
function campo_(t, etiqueta, alInicio) {
  const m = t.match(new RegExp((alInicio ? '(?:^|\\n)[ \\t]*' : '') + etiqueta.replace(/ /g, '\\s+') +
                               '[ \\t]*:?(?:[ \\t]*\\n)*[ \\t]*([^\\n\\t]+)', 'i'));
  return m ? m[1] : '';
}
function limpia_(s) {
  return String(s || '').replace(/\*+[\d* ]*/g, ' ').replace(/\s+/g, ' ').replace(/[ .]+$/, '').trim().slice(0, 50);
}

/* el HTML del correo pasado a texto: celdas separadas por tabulación y filas por salto de línea */
const ENT_ = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í',
               oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', iquest: '¿', iexcl: '¡', ordm: 'º', ordf: 'ª' };
function textoDeHtml_(html) {
  return String(html || '')
    .replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d|table|tbody)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&([a-z]+);/gi, function (e, n) { return ENT_[n.toLowerCase()] !== undefined ? ENT_[n.toLowerCase()] : e; })
    .replace(/ {2,}/g, ' ')
    .replace(/[ \t]*\n\s*/g, '\n')
    .trim();
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

if (typeof module !== 'undefined') module.exports = { leerYapeo: leerYapeo };
