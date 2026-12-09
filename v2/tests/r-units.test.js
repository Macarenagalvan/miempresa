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
}
