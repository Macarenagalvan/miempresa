// Pensar en R y en % en vez de dinero.
// 1R = lo que Maca arriesga por operación en una cuenta (account.riskPerTrade, en la moneda de la cuenta).
// Funciones puras: no tocan la base de datos.

function num(v) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** 1R de la cuenta, o null si todavía no lo configuró. */
export function oneR(account) {
  const n = num(account && account.riskPerTrade);
  return n != null && n > 0 ? n : null;
}

/** Convierte un importe de la cuenta a R. null si falta el 1R. */
export function toR(amount, account) {
  const r = oneR(account);
  const n = num(amount);
  if (r == null || n == null) return null;
  return n / r;
}

/** Porcentaje que representa un importe sobre el capital inicial de la cuenta. */
export function toPct(amount, account) {
  const base = num(account && account.initialAmount);
  const n = num(amount);
  if (!base || n == null) return null;
  return (n / base) * 100;
}

/** Resultado de una operación medido con el 1R fijo de su cuenta. */
export function tradeR(trade, account) {
  if (!trade || trade.netPnl == null || trade.netPnl === "") return null;
  return toR(trade.netPnl, account);
}

/**
 * Cuántos R faltan para la meta y cuántos R de colchón quedan.
 * Usa lo que Maca cargó en la cuenta (saldo meta / saldo mínimo) y,
 * si no lo cargó, lo que diga el challenge vinculado (% objetivo / % pérdida máx.).
 */
export function rGoals({ account, balance, challenge = null, avgWinR = 2 }) {
  const r = oneR(account);
  const initial = num(account && account.initialAmount);
  const bal = num(balance);
  const out = {
    oneR: r,
    oneRPct: r != null && initial ? (r / initial) * 100 : null,
    profit: bal != null && initial != null ? bal - initial : null,
    profitR: null,
    goal: null,
    floor: null,
    daily: null,
  };
  if (r == null || bal == null || initial == null) return out;
  out.profitR = (bal - initial) / r;

  let targetBalance = num(account.targetBalance);
  let targetSource = "account";
  if (targetBalance == null && challenge && num(challenge.profitTargetPct) != null) {
    targetBalance = initial * (1 + Number(challenge.profitTargetPct) / 100);
    targetSource = "challenge";
  }
  out.consistency = consistencyStatus({ profit: bal - initial, bestDay: account.bestDayProfit, limitPct: account.consistencyPct });
  if (out.consistency) out.consistency.leftR = out.consistency.leftAmount / r;

  if (targetBalance != null) {
    const targetLeft = targetBalance - bal;
    // La meta se pasa cuando se llega al saldo meta Y se cumple la consistencia.
    const consLeft = out.consistency ? out.consistency.leftAmount : 0;
    const leftAmount = Math.max(targetLeft, consLeft);
    const leftR = leftAmount / r;
    const goalProfit = leftAmount + (bal - initial);
    out.goal = {
      targetBalance,
      source: targetSource,
      leftAmount,
      leftR,
      reached: leftAmount <= 0,
      targetReached: targetLeft <= 0,
      byConsistency: consLeft > 0 && consLeft >= targetLeft,
      winsNeeded: leftAmount <= 0 ? 0 : Math.ceil(leftR / (avgWinR > 0 ? avgWinR : 2) - 1e-9),
      progress: goalProfit > 0 ? Math.max(0, Math.min(1, (bal - initial) / goalProfit)) : (targetBalance > initial ? 0 : null),
    };
  }

  let floorBalance = num(account.floorBalance);
  let floorSource = "account";
  if (floorBalance == null && challenge && num(challenge.maxDrawdownPct) != null) {
    floorBalance = initial * (1 - Number(challenge.maxDrawdownPct) / 100);
    floorSource = "challenge";
  }
  if (floorBalance != null) {
    const roomAmount = bal - floorBalance;
    const roomR = roomAmount / r;
    out.floor = {
      floorBalance,
      source: floorSource,
      roomAmount,
      roomR,
      lossesLeft: Math.max(0, Math.floor(roomR + 1e-9)),
      danger: roomR < 3,
    };
  }

  if (num(account.dailyLossAmount) != null) {
    const amount = Number(account.dailyLossAmount);
    out.daily = { amount, r: amount / r };
  } else if (challenge && num(challenge.maxDailyLossPct) != null) {
    const amount = initial * Number(challenge.maxDailyLossPct) / 100;
    out.daily = { amount, r: amount / r };
  }
  return out;
}

/**
 * Regla de consistencia (Lucid): el mejor día no puede pasar limitPct% de la ganancia total.
 * Devuelve null si la cuenta no tiene regla o no hay un día positivo.
 * neededProfit = ganancia total necesaria con el mejor día actual (si ningún día nuevo lo supera).
 */
