// Botón «Ver en R / Ver en dinero» y paneles de R (metas, colchón y calculadora).
import { el } from "./render.js";
import { oneR, toR, toPct, rGoals, positionSize, lucidFlexSuggestion, bestDayProfit } from "../domain/r-units.js";
import { isMovementLive, isTradePnlForBalance } from "../domain/integrity.js";
import { listMovements } from "../storage/repos/movements.js";
import { listTrades } from "../storage/repos/trades.js";
import { getAccount, putAccount } from "../storage/repos/accounts.js";
import { getChallenge } from "../storage/repos/challenges.js";
import { nowIso } from "../domain/ids.js";

const KEY = "rgm.displayUnit";
const CALC_KEY = "rgm.rCalc";

export function getUnit() {
  try { return localStorage.getItem(KEY) === "R" ? "R" : "MONEY"; } catch { return "MONEY"; }
}

export function isR() { return getUnit() === "R"; }

export function setUnit(unit) {
  try { localStorage.setItem(KEY, unit === "R" ? "R" : "MONEY"); } catch {}
  document.body.dataset.unit = getUnit();
  syncToggle();
  // Volver a dibujar la pantalla actual.
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

const nf = (n, d = 2) => Number(n).toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (n, d = 2) => (n > 0.0049 ? "+" : n < -0.0049 ? "−" : "") + nf(Math.abs(n), d);

export function fmtMoney(n, currency = "", sign = false) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return (sign ? signed(Number(n)) : nf(Number(n))) + (currency ? " " + currency : "");
}

export function fmtR(r, sign = true) {
  if (r == null || !Number.isFinite(Number(r))) return "—";
  return (sign ? signed(Number(r)) : nf(Number(r))) + "R";
}

export function fmtPct(p, sign = true) {
  if (p == null || !Number.isFinite(Number(p))) return "—";
  return (sign ? signed(Number(p)) : nf(Number(p))) + "%";
}

/**
 * Muestra un resultado (ganancia/pérdida) según el modo elegido.
 * En modo R: «+2,00R · +0,80%». Si la cuenta no tiene 1R, muestra el % y avisa.
 */
export function fmtResult(amount, account, opts = {}) {
  const sign = opts.sign !== false;
  if (!isR()) return fmtMoney(amount, account?.currency || opts.currency || "", sign);
  const r = toR(amount, account);
  const p = toPct(amount, account);
  if (r == null) return p == null ? "Sin 1R" : fmtPct(p) + " · sin 1R";
  return opts.noPct || p == null ? fmtR(r) : fmtR(r) + " · " + fmtPct(p);
}

/** Saldo: en modo R se muestra como resultado desde el inicio. */
export function fmtBalance(balance, account) {
  if (!isR()) return fmtMoney(balance, account?.currency || "");
  const initial = Number(account?.initialAmount);
  if (!Number.isFinite(initial) || balance == null) return "—";
  return fmtResult(Number(balance) - initial, account);
}

/** Operaciones cerradas y movimientos de una cuenta, como eventos con fecha. */
export function accountEvents(account, movements, trades) {
  return [
    ...(trades || []).filter((t) => isTradePnlForBalance(t, account.id)).map((t) => ({ date: t.closedAt || t.openedAt, amount: Number(t.netPnl) })),
    ...(movements || []).filter((m) => m.accountId === account.id && isMovementLive(m)).map((m) => ({ date: m.date + "T12:00:00", amount: Number(m.amount) })),
  ];
}

/**
 * Cuenta con saldo meta y saldo mínimo efectivos: lo que cargó Maca o, si está vacío
 * y es una LucidFlex, lo que sale de las reglas de Lucid (el mínimo se actualiza solo).
 */
