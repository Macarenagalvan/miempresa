// Revisión de mitad del día (la abre ella cuando quiere). Vive en meta.dayMid (entra en el respaldo).
import { getMeta, putMeta } from "../storage/repos/meta.js";
import { ymd } from "./plan-rules.js";

export const MOODS = [["CALM", "Tranquila"], ["ANXIOUS", "Ansiosa"], ["ANGRY", "Enojada"], ["EUPHORIC", "Eufórica"]];
export const MID_FLAGS = [["MOVED_SL", "Moví el SL"], ["PNL", "Miro mucho el P&L"], ["RECOVER", "Estoy en modo recuperar"], ["FOMO", "Siento FOMO"]];

function clean(rec = {}) {
  return {
    at: typeof rec.at === "string" ? rec.at : null,
    mood: MOODS.some(([k]) => k === rec.mood) ? rec.mood : "",
    plan: rec.plan === "YES" || rec.plan === "NO" ? rec.plan : "",
    planNote: typeof rec.planNote === "string" ? rec.planNote.slice(0, 1000) : "",
    flags: Array.isArray(rec.flags) ? [...new Set(rec.flags.filter((f) => MID_FLAGS.some(([k]) => k === f)))] : [],
  };
}

export async function getAllMid() {
  const meta = (await getMeta()) || {};
  return meta.dayMid || {};
}

export async function getMid(day = ymd(new Date())) {
  const all = await getAllMid();
  return all[day] ? clean(all[day]) : null;
}

/** Guarda la revisión del día. La hora (at) es la de la primera vez que se guarda: los trades posteriores son "después de la revisión". */
export async function saveMid(day, patch, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Día inválido");
  const meta = (await getMeta()) || {};
  const all = { ...(meta.dayMid || {}) };
  const prev = all[day] ? clean(all[day]) : null;
  const rec = clean({ ...(prev || {}), ...patch, at: prev?.at || now.toISOString() });
  all[day] = rec;
  const cutoff = ymd(new Date(Date.now() - 730 * 864e5));
  for (const d of Object.keys(all)) if (d < cutoff) delete all[d];
  await putMeta({ ...meta, dayMid: all });
  return rec;
}

export async function clearMid(day) {
  const meta = (await getMeta()) || {};
  const all = { ...(meta.dayMid || {}) };
  delete all[day];
  await putMeta({ ...meta, dayMid: all });
}
