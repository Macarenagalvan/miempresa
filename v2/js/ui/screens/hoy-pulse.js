// Portada de "Hoy": saludo RGM, registro en un toque, semana y racha.
import { isR, fmtResult } from "../units.js";
import { el } from "../render.js";
import { go } from "../router.js";
import { greetingLine, longDate } from "../identity.js";
import { listStageTrades } from "../../domain/trade.js";
import { listActiveObservations } from "../../domain/observation.js";
import { realizedR } from "../../domain/stats.js";
import { isTestRecord } from "../../domain/test-record.js";
import { getMeta, putMeta } from "../../storage/repos/meta.js";
import { downloadExport } from "../../services/backup.js";
import { buildWeeklyReview, mondayOf } from "../../services/weekly-review.js";
import { toast } from "../feedback.js";
import { listStageAccounts } from "../../domain/account.js";
import { listTradeImages } from "../../storage/repos/attachments.js";
import { shortName } from "../account-name.js";
import { getAllPrep } from "../../domain/day-prep.js";
import { getAllMid } from "../../domain/day-mid.js";
import { getAllClose } from "../../domain/day-close.js";
import { worstMoments, currentContext } from "../../domain/worst-moments.js";

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOf = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : ymd(d); };

function quickCard(title, line, route, tone) {
  return el("button", { type: "button", className: "pulse-action " + tone, onclick: () => go(route) }, [
    el("strong", { text: title }), el("span", { text: line }),
  ]);
}

