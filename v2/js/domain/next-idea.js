// Consejo para la próxima idea, por cuenta. Reglas acordadas con Maca (16/12/2026), en orden de prioridad:
// 1) ya llegó a un límite → no operes en esta cuenta
// 2) colchón de 3R o menos → medio R o no operes
// 3) cerca del límite del día o de la semana → medio R, o esperá a mañana
// 4) faltan 2R o menos para pasar/retirar → 1R normal, una buena idea y listo
// 5) colchón de 10R o más y semana positiva → 1R normal
// 6) el resto → 1R normal
// goals: lo que devuelve rGoals(); checks: los de loadDayStatus() para esa cuenta; week: resultado de la semana (dinero).
export function nextIdea({ goals, checks = [], week = null }) {
  const stop = checks.find((c) => c.state === "stop");
  if (stop) return { tone: "stop", icon: "⛔", text: "No operes en esta cuenta", why: "Llegó a un límite." };
  const room = goals?.floor?.roomR;
  if (room != null && room <= 3) return { tone: "danger", icon: "🔴", text: "Medio R o no operes", why: "Protegé la cuenta: queda poco colchón." };
  const near = checks.find((c) => c.state === "warn");
  if (near) return { tone: "warn", icon: "🟡", text: "Medio R, o esperá a mañana", why: "Estás cerca de un límite." };
  const left = goals?.goal && !goals.goal.reached ? goals.goal.leftR : null;
  if (left != null && left <= 2) return { tone: "ok", icon: "🟢", text: "1R normal", why: "Una buena idea y listo; no fuerces." };
  if (room != null && room >= 10 && week != null && week > 0) return { tone: "ok", icon: "🟢", text: "1R normal", why: "Buen colchón y semana positiva." };
  if (goals?.oneR == null) return null; // sin 1R cargado no se puede aconsejar
  return { tone: "ok", icon: "🟢", text: "1R normal", why: "" };
}
