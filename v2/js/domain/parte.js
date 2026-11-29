// Parte fundamental del Nasdaq: un JSON público con información de mercado (sin datos personales),
// generado por una tarea programada y guardado en la rama "partes" del repositorio.
export const PARTE_URL = "https://raw.githubusercontent.com/macarenagalvan/miempresa/partes/parte/latest.json";

const str = (v, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const url = (v) => { const s = str(v, 600); return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : ""; };
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
const BIAS = { A_FAVOR: "Sesgo alcista", EN_CONTRA: "Sesgo bajista", NEUTRO: "Sesgo neutro" };

/** Valida y limpia el parte. Todo queda como texto; los links solo https. Devuelve null si no sirve. */
export function normalizeParte(raw) {
  if (!raw || typeof raw !== "object") return null;
  const date = str(raw.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return {
    date,
    slot: raw.slot === "pm" || raw.slot === "asia" ? raw.slot : "am",
    createdAt: str(raw.createdAt, 40),
    bias: BIAS[raw.bias] ? raw.bias : "NEUTRO",
    biasLabel: BIAS[raw.bias] || BIAS.NEUTRO,
    biasNote: str(raw.biasNote, 500),
    events: list(raw.events, 12).map((e) => ({
      time: /^\d{1,2}:\d{2}$/.test(str(e?.time, 5)) ? str(e.time, 5) : "",
      title: str(e?.title, 160), impact: e?.impact === "high" ? "high" : "medium",
      confirmed: e?.confirmed !== false, url: url(e?.url),
    })).filter((e) => e.title),
    earnings: list(raw.earnings, 10).map((e) => ({ company: str(e?.company, 60), when: str(e?.when, 80), note: str(e?.note, 200), url: url(e?.url) })).filter((e) => e.company),
    overnight: list(raw.overnight, 6).map((s) => str(s, 300)).filter(Boolean),
    gauges: list(raw.gauges, 6).map((g) => ({ name: str(g?.name, 30), value: str(g?.value, 30), note: str(g?.note, 200) })).filter((g) => g.name),
    alerts: list(raw.alerts, 5).map((s) => str(s, 250)).filter(Boolean),
    sources: list(raw.sources, 12).map((s) => ({ title: str(s?.title, 120), url: url(s?.url) })).filter((s) => s.url),
  };
}

export async function fetchParte(fetchImpl = fetch) {
  const res = await fetchImpl(PARTE_URL + "?t=" + Math.floor(Date.now() / 300000), { cache: "no-store" });
  if (!res.ok) throw new Error("No se pudo leer el parte");
  return normalizeParte(await res.json());
}

/** Avisos que salen de cruzar el parte (mercado) con tus reglas y cuentas (locales). */
export function personalAlerts(parte, status) {
  const out = [];
  const high = parte.events.filter((e) => e.impact === "high");
  const stop = (c) => c.state === "stop";
  const allOff = status?.closed && ((status.checks || []).some(stop) || !(status.accounts || []).length || status.accounts.every((a) => (a.checks || []).some(stop)));
  if (allOff) out.push("Día cerrado según tu plan: hoy el parte es solo para mirar.");
  if (high.length) {
    const when = high.map((e) => (e.time ? e.time + " " : "") + e.title).join(" · ");
    out.push(`Dato fuerte: ${when}. Esperá la reacción, no operes el dato.`);
    if (status?.accounts?.some((a) => a.account.context === "PROP_CHALLENGE")) out.push("Challenge: si el dato te da un día muy bueno, ojo con la consistencia (techo diario).");
    if (status?.accounts?.some((a) => a.account.context === "FUNDED" && a.day >= 100)) out.push("La fondeada ya hizo +$100 hoy: con el dato no hace falta arriesgarla.");
  }
  return out;
}

// ---- Conteo de aciertos ----
export const SCORES_URL = PARTE_URL.replace("latest.json", "scores.json");
export const SLOT_LABEL = { asia: "Antes de Asia", am: "Antes de Londres", pm: "Antes de NY" };

export function normalizeScores(raw) {
  const list = Array.isArray(raw?.scores) ? raw.scores.slice(-400) : [];
  return list.map((x) => ({
    date: str(x?.date, 10), slot: ["asia", "am", "pm"].includes(x?.slot) ? x.slot : "",
    bias: BIAS[x?.bias] ? x.bias : "NEUTRO",
    start: Date.parse(x?.start), end: Date.parse(x?.end),
    outcome: ["UP", "DOWN", "FLAT"].includes(x?.outcome) ? x.outcome : "SIN_DATO",
    movePct: Number.isFinite(Number(x?.movePct)) && x?.movePct !== null ? Number(x.movePct) : null,
    hit: x?.hit === true ? true : x?.hit === false ? false : null,
  })).filter((x) => x.slot && Number.isFinite(x.start) && Number.isFinite(x.end));
}

export async function fetchScores(fetchImpl = fetch) {
  const res = await fetchImpl(SCORES_URL + "?t=" + Math.floor(Date.now() / 300000), { cache: "no-store" });
  if (!res.ok) throw new Error("No se pudo leer el conteo");
  return normalizeScores(await res.json());
}

/** Aciertos por franja: solo cuentan los partes ya corregidos (con dato del mercado). */
export function accuracy(scores) {
  const out = {};
  for (const slot of ["asia", "am", "pm"]) {
    const graded = scores.filter((s) => s.slot === slot && s.hit !== null);
    out[slot] = { n: graded.length, hits: graded.filter((s) => s.hit).length };
  }
  return out;
}

/** Qué sesgo tenía el parte cuando abriste el trade: "FAVOR", "CONTRA", "NEUTRO" o null si no había parte. */
export function tradeVsBias(trade, scores) {
  const t = Date.parse(trade.openedAt || "");
  if (!Number.isFinite(t) || !trade.direction) return null;
  const s = scores.find((x) => t >= x.start && t < x.end);
  if (!s) return null;
  if (s.bias === "NEUTRO") return "NEUTRO";
  const up = s.bias === "A_FAVOR";
  return (trade.direction === "LONG") === up ? "FAVOR" : "CONTRA";
}
