// Ida y vuelta del trade: cuánto fue en contra y cuánto a favor mientras estuvo abierto.
// Usa velas de 1 minuto del NQ que guarda la tarea de los partes (rama "partes", parte/velas/AAAA-MM-DD.json, día UTC).
// Se mide en puntos desde el precio del NQ en el minuto de entrada, así sirve igual para MNQ, NQ o NAS100.
import { PARTE_URL } from "./parte.js";

export const VELAS_URL = PARTE_URL.replace("latest.json", "velas/");
const NASDAQ = /NQ|NAS|NDX|US100|USTEC/;
const MIN = 60000;

export function isNasdaq(asset) { return NASDAQ.test(String(asset || "").toUpperCase()); }

/** Trades que se pueden medir: Nasdaq, cerrados, con hora de entrada y salida y dirección. */
export function measurable(trades) {
  return trades.filter((t) => t.lifecycle === "CLOSED" && t.isDraft !== true && isNasdaq(t.asset) && t.direction
    && Number.isFinite(Date.parse(t.openedAt || "")) && Number.isFinite(Date.parse(t.closedAt || ""))
    && Date.parse(t.closedAt) >= Date.parse(t.openedAt));
}

export function normalizeVelas(raw) {
  const t = Array.isArray(raw?.t) ? raw.t : [];
  const o = raw?.o || [], h = raw?.h || [], l = raw?.l || [];
  const out = [];
  for (let i = 0; i < t.length; i++) {
    if (o[i] == null || h[i] == null || l[i] == null) continue;
    const v = { t: Number(t[i]) * 1000, o: Number(o[i]), h: Number(h[i]), l: Number(l[i]) };
    if (Number.isFinite(v.t) && Number.isFinite(v.o) && Number.isFinite(v.h) && Number.isFinite(v.l)) out.push(v);
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Ida y vuelta de un trade con sus velas. null si no hay velas que cubran el trade. */
export function excursion(trade, velas) {
  const a = Math.floor(Date.parse(trade.openedAt) / MIN) * MIN, b = Date.parse(trade.closedAt);
  const inside = velas.filter((v) => v.t >= a && v.t <= b);
  if (!inside.length || inside[0].t !== a) return null;
  const ref = inside[0].o;
  const hi = Math.max(...inside.map((v) => v.h)), lo = Math.min(...inside.map((v) => v.l));
  const long = trade.direction === "LONG";
  const against = Math.max(0, long ? ref - lo : hi - ref);
  const favor = Math.max(0, long ? hi - ref : ref - lo);
  const e = Number(trade.entry), x = Number(trade.exit);
  const got = Number.isFinite(e) && Number.isFinite(x) ? (long ? x - e : e - x) : null;
  return { against, favor, got, result: trade.result };
}

const days = (t) => { const out = new Set(); for (let d = Date.parse(t.openedAt); d <= Date.parse(t.closedAt) + MIN; d += 86400000) out.add(new Date(d).toISOString().slice(0, 10)); out.add(new Date(Date.parse(t.closedAt)).toISOString().slice(0, 10)); return out; };

/** Baja las velas de los días que hacen falta (los que no existen se ignoran). */
export async function loadVelas(trades, fetchImpl = fetch) {
  const need = new Set();
  for (const t of trades) for (const d of days(t)) need.add(d);
  const all = [];
  await Promise.all([...need].map(async (d) => {
    try {
      const res = await fetchImpl(VELAS_URL + d + ".json", { cache: "force-cache" });
      if (res.ok) all.push(...normalizeVelas(await res.json()));
    } catch { /* día sin velas */ }
  }));
  return all.sort((x, y) => x.t - y.t);
}

const avg = (xs) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null);
const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };

/** Resumen para mostrar. */
export function summary(items) {
  const wins = items.filter((x) => x.result === "WIN"), losses = items.filter((x) => x.result === "LOSS");
  const withGot = items.filter((x) => x.got != null && x.favor > 0);
  const gotSum = withGot.reduce((s, x) => s + Math.max(0, x.got), 0), favSum = withGot.reduce((s, x) => s + x.favor, 0);
  return {
    n: items.length,
    nWins: wins.length, nLosses: losses.length,
    winAgainstAvg: avg(wins.map((x) => x.against)),
    winAgainst90: pct(wins.map((x) => x.against), 0.9),
    lossFavorAvg: avg(losses.map((x) => x.favor)),
    winFavorAvg: avg(wins.map((x) => x.favor)),
    winGotAvg: avg(wins.filter((x) => x.got != null).map((x) => x.got)),
    captured: favSum > 0 ? gotSum / favSum : null,
  };
}
