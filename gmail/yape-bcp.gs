/**
 * Mis Finanzas · Yape desde Gmail
 *
 * Lee los correos que te mandan el BCP (yapeos que haces y recibes, compras con tu
 * tarjeta de débito) y Yape (cada yapeo que haces desde la app Yape, aunque sea de
 * S/ 1), y se los pasa a la app para que los anotes con un toque.
 * Solo lee: no borra, no mueve ni manda correos. Corre en tu propia cuenta de Google.
 *
 * Instalación paso a paso: gmail/LEEME.md
 */

const REMITENTE = 'notificaciones@notificacionesbcp.com.pe';   // BCP
// Yape: una dirección cuyo dominio diga «yape» o «bcp» (p. ej. …@yape.pe). «probar» muestra cuál es
function dir_(de) { return (String(de).match(/<([^>]+)>/) || [, String(de)])[1].trim().toLowerCase(); }
function esDeYape_(de) { return /@[^@\s>]*(yape|bcp)/i.test(dir_(de)); }
function esDelBcp_(de) { return String(de).toLowerCase().indexOf(REMITENTE) >= 0; }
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
  Logger.log('Encontré ' + st.correos + ' correos (en ' + st.hilos + ' conversaciones): ' + st.deBcp + ' del BCP y ' + st.deYape +
             ' de Yape. Entendí ' + st.entendidos + ': ' + st.yapeos + ' yapeos y ' + st.tarjeta + ' compras con tarjeta de débito.' +
             (st.juntados ? ' ' + st.juntados + ' yapeos llegaron por los dos lados (BCP y Yape) y se cuentan una sola vez.' : ''));
  if (st.direccionesYape.length) Logger.log('Correos de Yape llegan desde: ' + st.direccionesYape.join(', '));
  else {
    const vistos = [];
    GmailApp.search('yape newer_than:45d', 0, 30).forEach(function (h) {
      const de = h.getMessages()[0].getFrom();
      if (vistos.indexOf(de) < 0 && vistos.length < 5) vistos.push(de);
    });
    Logger.log('No encontré correos de Yape. Los que dicen «yape» llegan desde: ' + (vistos.join(' | ') || 'ninguno'));
  }
  if (!st.correos) {
    ['from:' + REMITENTE + ' newer_than:45d', 'from:yape newer_than:45d', 'yapeo newer_than:45d']
      .forEach(function (q) { Logger.log('Búsqueda «' + q + '»: ' + GmailApp.search(q, 0, 50).length + ' conversaciones'); });
  }
  if (st.otros.length) Logger.log('Correos que no son yapeos ni compras (no se traen): ' + st.otros.join(' | '));
  if (st.noEntendido) Logger.log('Este parece un yapeo o una compra, pero no lo entendí:\nASUNTO: ' + st.noEntendido.asunto + '\nTEXTO:\n' + st.noEntendido.texto);
  Logger.log(JSON.stringify(movs.slice(0, 5), null, 2));
}

function buscar_(desde, st) {
  st = st || {};
  st.hilos = 0; st.correos = 0; st.deBcp = 0; st.deYape = 0; st.entendidos = 0; st.yapeos = 0; st.tarjeta = 0;
  st.juntados = 0; st.otros = []; st.direccionesYape = [];
  const lim = new Date(Date.now() - DIAS_MAX * 864e5);
  let d = desde ? new Date(desde + 'T00:00:00') : lim;
  if (isNaN(d) || d < lim) d = lim;
  d = new Date(d.getTime() - 864e5);   // un día antes, por la zona horaria
  // del BCP o de Yape, con «yapeo», «yapear» o «consumo» en el asunto o en el texto
  const q = '(from:' + REMITENTE + ' OR from:yape) (yapeo OR yapear OR consumo) after:' + Utilities.formatDate(d, ZONA, 'yyyy/MM/dd');
  const out = [];
  const hilos = GmailApp.search(q, 0, 200);
  st.hilos = hilos.length;
  hilos.forEach(function (hilo) {
    hilo.getMessages().forEach(function (m) {
      const de = m.getFrom(), bcp = esDelBcp_(de), yape = !bcp && esDeYape_(de);
      if (!bcp && !yape) return;
      st.correos++;
      if (bcp) st.deBcp++;
      else {
        st.deYape++;
        const dir = dir_(de);
        if (st.direccionesYape.indexOf(dir) < 0 && st.direccionesYape.length < 3) st.direccionesYape.push(dir);
      }
      const asunto = m.getSubject(), plano = m.getPlainBody();
      // primero el texto que da Gmail; si no se entiende, el HTML del correo pasado a texto
      const r = leerYapeo(asunto, plano) || leerYapeo(asunto, textoDeHtml_(m.getBody()));
      if (!r) {
        const texto = String(plano || textoDeHtml_(m.getBody()));
        // si dice «Realizaste / Recibiste un yapeo / consumo» debió entenderse: se muestra para arreglar el lector
        if (/(Realizaste|Recibiste)\s+un\s+(yapeo|consumo)|Acabas\s+de\s+yapear|Te\s+yapearon|Recibiste\s+un\s+yape/i.test(texto)) {
          if (!st.noEntendido) st.noEntendido = { asunto: asunto, texto: texto.slice(0, 900) };
        } else if (st.otros.length < 6 && st.otros.indexOf(asunto) < 0) st.otros.push(asunto);
        return;
      }
      st.entendidos++;
      r.id = m.getId();
      r.fuente = bcp ? 'bcp' : 'yape';
      r.llego = m.getDate().getTime();
      if (!r.fecha) r.fecha = Utilities.formatDate(m.getDate(), ZONA, "yyyy-MM-dd'T'HH:mm");
      out.push(r);
    });
  });
  const movs = juntar_(out);
  st.juntados = out.length - movs.length;
  movs.forEach(function (r) { if (r.via === 'tarjeta') st.tarjeta++; else st.yapeos++; });
  return movs.sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
}

