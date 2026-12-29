import { el } from '../render.js';
import { field } from '../forms/observation.js';
import { listHoyNotes, addOfficeNote, updateOfficeNote } from '../../domain/office-note.js';
import { link } from '../journal-insights.js';
import { getPlanRules, savePlanRules, normalizeRules, hasRules } from '../../domain/plan-rules.js';
import { confirmDialog, toast } from '../feedback.js';

const PLAN_PREFIX = 'Mi plan de trading\n';

function numInput(name, value, placeholder) {
  return el('input', { className: 'input', type: 'number', min: '0', step: 'any', inputmode: 'decimal', name, value: value == null ? '' : String(value), placeholder: placeholder || 'apagada' });
}

function rulesPanel(rules) {
  const r = rules || normalizeRules({});
  const f = {
    maxIdeas: numInput('maxIdeas', r.maxIdeas), maxLosses: numInput('maxLosses', r.maxLosses), signalsLimit: numInput('signalsLimit', r.signalsLimit),
    propRisk: numInput('propRisk', r.prop.risk), propStop: numInput('propStop', r.prop.dailyStop), propCap: numInput('propCap', r.prop.dailyCap), propWeek: numInput('propWeek', r.prop.weeklyStop), propWeekCap: numInput('propWeekCap', r.prop.weeklyCap),
    ownRisk: numInput('ownRisk', r.own.risk), ownStop: numInput('ownStop', r.own.dailyStop), ownWeekPct: numInput('ownWeekPct', r.own.weeklyStopPct), ownWeekCapPct: numInput('ownWeekCapPct', r.own.weeklyCapPct),
    ladder: el('input', { className: 'input', name: 'ladder', value: r.funded.ladder.join(' / '), placeholder: 'ej. 75 / 100 / 125' }),
    drop: numInput('drop', r.funded.dropAfter), fWeek: numInput('fWeek', r.funded.weeklyStop), fWeekCap: numInput('fWeekCap', r.funded.weeklyCap),
  };
  const status = el('p', { role: 'status' });
  const save = el('button', { type: 'button', text: 'Guardar reglas' });
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      await savePlanRules({
        maxIdeas: f.maxIdeas.value, maxLosses: f.maxLosses.value, signalsLimit: f.signalsLimit.value,
        prop: { risk: f.propRisk.value, dailyStop: f.propStop.value, dailyCap: f.propCap.value, weeklyStop: f.propWeek.value, weeklyCap: f.propWeekCap.value },
        own: { risk: f.ownRisk.value, dailyStop: f.ownStop.value, weeklyStopPct: f.ownWeekPct.value, weeklyCapPct: f.ownWeekCapPct.value },
        funded: { ladder: f.ladder.value.split(/[\/;,\s]+/).filter(Boolean), dropAfter: f.drop.value, weeklyStop: f.fWeek.value, weeklyCap: f.fWeekCap.value },
      });
      status.textContent = 'Reglas guardadas. En Hoy vas a ver cómo vas.';
      toast('Reglas guardadas.', { timeout: 2500 });
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } catch (e) { status.textContent = e.message; } finally { save.disabled = false; }
  });
  const grid = (items) => el('div', { className: 'plan-rule-grid' }, items.map(([label, input]) => field(label, input)));
  return el('section', { className: 'panel' }, [
    el('h2', { text: 'Configuración de reglas' }),
    el('p', { className: 'meta', text: 'El journal las controla en Hoy. Vacío = regla apagada. Montos en la moneda de cada cuenta.' }),
    el('h3', { text: 'Para mí (todas las cuentas juntas)' }),
    grid([['Ideas máximas por día', f.maxIdeas], ['Pérdidas que cierran el día', f.maxLosses], ['Señales que cierran el día', f.signalsLimit]]),
    el('h3', { text: 'Challenge y fondeada (cada cuenta)' }),
    el('p', { className: 'meta', text: 'Si una cuenta tiene su propio límite semanal (se carga al abrir la cuenta), manda ese.' }),
    grid([['Riesgo por trade', f.propRisk], ['Stop diario', f.propStop], ['Techo diario', f.propCap], ['Stop semanal', f.propWeek], ['Techo semanal', f.propWeekCap]]),
    el('h3', { text: 'Capital propio' }),
    grid([['Riesgo por trade', f.ownRisk], ['Stop diario', f.ownStop], ['Stop semanal (%)', f.ownWeekPct], ['Techo semanal (%)', f.ownWeekCapPct]]),
    el('h3', { text: 'Fondeada: escalera de riesgo' }),
    grid([['Riesgo por escalón (sube con cada cobro)', f.ladder], ['Bajar un escalón si caigo', f.drop], ['Stop semanal (si es distinto)', f.fWeek], ['Techo semanal (si es distinto)', f.fWeekCap]]),
    save, status,
  ]);
}

