import { uiLabel } from '../labels.js';
import { accountOverview, link, label, money } from "../journal-insights.js";
import { isR, fmtResult, fmtPct, bulkRPanel, effectiveAccount } from "../units.js";
import { toR, toPct, rGoals } from "../../domain/r-units.js";
import { listChallenges } from "../../storage/repos/challenges.js";

let challengeById = {};
let dayByAcc = {};
import { loadDayStatus } from "../../domain/plan-rules.js";
import { nextIdea } from "../../domain/next-idea.js";
import { el } from "../render.js";
import { deleteButton } from '../delete-button.js';
import { field } from "../forms/observation.js";
import { AccountContext, Currency } from "../../domain/enums.js";
import {
  createAccount,
  listStageAccounts,
  setActiveAccount,
  getActiveAccount,
  accountBalance,
} from "../../domain/account.js";
import { previewMt5Csv, syncMt5Csv } from "../../domain/trade.js";
import { MT5_SOURCE_TIMEZONES } from "../../config.js";
import { getMeta, putMeta } from "../../storage/repos/meta.js";
import { nowIso } from "../../domain/ids.js";
import { listMovements } from "../../storage/repos/movements.js";
import { listTrades } from "../../storage/repos/trades.js";
import { go } from "../router.js";
import { renderFondeo } from "./fondeo.js";
import { applyAccountLink } from "../account-link.js";
import { shortName } from "../account-name.js";

function contextLabel(ctx) {
  if (ctx === AccountContext.PROP_CHALLENGE) return "PROP";
  return ctx;
}

export async function renderCuentas(ctx) {
  if (ctx.route.rest === "nueva") return renderNueva(ctx);
  if (ctx.route.query?.agregar) { const raw = ctx.route.query.agregar; setTimeout(() => applyAccountLink(raw, ctx.stage.id), 50); }
  const rows = await listStageAccounts(ctx.stage.id, {includeArchived:true});
  const active = await getActiveAccount();
  const movements = await listMovements();
  const trades = await listTrades();
  challengeById = Object.fromEntries((await listChallenges().catch(() => [])).map((c) => [c.id, c]));
  const day = await loadDayStatus(ctx.stage.id).catch(() => null);
  dayByAcc = Object.fromEntries((day?.accounts || []).map((x) => [x.account.id, x]));
  const list = rows.length ? accountGroups(rows, active, movements, trades) : [el("div", { className: "empty-block" }, [
      el("p", { className: "empty", text: "Todavía no agregaste una cuenta." }),
      el("p", { className: "hint", text: "Usá el capital inicial, antes de las operaciones que vas a importar." }),
      el("button", { type: "button", className: "ghost", text: "Nueva cuenta", onclick: () => go("cuentas/nueva") }),
    ])];
  return [
    el("section", { className: "panel accounts-list" }, [
      el("div", { className: "screen-head" }, [
        el("h1", { text: "Cuentas" }),
        el("button", { type: "button", className: "ghost", text: "Nueva cuenta", onclick: () => go("cuentas/nueva") }),
      ]),
      el("div", { className: "acct-groups" }, list),
    ]),
    bulkRPanel(rows, movements, trades),
    await accountOverview(ctx),
    el("section", { className: "panel" }, [el("h2", {text:"Traer operaciones del broker"}), link("Importar operaciones", "importar")]),
    ...(await renderFondeo({ ...ctx, route: { ...ctx.route, rest: "" } })),
  ];
}

