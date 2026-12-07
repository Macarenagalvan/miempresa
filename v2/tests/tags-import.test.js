import './test-safety.js';
import { importBacktest } from "../js/domain/backtest-import.js";
import { listTrades, getTrade } from "../js/storage/repos/trades.js";
import { ensureJournalSeed } from "../js/domain/stage.js";
import { parseTagsFile, matchTags, applyTags } from "../js/domain/tags-import.js";

const assert = (ok, message) => { if (!ok) throw new Error(message); };
const throws = (fn, message) => { let failed = false; try { fn(); } catch { failed = true; } assert(failed, message); };
const file = (items) => JSON.stringify({ format: "maca-tags", version: 1, items });

export async function run() {
  const ok = { asset: "nas 100", direction: "SHORT", openedAt: "2026-11-26T10:45:00-05:00", entry: 26251.55, session: "NY_AM", tags: { model: "A_REVERSAL", trigger: "CHOCH_FVG" } };
  const parsed = parseTagsFile(file([ok]));
  assert(parsed[0].asset === "NAS100" && parsed[0].tags.model === "A_REVERSAL", "No normalizó la ficha");
  throws(() => parseTagsFile("{"), "Aceptó JSON roto");
  throws(() => parseTagsFile(JSON.stringify({ format: "otro", version: 1, items: [ok] })), "Aceptó otro formato");
  throws(() => parseTagsFile(file([])), "Aceptó lista vacía");
  throws(() => parseTagsFile(file([{ ...ok, tags: { model: "X" } }])), "Aceptó etiqueta inválida");
  throws(() => parseTagsFile(file([{ ...ok, tags: {} }])), "Aceptó ficha sin etiquetas");
  throws(() => parseTagsFile(file([{ ...ok, openedAt: "2026-11-26T10:45:00" }])), "Aceptó hora sin zona");
  throws(() => parseTagsFile(file([{ ...ok, pnl: 5 }])), "Aceptó campo extra");
  throws(() => parseTagsFile(file([{ ...ok, direction: "UP" }])), "Aceptó dirección inválida");

  // Trade real y su copia de Backtesting con la misma entrada: gana el real.
  {
    const item = parseTagsFile(file([{ ...ok, asset: "MNQ", entry: 26576 }]))[0];
    const realT = { id: "r1", asset: "MNQ", direction: "SHORT", entry: 26575.75, openedAt: "2026-11-26T15:45:10Z", lifecycle: "CLOSED", context: "FUNDED" };
    const copy = { id: "b1", asset: "MNQ", direction: "SHORT", entry: 26576, openedAt: "2026-11-26T15:45:00Z", lifecycle: "CLOSED", context: "BACKTEST", sourceRef: { kind: "BACKTEST_JSON" }, tags: { model: "A_REVERSAL" } };
    const [m1] = matchTags([copy, realT], [item]);
    assert(m1.status === "MATCH" && m1.trade.id === "r1" && !m1.backtest && !m1.replaces, "Eligió la copia de Backtesting en vez del trade real");
    const [m2] = matchTags([copy], [item]);
    assert(m2.status === "MATCH" && m2.trade.id === "b1" && m2.backtest === true, "Sin trade real no avisó que es la copia de Backtesting");
  }

  const { stage } = await ensureJournalSeed();
  const stamp = Date.now().toString(36);
  const asset = "TAGI" + stamp.slice(-5).toUpperCase();
  const base = { asset, direction: "SHORT", closedAt: "2026-11-26T12:00:00-05:00", initialSL: 110, tp: 90, exit: 110, netPnl: -50, strategy: "MACA", result: "LOSS", note: "tags import test" };
  const a = await importBacktest(JSON.stringify({ format: "maca-backtest", version: 1, importId: `ti-${stamp}-a`, backtest: { ...base, openedAt: "2026-11-26T10:45:30-05:00", entry: 105 } }), stage.id);
  // Dos trades a la misma hora: solo la entrada los separa.
  const b1 = await importBacktest(JSON.stringify({ format: "maca-backtest", version: 1, importId: `ti-${stamp}-b1`, backtest: { ...base, openedAt: "2026-11-26T11:30:00-05:00", entry: 100 } }), stage.id);
  await importBacktest(JSON.stringify({ format: "maca-backtest", version: 1, importId: `ti-${stamp}-b2`, backtest: { ...base, openedAt: "2026-11-26T11:31:00-05:00", entry: 101, initialSL: 111, exit: 111 } }), stage.id);

  const items = parseTagsFile(file([
    { ...ok, asset, openedAt: "2026-11-26T10:48:00-05:00", entry: undefined },
    { ...ok, asset, openedAt: "2026-11-26T11:30:00-05:00", entry: 100 },
    { ...ok, asset, openedAt: "2026-11-26T11:30:30-05:00", entry: undefined },
    { ...ok, asset, openedAt: "2026-11-26T10:52:00-05:00" },
    { ...ok, asset, direction: "LONG", openedAt: "2026-11-26T10:45:00-05:00" },
    { ...ok, asset, openedAt: "2026-11-26T16:45:00-05:00", entry: 105 },
    { ...ok, asset, openedAt: "2026-11-26T10:45:00-05:00", entry: 300 },
  ]));
  const rows = matchTags(await listTrades(), items);
  assert(rows[0].status === "MATCH" && rows[0].trade.id === a.id && !rows[0].replaces, "No encontró el trade a 2,5 min");
  assert(rows[1].status === "MATCH" && rows[1].trade.id === b1.id, "La entrada no desempató");
  assert(rows[2].status === "AMBIGUOUS" && rows[2].count === 2, "Sin entrada y a la misma distancia debería ser ambiguo");
  assert(rows[3].status === "NOT_FOUND", "Fuera de ±5 min no debería coincidir");
  assert(rows[4].status === "NOT_FOUND", "Otra dirección no debería coincidir");
  assert(rows[5].status === "MATCH" && rows[5].trade.id === a.id, "Con entrada debería encontrarlo aunque la hora esté corrida 6 h");
  assert(rows[6].status === "NOT_FOUND", "Una entrada distinta no debería coincidir");

  // Precio distinto (spread del broker) pero un único trade de ese activo y dirección en ±36 h → se usa ese.
  const solo = "TAGS" + stamp.slice(-5).toUpperCase();
  const c = await importBacktest(JSON.stringify({ format: "maca-backtest", version: 1, importId: `ti-${stamp}-c`, backtest: { ...base, asset: solo, openedAt: "2026-11-26T22:58:00+01:00", closedAt: "2026-11-26T23:30:00+01:00", entry: 60880, initialSL: 61005, tp: 60522, exit: 61005 } }), stage.id);
  const soloRows = matchTags(await listTrades(), parseTagsFile(file([{ ...ok, asset: solo, openedAt: "2026-11-26T16:58:00-05:00", entry: 60851.37 }])));
  assert(soloRows[0].status === "MATCH" && soloRows[0].approx && soloRows[0].trade.id === c.id, "Con un solo trade del activo en ±36 h debería encontrarlo aunque el precio difiera");

  const saved = await applyTags(rows);
  assert(saved === 3, "Debería guardar 3, guardó " + saved);
  const stored = await getTrade(a.id);
  assert(stored.tags.model === "A_REVERSAL" && stored.tags.trigger === "CHOCH_FVG", "No guardó las etiquetas");
  assert(stored.session === "NY_AM", "No completó la sesión vacía");
  const again = matchTags(await listTrades(), items.slice(0, 1));
  assert(again[0].replaces === true, "No avisa que reemplaza etiquetas");
  console.log("Etiquetas para trades existentes: validación del archivo, emparejamiento por precio de entrada o ±5 min, desempate, ambiguos y guardado OK");
}
