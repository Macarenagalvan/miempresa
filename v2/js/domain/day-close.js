// Cierre del día. Vive en meta.dayClose (entra en el respaldo).
import { getMeta, putMeta } from "../storage/repos/meta.js";
import { ymd } from "./plan-rules.js";

export const LEAVE_MOODS = [["CALM", "Tranquila"], ["FRUSTRATED", "Frustrada"], ["EUPHORIC", "Eufórica"], ["TIRED", "Cansada"]];
export const FELT = [["FEAR", "Miedo"], ["FOMO", "FOMO"], ["GREED", "Avaricia"], ["IMPULSIVE", "Impulsividad"], ["DISTRACTED", "Desconcentración"], ["PATIENT", "Paciente"], ["IMPATIENT", "Sin paciencia"]];

/** Antes de las 6 de la mañana, el cierre todavía es del día anterior. */
export function closeDay(now = new Date()) {
  const d = new Date(now);
  if (d.getHours() < 6) d.setDate(d.getDate() - 1);
  return ymd(d);
}

function clean(rec = {}) {
  return {
    at: typeof rec.at === "string" ? rec.at : null,
    plan: rec.plan === "YES" || rec.plan === "NO" ? rec.plan : "",
    planNote: typeof rec.planNote === "string" ? rec.planNote.slice(0, 1000) : "",
    felt: Array.isArray(rec.felt) ? [...new Set(rec.felt.filter((f) => FELT.some(([k]) => k === f)))] : [],
    leave: LEAVE_MOODS.some(([k]) => k === rec.leave) ? rec.leave : "",
  };
}

export async function getAllClose() {
  const meta = (await getMeta()) || {};
  return meta.dayClose || {};
}

export async function getClose(day) {
  const all = await getAllClose();
  return all[day] ? clean(all[day]) : null;
}

export async function saveClose(day, patch, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Día inválido");
  const meta = (await getMeta()) || {};
  const all = { ...(meta.dayClose || {}) };
  const prev = all[day] ? clean(all[day]) : null;
  all[day] = clean({ ...(prev || {}), ...patch, at: prev?.at || now.toISOString() });
  const cutoff = ymd(new Date(Date.now() - 730 * 864e5));
  for (const d of Object.keys(all)) if (d < cutoff) delete all[d];
  await putMeta({ ...meta, dayClose: all });
  return all[day];
}
