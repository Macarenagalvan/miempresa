// Panel "Reglas de hoy" (en Hoy) y aviso corto (al registrar un trade).
import { el } from "./render.js";
import { go } from "./router.js";
import { shortName } from "./account-name.js";
import { loadDayStatus } from "../domain/plan-rules.js";

const money = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + "$" + Math.abs(v).toFixed(2).replace(/\.00$/, "");

const pct = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toLocaleString("es-AR", { maximumFractionDigits: 2 }) + "%";
const rr = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toLocaleString("es-AR", { maximumFractionDigits: 1 }) + "R";

// Semana de la cuenta en % y en R, con una barrita entre el stop y el techo semanal (sin dólares).
function weekLine(a) {
  if (a.weekPct == null && a.weekR == null) return null;
  const parts = [];
  if (a.weekPct != null) parts.push(pct(a.weekPct));
  parts.push(a.weekR != null ? rr(a.weekR) : "R sin dato");
  const tone = a.weekPct > 0 ? "is-win" : a.weekPct < 0 ? "is-loss" : "";
  const kids = [el("span", { className: "rt-week-text" }, [el("span", { text: "Semana: " }), el("strong", { className: tone, text: parts.join(" · ") })])];
  if (a.weekNoR > 0) kids.push(el("small", { className: "rt-week-note", text: a.weekNoR === 1 ? "1 trade sin stop cargado: no cuenta en la R" : `${a.weekNoR} trades sin stop cargado: no cuentan en la R` }));
  const lo = a.weekStopPct, hi = a.weekCapPct;
  if (a.weekPct != null && (lo != null || hi != null)) {
    const min = lo != null ? -lo : Math.min(a.weekPct, 0), max = hi != null ? hi : Math.max(a.weekPct, 0);
    const span = max - min || 1;
    const at = (v) => Math.max(0, Math.min(100, ((v - min) / span) * 100));
    kids.push(el("div", { className: "rt-bar", role: "img", "aria-label": `Semana ${pct(a.weekPct)}, entre ${lo != null ? pct(-lo) : "sin stop"} y ${hi != null ? pct(hi) : "sin techo"}` }, [
      el("span", { className: "rt-bar-end", text: lo != null ? pct(-lo) : "" }),
      el("span", { className: "rt-bar-track" }, [
        el("span", { className: "rt-bar-zero", style: `left:${at(0)}%` }),
        el("span", { className: "rt-bar-dot " + tone, style: `left:${at(a.weekPct)}%` }),
      ]),
      el("span", { className: "rt-bar-end", text: hi != null ? pct(hi) : "" }),
    ]));
  }
  return el("div", { className: "rt-week" }, kids);
}

const REASON = { "Stop diario": "stop del día · hasta mañana", "Techo diario": "techo del día · hasta mañana", "Stop semanal": "stop semanal · hasta el lunes", "Techo semanal": "techo semanal · hasta el lunes" };
const NEAR = { "Stop diario": "stop del día", "Techo diario": "techo del día", "Stop semanal": "stop semanal", "Techo semanal": "techo semanal" };

