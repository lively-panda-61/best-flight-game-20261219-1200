// input-controls.js — keyboard + mouse flight controls.
// Arrows pitch/bank, A/D rudder, Shift/Ctrl or W/S throttle, F flaps,
// B brake, X drop crate, C camera, P pause, M mute, R restart.
export function createInput(canvas, hooks) {
  const keys = new Set();
  const mouse = { active: false, pitch: 0, roll: 0 };
  const state = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 };

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (k === "f") hooks.onFlaps();
    if (k === "x") hooks.onDrop();
    if (k === "c") hooks.onCamera();
    if (k === "p" || k === "escape") hooks.onPause();
    if (k === "m") hooks.onMute();
    if (k === "r") hooks.onRestart();
    if (k === "enter") hooks.onConfirm();
    if (k === "t") hooks.onTimeOfDay();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());

  canvas.addEventListener("pointerdown", (e) => {
    mouse.active = true;
    canvas.setPointerCapture(e.pointerId);
    hooks.onConfirm();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!mouse.active) return;
    const rect = canvas.getBoundingClientRect();
    mouse.roll = ((e.clientX - rect.left) / rect.width - 0.5) * 2.4;
    mouse.pitch = (0.5 - (e.clientY - rect.top) / rect.height) * 2.0;
  });
  const release = () => { mouse.active = false; mouse.pitch = 0; mouse.roll = 0; };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  function poll() {
    const has = (...ks) => ks.some((k) => keys.has(k));
    state.pitch =
      (has("arrowup") ? 1 : 0) + (has("arrowdown") ? -1 : 0) +
      (mouse.active ? clampInput(mouse.pitch) : 0);
    state.roll =
      (has("arrowright") ? 1 : 0) + (has("arrowleft") ? -1 : 0) +
      (mouse.active ? clampInput(mouse.roll) : 0);
    state.yaw = (has("d") ? 1 : 0) + (has("a") ? -1 : 0);
    state.throttleDelta =
      (has("shift", "w") ? 1 : 0) + (has("control", "s") ? -1 : 0);
    state.pitch = clampInput(state.pitch);
    state.roll = clampInput(state.roll);
    return state;
  }

  return { poll, keys, isBraking: () => keys.has("b") || keys.has(" ") };
}

function clampInput(v) { return Math.min(1, Math.max(-1, v)); }

export const CONTROL_HELP = [
  ["↑ / ↓", "Pitch nose up / down"],
  ["← / →", "Bank left / right (turn)"],
  ["A / D", "Rudder / ground steering"],
  ["Shift / Ctrl or W / S", "Throttle up / down"],
  ["Mouse drag", "Steer pitch + bank"],
  ["F", "Flaps (slower stall, shorter landing)"],
  ["B or Space", "Wheel brake"],
  ["X", "Drop the mail crate"],
  ["C", "Chase / cockpit camera"],
  ["T", "Time of day"],
  ["P", "Pause"],
  ["M", "Mute"],
  ["R", "Restart sortie"],
];
