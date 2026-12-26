/**
 * Mis Finanzas · Yape desde Gmail
 *
 * Lee los correos de Yape que te manda el BCP (yapeos que haces y que recibes)
 * y se los pasa a la app para que los anotes con un toque.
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

/* Para revisar que lee bien tus correos: muestra los últimos 5 yapeos */
function probar() {
  Logger.log(JSON.stringify(buscar_(null).slice(0, 5), null, 2));
}

function buscar_(desde) {
  const lim = new Date(Date.now() - DIAS_MAX * 864e5);
  let d = desde ? new Date(desde + 'T00:00:00') : lim;
  if (isNaN(d) || d < lim) d = lim;
  d = new Date(d.getTime() - 864e5);   // un día antes, por la zona horaria
  const q = 'from:' + REMITENTE + ' subject:yapeo after:' + Utilities.formatDate(d, ZONA, 'yyyy/MM/dd');
  const out = [];
  GmailApp.search(q, 0, 200).forEach(function (hilo) {
    hilo.getMessages().forEach(function (m) {
      if (String(m.getFrom()).indexOf(REMITENTE) < 0) return;
      const r = leerYapeo(m.getSubject(), m.getPlainBody());
      if (!r) return;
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

/* Devuelve { tipo: "in"|"out", monto, nombre, fecha: "AAAA-MM-DDTHH:mm", op } o null si no es un yapeo */
function leerYapeo(asunto, cuerpo) {
  const t = String(cuerpo || '').replace(/\u00a0/g, ' ').replace(/\r/g, '');
  const num = function (s) { return Math.round(parseFloat(String(s).replace(/,/g, '')) * 100) / 100; };
  let tipo, monto, nombre, m;
  if ((m = t.match(/Recibiste un yapeo de S\/\s*([\d.,]+)/i))) {
    tipo = 'in'; monto = num(m[1]);
    nombre = campo_(t, 'Enviado por') || ((t.match(/Recibiste un yapeo de S\/\s*[\d.,]+\s+de\s+([^\n]+?)\.?\s*(\n|$)/i) || [])[1]);
  } else if ((m = t.match(/Realizaste un yapeo[^\n]*?de S\/\s*([\d.,]+)/i))) {
    tipo = 'out'; monto = num(m[1]);
    nombre = campo_(t, 'Enviado a');
  } else {
    return null;
  }
  if (!(monto > 0)) return null;
  const r = { tipo: tipo, monto: monto, nombre: limpia_(nombre) };
  const f = t.match(/Fecha y hora\s*:?\s*(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})\s*-\s*(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?/i);
  if (f && MESES_[f[2].toLowerCase()]) {
    let h = +f[4] % 12; if (f[6].toLowerCase() === 'p') h += 12;
    const dos = function (n) { return (n < 10 ? '0' : '') + n; };
    r.fecha = f[3] + '-' + dos(MESES_[f[2].toLowerCase()]) + '-' + dos(+f[1]) + 'T' + dos(h) + ':' + f[5];
  }
  const op = t.match(/N[úu]mero de operaci[óo]n\s*:?\s*\[?(\d{4,})/i);
  if (op) r.op = op[1];
  return r;
}

/* valor que va después de una etiqueta ("Enviado a    Nombre"), en la misma línea o en la siguiente */
function campo_(t, etiqueta) {
  const m = t.match(new RegExp(etiqueta + '[ \\t]*:?(?:[ \\t]*\\n)*[ \\t]*([^\\n\\t]+)', 'i'));
  return m ? m[1] : '';
}
function limpia_(s) {
  return String(s || '').replace(/\*+[\d* ]*/g, ' ').replace(/\s+/g, ' ').replace(/[ .]+$/, '').trim().slice(0, 50);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

if (typeof module !== 'undefined') module.exports = { leerYapeo: leerYapeo };
