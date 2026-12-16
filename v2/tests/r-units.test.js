import './test-safety.js';
import { oneR, toR, toPct, tradeR, rGoals, positionSize } from "../js/domain/r-units.js";

export async function run() {
  const check = (ok, text) => { if (!ok) throw new Error("R units: " + text); };
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const acc = { id: "a", initialAmount: 25000, riskPerTrade: 100, currency: "USD" };

  check(oneR(acc) === 100, "1R de la cuenta");
  check(oneR({ ...acc, riskPerTrade: "" }) === null && oneR({ ...acc, riskPerTrade: 0 }) === null, "sin 1R");
  check(toR(250, acc) === 2.5 && toR(-100, acc) === -1, "dinero a R");
  check(toR(100, { initialAmount: 1000 }) === null, "sin 1R no convierte");
  check(near(toPct(250, acc), 1), "% de la cuenta");
  check(tradeR({ netPnl: -50 }, acc) === -0.5 && tradeR({ netPnl: null }, acc) === null, "R de una operación");

  const g = rGoals({ account: { ...acc, targetBalance: 26250, floorBalance: 24000 }, balance: 25450 });
  check(near(g.profitR, 4.5), "R ganados");
  check(near(g.goal.leftR, 8) && g.goal.winsNeeded === 4 && !g.goal.reached, "faltan 8R = 4 trades de 2R");
  check(near(g.floor.roomR, 14.5) && g.floor.lossesLeft === 14 && !g.floor.danger, "colchón");
  check(near(g.oneRPct, 0.4), "1R en %");

  const reached = rGoals({ account: { ...acc, targetBalance: 26000 }, balance: 26100 });
  check(reached.goal.reached && reached.goal.winsNeeded === 0, "meta alcanzada");

  const fromCh = rGoals({ account: acc, balance: 25000, challenge: { profitTargetPct: 5, maxDrawdownPct: 4, maxDailyLossPct: 2 } });
  check(near(fromCh.goal.targetBalance, 26250) && fromCh.goal.source === "challenge", "meta del challenge");
  check(near(fromCh.floor.roomR, 10) && near(fromCh.daily.r, 5), "piso y diario del challenge");

  const danger = rGoals({ account: { ...acc, floorBalance: 24800 }, balance: 25000 });
  check(danger.floor.danger && danger.floor.lossesLeft === 2, "colchón chico avisa");
  check(rGoals({ account: { initialAmount: 1000 }, balance: 1100 }).goal === null, "sin 1R no hay metas");

  const mnq = positionSize({ riskAmount: 100, stopPoints: 25, pointValue: 2 });
  check(mnq.size === 2 && !mnq.tooBig && mnq.realRisk === 100, "MNQ 25 pts = 2 contratos");
  const odd = positionSize({ riskAmount: 100, stopPoints: 30, pointValue: 2 });
  check(odd.size === 1 && near(odd.realR, 0.6), "redondea hacia abajo");
  const big = positionSize({ riskAmount: 75, stopPoints: 50, pointValue: 2 });
  check(big.tooBig && big.usedSize === 1 && near(big.realR, 100 / 75) && near(big.maxStopForMin, 37.5), "stop grande para 1 contrato");
  const cfd = positionSize({ riskAmount: 10, stopPoints: 40, pointValue: 1, step: 0.01 });
  check(near(cfd.size, 0.25), "NAS100 lotes con decimales");
  check(positionSize({ riskAmount: 100, stopPoints: 0, pointValue: 2 }) === null, "stop 0 inválido");
  await runLucid();
}