export function consistencyStatus({ profit, bestDay, limitPct }) {
  const lim = num(limitPct);
  const best = num(bestDay);
  const p = num(profit);
  if (lim == null || lim <= 0 || best == null || best <= 0 || p == null) return null;
  const neededProfit = best * 100 / lim;
  const leftAmount = Math.max(0, neededProfit - p);
  const ratioPct = p > 0 ? (best / p) * 100 : null;
  return {
    limitPct: lim,
    bestDay: best,
    ratioPct,
    neededProfit,
    leftAmount,
    ok: leftAmount <= 1e-6,
  };
}

/** Mayor ganancia de un solo día (fecha local) con eventos [{ date, amount }]. null si no hay. */
export function bestDayProfit(events = []) {
  const byDay = new Map();
  for (const e of events) {
    const n = Number(e && e.amount);
    if (!e || !e.date || !Number.isFinite(n)) continue;
    const k = localDay(e.date);
    byDay.set(k, (byDay.get(k) || 0) + n);
  }
  let best = null;
  for (const v of byDay.values()) if (best == null || v > best) best = v;
  return best == null ? null : Math.round(best * 100) / 100;
}

/** Tamaño de posición para que el stop valga 1R. */
export function positionSize({ riskAmount, stopPoints, pointValue, step = 1, min = step }) {
  const risk = num(riskAmount);
  const pts = num(stopPoints);
  const pv = num(pointValue);
  if (risk == null || pts == null || pv == null || risk <= 0 || pts <= 0 || pv <= 0) return null;
  const exact = risk / (pts * pv);
  const st = num(step) > 0 ? Number(step) : 1;
  const size = Math.floor(exact / st + 1e-9) * st;
  const rounded = Number(size.toFixed(4));
  const minSize = num(min) > 0 ? Number(min) : st;
  const tooBig = rounded < minSize;
  const usedSize = tooBig ? minSize : rounded;
  const realRisk = usedSize * pts * pv;
  return {
    exact,
    size: rounded,
    tooBig,
    usedSize,
    realRisk,
    realR: realRisk / risk,
    maxStopForMin: risk / (minSize * pv),
  };
}

// Reglas publicadas de LucidFlex por tamaño: meta del challenge, pérdida máxima (EOD trailing)
// y ganancia necesaria para cobrar el retiro máximo (50% de la ganancia, con tope por tamaño).
const LUCID_FLEX = {
  25000: { target: 1250, mll: 1000, payoutProfit: 2000 },
  50000: { target: 3000, mll: 2000, payoutProfit: 4000 },
  100000: { target: 6000, mll: 3000, payoutProfit: 5000 },
  150000: { target: 9000, mll: 4500, payoutProfit: 6000 },
};

// LucidDaily EOD (nombre LDE…): datos vistos en el panel de Lucid de Maca (25K, dic 2026).
const LUCID_DAILY = {
  25000: { target: 1250, mll: 1000, dll: 600 },
};

// Consistencia en las evaluaciones (mejor día ≤ X% de la ganancia). Las fondeadas Flex/Daily no la tienen.
// Daily EOD: 40% (panel de Maca). Flex: 50% (panel de Maca, con el agregado de 50%; sin él es 40%).
const LUCID_CONSISTENCY = { DAILY_EVAL: 40, EVAL: 50 };

function localDay(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || "").slice(0, 10);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

/**
 * Sugerencia de saldo meta y saldo mínimo para cuentas LucidFlex (nombre LFE… = challenge, LFF… = fondeada).
 * El saldo mínimo imita el límite EOD trailing: mayor saldo de cierre de día − pérdida máxima,
 * y nunca por encima de inicial + 100 (donde Lucid lo congela). Es una aproximación.
 * events: [{ date, amount }] con operaciones cerradas y movimientos de la cuenta.
 */
export function lucidFlexSuggestion(account, events = []) {
  if (!account) return null;
  const name = String(account.name || "").toUpperCase();
  const kind = /^LFE/.test(name) ? "EVAL" : /^LFF/.test(name) ? "FUNDED" : /^LDE/.test(name) ? "DAILY_EVAL" : null;
  if (!kind) return null;
  const initial = Number(account.initialAmount);
  const rules = kind === "DAILY_EVAL" ? LUCID_DAILY[initial] : LUCID_FLEX[initial];
  if (!rules) return null;
  const byDay = new Map();
  for (const e of events) {
    const n = Number(e && e.amount);
    if (!e || !e.date || !Number.isFinite(n)) continue;
    const k = localDay(e.date);
    byDay.set(k, (byDay.get(k) || 0) + n);
  }
  let bal = initial, peak = initial;
  for (const k of [...byDay.keys()].sort()) {
    bal += byDay.get(k);
    if (bal > peak) peak = bal;
  }
  // En Daily no sabemos si el mínimo se congela; se deja seguir al mejor cierre.
  const floorRaw = kind === "DAILY_EVAL" ? peak - rules.mll : Math.min(peak - rules.mll, initial + 100);
  const floorBalance = Math.round(floorRaw * 100) / 100;
  const targetBalance = initial + (kind === "FUNDED" ? rules.payoutProfit : rules.target);
  return { kind, targetBalance, floorBalance, dailyLoss: rules.dll ?? null, consistencyPct: LUCID_CONSISTENCY[kind] ?? null };
}