export async function planTodayPanel(ctx) {
  const box = el("section", { className: "panel plan-today", "aria-label": "Reglas de hoy" });
  const paint = async () => {
    const s = await loadDayStatus(ctx.stage.id);
    box.replaceChildren();
    if (!s) {
      box.append(el("h2", { text: "Reglas de hoy" }),
        el("p", { className: "meta", text: "Cargá los números de tu plan y el journal te avisa cuando llegás a un límite." }),
        el("button", { type: "button", text: "Cargar mis reglas", onclick: () => go("practica") }));
      return;
    }
    const head = el("div", { className: "plan-head" }, [el("h2", { text: "Reglas de hoy" }), el("button", { type: "button", className: "link-btn", text: "Editar reglas", onclick: () => go("practica") })]);
    box.append(head);
    // 1) Límites del día (valen para todas las cuentas).
    const globalStops = s.checks.filter((c) => c.state === "stop");
    // 2) Cada cuenta: puede operar o no.
    const order = { FUNDED: 0, PROP_CHALLENGE: 1, LIVE: 2 };
    const accs = [...s.accounts].sort((x, y) => (order[x.account.context] ?? 3) - (order[y.account.context] ?? 3) || x.account.name.localeCompare(y.account.name));
    const open = accs.filter((a) => !a.checks.some((c) => c.state === "stop"));
    const shut = accs.filter((a) => a.checks.some((c) => c.state === "stop"));
    const dayOff = globalStops.length > 0 || (accs.length > 0 && !open.length);
    // Semáforo: una sola línea grande. Amarillo antes de llegar al límite, no después.
    const globalWarn = s.checks.filter((c) => c.state === "warn" && c.label !== "Señales");
    const ideas = s.checks.find((c) => c.label === "Ideas");
    const left = ideas ? Math.max(0, ideas.limit - ideas.value) : null;
    const warnTxt = (c) => c.label === "Ideas" ? (left === 1 ? "Te queda 1 idea. Elegila bien." : `Te quedan ${left} ideas.`)
      : c.label === "Pérdidas" ? "Una pérdida más y se cierra el gráfico." : c.why;
    const light = dayOff ? "stop" : globalWarn.length ? "warn" : "ok";
    const headline = { stop: "🔴 Hoy no operes", warn: "🟡 Cuidado", ok: "🟢 Podés operar" }[light];
    const why = dayOff ? (globalStops.length ? globalStops[0].why : "Todas tus cuentas llegaron a un límite.")
      : globalWarn.length ? warnTxt(globalWarn[0])
      : left != null ? `Te quedan ${left} ${left === 1 ? "idea" : "ideas"} hoy.` : `En ${open.length} ${open.length === 1 ? "cuenta" : "cuentas"}.`;
    box.append(el("div", { className: "rt-status " + (light === "stop" ? "is-stop" : light === "warn" ? "is-warn" : "is-ok"), role: light === "ok" ? "status" : "alert" }, [
      el("strong", { text: headline }), el("span", { text: why }),
    ]));
    // Solo las cuentas con problema, en una línea cada una.
    const problems = accs.map((a) => {
      const hit = a.checks.find((c) => c.state === "stop"), near = a.checks.find((c) => c.state === "warn");
      if (hit) return `🔴 ${shortName(a.account.name)}: frenada (${REASON[hit.label] || hit.label})`;
      if (near) return `🟡 ${shortName(a.account.name)}: cerca del ${NEAR[near.label] || near.label.toLowerCase()}`;
      return null;
    }).filter(Boolean);
    if (problems.length && !globalStops.length) box.append(el("ul", { className: "rt-list" }, problems.map((t) => el("li", { className: "rt-item", text: t }))));
    // Todo el detalle, escondido.
    const detail = el("details", { className: "rt-detail" }, [el("summary", { text: "Ver detalle" })]);
    box.append(detail);
    const row = (a, isShut) => {
      const hit = a.checks.find((c) => c.state === "stop");
      const near = a.checks.find((c) => c.state === "warn");
      const right = isShut ? REASON[hit.label] || hit.label : a.risk != null ? `riesgo $${a.risk}` : "";
      const sub = isShut ? null : near ? "cuidado: cerca del " + (NEAR[near.label] || near.label.toLowerCase()) : a.riskNote ? a.riskNote : null;
      return el("li", { className: "rt-item" + (near && !isShut ? " is-warn" : "") }, [
        el("div", { className: "rt-row" + (near && !isShut ? " is-warn" : "") }, [
          el("span", { className: "rt-name" }, [el("span", { text: shortName(a.account.name) }), sub ? el("small", { text: sub }) : null]),
          el("span", { className: "rt-right", text: right }),
        ]),
        weekLine(a),
      ]);
    };
    if (!globalStops.length && open.length) detail.append(el("h3", { className: "rt-title", text: "Podés operar en" }), el("ul", { className: "rt-list" }, open.map((a) => row(a, false))));
    if (shut.length) detail.append(el("h3", { className: "rt-title", text: "No operes en" }), el("ul", { className: "rt-list is-shut" }, shut.map((a) => row(a, true))));
    const counters = s.checks.filter((c) => c.label !== "Señales");
    if (counters.length) detail.append(el("p", { className: "rt-counters", text: "Hoy: " + counters.map((c) => `${c.value} de ${c.limit} ${c.label.toLowerCase()}`).join(" · ") }));
  };
  await paint();
  return box;
}

/** Aviso corto para el formulario de trade. No bloquea: un trade ya hecho se registra igual. */
export async function planWarning(ctx) {
  try {
    const s = await loadDayStatus(ctx.stage.id);
    if (!s || !s.closed) return null;
    return el("div", { className: "plan-closed", role: "note" }, [
      el("strong", { text: "Según tu plan, hoy ya cerraste:" }),
      el("ul", {}, s.stops.map((w) => el("li", { text: w }))),
      el("span", { className: "meta", text: "Si es un trade que ya hiciste, registralo igual: sirve para revisarlo." }),
    ]);
  } catch { return null; }
}