export function effectiveAccount(account, movements, trades) {
  const sug = lucidFlexSuggestion(account, accountEvents(account, movements, trades));
  if (!sug) return account;
  const out = { ...account };
  if (out.targetBalance == null || out.targetBalance === "") { out.targetBalance = sug.targetBalance; out.targetAuto = true; }
  if (out.floorBalance == null || out.floorBalance === "") { out.floorBalance = sug.floorBalance; out.floorAuto = true; }
  if (sug.dailyLoss != null && (out.dailyLossAmount == null || out.dailyLossAmount === "")) out.dailyLossAmount = sug.dailyLoss;
  if (sug.consistencyPct != null && (out.consistencyPct == null || out.consistencyPct === "")) {
    out.consistencyPct = sug.consistencyPct;
    // Mejor día: solo operaciones (los ajustes de saldo no son un día de trading).
    out.bestDayProfit = bestDayProfit((trades || []).filter((t) => isTradePnlForBalance(t, account.id)).map((t) => ({ date: t.closedAt || t.openedAt, amount: Number(t.netPnl) })));
  }
  return out;
}

let toggleBtns = null;
function syncToggle() {
  if (!toggleBtns) return;
  const unit = getUnit();
  toggleBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === unit)));
}

/** Monta el interruptor en el encabezado (una sola vez). */
export function mountUnitToggle() {
  const host = document.querySelector("header.top");
  if (!host || document.getElementById("unit-toggle")) return;
  const mk = (unit, text, title) => {
    const b = el("button", { type: "button", className: "unit-btn", text, title });
    b.dataset.unit = unit;
    b.addEventListener("click", () => { if (getUnit() !== unit) setUnit(unit); });
    return b;
  };
  toggleBtns = [mk("R", "R / %", "Ver resultados en R y en % de la cuenta (sin dinero)"), mk("MONEY", "Dinero", "Ver resultados en dinero")];
  const box = el("div", { className: "unit-toggle", id: "unit-toggle", role: "group", "aria-label": "Ver resultados en" }, [
    el("span", { className: "unit-label", text: "Ver en" }), ...toggleBtns,
  ]);
  const quick = host.querySelector(".top-quick");
  if (quick) host.insertBefore(box, quick); else host.append(box);
  document.body.dataset.unit = getUnit();
  syncToggle();
}

