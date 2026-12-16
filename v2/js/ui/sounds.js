// Sonidos cortos y suaves, armados por la página (Web Audio): sin archivos, sin costo.
// Silencio: botón en el encabezado; se guarda en este navegador.
import { el } from "./render.js";

const KEY = "rgm.sound.muted";
let ctx = null;
export const isMuted = () => localStorage.getItem(KEY) === "1";
function setMuted(v) { localStorage.setItem(KEY, v ? "1" : "0"); }

function audio() {
  if (isMuted()) return null;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch { return null; }
}

// Una nota: seno suave con subida y caída rápidas (sin chasquidos).
function note(freq, at, dur, vol = 0.05, type = "sine") {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

export const sounds = {
  click: () => note(1400, 0, 0.035, 0.018, "triangle"),
  enter: () => { note(523, 0, 0.35, 0.035); note(784, 0.09, 0.45, 0.03); },
  win: () => { note(659, 0, 0.18, 0.04); note(880, 0.08, 0.22, 0.04); note(1319, 0.16, 0.4, 0.03); },
  loss: () => { note(392, 0, 0.25, 0.035); note(311, 0.12, 0.4, 0.03); },
  saved: () => { note(880, 0, 0.12, 0.035); note(1175, 0.06, 0.25, 0.03); },
};

/** Sonido al guardar o importar operaciones: ganadora, perdedora o neutro. */
export function playResult(net) {
  const n = Number(String(net ?? "").replace(",", "."));
  if (Number.isFinite(n) && n > 0) sounds.win();
  else if (Number.isFinite(n) && n < 0) sounds.loss();
  else sounds.saved();
}

let mounted = false;
/** Clic suave en botones, sonido de entrada (con el primer toque: el navegador no deja sonar antes) y botón de silencio. */
export function mountSounds() {
  if (mounted) return; mounted = true;
  document.addEventListener("pointerdown", (e) => {
    if (!sessionStorage.getItem("rgm.sound.entered")) { sessionStorage.setItem("rgm.sound.entered", "1"); sounds.enter(); return; }
    if (e.target.closest("button, a, summary, [role=button]") && !e.target.closest("#sound-toggle")) sounds.click();
  }, { capture: true, passive: true });
  const host = document.querySelector("header.top");
  if (!host || document.getElementById("sound-toggle")) return;
  const btn = el("button", { type: "button", id: "sound-toggle", className: "unit-btn" });
  const paint = () => { btn.textContent = isMuted() ? "🔇" : "🔊"; btn.title = isMuted() ? "Sonidos apagados: tocá para prenderlos" : "Sonidos prendidos: tocá para silenciar"; btn.setAttribute("aria-pressed", String(!isMuted())); };
  btn.addEventListener("click", () => { setMuted(!isMuted()); paint(); if (!isMuted()) sounds.saved(); });
  paint();
  const quick = host.querySelector(".top-quick");
  if (quick) host.insertBefore(btn, quick); else host.append(btn);
}