/* Un mismo yapeo puede llegar por el BCP y por Yape: mismo tipo y monto, con menos de 5 minutos de
   diferencia, uno de cada lado. Queda uno solo, con el id del correo que llegó primero (así no cambia
   aunque el otro llegue después), el del otro en «otros» y los datos que falten tomados del otro. */
function juntar_(lista) {
  const min = function (f) { const x = String(f).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    return x ? Date.UTC(+x[1], +x[2] - 1, +x[3], +x[4], +x[5]) / 60000 : NaN; };
  const fuera = {};
  lista.forEach(function (a, i) {
    if (fuera[i] || a.via) return;
    lista.forEach(function (b, j) {
      if (j <= i || fuera[j] || fuera[i] || b.via || a.fuente === b.fuente || a.tipo !== b.tipo || a.monto !== b.monto) return;
      if (!(Math.abs(min(a.fecha) - min(b.fecha)) <= 5)) return;
      const primero = a.llego <= b.llego ? a : b, otro = primero === a ? b : a;
      if (!primero.nombre && otro.nombre) primero.nombre = otro.nombre;
      if (!primero.op && otro.op) primero.op = otro.op;
      primero.otros = (primero.otros || []).concat(otro.id);
      fuera[primero === a ? j : i] = true;
    });
  });
  return lista.filter(function (x, i) { return !fuera[i]; }).map(function (x) {
    const r = { id: x.id, tipo: x.tipo, monto: x.monto, nombre: x.nombre, fecha: x.fecha };
    if (x.op) r.op = x.op;
    if (x.via) r.via = x.via;
    if (x.otros) r.otros = x.otros;
    return r;
  });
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
  } else if (/Acabas\s+de\s+yapear/i.test(t)) {
    // correo de Yape: «Monto de yapeo* S/ 4.00 … Nombre del Beneficiario …»
    tipo = 'out';
    m = t.match(new RegExp('Monto\\s+de\\s+yapeo\\*?\\s*:?\\s*' + S_, 'i'));
    monto = m ? num(m[1]) : 0;
    nombre = campo_(t, 'Nombre del Beneficiario');
    if (/^\s*(N[º°o]\.?|N[úu]mero|Celular|Fecha|Monto|Yapero)(\s|$)/i.test(nombre || '')) nombre = '';   // vino vacío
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
  // «15 de diciembre de 2026 - 04:25 PM» (BCP) o «26 diciembre 2026 - 09:36 a. m.» (Yape)
  const f = t.match(/Fecha\s+y\s+hora(?:\s+de\s+la\s+operaci[óo]n)?\s*:?\s*(\d{1,2})\s+(?:de\s+)?([a-záéíóú]+)\s+(?:de\s+)?(\d{4})\s*[-–—,]?\s*(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?/i);
  if (f && MESES_[f[2].toLowerCase()]) {
    let h = +f[4] % 12; if (f[6].toLowerCase() === 'p') h += 12;
    const dos = function (n) { return (n < 10 ? '0' : '') + n; };
    r.fecha = f[3] + '-' + dos(MESES_[f[2].toLowerCase()]) + '-' + dos(+f[1]) + 'T' + dos(h) + ':' + f[5];
  }
  const op = t.match(/(?:N[úu]mero|N[º°o]\.?)\s+de\s+operaci[óo]n\s*:?\s*[\[<(]?\s*(\d{4,})/i);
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
  return String(s || '').replace(/\*+[\d* ]*/g, ' ').replace(/\s+/g, ' ').replace(/[ .]+$/, '').trim()
    .replace(/\s+SOCIEDAD\s+AN[OÓ]NIMA\s+C(?:ERRADA)?\.?$/i, ' SAC').replace(/\s+SOCIEDAD\s+AN[OÓ]NIMA\s+ABIERTA\.?$/i, ' SAA')
    .replace(/\s+SOCIEDAD\s+AN[OÓ]NIMA\.?$/i, ' SA').slice(0, 50);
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

if (typeof module !== 'undefined') module.exports = { leerYapeo: leerYapeo, juntar_: juntar_, esDeYape_: esDeYape_ };