// Resumen de solo lectura de las reglas (arriba de la pantalla).
function rulesSummary(rules) {
  const r = rules || normalizeRules({});
  const v = (x, suf = '') => (x == null || x === '' ? null : String(x) + suf);
  const items = [
    ['Ideas máximas por día', v(r.maxIdeas)], ['Pérdidas que cierran el día', v(r.maxLosses)], ['Señales que cierran el día', v(r.signalsLimit)],
    ['Riesgo por trade · challenge', v(r.prop.risk)],
    // La fondeada usa su escalera (sube con cada cobro); sin escalera, usa el riesgo de challenge.
    ['Riesgo por trade · fondeada', r.funded.ladder.length ? r.funded.ladder.join(' → ') : v(r.prop.risk)],
    ['Stop diario · challenge/fondeada', v(r.prop.dailyStop)],
    ['Riesgo por trade · capital propio', v(r.own.risk)], ['Stop diario · capital propio', v(r.own.dailyStop)],
  ].filter(([, val]) => val != null);
  return el('section', { className: 'panel rules-summary' }, [
    el('h2', { text: 'Mis reglas de riesgo' }),
    items.length
      ? el('div', { className: 'rules-summary-grid' }, items.map(([label, val]) => el('div', { className: 'rules-summary-item' }, [el('span', { text: label }), el('strong', { className: 'num', text: val })])))
      : el('p', { className: 'meta', text: 'Todavía no cargaste reglas. Las completás abajo, en «Configuración de reglas».' }),
  ]);
}

// Vista de lectura del plan: títulos (líneas en MAYÚSCULAS o que terminan en «:») y párrafos/viñetas.
function planReadView(text) {
  const box = el('div', { className: 'plan-read' });
  const lines = String(text || '').split('\n');
  let list = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { list = null; continue; }
    const letters = line.split('(')[0].replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, '');
    const isTitle = letters.length >= 4 && letters === letters.toUpperCase() && line.length <= 80;
    const bullet = line.match(/^([-–•*]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      const kind = /\d/.test(bullet[1]) ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== kind) { list = el(kind); box.append(list); }
      list.append(el('li', { text: bullet[2] }));
      continue;
    }
    if (isTitle) { list = null; box.append(el('h3', { text: line })); continue; }
    list = null;
    box.append(el('p', { text: line }));
  }
  return box;
}

function decodePlanLink(raw) {
  const b64 = String(raw).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  if (!data || (typeof data.text !== 'string' && !data.rules)) throw new Error('Link inválido.');
  const rules = data.rules ? normalizeRules(data.rules) : null;
  return { text: typeof data.text === 'string' ? data.text.slice(0, 20000) : null, rules: rules && hasRules(rules) ? rules : null, append: data.mode === 'append' };
}

