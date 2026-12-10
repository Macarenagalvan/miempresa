// Resultados agrupados por semana o por mes, en % de la cuenta y en R.
import { oneR } from "./r-units.js";

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

export function periodKey(iso, kind) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  if (kind === "month") return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return ymd(monday);
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function periodLabel(key, kind) {
  if (kind === "month") { const [y, m] = key.split("-"); return MONTHS[Number(m) - 1] + " " + y; }
  const [y, m, d] = key.split("-").map(Number);
  const end = new Date(y, m - 1, d + 6);
  return `${pad(d)}/${pad(m)} – ${pad(end.getDate())}/${pad(end.getMonth() + 1)}`;
}

/**
 * trades: operaciones cerradas reales (con netPnl y accountId). accountsById: {id: account}.
 * % = ganancia / capital inicial de las cuentas operadas en el período (si todas tienen la misma moneda);
 * con monedas distintas, promedio del % de cada cuenta.
 */
export function periodRows(trades, accountsById, kind = "week") {
  const groups = new Map();
  for (const t of trades || []) {
    const acc = accountsById[t.accountId];
    const net = Number(t.netPnl);
    if (!acc || !Number.isFinite(net)) continue;
    const key = periodKey(t.closedAt || t.openedAt, kind);
    if (!key) continue;
    const g = groups.get(key) || { key, trades: [], byAcc: new Map() };
    g.trades.push(t);
    g.byAcc.set(acc.id, (g.byAcc.get(acc.id) || 0) + net);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.key.localeCompare(a.key)).map((g) => {
    const wins = g.trades.filter((t) => t.result === "WIN").length;
    const losses = g.trades.filter((t) => t.result === "LOSS").length;
    let r = 0, rMissing = 0;
    for (const t of g.trades) {
      const one = oneR(accountsById[t.accountId]);
      if (one == null) rMissing++; else r += Number(t.netPnl) / one;
    }
    const accs = [...g.byAcc.keys()].map((id) => accountsById[id]);
    const currencies = new Set(accs.map((a) => a.currency));
    let pct = null;
    if (currencies.size === 1) {
      const base = accs.reduce((s, a) => s + (Number(a.initialAmount) || 0), 0);
      const pnl = [...g.byAcc.values()].reduce((s, v) => s + v, 0);
      if (base > 0) pct = (pnl / base) * 100;
    } else {
      const each = accs.filter((a) => Number(a.initialAmount) > 0).map((a) => (g.byAcc.get(a.id) / Number(a.initialAmount)) * 100);
      if (each.length) pct = each.reduce((s, v) => s + v, 0) / each.length;
    }
    return {
      key: g.key, label: periodLabel(g.key, kind), n: g.trades.length,
      winRate: wins + losses ? wins / (wins + losses) : null,
      r: g.trades.length > rMissing ? r : null, rMissing, pct, nAccounts: accs.length,
    };
  });
}
