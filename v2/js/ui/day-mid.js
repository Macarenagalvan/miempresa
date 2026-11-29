// Panel "Revisión de mitad del día" en Hoy: cerrado hasta que ella lo abre.
import { el } from "./render.js";
import { MOODS, MID_FLAGS, getMid, saveMid } from "../domain/day-mid.js";
import { ymd } from "../domain/plan-rules.js";

const labelOf = (list, k) => (list.find(([v]) => v === k) || [, ""])[1];

export async function dayMidPanel() {
  const day = ymd(new Date());
  const box = el("section", { className: "panel day-mid", "aria-label": "Revisión de mitad del día" });
  let rec = await getMid(day);
  let editing = false;

  const choice = (options, current, onPick) => el("div", { className: "mid-choices" }, options.map(([k, t]) => {
    const b = el("button", { type: "button", className: "mid-choice" + (current === k ? " is-on" : ""), text: t, "aria-pressed": String(current === k) });
    b.addEventListener("click", () => onPick(k));
    return b;
  }));

  const paint = () => {
    box.replaceChildren();
    const time = rec?.at ? new Date(rec.at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "";
    box.append(el("div", { className: "plan-head" }, [el("h2", { text: "Revisión de mitad del día" }), rec && !editing ? el("button", { type: "button", className: "link-btn", text: "Editar", onclick: () => { editing = true; paint(); } }) : null]));
    if (!rec && !editing) {
      box.append(el("p", { className: "meta", text: "Hacela cuando vos quieras: después de Londres o de tus primeras operaciones." }),
        el("button", { type: "button", className: "ghost", text: "Hacer la revisión", onclick: () => { editing = true; paint(); } }));
      return;
    }
    if (!editing) {
      const parts = [labelOf(MOODS, rec.mood), rec.plan ? (rec.plan === "YES" ? "respeté el plan" : "no respeté el plan") : "", ...rec.flags.map((f) => labelOf(MID_FLAGS, f))].filter(Boolean);
      box.append(el("p", { className: "mid-summary", text: `${time} · ${parts.join(" · ") || "sin respuestas"}` }));
      if (rec.plan === "NO" && rec.planNote) box.append(el("p", { className: "meta", text: "Qué hice: " + rec.planNote }));
      return;
    }
    const draft = rec ? { ...rec, flags: [...rec.flags] } : { mood: "", plan: "", planNote: "", flags: [] };
    const form = el("div", { className: "mid-form" });
    const note = el("textarea", { className: "input", rows: "2", placeholder: "¿Qué hice? (escribilo como te salga)" });
    note.value = draft.planNote;
    const noteWrap = el("div", { className: "mid-note" }, [note]);
    const draw = () => {
      form.replaceChildren(
        el("h3", { className: "rt-title", text: "¿Cómo estoy ahora?" }),
        choice(MOODS, draft.mood, (k) => { draft.mood = draft.mood === k ? "" : k; draw(); }),
        el("h3", { className: "rt-title", text: "¿Respeté mi plan hasta ahora?" }),
        choice([["YES", "Sí"], ["NO", "No"]], draft.plan, (k) => { draft.plan = draft.plan === k ? "" : k; draw(); }),
        draft.plan === "NO" ? noteWrap : null,
        el("h3", { className: "rt-title", text: "Marcá si te pasa" }),
        el("div", { className: "plan-signals" }, MID_FLAGS.map(([k, t]) => {
          const c = el("input", { type: "checkbox" });
          c.checked = draft.flags.includes(k);
          c.addEventListener("change", () => { draft.flags = c.checked ? [...draft.flags, k] : draft.flags.filter((f) => f !== k); });
          return el("label", { className: "journal-confirm" }, [c, el("span", { text: t })]);
        })),
      );
    };
    draw();
    const save = el("button", { type: "button", text: "Guardar revisión" });
    save.addEventListener("click", async () => {
      save.disabled = true;
      rec = await saveMid(day, { mood: draft.mood, plan: draft.plan, planNote: draft.plan === "NO" ? note.value : "", flags: draft.flags });
      editing = false; paint();
    });
    const cancel = el("button", { type: "button", className: "ghost", text: "Cancelar", onclick: () => { editing = false; paint(); } });
    box.append(form, el("div", { className: "row-actions" }, [save, cancel]));
  };
  paint();
  return box;
}
