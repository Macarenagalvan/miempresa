import { el } from "./render.js";
import { periodRows } from "../domain/periods.js";
import { fmtR, fmtPct } from "./units.js";

const KEY = "rgm.periodKind";

/** Tabla «Por semana / Por mes» con % y R. */
export function periodTable(trades, accountsById) {
  let kind = "week";
  try { if (localStorage.getItem(KEY) === "month") kind = "month"; } catch {}
  const body = el("div", { className: "period-rows" });
  const btns = [["week", "Por semana"], ["month", "Por mes"]].map(([k, t]) => {
    const b = el("button", { type: "button", className: "unit-btn", text: t });
    b.addEventListener("click", () => { kind = k; try { localStorage.setItem(KEY, k); } catch {} draw(); });
    b.dataset.k = k;
    return b;
  });
  const tone = (v) => (v == null ? "" : v > 0.004 ? " is-up" : v < -0.004 ? " is-down" : "");
  function draw() {
    btns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === kind)));
    const rows = periodRows(trades, accountsById, kind).slice(0, kind === "week" ? 16 : 12);
    body.replaceChildren(
      ...["Período", "Ops", "Acierto", "%", "R"].map((t) => el("span", { className: "meta", text: t })),
      ...(rows.length ? rows.flatMap((r) => [
        el("strong", { text: r.label }),
        el("span", { className: "num", text: String(r.n) }),
        el("span", { className: "num", text: r.winRate == null ? "—" : Math.round(r.winRate * 100) + "%" }),
        el("span", { className: "num" + tone(r.pct), text: fmtPct(r.pct) }),
        el("span", { className: "num" + tone(r.r), text: r.r == null ? "sin 1R" : fmtR(r.r) + (r.rMissing ? " *" : "") }),
      ]) : [el("p", { className: "empty", text: "Sin operaciones para estos filtros." })]),
    );
  }
  draw();
  return el("section", { className: "panel period-table" }, [
    el("div", { className: "period-head" }, [el("h2", { text: "Tus semanas y meses" }), el("div", { className: "unit-toggle" }, btns)]),
    el("p", { className: "hint", text: "% = cuánto ganaste o perdiste sobre el capital de las cuentas que operaste ese período. R = suma de tus operaciones en R. * = alguna operación de una cuenta sin 1R." }),
    body,
  ]);
}
