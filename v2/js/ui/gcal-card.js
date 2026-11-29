// Calendario de Google dentro de Mi escritorio. Se ve si hay sesión de Google abierta en este navegador.
// El Gmail se guarda solo en este navegador (meta), nunca en el código.
import { el } from "./render.js";
import { icon, ICONS } from "./identity.js";
import { getMeta, putMeta } from "../storage/repos/meta.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function buildGcalCard() {
  const meta = (await getMeta()) || {};
  const box = el("section", { className: "panel office-card gcal-card" });
  const paint = (calId) => {
    box.replaceChildren(el("h2", { className: "office-card-title" }, [icon(ICONS.cal), el("span", { text: "Mi Google Calendar" })]));
    if (!calId) {
      const input = el("input", { className: "input", type: "email", placeholder: "tu Gmail (ej. nombre@gmail.com)", name: "gcal-id" });
      const err = el("p", { className: "err" });
      const save = el("button", { type: "button", text: "Mostrar mi calendario" });
      save.addEventListener("click", async () => {
        const v = input.value.trim();
        if (!EMAIL.test(v)) { err.textContent = "Escribí tu dirección de Gmail."; return; }
        await putMeta({ ...((await getMeta()) || {}), gcalId: v });
        paint(v);
      });
      box.append(el("p", { className: "meta", text: "Escribí tu Gmail una sola vez y acá vas a ver tu Google Calendar (agenda de la semana). Se guarda solo en este navegador." }), input, save, err);
      return;
    }
    const src = "https://calendar.google.com/calendar/embed?" + new URLSearchParams({ src: calId, ctz: "Europe/Rome", mode: "AGENDA", showTitle: "0", showPrint: "0", showTabs: "1", showCalendars: "0", hl: "es", bgcolor: "#ffffff" }).toString();
    box.append(
      el("iframe", { className: "gcal-frame", src, title: "Google Calendar", loading: "lazy", referrerpolicy: "no-referrer" }),
      el("div", { className: "gcal-foot" }, [
        el("a", { href: "https://calendar.google.com/calendar/r", target: "_blank", rel: "noopener noreferrer", text: "Abrir Google Calendar ↗" }),
        el("button", { type: "button", className: "ghost task-mini", text: "Cambiar Gmail", onclick: async () => { await putMeta({ ...((await getMeta()) || {}), gcalId: null }); paint(null); } }),
      ]),
      el("p", { className: "meta", text: "Si ves un aviso de permisos, abrí Gmail o Google en este navegador y recargá." }),
    );
  };
  paint(meta.gcalId || null);
  return box;
}