export async function hoyPulse(ctx) {
  const trades = (await listStageTrades(ctx.stage.id, { includeVoid: false })).filter((t) => !isTestRecord(t));
  const studies = (await listActiveObservations(ctx.stage.id)).filter((o) => o.studyOutcome && !isTestRecord(o));
  const records = [
    ...trades.map((t) => ({ kind: t.context === "BACKTEST" ? "bt" : "trade", day: dayOf(t.context === "BACKTEST" ? t.createdAt : (t.openedAt || t.createdAt)), t })),
    ...studies.map((o) => ({ kind: "nt", day: dayOf(o.createdAt), o })),
  ].filter((r) => r.day);
  const byDay = new Map();
  for (const r of records) byDay.set(r.day, (byDay.get(r.day) || 0) + 1);

  // Racha: días seguidos con al menos un registro (si hoy todavía no, cuenta desde ayer).
  const today = new Date();
  let cursor = new Date(today);
  if (!byDay.has(ymd(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (byDay.has(ymd(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }
  const doneToday = byDay.has(ymd(today));

  // Semana actual (lunes a domingo)
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d; });
  const weekDays = new Set(week.map(ymd));
  const inWeek = records.filter((r) => weekDays.has(r.day));
  const count = (k) => inWeek.filter((r) => r.kind === k).length;
  const weekR = inWeek.filter((r) => r.kind === "bt").map((r) => realizedR(r.t)).filter((v) => v != null && Number.isFinite(Number(v)));
  const sumR = weekR.reduce((s, v) => s + Number(v), 0);
  const letters = ["L", "M", "M", "J", "V", "S", "D"];
  const strip = el("div", { className: "pulse-week", "aria-label": "Registros de esta semana" }, week.map((d, i) => {
    const n = byDay.get(ymd(d)) || 0;
    const isToday = ymd(d) === ymd(today);
    const future = d > today && !isToday;
    return el("div", { className: "pulse-day" + (n ? " is-done" : "") + (isToday ? " is-today" : "") + (future ? " is-future" : ""), title: n ? `${n} registro${n === 1 ? "" : "s"}` : "Sin registros" }, [
      el("span", { className: "pulse-day-letter", text: letters[i] }),
      el("span", { className: "pulse-dot", text: n ? String(n) : "" }),
    ]);
  }));

  // Tu semana en %: por tipo de cuenta, sobre el capital de las cuentas que operaste. Y la rutina de cada día.
  const accAll = await listStageAccounts(ctx.stage.id, { includeArchived: true });
  const accMap = Object.fromEntries(accAll.map((a) => [a.id, a]));
  const [prepAll, midAll, closeAll] = await Promise.all([getAllPrep(), getAllMid(), getAllClose()]);
  const TYPES = [["FUNDED", "Fondeadas", "Fond."], ["PROP_CHALLENGE", "Challenges", "Chall."], ["LIVE", "Propia", "Propia"], ["DEMO", "Demo", "Demo"]];
  const lab = (full, short) => [el("span", { className: "l-full", text: full }), el("span", { className: "l-short", text: short })];
  const realWeek = trades.filter((t) => t.context !== "BACKTEST" && !t.isDraft && t.lifecycle === "CLOSED" && Number.isFinite(Number(t.netPnl)) && weekDays.has(dayOf(t.openedAt || t.createdAt)) && accMap[t.accountId]);
  const weekend = realWeek.some((t) => { const g = new Date(t.openedAt || t.createdAt).getDay(); return g === 0 || g === 6; });
  const cols = week.filter((d) => weekend || (d.getDay() !== 0 && d.getDay() !== 6));
  // Base fija por tipo: capital inicial de las cuentas activas de ese tipo (+ las archivadas que operaron esta semana). Así los días suman la semana.
  const baseOf = (k) => accAll.filter((a) => a.context === k && (a.status !== "ARCHIVED" || realWeek.some((t) => t.accountId === a.id))).reduce((x, a) => x + (Number(a.initialAmount) || 0), 0);
  const pctOf = (list, base) => {
    if (!list.length || !(base > 0)) return null;
    return (list.reduce((a, t) => a + Number(t.netPnl), 0) / base) * 100;
  };
  const pctTxt = (v) => (v == null ? "" : (v > 0.049 ? "+" : v < -0.049 ? "−" : "") + Math.abs(v).toFixed(1).replace(".", ",") + "%");
  const cell = (v, cls = "") => el("td", { className: cls + (v == null ? " is-empty" : v > 0.049 ? " is-up" : v < -0.049 ? " is-down" : ""), text: v == null ? "·" : pctTxt(v) });
  const LET = ["D", "L", "M", "M", "J", "V", "S"];
  const rows = TYPES.map(([k, label, short]) => {
    const mine = realWeek.filter((t) => accMap[t.accountId].context === k);
    if (!mine.length) return null;
    const base = baseOf(k);
    return el("tr", {}, [el("th", {}, lab(label, short)), ...cols.map((d) => cell(pctOf(mine.filter((t) => dayOf(t.openedAt || t.createdAt) === ymd(d)), base))), cell(pctOf(mine, base), "wk-total")]);
  }).filter(Boolean);
  const dot = (on, what) => el("span", { className: "wk-dot" + (on ? " is-on" : ""), title: what + (on ? ": hecho" : ": no") });
  const routineRow = el("tr", { className: "wk-routine" }, [el("th", { text: "Rutina" }), ...cols.map((d) => {
    const k = ymd(d), future = d > today && k !== ymd(today);
    return el("td", {}, future ? [] : [dot(prepAll[k], "Preparación"), dot(midAll[k], "Mitad del día"), dot(closeAll[k], "Cierre")]);
  }), el("td", {})]);
  const weekTable = el("table", { className: "wk-table" }, [
    el("thead", {}, [el("tr", {}, [el("th", {}), ...cols.map((d) => el("th", { className: ymd(d) === ymd(today) ? "is-today" : "", text: LET[d.getDay()] })), el("th", {}, lab("Semana", "Sem."))])]),
    el("tbody", {}, [...rows, routineRow]),
  ]);
  const weekHint = rows.length ? "% sobre el capital total de cada tipo de cuenta · Rutina: preparación, mitad del día, cierre" : "Todavía no operaste esta semana · Rutina: preparación, mitad del día, cierre";

  // Para completar: operaciones reales de los últimos 14 días a las que les falta info para las estadísticas.
  const accById = Object.fromEntries((await listStageAccounts(ctx.stage.id, { includeArchived: true })).map((a) => [a.id, a]));
  // Solo cuenta lo que se carga o importa desde que existe esta lista (no lo viejo).
  let meta0 = await getMeta();
  if (!meta0?.todoSince) { meta0 = { ...(meta0 || {}), todoSince: new Date().toISOString() }; await putMeta(meta0); }
  const fromMs = Date.parse(meta0.todoSince);
  const since = Date.now() - 14 * 864e5;
  const recent = trades.filter((t) => t.context !== "BACKTEST" && !t.isDraft && t.lifecycle === "CLOSED" && Date.parse(t.createdAt) >= fromMs && Date.parse(t.openedAt || t.createdAt) >= since)
    .sort((a, b) => String(b.openedAt || b.createdAt).localeCompare(String(a.openedAt || a.createdAt)));
  const pending = [];
  for (const t of []) { // ya no se muestra: no hace falta revisar cada trade (ni sus capturas)
    const miss = [];
    if (!t.process?.emotion) miss.push("cómo estabas");
    if (!t.process?.plan) miss.push("plan");
    try { if (!(await listTradeImages(t.id)).length) miss.push("captura"); } catch {}
    if (miss.length) pending.push({ t, miss });
  }
  const fmtMoney = (v, cur) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2).replace(".", ",") + " " + (cur || "");
  const todoList = pending.length ? el("div", { className: "todo-list" }, [
    ...pending.slice(0, 6).map(({ t, miss }) => {
      const d = new Date(t.openedAt || t.createdAt);
      const acc = accById[t.accountId];
      const net = Number(t.netPnl);
      return el("button", { type: "button", className: "todo-row", onclick: () => go("trade/" + t.id) }, [
        el("span", { className: "todo-when", text: `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}` }),
        el("span", { className: "todo-what" }, [
          el("strong", { text: `${t.asset || "—"} ${t.direction === "LONG" ? "long" : t.direction === "SHORT" ? "short" : ""}` }),
          el("small", { text: acc ? shortName(acc.name) : "" }),
        ]),
        el("span", { className: "todo-pnl " + (net > 0 ? "is-win" : net < 0 ? "is-loss" : ""), text: Number.isFinite(net) ? (isR() ? fmtResult(net, acc, { noPct: true }) : fmtMoney(net, acc?.currency)) : "—" }),
        el("span", { className: "todo-miss", text: "Falta: " + miss.join(", ") }),
      ]);
    }),
    pending.length > 6 ? el("p", { className: "meta", text: `y ${pending.length - 6} más en Historial.` }) : null,
  ]) : null;

  const message = doneToday
    ? "Hoy ya registraste. Así se construye el sistema."
    : "Un registro hoy, aunque sea un NO TRADE, ya cuenta.";

  // Respaldo: los datos viven en este navegador. Recordatorio cada 7 días.
  const meta = await getMeta();
  const lastBackup = meta?.lastBackupAt ? Date.parse(meta.lastBackupAt) : NaN;
  const days = Number.isFinite(lastBackup) ? Math.floor((Date.now() - lastBackup) / 86400000) : null;
  const backupBanner = records.length && (days == null || days >= 7) ? el("div", { className: "pulse-backup", role: "status" }, [
    el("span", { text: days == null
      ? "Tus registros viven solo en este navegador y todavía no tenés un respaldo. Bajalo ahora: es un archivo y lo podés restaurar en Configuración."
      : `Hace ${days} días que no guardás un respaldo. Bajalo ahora para no arriesgar tus registros.` }),
    el("button", { type: "button", text: "Descargar respaldo", onclick: async (e) => {
      e.currentTarget.disabled = true;
      try { await downloadExport(); toast("Respaldo descargado. Guardalo en una carpeta segura (Drive, OneDrive…).", { tone: "ok", timeout: 5000 }); window.dispatchEvent(new HashChangeEvent("hashchange")); }
      catch (err) { toast("No se pudo descargar: " + err.message, { tone: "error" }); e.currentTarget.disabled = false; }
    } }),
  ]) : null;

  // Tus peores momentos: salen solos de tus trades reales. Si ahora mismo estás en uno, avisa arriba.
  const wm = worstMoments(trades);
  const nowCtx = currentContext(trades);
  const pctW = (v) => Math.round(v * 100) + "%";
  const active = wm.worst.filter((w) => w.now(nowCtx));
  const worstBox = wm.worst.length ? el("div", { className: "pulse-backup", role: "status" }, [
    el("span", {}, [
      el("strong", { text: active.length ? "Ojo: ahora estás en uno de tus peores momentos. " : "Tus peores momentos para operar: " }),
      ...wm.worst.slice(0, 3).map((w) => el("span", { text: `${w.now(nowCtx) ? "▶ " : "· "}${w.label}: ganás el ${pctW(w.winRate)} (${w.n} trades). ` })),
      el("small", { text: `Tu promedio: ${pctW(wm.base)} en ${wm.n} trades reales.` }),
    ]),
  ]) : null;

  const reviewBtn = el("button", { type: "button", className: "pulse-review", onclick: () => openWeeklyReview(ctx) }, [
    el("strong", { text: "Revisión semanal" }),
    el("span", { text: today.getDay() === 0 || today.getDay() === 1 ? "Es buen momento: cerrá la semana" : "Resumen para que te lo explique la IA" }),
  ]);

  return el("section", { className: "panel pulse" }, [
    el("div", { className: "pulse-head" }, [
      el("div", {}, [
        el("p", { className: "pulse-date", text: longDate() }),
        el("h1", { className: "pulse-hello", text: greetingLine(ctx.meta) }),
      ]),
    ]),
    el("p", { className: "pulse-message", text: message }),
    backupBanner,
    worstBox,
    el("div", { className: "pulse-actions" }, [
      quickCard("+ Trade", "Operación real o demo", "nuevo/trade", "is-gold"),
      quickCard("+ Backtest", "WIN / LOSS / BE en segundos", "backtesting?quick=bt", ""),
      quickCard("No trade", "Estudié y no había entrada", "backtesting?quick=nt", ""),
      quickCard("Importar operaciones", "Tradovate · Vantage · MT5", "importar", ""),
    ]),
    el("div", { className: "pulse-grid" }, [
      el("div", { className: "pulse-box" }, [
        el("h2", { text: "Tu semana" }),
        el("div", { className: "wk-wrap" }, [weekTable]),
        el("p", { className: "meta wk-hint", text: weekHint }),
      ]),
      el("div", { className: "pulse-box" }, [
        // "Para completar" se sacó (16/12/2026): Maca importa todo por CSV y no completa trade por trade.
        // Cómo estaba y si respetó el plan salen del cierre del día (ya se usan en Estadísticas).
        reviewBtn,
      ]),
    ]),
  ]);
}

async function openWeeklyReview(ctx) {
  let monday = mondayOf();
  const lastMonday = new Date(monday); lastMonday.setDate(lastMonday.getDate() - 7);
  const today = new Date();
  // Domingo o lunes: por defecto la semana que se cierra.
  if (today.getDay() === 1) monday = lastMonday;
  const body = el("div", { className: "review-body" });
  const pick = el("div", { className: "chips", role: "group", "aria-label": "Semana" });
  const options = [["Esta semana", mondayOf()], ["Semana pasada", lastMonday]];
  let current = null;
  const err = el("p", { className: "err", role: "alert" });
  async function load(m) {
    err.textContent = "";
    try {
      current = await buildWeeklyReview(ctx.stage.id, m);
      const s = current.summary;
      [...pick.children].forEach((b) => { const on = b.dataset.t === String(m.getTime()); b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
      body.replaceChildren(
        el("p", { className: "hint", text: s.range }),
        el("div", { className: "review-kpis" }, [
          kpi(s.real.n, "trades", s.real.n ? `${s.real.w}G / ${s.real.l}P · ${s.real.rTotal == null ? "—" : (s.real.rTotal > 0 ? "+" : "") + s.real.rTotal.toFixed(1) + "R"}` : ""),
          kpi(s.bt.n, "backtests", s.bt.n ? `winrate ${s.bt.winrate}` : ""),
          kpi(s.noTrade, "no trade", ""),
          kpi(`${s.withProcess}/${s.total}`, "con proceso", s.total && s.withProcess < s.total ? "Completalo para un mejor análisis" : ""),
        ]),
        el("div", { className: "review-days" }, [
          el("strong", { text: "Mis días" }),
          el("p", { text: `Preparación: ${s.daily.prep} días · dormí bien ${s.daily.slept} · tranquila ${s.daily.calm} · yoga ${s.daily.yoga} · meditación ${s.daily.meditation}` }),
          el("p", { text: `Mitad del día: ${s.daily.mid} revisiones · venía respetando el plan ${s.daily.midPlan} de ${s.daily.mid}${s.daily.mid ? " · marqué: " + s.daily.midFlags : ""}` }),
          el("p", { text: `Cierre: ${s.daily.close} días · respeté el plan ${s.daily.closePlan} de ${s.daily.close}${s.daily.close ? " · sentí: " + s.daily.felt : ""}` }),
        ]),
        el("p", { className: "hint", text: "El archivo trae tus datos y un pedido listo para la IA: explicación en criollo, breve, separando resultado de proceso. Descargalo y subilo a Claude o ChatGPT, o copialo y pegalo directo en el chat." }),
      );
    } catch (e) { err.textContent = e.message; }
  }
  for (const [label, m] of options) {
    const b = el("button", { type: "button", className: "chip", text: label });
    b.dataset.t = String(m.getTime());
    b.addEventListener("click", () => load(m));
    pick.append(b);
  }
  const download = el("button", { type: "button", text: "Descargar archivo" });
  download.addEventListener("click", () => {
    if (!current) return;
    const blob = new Blob([current.markdown], { type: "text/markdown;charset=utf-8" });
    const a = el("a", { href: URL.createObjectURL(blob), download: current.filename });
    document.body.append(a); a.click(); a.remove();
    toast("Revisión descargada. Subila a Claude o ChatGPT.", { tone: "ok", timeout: 4000 });
  });
  const copy = el("button", { type: "button", className: "ghost", text: "Copiar para pegar en la IA" });
  copy.addEventListener("click", async () => {
    if (!current) return;
    try { await navigator.clipboard.writeText(current.markdown); toast("Copiado. Pegalo en Claude o ChatGPT.", { tone: "ok" }); }
    catch (_) { toast("No se pudo copiar. Usá Descargar archivo.", { tone: "error" }); }
  });
  const close = el("button", { type: "button", className: "ghost", text: "Cerrar" });
  const dialog = el("dialog", { className: "rgm-dialog is-wide review-dialog", "aria-labelledby": "review-title" }, [
    el("h2", { id: "review-title", text: "Revisión semanal" }), pick, body, err,
    el("div", { className: "row-actions" }, [close, copy, download]),
  ]);
  close.addEventListener("click", () => { dialog.close(); dialog.remove(); });
  dialog.addEventListener("cancel", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  await load(monday);
}

function kpi(value, label, note) {
  return el("div", { className: "review-kpi" }, [el("strong", { text: String(value) }), el("span", { text: label }), note ? el("small", { text: note }) : null]);
}