function numInput(value, placeholder) {
  return el("input", { className: "input slim", inputmode: "decimal", value: value == null ? "" : String(value), placeholder });
}
function parseNum(raw) {
  const s = String(raw ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error("Número inválido: " + raw);
  return n;
}

const GOAL_TEXT = {
  PROP_CHALLENGE: "pasar el challenge",
  FUNDED: "pedir el retiro",
  LIVE: "tu meta",
  DEMO: "tu meta",
};

/** Panel «¿Cuántos R me faltan?» + configuración del 1R de la cuenta. */
export async function rGoalsPanel(rawAccount, balance, onSaved) {
  const account = effectiveAccount(rawAccount, await listMovements(), await listTrades());
  const challenge = account.challengeId ? await getChallenge(account.challengeId).catch(() => null) : null;
  const g = rGoals({ account, balance, challenge });
  const cur = account.currency || "";
  const goalWord = GOAL_TEXT[account.context] || "tu meta";
  const lines = [];

  if (g.oneR == null) {
    lines.push(el("p", { className: "rg-empty", text: "Primero decime cuánto vale tu 1R en esta cuenta (lo que arriesgás por operación). Con eso convierto todo a R." }));
  } else {
    lines.push(el("div", { className: "rg-row" }, [
      el("span", { className: "kicker", text: "Tu 1R" }),
      el("strong", { className: "num", text: fmtMoney(g.oneR, cur) }),
      el("small", { className: "meta", text: g.oneRPct == null ? "" : "= " + fmtPct(g.oneRPct, false) + " de la cuenta" }),
    ]));
    lines.push(el("div", { className: "rg-row" }, [
      el("span", { className: "kicker", text: "Llevás" }),
      el("strong", { className: "num " + (g.profitR > 0 ? "is-up" : g.profitR < 0 ? "is-down" : ""), text: fmtR(g.profitR) }),
      el("small", { className: "meta", text: fmtPct(toPct(g.profit, account)) + " desde el inicio" }),
    ]));
    if (g.goal) {
      const bar = g.goal.progress == null ? null : el("progress", { className: "rg-progress", max: "100", value: String(Math.round(g.goal.progress * 100)) });
      lines.push(el("div", { className: "rg-row rg-goal" }, [
        el("span", { className: "kicker", text: "Para " + goalWord }),
        el("strong", { className: "num", text: g.goal.reached ? "¡Llegaste!" : "Te faltan " + fmtR(g.goal.leftR, false) }),
        el("small", { className: "meta", text: g.goal.reached
          ? "Ya estás en la meta (" + fmtMoney(g.goal.targetBalance, cur) + ")" + (g.consistency ? " y cumplís la consistencia." : ".")
          : (g.goal.byConsistency ? (g.goal.targetReached ? "Ya llegaste al saldo meta, pero te falta la consistencia · " : "Por la consistencia · ") : "") + "≈ " + g.goal.winsNeeded + (g.goal.winsNeeded === 1 ? " operación" : " operaciones") + " ganadora" + (g.goal.winsNeeded === 1 ? "" : "s") + " de 2R" + (g.goal.source === "challenge" ? " · meta tomada del challenge" : "") }),
        bar,
      ]));
    }
    if (g.consistency) {
      const c = g.consistency;
      const pct = (n) => Math.round(n).toLocaleString("es-AR") + "%";
      lines.push(el("div", { className: "rg-row" + (c.ok ? "" : " is-warn") }, [
        el("span", { className: "kicker", text: "Consistencia (máx. " + pct(c.limitPct) + ")" }),
        el("strong", { className: "num", text: c.ratioPct == null ? "—" : (c.ok ? "✓ " : "") + pct(c.ratioPct) }),
        el("small", { className: "meta", text: c.ok
          ? "Tu mejor día es el " + pct(c.ratioPct) + " de lo que ganaste. Ojo: un día nuevo más grande puede romperla."
          : (c.ratioPct == null ? "" : "Tu mejor día es el " + pct(c.ratioPct) + " de lo que ganaste. ") + "Ese día (" + fmtMoney(c.bestDay, cur) + ") no puede pasar el " + pct(c.limitPct) + " de lo que ganás. Necesitás " + fmtMoney(c.neededProfit, cur) + " de ganancia total: te faltan " + fmtR(c.leftR, false) + " (" + fmtMoney(c.leftAmount, cur) + "), sin que ningún día supere a ese." }),
      ]));
    }
    if (g.floor) {
      lines.push(el("div", { className: "rg-row" + (g.floor.danger ? " is-danger" : "") }, [
        el("span", { className: "kicker", text: "Colchón antes de perder la cuenta" }),
        el("strong", { className: "num", text: fmtR(g.floor.roomR, false) }),
        el("small", { className: "meta", text: (g.floor.lossesLeft === 0 ? "No te queda ni una pérdida completa de 1R." : "Aguantás " + g.floor.lossesLeft + " pérdida" + (g.floor.lossesLeft === 1 ? "" : "s") + " de 1R seguidas.") + (g.floor.danger ? " Cuidado: bajá el riesgo." : "") + (g.floor.source === "challenge" ? " · Tomado del challenge (límite fijo aprox.)." : "") + (account.floorAuto ? " · Calculado con las reglas de Lucid (aprox.)." : "") }),
      ]));
    }
    if (g.daily) {
      lines.push(el("div", { className: "rg-row" }, [
        el("span", { className: "kicker", text: "Pérdida máxima del día" }),
        el("strong", { className: "num", text: fmtR(g.daily.r, false) }),
        el("small", { className: "meta", text: "Regla de la firma: si perdés esto en un día, se corta el día" }),
      ]));
    }
    if (!g.goal && !g.floor) {
      lines.push(el("p", { className: "hint", text: "Cargá abajo el saldo meta y el saldo mínimo para ver cuántos R te faltan y cuánto colchón tenés." }));
    }
  }

  // Configuración (abierta si falta el 1R).
  const riskIn = numInput(account.riskPerTrade, "ej. 100");
  const targetIn = numInput(rawAccount.targetBalance, account.targetAuto ? "automático: " + account.targetBalance : "ej. " + (Number(account.initialAmount) + 1250));
  const floorIn = numInput(rawAccount.floorBalance, account.floorAuto ? "automático: " + account.floorBalance : "ej. " + (Number(account.initialAmount) - 1000));
  const hasWeek = account.context === "PROP_CHALLENGE" || account.context === "FUNDED";
  const weekStopIn = numInput(rawAccount.weeklyStop, "el de Mi plan");
  const weekCapIn = numInput(rawAccount.weeklyCap, "el de Mi plan");
  const err = el("p", { className: "err", text: "" });
  const save = el("button", { type: "button", text: "Guardar" });
  save.addEventListener("click", async () => {
    err.textContent = "";
    try {
      const risk = parseNum(riskIn.value);
      if (risk != null && risk <= 0) throw new Error("El 1R tiene que ser mayor a 0.");
      const weekLimit = (input) => { const n = parseNum(input.value); if (n === 0) throw new Error("El límite semanal tiene que ser distinto de 0. Vacío = usa el de Mi plan."); return n == null ? null : Math.abs(n); };
      const week = hasWeek ? { weeklyStop: weekLimit(weekStopIn), weeklyCap: weekLimit(weekCapIn) } : {};
      const current = await getAccount(account.id);
      await putAccount({ ...current, riskPerTrade: risk, targetBalance: parseNum(targetIn.value), floorBalance: parseNum(floorIn.value), ...week, updatedAt: nowIso() });
      if (onSaved) onSaved(); else window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (e) { err.textContent = e.message; }
  });
  const lab = (text, input, hint) => el("label", { className: "rg-field" }, [el("span", { text }), input, hint ? el("small", { className: "meta", text: hint }) : null]);
  const settings = el("details", { className: "rg-settings" }, [
    el("summary", { text: g.oneR == null ? "Configurar mi 1R" : hasWeek ? "Cambiar 1R, meta, saldo mínimo o límite semanal" : "Cambiar 1R, meta o saldo mínimo" }),
    el("div", { className: "rg-form" }, [
      lab("Mi 1R (" + cur + ")", riskIn, "Lo que arriesgás por operación en esta cuenta."),
      lab("Saldo meta (" + cur + ")", targetIn, account.context === "FUNDED" ? "El saldo en el que podés pedir el retiro." : "El saldo con el que pasás el challenge."),
      lab("Saldo mínimo (" + cur + ")", floorIn, "Si el saldo llega acá, perdés la cuenta. Si tu firma lo mueve (trailing), actualizalo."),
      ...(hasWeek ? [
        lab("Stop semanal (" + cur + ")", weekStopIn, "Solo para esta cuenta. Vacío = usa el de Mi plan."),
        lab("Techo semanal (" + cur + ")", weekCapIn, "Solo para esta cuenta. Vacío = usa el de Mi plan."),
      ] : []),
    ]),
    err,
    save,
  ]);
  settings.open = g.oneR == null;

  return el("section", { className: "panel r-goals" }, [
    el("h2", { text: "¿Cuántos R me faltan?" }),
    el("div", { className: "rg-grid" }, lines),
    settings,
  ]);
}

// Instrumentos de la calculadora: valor de 1 punto para 1 contrato/lote.
const INSTRUMENTS = [
  { id: "MNQ", label: "MNQ (micro Nasdaq)", pointValue: 2, step: 1, unit: "contrato", editable: false },
  { id: "NQ", label: "NQ (Nasdaq grande)", pointValue: 20, step: 1, unit: "contrato", editable: false },
  { id: "NAS100", label: "NAS100 CFD (Vantage)", pointValue: 1, step: 0.01, unit: "lote", editable: true },
];

function loadCalc() {
  try { return JSON.parse(localStorage.getItem(CALC_KEY) || "{}") || {}; } catch { return {}; }
}
function saveCalc(v) {
  try { localStorage.setItem(CALC_KEY, JSON.stringify(v)); } catch {}
}

/** Calculadora: con tu 1R y la distancia del stop, cuántos contratos/lotes. */
export function sizeCalculator(account) {
  const saved = loadCalc();
  const instSel = el("select", { className: "input slim" }, INSTRUMENTS.map((i) => el("option", { value: i.id, text: i.label })));
  instSel.value = saved.inst || "MNQ";
  const riskIn = numInput(oneR(account) ?? (saved.risk || ""), "ej. 100");
  const stopIn = numInput(saved.stop ?? "", "ej. 25");
  const pvIn = numInput(saved.nasPv ?? 1, "1");
  const pvWrap = el("label", { className: "rg-field" }, [el("span", { text: "Valor de 1 punto con 1 lote" }), pvIn, el("small", { className: "meta", text: "Verificalo una vez en MT5: clic derecho en NAS100 → Especificación." })]);
  const out = el("div", { className: "calc-out" });
  const table = el("div", { className: "calc-table" });

  function inst() { return INSTRUMENTS.find((i) => i.id === instSel.value) || INSTRUMENTS[0]; }
  function pv() { const i = inst(); if (!i.editable) return i.pointValue; try { return parseNum(pvIn.value) ?? i.pointValue; } catch { return i.pointValue; } }

  function render() {
    const i = inst();
    pvWrap.hidden = !i.editable;
    let risk = null, stop = null;
    try { risk = parseNum(riskIn.value); stop = parseNum(stopIn.value); } catch {}
    saveCalc({ inst: i.id, risk: riskIn.value, stop: stopIn.value, nasPv: pvIn.value });
    out.replaceChildren();
    table.replaceChildren();
    const res = positionSize({ riskAmount: risk, stopPoints: stop, pointValue: pv(), step: i.step });
    if (!res) {
      out.append(el("p", { className: "hint", text: "Poné tu 1R y cuántos puntos hay hasta el stop." }));
    } else {
      const unitTxt = (n) => nf(n, i.step < 1 ? 2 : 0) + " " + i.unit + (n === 1 ? "" : "s");
      if (res.tooBig) {
        out.append(el("p", { className: "calc-main is-danger" }, [
          el("strong", { text: "El stop es muy grande para tu 1R." }),
          el("span", { text: ` Con ${unitTxt(res.usedSize)} arriesgarías ${fmtMoney(res.realRisk)} = ${fmtR(res.realR, false)}. Con tu 1R, el stop máximo es ${nf(res.maxStopForMin, 1)} puntos.` }),
        ]));
        if (i.id === "MNQ") out.append(el("p", { className: "hint", text: "Tu regla: esperá la vuelta al FVG para un stop más corto o tomalo en Vantage (NAS100)." }));
      } else {
        out.append(el("p", { className: "calc-main" }, [
          el("span", { text: "Operá " }),
          el("strong", { text: unitTxt(res.size) }),
          el("span", { text: ` → si toca el stop perdés ${fmtMoney(res.realRisk)} (${fmtR(res.realR, false)}).` }),
        ]));
      }
    }
    // Tabla rápida: distintos stops con este 1R.
    if (risk != null && risk > 0) {
      const stops = i.id === "NAS100" ? [10, 20, 30, 40, 50, 75, 100] : [10, 15, 20, 25, 30, 40, 50];
      table.append(el("p", { className: "kicker", text: "Tabla rápida con 1R = " + fmtMoney(risk) }));
      table.append(el("div", { className: "calc-grid" }, [
        el("span", { className: "meta", text: "Stop (pts)" }), el("span", { className: "meta", text: i.unit === "lote" ? "Lotes" : "Contratos" }),
        ...stops.flatMap((s) => {
          const r = positionSize({ riskAmount: risk, stopPoints: s, pointValue: pv(), step: i.step });
          return [el("span", { className: "num", text: String(s) }), el("span", { className: "num" + (r && r.tooBig ? " is-down" : ""), text: !r ? "—" : r.tooBig ? "no entra" : nf(r.size, i.step < 1 ? 2 : 0) })];
        }),
      ]));
    }
  }
  [instSel, riskIn, stopIn, pvIn].forEach((n) => n.addEventListener("input", render));
  instSel.addEventListener("change", render);
  render();

  const lab = (text, input) => el("label", { className: "rg-field" }, [el("span", { text }), input]);
  return el("section", { className: "panel r-calc" }, [
    el("h2", { text: "Calculadora: ¿cuánto opero para arriesgar 1R?" }),
    el("div", { className: "rg-form" }, [lab("Instrumento", instSel), lab("Mi 1R (dinero)", riskIn), lab("Stop (puntos)", stopIn), pvWrap]),
    out,
    table,
  ]);
}

// Riesgo sugerido según el trading plan de Maca (solo se propone si la cuenta no tiene 1R).
const SUGGESTED_R = { FUNDED: 75, PROP_CHALLENGE: 100, LIVE: 10 };

/** Pantalla para cargar el 1R (y metas) de todas las cuentas de una vez. */
export function bulkRPanel(accounts, movements = [], trades = []) {
  const live = (accounts || []).slice();
  if (!live.length) return null;
  const ORDER = { FUNDED: 0, PROP_CHALLENGE: 1, LIVE: 2, DEMO: 3 };
  const TYPE = { FUNDED: "Fondeada", PROP_CHALLENGE: "Challenge", LIVE: "Propia", DEMO: "Demo" };
  const arch = (a) => (a.status === "ARCHIVED" ? 1 : 0);
  const sorted = live.slice().sort((a, b) => arch(a) - arch(b) || (ORDER[a.context] ?? 9) - (ORDER[b.context] ?? 9) || String(a.name).localeCompare(String(b.name)));
  const missing = sorted.filter((a) => oneR(a) == null).length;
  const rows = sorted.map((a) => {
    const suggested = oneR(a) == null && SUGGESTED_R[a.context] != null;
    const risk = numInput(oneR(a) ?? (suggested ? SUGGESTED_R[a.context] : ""), "1R");
    const eff = effectiveAccount(a, movements, trades);
    const target = numInput(a.targetBalance, eff.targetAuto ? "auto " + nf(eff.targetBalance, 0) : "opcional");
    const floor = numInput(a.floorBalance, eff.floorAuto ? "auto " + nf(eff.floorBalance, 0) : "opcional");
    if (suggested) risk.classList.add("is-suggested");
    return { a, risk, target, floor, suggested };
  });
  const err = el("p", { className: "err", text: "" });
  const ok = el("p", { className: "meta", text: "" });
  const save = el("button", { type: "button", text: "Guardar todo" });
  save.addEventListener("click", async () => {
    err.textContent = ""; ok.textContent = "";
    try {
      const plan = rows.map((r) => {
        const risk = parseNum(r.risk.value);
        if (risk != null && risk <= 0) throw new Error(r.a.name + ": el 1R tiene que ser mayor a 0.");
        return { id: r.a.id, risk, target: parseNum(r.target.value), floor: parseNum(r.floor.value) };
      });
      save.disabled = true;
      for (const p of plan) {
        const current = await getAccount(p.id);
        if (!current) continue;
        const same = (current.riskPerTrade ?? null) === p.risk && (current.targetBalance ?? null) === p.target && (current.floorBalance ?? null) === p.floor;
        if (same) continue;
        await putAccount({ ...current, riskPerTrade: p.risk, targetBalance: p.target, floorBalance: p.floor, updatedAt: nowIso() });
      }
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (e) { err.textContent = e.message; save.disabled = false; }
  });
  const head = ["Cuenta", "Tipo", "Mi 1R", "Saldo meta", "Saldo mínimo"].map((t) => el("span", { className: "meta", text: t }));
  const body = rows.flatMap((r) => [
    el("strong", { text: r.a.name + (r.a.status === "ARCHIVED" ? " (archivada)" : "") }),
    el("span", { text: TYPE[r.a.context] || r.a.context }),
    r.risk, r.target, r.floor,
  ]);
  const panel = el("details", { className: "panel bulk-r", id: "bulk-r" }, [
    el("summary", {}, [el("h2", { text: missing ? `Mi 1R en todas las cuentas · faltan ${missing}` : "Mi 1R en todas las cuentas" })]),
    el("p", { className: "hint", text: missing
      ? "Los números en dorado son sugeridos según tu plan (fondeada 75, challenge 100, propia 10). Revisalos y tocá Guardar todo."
      : "Cambiá el riesgo de cualquier cuenta y tocá Guardar todo." }),
    el("p", { className: "hint", text: "Saldo meta y saldo mínimo: en las cuentas Lucid Flex, si los dejás vacíos («auto»), el Journal los calcula solo con las reglas de Lucid y el mínimo se va actualizando con tus operaciones. Si Lucid te muestra otro número, escribilo y manda el tuyo." }),
    el("div", { className: "bulk-grid" }, [...head, ...body]),
    err, ok, save,
  ]);
  panel.open = missing > 0;
  return panel;
}