function renderNueva(ctx) {
  const name = el("input", { className: "input", value: "" });
  const context = el("select", { className: "input" }, [
    el("option", { value: "DEMO", text: "Demo · práctica" }),
    el("option", { value: "LIVE", text: "Propia · dinero real" }),
    el("option", { value: "PROP", text: "Challenge · evaluación de fondeo" }),
    el("option", { value: "FUNDED", text: "Fondeada · evaluación aprobada" }),
  ]);
  const currency = el("select", { className: "input" }, Object.values(Currency).map((c) => el("option", { value: c, text: c })));
  currency.value = Currency.EUR;
  const initial = el("input", { className: "input", value: "" });
  const err = el("p", { className: "err", text: "" });
  const save = el("button", { type: "button", text: "Crear cuenta" });
  save.addEventListener("click", async () => {
    err.textContent = "";
    try {
      const account = await createAccount({
        name: name.value,
        context: context.value,
        currency: currency.value,
        initialAmount: initial.value,
      }, ctx.stage.id);
      await setActiveAccount(account.id);
      go("importar?account=" + account.id);
    } catch (e) { err.textContent = e.message; }
  });
  return [
    el("section", { className: "panel form" }, [
      el("h1", { text: "Nueva cuenta" }),
      field("nombre", name),
      field("tipo", context),
      field("Moneda", currency),
      field("capital inicial", initial),
      el("p", { className: "hint", text: "Ingresá el capital de partida, no el saldo después de operar. Los resultados se sumarán al registrar o importar operaciones." }),
      err,
      el("div", { className: "row-actions" }, [
        save,
        el("button", { type: "button", className: "ghost", text: "Volver", onclick: () => go("cuentas") }),
      ]),
    ]),
  ];
}

const GROUPS = [
  { key: "FUNDED", title: "Fondeadas", tone: "funded" },
  { key: "PROP_CHALLENGE", title: "Challenges", tone: "challenge" },
  { key: "LIVE", title: "Capital propio", tone: "live" },
  { key: "DEMO", title: "Demo", tone: "demo" },
];

function accountCard(a, active, movements, trades) {
  const bal = Number(accountBalance(a, movements, trades));
  const showDelta = a.context === "FUNDED" || a.context === "PROP_CHALLENGE";
  const delta = Math.round((bal - Number(a.initialAmount)) * 100) / 100;
  const short = shortName(a.name);
  const isOn = active && active.id === a.id;
  const open = el("button", { type: "button", className: "acct-card-main", title: "Ver la cuenta" }, [
    el("span", { className: "acct-card-name", text: short }),
    short !== a.name ? el("span", { className: "acct-card-id", text: a.name }) : null,
    isR()
      ? el("span", { className: "acct-card-bal num", text: toR(delta, a) == null ? "Sin 1R" : fmtResult(delta, a, { noPct: true }) })
      : el("span", { className: "acct-card-bal num", text: money(bal, a.currency) }),
    isR()
      ? el("span", { className: "acct-card-delta " + (delta > 0 ? "up" : delta < 0 ? "down" : ""), text: toR(delta, a) == null ? "Configurá el 1R más abajo" : fmtPct(toPct(delta, a)) + " desde el inicio" })
      : showDelta ? el("span", { className: "acct-card-delta " + (delta > 0 ? "up" : delta < 0 ? "down" : ""), text: (delta > 0 ? "+" : "") + money(delta, a.currency) + " desde el inicio" }) : null,
  ]);
  const goals = a.status === "ARCHIVED" ? null : goalsLine(effectiveAccount(a, movements, trades), bal);
  if (goals) open.append(goals);
  open.addEventListener("click", () => go("cuenta/" + a.id));
  const mov = el("button", { type: "button", className: "acct-card-act", text: "Depósito / retiro", title: "Cargar un depósito, retiro, comisión o ajuste" });
  mov.addEventListener("click", () => go("cuenta/" + a.id + "?mov=1"));
  const del = deleteButton("account", a, "cuentas");
  del.classList.add("acct-card-del"); del.textContent = "Borrar";
  return el("div", { className: "acct-card" + (isOn ? " is-active" : "") }, [
    isOn ? el("span", { className: "acct-card-badge", text: "Activa" }) : null,
    open,
    el("div", { className: "acct-card-actions" }, a.status === "ARCHIVED" ? [del] : [mov, del]),
  ]);
}

