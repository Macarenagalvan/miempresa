import { uiLabel } from '../labels.js';
import { listStageAccounts, getActiveAccount } from "../../domain/account.js";
import { field } from "../forms/observation.js";
import { resultCharts, label } from "../journal-insights.js";
import { getAllPrep } from "../../domain/day-prep.js";
import { getAllMid } from "../../domain/day-mid.js";
import { getAllClose } from "../../domain/day-close.js";
import { fetchScores, accuracy, SLOT_LABEL } from "../../domain/parte.js";
import { measurable, loadVelas, excursion, summary as excursionSummary } from "../../domain/excursion.js";
import { el } from "../render.js";
import { listTrades } from "../../storage/repos/trades.js";
import { listSignals } from "../../storage/repos/signals.js";
import { compute, computeDesk, assetFilterOptions, filterTrades } from "../../domain/stats.js";
import { Context, Strategy, Direction, BlueVariant, Disposition, Resolution, strategyLabel } from "../../domain/enums.js";
import { ALL_SESSIONS, sessionLabel } from "../../config.js";
import { isTestRecord } from "../../domain/test-record.js";
import { go } from "../router.js";
import { isR } from "../units.js";
import { periodTable } from "../period-table.js";
import { oneR, tradeR } from "../../domain/r-units.js";

function qs(query) {
  const parts = [];
  for (const [k, v] of Object.entries(query)) {
    if (v) parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
  }
  return parts.length ? "?" + parts.join("&") : "";
}

function select(current, options) {
  const node = el("select", { className: "input slim" }, options.map(([v, l]) => el("option", { value: v, text: l })));
  node.value = current || "";
  return node;
}

function fmt(value, kind) {
  if (value == null) return "Sin dato";
  if (value === Number.POSITIVE_INFINITY) return "∞";
  if (kind === "pct") return (value * 100).toFixed(1) + "%";
  if (kind === "r") return Number(value).toFixed(2);
  if (Number.isInteger(value)) return String(value);
  return Number(value).toFixed(2);
}

function metric(label, value, kind, note) {
  return el("div", { className: "metric" }, [
    el("span", { className: "kicker", text: label }),
    el("strong", { className: "num" + (value == null ? " is-empty" : ""), text: fmt(value, kind) }),
    note ? el("span", { className: "meta", text: note }) : null,
  ]);
}

