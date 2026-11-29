// Panel "Parte del día" en Hoy. Todo se pinta como texto (textContent); nada del parte se ejecuta.
import { el } from "./render.js";
import { fetchParte, fetchScores, accuracy, personalAlerts } from "../domain/parte.js";
import { loadDayStatus, ymd } from "../domain/plan-rules.js";

const ext = (text, href) => (href ? el("a", { href, target: "_blank", rel: "noopener noreferrer", text }) : el("span", { text }));

const SLOT = { am: "Antes de Londres", pm: "Antes de NY", asia: "Antes de Asia" };

function isFresh(p, today) {
  if (p.date === today) return true;
  // El de Asia se escribe a la noche: sigue valiendo a la mañana siguiente.
  if (p.slot !== "asia") return false;
  const d = new Date(today + "T12:00:00"); d.setDate(d.getDate() - 1);
  return ymd(d) === p.date && new Date().getHours() < 12;
}

function splitLead(text) {
  const m = /^(.+?[.!?])\s+(.+)$/s.exec(text || "");
  return m ? [m[1], m[2]] : [text || "", ""];
}

export function parteNode(p, status, today = ymd(new Date()), scores = null) {
  const fresh = isFresh(p, today);
  const title = fresh ? SLOT[p.slot] || "Parte" : `Último parte · ${p.date.split("-").reverse().join("/")}`;
  const box = el("section", { className: "panel parte parte-v2", "aria-label": "Parte del Nasdaq" });
  box.append(el("div", { className: "pv-head" }, [
    el("div", {}, [el("span", { className: "pv-kicker", text: "Parte del Nasdaq" }), el("h2", { className: "pv-title", text: title })]),
    el("span", { className: "parte-bias pv-bias is-" + p.bias.toLowerCase(), text: p.biasLabel }),
  ]));
  if (!fresh) box.append(el("p", { className: "meta", text: `Todavía no hay parte nuevo. Este es el último (${(SLOT[p.slot] || "parte").toLowerCase()}).` }));
  if (scores) {
    const a = accuracy(scores)[p.slot];
    box.append(el("p", { className: "pv-score", text: a && a.n ? `Este parte acertó ${a.hits} de ${a.n} veces (${Math.round((a.hits / a.n) * 100)}%)` : "Acierto de este parte: todavía sin datos (se empieza a medir esta semana)" }));
  }
  const [lead, rest] = splitLead(p.biasNote);
  if (lead) box.append(el("p", { className: "pv-lead", text: lead }));
  if (rest) box.append(el("p", { className: "pv-rest", text: rest }));
  const alerts = [...personalAlerts(p, status), ...p.alerts];
  if (alerts.length) box.append(el("ul", { className: "pv-alerts" }, alerts.map((a) => el("li", { text: a }))));
  if (p.events.length) {
    box.append(el("h3", { className: "pv-sub", text: "Horarios (Italia)" }), el("ul", { className: "pv-times" }, p.events.map((e) =>
      el("li", { className: e.impact === "high" ? "is-high" : "" }, [
        el("span", { className: "pv-time", text: e.time || "—" }),
        el("span", { className: "pv-what" }, [ext(e.title, e.url), e.impact === "high" ? el("span", { className: "pv-tag", text: "fuerte" }) : null, e.confirmed ? null : el("span", { className: "meta", text: " (sin confirmar)" })]),
      ]))));
  }
  if (p.earnings.length) box.append(el("h3", { className: "pv-sub", text: "Resultados de empresas" }), el("ul", { className: "pv-times" }, p.earnings.map((e) =>
    el("li", {}, [el("span", { className: "pv-time pv-co", text: e.company }), el("span", { className: "pv-what" }, [ext(e.when || "ver", e.url), e.note ? el("span", { className: "meta", text: " · " + e.note }) : null])]))));
  if (p.gauges.length) box.append(el("div", { className: "pv-gauges" }, p.gauges.map((g) =>
    el("span", { className: "pv-gauge", title: g.note }, [el("strong", { text: g.name }), el("span", { text: " " + g.value }), g.note ? el("small", { text: g.note }) : null]))));
  const more = [];
  if (p.overnight.length) more.push(el("h3", { className: "pv-sub", text: "Qué pasó" }), el("ul", { className: "parte-list" }, p.overnight.map((s) => el("li", { text: s }))));
  if (p.sources.length) more.push(el("p", { className: "meta parte-sources" }, ["Fuentes: ", ...p.sources.flatMap((s, i) => [i ? " · " : "", ext(s.title || "link", s.url)])]));
  more.push(el("p", { className: "meta", text: "Resumen automático: es contexto, no una señal. Confirmá la hora de los datos fuertes en su link." }));
  box.append(el("details", { className: "pv-more" }, [el("summary", { text: "Ver más" }), ...more]));
  return box;
}

export async function partePanel(ctx) {
  const holder = el("div", { className: "parte-holder" });
  // No bloquea Hoy: carga en segundo plano y aparece cuando llega.
  Promise.all([fetchParte(), loadDayStatus(ctx.stage.id).catch(() => null), fetchScores().catch(() => null)])
    .then(([p, status, scores]) => { if (p) holder.replaceChildren(parteNode(p, status, ymd(new Date()), scores)); })
    .catch(() => {});
  return holder;
}