// Meta y colchón en R, dentro de la tarjeta.
function goalsLine(a, bal) {
  const g = rGoals({ account: a, balance: bal, challenge: a.challengeId ? challengeById[a.challengeId] : null });
  if (g.oneR == null) return null;
  const r1 = (n) => Number(n).toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "R";
  const word = a.context === "FUNDED" ? "el retiro" : a.context === "PROP_CHALLENGE" ? "pasar" : "la meta";
  const parts = [];
  if (g.goal) {
    parts.push(el("span", { className: "acct-goal" + (g.goal.reached ? " is-done" : "") }, [
      el("strong", { text: g.goal.reached ? "Meta alcanzada" : "Faltan " + r1(g.goal.leftR) }),
      el("small", { text: g.goal.reached ? "" : " para " + word + (g.goal.byConsistency ? " (por consistencia)" : "") }),
    ]));
    const c = g.consistency;
    if (c) {
      const pct = (n) => Math.round(n).toLocaleString("es-AR") + "%";
      parts.push(el("span", { className: "acct-cons" + (c.ok ? " is-ok" : " is-warn"), title: "Regla de consistencia: tu mejor día no puede pasar el " + pct(c.limitPct) + " de la ganancia total." }, [
        el("small", { text: "Consistencia " }),
        el("strong", { text: c.ok ? "✓ " + pct(c.ratioPct) : c.ratioPct == null ? "—" : pct(c.ratioPct) }),
        el("small", { text: " · máx. " + pct(c.limitPct) + (g.goal.targetReached && !c.ok ? " · ya llegaste al saldo meta" : "") }),
      ]));
    }
    if (g.goal.progress != null) parts.push(el("span", { className: "acct-goal-bar" }, [el("i", { style: "width:" + Math.round(g.goal.progress * 100) + "%" })]));
  }
  if (g.floor) parts.push(el("span", { className: "acct-floor" + (g.floor.danger ? " is-danger" : "") }, [el("small", { text: "Colchón " }), el("strong", { text: r1(g.floor.roomR) }), g.daily ? el("small", { text: " · máx. por día " + r1(g.daily.r) }) : null]));
  const st = dayByAcc[a.id];
  const tip = nextIdea({ goals: g, checks: st?.checks || [], week: st?.week ?? null });
  if (tip) parts.push(el("span", { className: "acct-next is-" + tip.tone, title: tip.why }, [
    el("small", { text: "Próxima idea: " }), el("strong", { text: tip.icon + " " + tip.text }), tip.why ? el("small", { text: " · " + tip.why }) : null,
  ]));
  if (!parts.length) {
    if (a.context !== "FUNDED" && a.context !== "PROP_CHALLENGE") return null;
    parts.push(el("small", { className: "acct-goal-empty", text: "Sin saldo meta cargado" }));
  }
  return el("span", { className: "acct-goals" }, parts);
}

function accountGroups(rows, active, movements, trades) {
  const live = rows.filter((a) => a.status !== "ARCHIVED");
  const archived = rows.filter((a) => a.status === "ARCHIVED");
  const out = [];
  for (const g of GROUPS) {
    const items = live.filter((a) => a.context === g.key).sort((x, y) => x.name.localeCompare(y.name));
    if (!items.length) continue;
    out.push(el("div", { className: "acct-group tone-" + g.tone }, [
      el("h2", { className: "acct-group-title" }, [el("span", { text: g.title }), el("small", { text: String(items.length) })]),
      el("div", { className: "acct-grid" }, items.map((a) => accountCard(a, active, movements, trades))),
    ]));
  }
  const others = live.filter((a) => !GROUPS.some((g) => g.key === a.context));
  if (others.length) out.push(el("div", { className: "acct-group tone-demo" }, [el("h2", { className: "acct-group-title" }, [el("span", { text: "Otras" })]), el("div", { className: "acct-grid" }, others.map((a) => accountCard(a, active, movements, trades)))]));
  if (archived.length) out.push(el("details", { className: "acct-archived" }, [
    el("summary", { text: `Archivadas (${archived.length})` }),
    el("div", { className: "acct-grid" }, archived.map((a) => accountCard(a, active, movements, trades))),
  ]));
  return out;
}