async function applyPlanLink(raw, notes) {
  history.replaceState(null, '', '#/practica');
  let pack;
  try { pack = decodePlanLink(raw); } catch (_) { toast('El link no se pudo leer.', { tone: 'error' }); return; }
  const current = notes.find((n) => n.text.startsWith(PLAN_PREFIX));
  const body = [];
  if (pack.text) body.push(pack.append && current ? 'Agrega una sección al final de tu plan. Lo que ya tenías no se toca.' : (current ? 'Reemplaza el texto de tu plan por la versión nueva.' : 'Carga el texto de tu plan.'));
  if (pack.rules) body.push('Carga las reglas en números. Desde ahora Hoy te avisa cuando llegás a un límite.');
  const ok = await confirmDialog({ title: '¿Cargar tu trading plan?', body, confirmText: 'Sí, cargar' });
  if (!ok) return;
  if (pack.text) {
    const already = pack.append && current && current.text.includes(pack.text.trim());
    const text = pack.append && current ? (already ? current.text : current.text.replace(/\s+$/, '') + '\n\n' + pack.text) : PLAN_PREFIX + pack.text;
    if (current) await updateOfficeNote(current.id, { text }); else await addOfficeNote({ text });
  }
  if (pack.rules) await savePlanRules(pack.rules);
  toast('Plan cargado.', { tone: 'ok', timeout: 3000 });
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export async function renderPractice(ctx) {
 const notes=await listHoyNotes();
 if (ctx?.route?.query?.cargar) { const raw = ctx.route.query.cargar; setTimeout(() => applyPlanLink(raw, notes), 50); }
 const rules = await getPlanRules();
 const now=new Date(),day=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
 const planPrefix=PLAN_PREFIX,routinePrefix='Mi rutina · '+day+'\n';
 let plan=notes.find(n=>n.text.startsWith(planPrefix)),routine=notes.find(n=>n.text.startsWith(routinePrefix));
 const planText=el('textarea',{className:'input',rows:'16',name:'trading-plan',placeholder:'Escribí tus reglas, mercados, horarios, condiciones de entrada, gestión del riesgo y condiciones para dejar de operar.'});
 planText.value=plan?plan.text.slice(planPrefix.length):'';
 const result=el('p',{role:'status','aria-live':'polite'}),err=el('p',{className:'err',role:'alert'});
 const save=el('button',{type:'button',text:'Guardar mi plan'});
 save.addEventListener('click',async()=>{save.disabled=true;err.textContent='';try{if(!planText.value.trim())throw new Error('Escribí tu plan antes de guardarlo.');const text=planPrefix+planText.value;plan=plan?await updateOfficeNote(plan.id,{text}):await addOfficeNote({text});result.textContent='Plan guardado. Se incluye en tus respaldos y notas.';toast('Plan guardado.',{timeout:2500});window.dispatchEvent(new HashChangeEvent('hashchange'));}catch(e){err.textContent=e.message;}finally{save.disabled=false;}});
 const tasks=['Revisé mi plan y las condiciones del día','Definí el riesgo y mis límites de hoy','Registré las operaciones y sus capturas','Revisé los resultados y anoté lo aprendido'];
 const boxes=tasks.map(text=>{const box=el('input',{type:'checkbox'});box.checked=Boolean(routine?.text.includes('[x] '+text));return {text,box};});
 const journal=el('textarea',{className:'input',rows:'4',placeholder:'Cómo me sentí, qué respeté y qué quiero mejorar.',name:'routine-note'});
 journal.value=routine?.text.split('\nReflexión:\n')[1]||'';
 const saveRoutine=el('button',{type:'button',text:'Guardar rutina de hoy'}),routineStatus=el('p',{role:'status'});
 saveRoutine.addEventListener('click',async()=>{saveRoutine.disabled=true;err.textContent='';try{const text=routinePrefix+boxes.map(({text,box})=>(box.checked?'[x] ':'[ ] ')+text).join('\n')+'\nReflexión:\n'+journal.value;routine=routine?await updateOfficeNote(routine.id,{text}):await addOfficeNote({text});routineStatus.textContent='Rutina del '+day+' guardada.';}catch(e){err.textContent=e.message;}finally{saveRoutine.disabled=false;}});
 const hasPlan=Boolean(planText.value.trim());
 const editBox=el('div',{className:'plan-edit',hidden:hasPlan},[field('Plan completo',planText),el('div',{className:'row-actions'},[save]),result]);
 const reader=hasPlan?planReadView(planText.value):null;
 const toggle=el('button',{type:'button',className:'ghost',text:'Editar plan',hidden:!hasPlan,onclick:()=>{editBox.hidden=false;toggle.hidden=true;if(reader)reader.hidden=true;planText.focus();}});
 const planSection=el('section',{className:'panel plan-section'},[el('div',{className:'screen-head'},[el('h2',{text:'Mi plan de trading'}),toggle]),reader,editBox]);
 return [rulesSummary(rules),planSection,rulesPanel(rules),err];
}