export async function runLucid() {
  const { lucidFlexSuggestion } = await import("../js/domain/r-units.js");
  const check = (ok, text) => { if (!ok) throw new Error("Lucid: " + text); };
  const ev = { name: "LFE02597421420004", initialAmount: 25000 };
  const s0 = lucidFlexSuggestion(ev, []);
  check(s0.targetBalance === 26250 && s0.floorBalance === 24000, "challenge nuevo");
  const s1 = lucidFlexSuggestion(ev, [{ date: "2026-12-01T15:00:00Z", amount: 600 }, { date: "2026-12-02T15:00:00Z", amount: -300 }]);
  check(s1.floorBalance === 24600, "el piso sube con el mejor cierre");
  const s2 = lucidFlexSuggestion(ev, [{ date: "2026-12-01T15:00:00Z", amount: 1500 }]);
  check(s2.floorBalance === 25100, "se congela en inicial + 100");
  const f = lucidFlexSuggestion({ name: "LFF02597421420001", initialAmount: 25000 }, []);
  check(f.kind === "FUNDED" && f.targetBalance === 27000, "fondeada: meta del retiro máximo");
  // Panel de Lucid (Daily EOD 25K): mejor cierre 25.345 → mínimo 24.345, meta 26.250, diario 600.
  const d = lucidFlexSuggestion({ name: "LDE02597421420001", initialAmount: 25000 }, [{ date: "2026-12-03T15:00:00Z", amount: 345 }, { date: "2026-12-04T15:00:00Z", amount: -170 }]);
  check(d.kind === "DAILY_EVAL" && d.targetBalance === 26250 && d.floorBalance === 24345 && d.dailyLoss === 600, "Daily EOD 25K");
  const { rGoals } = await import("../js/domain/r-units.js");
  const gd = rGoals({ account: { initialAmount: 25000, riskPerTrade: 100, targetBalance: d.targetBalance, floorBalance: d.floorBalance, dailyLossAmount: 600 }, balance: 25175 });
  check(Math.abs(gd.goal.leftR - 10.75) < 1e-9 && Math.abs(gd.floor.roomR - 8.3) < 1e-9 && gd.daily.r === 6, "Daily como en Lucid: faltan 1.075, colchón 830");
  check(lucidFlexSuggestion({ name: "Vantage", initialAmount: 500 }, []) === null, "otras cuentas no");
  await runConsistency();
}

export async function runConsistency() {
  const { rGoals, consistencyStatus, bestDayProfit, lucidFlexSuggestion } = await import("../js/domain/r-units.js");
  const check = (ok, text) => { if (!ok) throw new Error("Consistencia: " + text); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) < e;
  check(lucidFlexSuggestion({ name: "LDE02597421420001", initialAmount: 25000 }, []).consistencyPct === 40, "Daily 40%");
  check(lucidFlexSuggestion({ name: "LFE02597421420004", initialAmount: 25000 }, []).consistencyPct === 50, "Flex eval 50%");
  check(lucidFlexSuggestion({ name: "LFF02597421420001", initialAmount: 25000 }, []).consistencyPct === null, "fondeada sin consistencia");
  check(bestDayProfit([{ date: "2026-12-10T15:00:00", amount: 800 }, { date: "2026-12-10T17:00:00", amount: 465 }, { date: "2026-12-11T15:00:00", amount: 40 }]) === 1265, "mejor día suma el día");
  check(bestDayProfit([]) === null, "sin operaciones");
  // Caso Daily 001: ganancia 1.305, mejor día 1.265, máx. 40% → necesita 3.162,50, faltan 1.857,50.
  const c = consistencyStatus({ profit: 1305, bestDay: 1265, limitPct: 40 });
  check(!c.ok && near(c.ratioPct, 96.93) && near(c.neededProfit, 3162.5) && near(c.leftAmount, 1857.5), "Daily 001");
  const acc = { initialAmount: 25000, riskPerTrade: 100, targetBalance: 26250, consistencyPct: 40, bestDayProfit: 1265 };
  const g = rGoals({ account: acc, balance: 26305 });
  check(!g.goal.reached && g.goal.targetReached && g.goal.byConsistency, "meta de saldo sí, consistencia no");
  check(near(g.goal.leftR, 18.575) && g.goal.winsNeeded === 10 && near(g.consistency.leftR, 18.575), "faltan 18,6R");
  check(g.goal.progress < 0.5, "la barra no se llena");
  const ok = rGoals({ account: { ...acc, bestDayProfit: 500 }, balance: 26305 });
  check(ok.goal.reached && ok.consistency.ok, "pasa con mejor día chico");
  const notYet = rGoals({ account: { ...acc, bestDayProfit: 300 }, balance: 25500 });
  check(!notYet.goal.byConsistency && near(notYet.goal.leftR, 7.5) && notYet.consistency.ok === false && near(notYet.consistency.leftAmount, 250), "si falta más meta que consistencia, manda la meta");
  const exact = rGoals({ account: { ...acc, bestDayProfit: 500 }, balance: 26250 });
  check(exact.goal.reached && exact.consistency.ok, "40% exacto pasa");
  check(rGoals({ account: { ...acc, consistencyPct: null }, balance: 26305 }).goal.reached, "sin regla, como antes");
  check(rGoals({ account: { ...acc, bestDayProfit: null }, balance: 26305 }).consistency === null, "sin días positivos no hay regla");
}
