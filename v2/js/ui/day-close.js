// Panel "Cierre del día" en Hoy: cerrado hasta que ella lo abre.
import { el } from "./render.js";
import { LEAVE_MOODS, FELT, closeDay, getClose, saveClose } from "../domain/day-close.js";

const labelOf = (list, k) => (list.find(([v]) => v === k) || [, ""])[1];

export async function dayClosePanel() {
  const day = closeDay();
  const box = el("section", { className: "panel day-mid day-close", "aria-label": "Cierre del día" });
  let rec = await getClose(day);
  let editing = false;
  const choice = (options, current, onPick) => el("div", { className: "mid-choices" }, options.map(([k, t]) => {
    const b = el("button", { type: "button", className: "mid-choice" + (current === k ? " is-on" : ""), text: t, "aria-pressed": String(current === k) });
    b.addEventListener("click", () => onPick(k));
    return b;
  }));
  const multi = (options, list, onToggle) => el("div", { className: "mid-choices" }, options.map(([k, t]) => {
    const on = list.includes(k);
    const b = el("button", { type: "button", className: "mid-choice" + (on ? " is-on" : ""), text: t, "aria-pressed": String(on) });
    b.addEventListener("click", () => onToggle(k));
    return b;
  }));

  const paint = () => {
    box.replaceChildren();
    box.append(el("div", { className: "plan-head" }, [el("h2", { text: "Cierre del día" }), rec && !editing ? el("button", { type: "button", className: "link-btn", text: "Editar", onclick: () => { editing = true; paint(); } }) : null]));
    if (!rec && !editing) {
      box.append(el("p", { className: "meta", text: "Al terminar de operar: un minuto para cerrar el día." }),
        el("button", { type: "button", className: "ghost", text: "Hacer el cierre", onclick: () => { editing = true; paint(); } }));
      return;
    }
    if (!editing) {
      const parts = [rec.plan ? (rec.plan === "YES" ? "respeté el plan" : "no respeté el plan") : "", ...rec.felt.map((f) => labelOf(FELT, f)), rec.leave ? "me voy " + labelOf(LEAVE_MOODS, rec.leave).toLowerCase() : ""].filter(Boolean);
      box.append(el("p", { className: "mid-summary", text: parts.join(" · ") || "sin respuestas" }));
      if (rec.plan === "NO" && rec.planNote) box.append(el("p", { className: "meta", text: "Qué hice: " + rec.planNote }));
      return;
    }
    const draft = rec ? { ...rec, felt: [...rec.felt] } : { plan: "", planNote: "", felt: [], leave: "" };
    const form = el("div", { className: "mid-form" });
    const note = el("textarea", { className: "input", rows: "2", placeholder: "¿Qué hice? (escribilo como te salga)" });
    note.value = draft.planNote;
    const draw = () => {
      form.replaceChildren(
        el("h3", { className: "rt-title", text: "¿Respeté el plan todo el día?" }),
        choice([["YES", "Sí"], ["NO", "No"]], draft.plan, (k) => { draft.plan = draft.plan === k ? "" : k; draw(); }),
        draft.plan === "NO" ? el("div", { className: "mid-note" }, [note]) : null,
        el("h3", { className: "rt-title", text: "¿Qué sentí al operar? (podés elegir varias)" }),
        multi(FELT, draft.felt, (k) => { draft.felt = draft.felt.includes(k) ? draft.felt.filter((f) => f !== k) : [...draft.felt, k]; draw(); }),
        el("h3", { className: "rt-title", text: "¿Cómo me voy del día?" }),
        choice(LEAVE_MOODS, draft.leave, (k) => { draft.leave = draft.leave === k ? "" : k; draw(); }),
      );
    };
    draw();
    const save = el("button", { type: "button", text: "Guardar cierre" });
    save.addEventListener("click", async () => {
      save.disabled = true;
      rec = await saveClose(day, { plan: draft.plan, planNote: draft.plan === "NO" ? note.value : "", felt: draft.felt, leave: draft.leave });
      editing = false; paint();
    });
    box.append(form, el("div", { className: "row-actions" }, [save, el("button", { type: "button", className: "ghost", text: "Cancelar", onclick: () => { editing = false; paint(); } })]));
  };
  paint();
  return box;
}
