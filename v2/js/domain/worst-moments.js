// Tus peores momentos: grupos de trades reales donde ganás bastante menos que de costumbre.
// Todo sale de lo que ya registrás (hora, día, orden en el día). Se mide con el % de ganadoras (no depende de la moneda).
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const MIN_N = 10;       // menos de 10 trades no dice nada
export const GAP = 0.10;       // 10 puntos de % por debajo de tu promedio

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function realClosed(trades) {
  return trades.filter((t) => t.context !== "BACKTEST" && t.context !== "DEMO" && t.isDraft !== true && t.lifecycle === "CLOSED"
    && ["WIN", "LOSS"].includes(t.result) && Number.isFinite(Date.parse(t.openedAt || "")));
}

/** Marca a cada trade con su hora, día, número de trade del día y pérdidas seguidas antes (ese mismo día). */
export function annotate(trades) {
  const list = [...trades].sort((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt));
  const byDay = new Map();
  return list.map((t) => {
    const d = new Date(t.openedAt), k = ymd(d);
    const prev = byDay.get(k) || [];
    let lossesBefore = 0;
    for (let i = prev.length - 1; i >= 0 && prev[i].result === "LOSS"; i--) lossesBefore++;
    byDay.set(k, [...prev, t]);
    return { t, hour: d.getHours(), dow: d.getDay(), nthToday: prev.length + 1, lossesBefore };
  });
}

const RULES = [
  ...DIAS.map((name, i) => ({ key: "dow" + i, label: `Los ${name}`, test: (x) => x.dow === i, now: (c) => c.dow === i })),
  ...Array.from({ length: 24 }, (_, h) => ({ key: "h" + h, label: `Entre las ${pad(h)}:00 y las ${pad(h)}:59`, test: (x) => x.hour === h, now: (c) => c.hour === h })),
  { key: "after2", label: "Después de 2 pérdidas seguidas en el día", test: (x) => x.lossesBefore >= 2, now: (c) => c.lossesToday >= 2 },
  { key: "after1", label: "Después de una pérdida", test: (x) => x.lossesBefore >= 1, now: (c) => c.lossesToday >= 1 },
  { key: "nth4", label: "Del 4.º trade del día en adelante", test: (x) => x.nthToday >= 4, now: (c) => c.tradesToday >= 3 },
];

/** Devuelve tu % de ganadoras general y los peores grupos (de peor a menos malo). */
export function worstMoments(trades) {
  const items = annotate(realClosed(trades));
  const wins = items.filter((x) => x.t.result === "WIN").length;
  const base = items.length ? wins / items.length : null;
  if (base == null || items.length < MIN_N * 2) return { base, n: items.length, worst: [] };
  const worst = [];
  for (const r of RULES) {
    const g = items.filter(r.test);
    if (g.length < MIN_N || g.length === items.length) continue;
    const wr = g.filter((x) => x.t.result === "WIN").length / g.length;
    if (wr <= base - GAP) worst.push({ key: r.key, label: r.label, n: g.length, winRate: wr, now: r.now });
  }
  worst.sort((a, b) => a.winRate - b.winRate);
  return { base, n: items.length, worst };
}

/** Cómo está hoy: hora y día de ahora, trades y pérdidas seguidas de hoy. */
export function currentContext(trades, now = new Date()) {
  const k = ymd(now);
  const today = realClosed(trades).filter((t) => ymd(new Date(t.openedAt)) === k).sort((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt));
  let lossesToday = 0;
  for (let i = today.length - 1; i >= 0 && today[i].result === "LOSS"; i--) lossesToday++;
  return { hour: now.getHours(), dow: now.getDay(), tradesToday: today.length, lossesToday };
}
