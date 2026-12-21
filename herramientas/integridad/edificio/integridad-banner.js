'use strict';
// RGM Virtual Headquarters · semáforo de integridad de las fuentes (incidente P0 del 20/12/2026).
// Regla: el edificio nunca oculta que un dato está viejo o que una fuente no se pudo leer.
// Se calcula en el navegador, así que funciona aunque el Operador no haya corrido.
(function (root) {
  const ICONO = { VERIFICADO: '🟢', PARCIAL: '🟡', DESACTUALIZADO: '🟠', NO_VERIFICABLE: '🔴' };
  const ETIQ = { VERIFICADO: 'VERIFICADO', PARCIAL: 'PARCIAL', DESACTUALIZADO: 'DESACTUALIZADO', NO_VERIFICABLE: 'NO VERIFICABLE' };
  const ORDEN = ['VERIFICADO', 'PARCIAL', 'DESACTUALIZADO', 'NO_VERIFICABLE'];
  const peor = (...e) => e.filter(Boolean).reduce((a, b) => (ORDEN.indexOf(b) > ORDEN.indexOf(a) ? b : a), 'VERIFICADO');

  // hora del servidor de Vantage = Nueva York + 7 h, como número AAAAMMDDhhmm comparable
  function servidorAhora(ms) {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(ms)).reduce((o, x) => (o[x.type] = x.value, o), {});
    const ny = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    return new Date(ny + 7 * 3600e3); // fecha "naive" en UTC que representa la hora del servidor
  }
  function parseServidor(s) { // '2026.12.16 13:55:04' o '2026-12-16 13:55'
    if (!s) return null;
    const m = String(s).match(/(\d{4})[.-](\d{2})[.-](\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))) : null;
  }
  const dia = d => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  // último día hábil cuya sesión de NY ya cerró (16:00 NY = 23:00 servidor)
  function ultimoDiaRequerido(srv) {
    let d = new Date(dia(srv));
    if (srv.getUTCHours() < 23) d = new Date(+d - 864e5);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(+d - 864e5);
    return d;
  }
  const fmt = d => d ? `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}` : '—';

  function evaluar(T, EQ, ahoraMs) {
    const srv = servidorAhora(ahoraMs), req = ultimoDiaRequerido(srv), fuentes = [];
    // 1) robots (torre.js)
    if (!T) {
      fuentes.push({ nombre: 'Robots de la demo (torre.js)', estado: 'NO_VERIFICABLE', hasta: null, lim: ['el archivo de datos no cargó'] });
    } else {
      const I = T.integridad || null;
      let hasta = I && parseServidor(I.datos_hasta);
      if (!hasta) {
        const ev = (T.robots || []).flatMap(r => (r.eventos || []).map(e => parseServidor(e.fecha))).filter(Boolean);
        hasta = ev.length ? new Date(Math.max(...ev)) : null;
      }
      const lim = [];
      let est = I ? I.estado_integridad : 'PARCIAL';
      if (!I) lim.push('sin sello de integridad del Operador: copia de los logs, sin contraste con MT5');
      if (!hasta) { est = 'NO_VERIFICABLE'; lim.push('no hay ningún dato de los robots'); }
      else if (dia(hasta) < +req) { est = peor(est, 'DESACTUALIZADO'); lim.push(`último dato ${fmt(hasta)} (servidor); faltan los días desde entonces hasta el ${fmt(req).slice(0, 5)}`); }
      if (I && I.fuentes) I.fuentes.forEach(f => (f.limitaciones || []).forEach(l => lim.push(l)));
      fuentes.push({ nombre: 'Robots de la demo (logs MT5)', estado: est, hasta, lim, alertas: (I && I.alertas) || [] });
    }
    // 2) piso EQUIPO (equipo.js)
    if (!EQ) fuentes.push({ nombre: 'Piso EQUIPO (tareas programadas)', estado: 'NO_VERIFICABLE', hasta: null, lim: ['equipo.js no cargó'] });
    else {
      const m = String(EQ.generado || '').match(/(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2}))?/);
      const g = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0))) : null;
      const viejo = !g || (+srv - +g) > 8 * 864e5;
      fuentes.push({ nombre: 'Piso EQUIPO (tareas programadas)', estado: viejo ? 'DESACTUALIZADO' : 'PARCIAL', hasta: g,
        lim: [viejo ? 'no se actualiza hace más de 8 días' : '"ok" en una tarea solo significa que arrancó, no que pudo leer sus datos'] });
    }
    return { estado: peor(...fuentes.map(f => f.estado)), robots: fuentes[0].estado, fuentes, requerido: req };
  }

  function pintar() {
    const doc = root.document; if (!doc || !doc.body) return;
    const r = evaluar(root.TORRE, root.TORRE_EQUIPO, Date.now());
    const css = doc.createElement('style');
    css.textContent = '#rgm-integ{position:fixed;top:66px;left:50%;transform:translateX(-50%);z-index:50;max-width:min(720px,92vw);background:#111c;color:#fff;border-radius:14px;padding:8px 14px;font:12px/1.45 "Segoe UI",sans-serif;box-shadow:0 6px 24px #0005;border:2px solid var(--c)}#rgm-integ summary{cursor:pointer;font-weight:600;list-style:none}#rgm-integ ul{margin:6px 0 2px;padding-left:18px}#rgm-integ li{margin:2px 0}@media(max-width:800px){#rgm-integ{top:8px;left:auto;right:10px;transform:none;max-width:62vw;font-size:11px;padding:6px 10px}}';
    doc.head.appendChild(css);
    const color = { VERIFICADO: '#3fae5a', PARCIAL: '#d9b43a', DESACTUALIZADO: '#e07b2c', NO_VERIFICABLE: '#d9443a' }[r.estado];
    const box = doc.createElement('details'); box.id = 'rgm-integ'; box.style.setProperty('--c', color);
    if (r.estado === 'DESACTUALIZADO' || r.estado === 'NO_VERIFICABLE') box.open = true;
    const s = doc.createElement('summary');
    const f0 = r.fuentes[0];
    s.textContent = `${ICONO[r.robots]} Robots: ${ETIQ[r.robots]} · datos hasta ${fmt(f0.hasta)} (servidor)` + (r.robots === 'VERIFICADO' ? '' : ' · tocá para ver por qué');
    box.appendChild(s);
    const ul = doc.createElement('ul');
    r.fuentes.forEach(f => {
      const li = doc.createElement('li');
      li.textContent = `${ICONO[f.estado]} ${f.nombre}: ${ETIQ[f.estado]}. ` + f.lim.join(' · ');
      ul.appendChild(li);
      (f.alertas || []).forEach(a => { const x = doc.createElement('li'); x.textContent = '⚠️ ' + a; ul.appendChild(x); });
    });
    const nota = doc.createElement('li');
    nota.textContent = 'Sin datos no es lo mismo que "sin operaciones": si el semáforo no está en verde, los números pueden estar incompletos.';
    ul.appendChild(nota); box.appendChild(ul); doc.body.appendChild(box);
    const st = doc.getElementById('status');
    const marcar = () => { if (st && !st.textContent.startsWith(ICONO[r.robots])) st.textContent = `${ICONO[r.robots]} ${ETIQ[r.robots]} · ` + st.textContent; };
    marcar(); setTimeout(marcar, 1500);
  }

  root.rgmIntegridad = { evaluar, servidorAhora, ultimoDiaRequerido };
  if (root.document) { if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', pintar); else pintar(); }
  if (typeof module !== 'undefined') module.exports = root.rgmIntegridad;
})(typeof window !== 'undefined' ? window : globalThis);
