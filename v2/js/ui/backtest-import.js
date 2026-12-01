import { el } from "./render.js";
import { go } from "./router.js";
import { readBacktestFile, saveBacktestFile } from "../services/backtest-zip.js";

const labels = { asset: "Activo", direction: "Dirección", openedAt: "Entrada: fecha", closedAt: "Cierre: fecha", entry: "Precio de entrada", initialSL: "SL", tp: "TP", exit: "Precio de salida", netPnl: "PnL monetario", strategy: "Estrategia", result: "Resultado", note: "Notas" };
const money = n => (n > 0 ? "+" : "") + n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " $";
const when = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); };

// Una línea que se lee de un vistazo: activo · dirección · resultado · PnL · fecha · capturas.
function summaryText(bundle) {
  const b = bundle.parsed.backtest, missing = bundle.parsed.missing.length > 0;
  return [
    b.asset || "Sin activo", b.direction || null, b.result || null,
    typeof b.netPnl === "number" ? money(b.netPnl) : null,
    b.openedAt ? when(b.openedAt) : null,
    bundle.images.length ? `${bundle.images.length} capturas` : null,
    missing ? "BORRADOR" : null,
  ].filter(Boolean).join(" · ");
}

export function backtestImporter(stageId) {
  const file = el("input", { type: "file", multiple: true, accept: ".json,.zip,application/json,application/zip", style: "max-width:100%", "aria-label": "Archivos JSON o ZIP de backtest" });
  const error = el("p", { className: "err", role: "alert" });
  const preview = el("div", { className: "bt-import", "aria-live": "polite" });
  const panel = el("section", { className: "panel", hidden: true, "aria-label": "Importar backtest" }, [
    el("h2", { text: "Importar backtest" }),
    el("p", { className: "hint", text: "Elegí uno o varios ZIP o JSON. Seleccionar no guarda nada." }),
    file, error, preview,
  ]);
  let selection = 0;
  let saving = false;
  const urls = new Set();
  const clearImages = () => { for (const url of urls) URL.revokeObjectURL(url); urls.clear(); };
  const observer = new MutationObserver(() => { if (!panel.isConnected) { clearImages(); observer.disconnect(); } });

  // Tarjeta de un archivo: resumen arriba, detalle plegado, miniaturas chicas.
  function card(item) {
    const { bundle } = item, parsed = bundle.parsed, b = parsed.backtest;
    item.draft = el("input", { type: "checkbox", checked: parsed.missing.length > 0, disabled: parsed.missing.length > 0 });
    item.state = el("p", { className: "meta bt-import-state" });
    const thumbs = bundle.images.length ? el("div", { className: "thumb-row bt-import-thumbs" }, bundle.images.map(image => {
      const url = URL.createObjectURL(image.blob); urls.add(url);
      const release = () => { URL.revokeObjectURL(url); urls.delete(url); };
      return el("figure", { className: "thumb-card", style: "margin:0" }, [
        el("img", { className: "thumb", src: url, alt: image.name, title: `${image.phase === "BEFORE" ? "ANTES · " : image.phase === "AFTER" ? "DESPUÉS · " : ""}${image.name} · ${image.width} × ${image.height}`, onload: release, onerror: release }),
      ]);
    })) : null;
    return el("article", { className: "bt-import-card" }, [
      el("p", { className: "bt-import-summary", text: summaryText(bundle) }),
      el("p", { className: "meta", text: item.name }),
      thumbs,
      el("details", { className: "bt-import-detail" }, [
        el("summary", { text: "Ver detalle" }),
        el("dl", {}, Object.entries(labels).flatMap(([key, label]) => [el("dt", { text: label }), el("dd", { text: b[key] ?? "Sin completar", style: "white-space:pre-wrap;overflow-wrap:anywhere" })])),
        el("p", { className: "hint", text: parsed.missing.length ? "Se guardará como BORRADOR. Falta completar: " + parsed.missing.join(", ") + ". Los datos desconocidos no se inventan." : "Datos completos. Se puede guardar como cerrado o conservar como borrador." }),
        el("label", {}, [item.draft, " Guardar como borrador"]),
      ]),
      item.state,
    ]);
  }

  file.addEventListener("change", async () => {
    const current = ++selection;
    clearImages(); preview.replaceChildren(); error.textContent = "";
    const chosen = [...(file.files || [])];
    if (!chosen.length) return;
    file.disabled = true;
    try {
      const items = [], failed = [];
      for (const f of chosen) {
        try { items.push({ name: f.name, bundle: await readBacktestFile(f) }); }
        catch (e) { failed.push(chosen.length > 1 ? `${f.name}: ${e.message}` : e.message); }
        if (current !== selection) return;
      }
      if (failed.length) error.textContent = failed.join(" · ");
      if (!items.length) return;
      if (panel.isConnected) observer.observe(document.documentElement, { childList: true, subtree: true });
      const single = items.length === 1;
      const save = el("button", { type: "button", text: single ? "Confirmar y guardar" : `Guardar los ${items.length}` });
      const cards = items.map(card);
      save.addEventListener("click", async () => {
        if (saving || current !== selection) return;
        saving = true; save.disabled = true; file.disabled = true; error.textContent = "";
        const saved = [];
        try {
          for (const item of items) {
            if (item.done) continue;
            try {
              item.trade = await saveBacktestFile(item.bundle, stageId, item.draft.checked);
              item.done = true; saved.push(item.trade);
              item.state.textContent = item.trade.isDraft ? "Guardado como borrador." : "Guardado.";
            } catch (e) {
              if (!single) item.state.replaceChildren(el("span", { text: e.message }));
              if (e.code === "BACKTEST_DUPLICATE" && e.tradeId) {
                const link = el("a", { href: "#/trade/" + encodeURIComponent(e.tradeId) + "?from=backtesting", text: " Abrir registro existente" });
                if (single) { error.textContent = e.message; error.append(link); } else item.state.append(link);
              } else if (single) error.textContent = e.message;
            }
          }
        } finally { saving = false; file.disabled = false; }
        if (single && saved.length === 1) {
          const trade = saved[0];
          clearImages();
          preview.replaceChildren(
            el("p", { role: "status", text: trade.isDraft ? "Backtest guardado como borrador." : "Backtest guardado." }),
            el("button", { type: "button", text: "Abrir registro y agregar capturas", onclick: () => go("trade/" + trade.id + "?from=backtesting") }),
            el("button", { type: "button", className: "ghost", text: "Ver historial", onclick: () => go("backtesting") }),
          );
          return;
        }
        const pending = items.filter(i => !i.done).length;
        if (!single) {
          status.textContent = `Guardados ${items.filter(i => i.done).length} de ${items.length}.` + (pending ? ` ${pending} sin guardar: mirá el motivo en cada uno.` : "");
          status.hidden = false;
          if (!pending) { save.hidden = true; history.hidden = false; }
        }
        save.disabled = pending === 0;
      });
      const status = el("p", { role: "status", hidden: true });
      const history = el("button", { type: "button", className: "ghost", hidden: true, text: "Ver historial", onclick: () => go("backtesting") });
      preview.append(
        el("div", { className: "bt-import-bar" }, [
          el("h3", { text: single ? "Vista previa · solo Backtesting" : `Vista previa · ${items.length} backtests · solo Backtesting` }),
          save, history,
        ]),
        status,
        ...cards,
      );
    } catch (e) { if (current === selection) error.textContent = e.message; }
    finally { file.disabled = false; }
  });
  const button = el("button", { type: "button", className: "ghost", text: "Importar backtest", onclick: () => { panel.hidden = false; file.focus(); } });
  panel.append(el("button", { type: "button", className: "ghost", text: "Cerrar importación", onclick: () => {
    if (saving) return;
    ++selection; clearImages(); observer.disconnect(); file.value = ""; preview.replaceChildren(); error.textContent = ""; panel.hidden = true;
  } }));
  return { button, panel };
}