export async function renderNumeros(ctx) {
  const q = ctx.route.query || {};
  const accounts = await listStageAccounts(ctx.stage.id, {includeArchived:true});
  const active = await getActiveAccount();
  const defaultAccount = active || accounts[0];
  const selectedId = q.account === "all" ? "" : (q.account || (!q.universe ? defaultAccount?.id : "") || "");
  const universe = q.universe || ((accounts.find(a=>a.id===selectedId)||defaultAccount)?.context === "DEMO" ? "DEMO" : "REAL");
  const excludeTest = true;
  const filters = {
    universe,
    context: q.context || "",
    accountId: selectedId,
    stageId: ctx.stage.id,
    asset: q.asset || "",
    strategy: q.strategy || "",
    variant: q.variant || "",
    direction: q.direction || "",
    session: q.session || "",
    from: q.from || "",
    to: q.to || "",
  };
  const uni = select(universe, [["REAL", "Operado · propias y fondeo"], ["DEMO", "Demo"], ["BACKTEST", "Backtest"]]);
  const rawTrades = await listTrades();
  const allTrades = excludeTest ? rawTrades.filter((trade) => !isTestRecord(trade)) : rawTrades;
  const excludedCount = excludeTest ? rawTrades.length - allTrades.length : 0;
  const allSignals = universe === "DESK" ? await listSignals() : [];
  const asset = select(filters.asset, assetFilterOptions(universe === "DESK" ? allSignals : allTrades, filters.asset, "Todos los activos"));
  asset.setAttribute("name", "asset");
  const direction = select(filters.direction, [["", "Todas"], ...Object.values(Direction).map((d) => [d, label(d)])]);
  const from = el("input", { className: "input slim", type: "date", value: filters.from });
  const to = el("input", { className: "input slim", type: "date", value: filters.to });
  if (universe === "DESK") {
    const deskFilters = {
      stageId: ctx.stage.id,
      asset: filters.asset,
      direction: filters.direction,
      disposition: q.disposition || "",
      resolution: q.resolution || "",
      from: filters.from,
      to: filters.to,
    };
    const desk = computeDesk(allSignals, deskFilters);
    const disp = select(deskFilters.disposition, [["", "disposition"], ...Object.values(Disposition).map((d) => [d, uiLabel(d)])]);
    const reso = select(deskFilters.resolution, [["", "resolution"], ...Object.values(Resolution).map((d) => [d, uiLabel(d)])]);
    function applyDesk() {
      go("numeros" + qs({
        universe: uni.value, asset: asset.value, direction: direction.value,
        disposition: disp.value, resolution: reso.value, from: from.value, to: to.value,
      }));
    }
    [uni, asset, direction, disp, reso, from, to].forEach((n) => n.addEventListener("change", applyDesk));
    return [
      el("section", { className: "panel" }, [
        el("p", { className: "kicker", text: "Universo Desk · stage activa" }),
        el("h1", { text: "Estadísticas" }),
        el("p", { className: "meta", text: "Métricas teóricas del aviso. No es WR/PnL de Trades." }),
        el("div", { className: "chips filters" }, [uni, asset, direction, disp, reso, from, to]),
        el("div", { className: "metrics" }, [
          metric("Printed", desk.printed),
          metric("OPEN", desk.nOpen),
          metric("TP", desk.nTp),
          metric("SL", desk.nSl),
          metric("MISSED", desk.nMissed),
          metric("TAKEN", desk.nTaken),
          metric("IGNORED", desk.nIgnored),
          metric("SKIPPED_OPEN_POSITION", desk.nSkipped),
          metric("STALE", desk.nStale),
          metric("NONE", desk.nNone),
          metric("Resolution Rate", desk.resolutionRate, "pct", `resueltas ${desk.nResolved}/${desk.printed}`),
          metric("Hit Rate teórico Desk", desk.hitRate, "pct", `TP/(TP+SL) n=${desk.nTp + desk.nSl}`),
          metric("Take Rate Maca", desk.takeRate, "pct", `T/(T+I) n=${desk.nTaken + desk.nIgnored}`),
          metric("Skip rate", desk.skipRate, "pct", `SKIPPED / printed`),
        ]),
        el("p", { className: "hint", text: "Take Rate excluye NONE, STALE y SKIPPED. Hit Rate excluye MISSED y OPEN." }),
      ]),
    ];
  }
  const compatible = accounts.filter(a => universe === "DEMO" ? a.context === "DEMO" : universe === "REAL" ? a.context !== "DEMO" : false);
  if (filters.accountId && !compatible.some(a=>a.id===filters.accountId)) filters.accountId = "";
  const accountSel=select(filters.accountId || "all", [["all","Todas las cuentas"], ...compatible.map(a=>[a.id,a.name])]);
  accountSel.setAttribute("aria-label", "Cuenta de estadísticas");
  const currencies=[...new Set(compatible.filter(a=>!filters.accountId||a.id===filters.accountId).map(a=>a.currency))];
  const mixed=currencies.length>1 && universe!=="BACKTEST";
  const currency=universe==="BACKTEST"?"simulado":currencies[0]||"";
  const stats = compute(allTrades, filters);
  if(mixed)for(const k of ['netPnl','profitFactorUsd','expectancyUsd','maxDrawdown'])stats[k]=null;
  // Modo R: resultado, promedio y drawdown medidos con el 1R de cada cuenta.
  const accById = Object.fromEntries(accounts.map((a) => [a.id, a]));
  let rMode = null;
  if (isR() && universe !== "BACKTEST") {
    const closedM = filterTrades(allTrades, { ...filters, includeVoid: false })
      .filter((t) => t.lifecycle === "CLOSED" && t.isDraft !== true && ["WIN", "LOSS", "BE"].includes(t.result) && t.netPnl != null && Number.isFinite(Number(t.netPnl)))
      .sort((a, b) => String(a.closedAt || "").localeCompare(String(b.closedAt || "")));
    const missing = closedM.filter((t) => oneR(accById[t.accountId]) == null).length;
    const rs = closedM.map((t) => tradeR(t, accById[t.accountId])).filter((v) => v != null);
    let cur = 0, peak = 0, dd = 0;
    for (const v of rs) { cur += v; if (cur > peak) peak = cur; dd = Math.max(dd, peak - cur); }
    rMode = { n: rs.length, missing, net: rs.length ? cur : null, avg: rs.length ? cur / rs.length : null, dd: rs.length ? dd : null };
  }
  const periodClosed = universe === "BACKTEST" ? [] : filterTrades(allTrades, { ...filters, includeVoid: false })
    .filter((t) => t.lifecycle === "CLOSED" && t.isDraft !== true && t.accountId && t.netPnl != null);
  const ctxSel = select(filters.context, [["", "Todos los tipos"], [Context.LIVE, "Cuenta propia"], [Context.PROP_CHALLENGE, "Evaluación"], [Context.FUNDED, "Fondeada"], [Context.DEMO, "DEMO"], [Context.BACKTEST, "BACKTEST"]]);
  const strategy = select(filters.strategy, [["", "Todas"], ...Object.values(Strategy).map((s) => [s, label(strategyLabel(s))])]);
  strategy.setAttribute("name", "strategy");
  const variant = select(filters.variant, [["", "Todas"], ...Object.values(BlueVariant).map((v) => [v, v])]);
  const session = select(filters.session, [["", "sesión"], ...ALL_SESSIONS.map((s) => [s, sessionLabel(s)])]);
  function apply() {
    go("numeros" + qs({
      universe: uni.value, context: uni.value === universe ? ctxSel.value : "", account: uni.value === universe ? accountSel.value : "all",
      excludeTest: uni.value === "BACKTEST" && excludeTest ? "1" : "",
      asset: asset.value, strategy: strategy.value, variant: variant.value,
      direction: direction.value, session: session.value, from: from.value, to: to.value,
    }));
  }
  [uni, accountSel, ctxSel, asset, strategy, variant, direction, session, from, to].forEach((n) => n.addEventListener("change", apply));
  const partScores = await fetchScores().catch(() => null);
  const acc = partScores ? accuracy(partScores) : null;
  const parteBox = acc ? el("section", { className: "panel parte-acc" }, [
    el("h2", { text: "¿Acierta el parte del Nasdaq?" }),
    el("div", { className: "pa-grid" }, ["asia", "am", "pm"].map((k) => el("div", { className: "pa-cell" }, [
      el("span", { className: "meta", text: SLOT_LABEL[k] }),
      el("strong", { text: acc[k].n ? Math.round((acc[k].hits / acc[k].n) * 100) + "%" : "—" }),
      el("small", { text: acc[k].n ? `${acc[k].hits} de ${acc[k].n}` : "sin datos todavía" }),
    ]))),
    el("p", { className: "meta", text: "Cada parte se corrige solo con lo que hizo el NQ después: sube más de 0,25% = alcista, baja más de 0,25% = bajista, si no, neutro. Con 20 o más partes el número ya dice algo." }),
  ]) : null;
  // Ida y vuelta: cuánto fue en contra y a favor cada trade (velas de 1 min del NQ, automático).
  let idaBox = null;
  if (universe !== "BACKTEST") {
    const cand = measurable(filterTrades(allTrades, { ...filters, includeVoid: false }));
    const velas = cand.length ? await loadVelas(cand).catch(() => []) : [];
    const items = cand.map((t) => excursion(t, velas)).filter(Boolean);
    const s = excursionSummary(items);
    const p = (v) => (v == null ? "—" : v.toFixed(1) + " pts");
    idaBox = el("section", { className: "panel parte-acc" }, [
      el("h2", { text: "Ida y vuelta de tus trades" }),
      s.n ? el("div", { className: "pa-grid" }, [
        el("div", { className: "pa-cell" }, [el("span", { className: "meta", text: "Ganadoras: cuánto fueron en contra" }), el("strong", { text: p(s.winAgainstAvg) }), el("small", { text: `promedio · 9 de cada 10 no pasaron de ${p(s.winAgainst90)}` })]),
        el("div", { className: "pa-cell" }, [el("span", { className: "meta", text: "Ganadoras: cuánto te dio vs. cuánto te llevaste" }), el("strong", { text: `${p(s.winFavorAvg)} → ${p(s.winGotAvg)}` }), el("small", { text: s.captured == null ? "—" : `te quedás con el ${Math.round(s.captured * 100)}% de lo que fue a favor` })]),
        el("div", { className: "pa-cell" }, [el("span", { className: "meta", text: "Perdedoras: cuánto fueron a favor antes" }), el("strong", { text: p(s.lossFavorAvg) }), el("small", { text: `${s.nLosses} perdedoras medidas` })]),
      ]) : null,
      el("p", { className: "meta", text: s.n
        ? `Medido solo, con el precio del NQ minuto a minuto, en ${s.n} de ${cand.length} trades del Nasdaq. Con 30 o más ya dice algo.`
        : "Todavía sin datos: se calcula solo con los trades del Nasdaq desde el 10/12/2026 (aparece al día siguiente de cada trade). No tenés que cargar nada." }),
    ]);
  }
  return [
    el("section", { className: "panel" }, [
      el("p", { className: "kicker", text: universe === "BACKTEST" ? "Pruebas históricas" : "Tus operaciones ejecutadas" }),
      el("h1", { text: "Estadísticas" }),
      el("p", { className: "meta", text: "Solo cuentan operaciones cerradas. No cuentan borradores, anuladas, estudios ni datos de prueba." }),
      mixed && !rMode ? el("p", { className: "hint", text: "Elegí una cuenta para ver importes: hay monedas distintas y no se suman entre sí." }) : null,
      rMode && rMode.missing ? el("p", { className: "hint", text: `Hay ${rMode.missing} operaciones de cuentas sin 1R configurado: no entran en los números en R. Configuralo en Cuentas y fondeo.` }) : null,
      el("div", { className: "journal-stat-filters" }, [field("Resultados",uni),field("Cuenta",accountSel),field("Tipo de cuenta",ctxSel),field("Activo",asset),field("Dirección",direction),field("Sesión",session),field("Desde",from),field("Hasta",to)]),
      (() => { const d = el("details", { className: "legacy-filters" }, [el("summary", { text: "Sistema de colores (anterior)" }), el("div", { className: "journal-stat-filters" }, [field("Estrategia", strategy), field("Variante", variant)])]); d.open = Boolean(filters.strategy || filters.variant); return d; })(),
      el("button", {type:"button",className:"ghost",text:"Limpiar filtros",onclick:()=>go("numeros")}),
      el("div", { className: "metrics metrics-key" }, [
        rMode ? metric("Resultado en R", rMode.net, "r", `${rMode.n} operaciones con 1R de su cuenta` + (rMode.missing ? ` · ${rMode.missing} sin 1R` : "")) : metric("Resultado neto", stats.netPnl, "n", `${stats.nMoney} operaciones · ${currency}`),
        metric("Winrate", stats.winRate, "pct", `WIN / (WIN + LOSS): ${stats.nWins}/${stats.nDecided}; BE excluido`),
        metric("Expectativa en R", stats.expectancyR, "r", `${stats.nR} con riesgo conocido`),
        rMode ? metric("Drawdown máximo en R", rMode.dd, "r", "Caída máxima desde un pico, en R") : metric("Drawdown máximo", stats.maxDrawdown, "n", "Calculado al cierre de cada operación"),
      ]),
      el("div", { className: "metrics metrics-rest" }, [
        metric("Operaciones cerradas", stats.nClosed),
        metric("Ganadas (WIN)", stats.nWins),
        metric("Perdidas (LOSS)", stats.nLosses),
        metric("En equilibrio (BE)", stats.nBe),
        metric("Factor de beneficio", stats.profitFactorUsd, "n", `${stats.nMoney} operaciones · ${currency}`),
        rMode ? metric("Promedio por operación", rMode.avg, "r", "En R, con el 1R de cada cuenta") : metric("Promedio por operación", stats.expectancyUsd, "n", `${stats.nMoney} operaciones · ${currency}`),
        metric("Máx. ganadas seguidas", stats.maxConsecWins),
        metric("Máx. perdidas seguidas", stats.maxConsecLosses),
      ]),
      universe !== "BACKTEST" ? periodTable(periodClosed, accById) : null,
      (!mixed || (rMode && !rMode.missing)) ? resultCharts(allTrades, filters, currency, await getAllPrep(), await getAllMid(), await getAllClose(), partScores, accById) : null,
      parteBox,
      idaBox,
      el("p", { className: "hint", text: "R mide el resultado respecto del riesgo inicial. Si falta ese dato, se muestra —; no impide calcular el saldo ni el resultado neto." }),
    ]),
  ];
}
