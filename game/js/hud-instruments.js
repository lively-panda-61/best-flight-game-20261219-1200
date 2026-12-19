// hud-instruments.js — lit flight instruments: compass tape, speed and
// altitude tapes, artificial horizon, throttle/fuel/hull bars, minimap,
// objective marker, and the cockpit dashboard with round gauges.
import { headingDegrees, speedKnots, altitudeFeet, clamp, wrapAngle } from "./flight-model.js";
import { RUNWAY, TOWN, CARGO_ZONE, RINGS, groundHeight } from "./terrain.js";

const INK = "#eaf6ff";
const PANEL = "rgba(10,22,36,0.62)";
const ACCENT = "#ffd94d";

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = "rgba(150,210,255,0.45)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 13, colour = "#9fd3f2", align = "center") {
  ctx.fillStyle = colour;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

export function drawCompassTape(ctx, W, plane) {
  const w = Math.min(560, W * 0.52), x = W / 2 - w / 2, y = 14, h = 46;
  panel(ctx, x, y, w, h);
  const hdg = headingDegrees(plane);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 9); ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const px = W / 2 + (d - (hdg - Math.round(hdg / 5) * 5)) * (w / 150);
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? INK : "rgba(200,230,255,0.55)";
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(px, y + h - 8); ctx.lineTo(px, y + h - (major ? 22 : 15)); ctx.stroke();
    if (major) {
      const name = { 0: "N", 90: "E", 180: "S", 270: "W" }[deg] || String(deg / 10).padStart(2, "0");
      label(ctx, name, px, y + 21, name.length === 1 ? 19 : 15, name.length === 1 ? ACCENT : INK);
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 9, y + h + 1); ctx.lineTo(W / 2 + 9, y + h + 1); ctx.lineTo(W / 2, y + h - 10);
  ctx.closePath(); ctx.fillStyle = ACCENT; ctx.fill();
  label(ctx, `${String(Math.round(hdg)).padStart(3, "0")}°`, W / 2, y + h + 24, 17, INK);
}

function tape(ctx, x, y, w, h, value, step, format, title) {
  panel(ctx, x, y, w, h);
  label(ctx, title, x + w / 2, y + 20, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 26, w - 6, h - 32, 8); ctx.clip();
  const pxPerUnit = (h - 60) / (step * 6);
  const base = Math.round(value / step) * step;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const py = y + h / 2 + 8 - (v - value) * pxPerUnit;
    ctx.strokeStyle = "rgba(200,230,255,0.7)";
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 8, py); ctx.lineTo(x + 24, py); ctx.stroke();
    label(ctx, format(v), x + w - 8, py + 5, 14, INK, "right");
  }
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + h / 2 - 13, w - 8, 34, 8);
  ctx.fillStyle = "rgba(255,217,77,0.92)"; ctx.fill();
  label(ctx, format(Math.round(value)), x + w / 2, y + h / 2 + 11, 21, "#16202c");
}

export function drawSpeedAltitudeTapes(ctx, W, H, plane) {
  const h = Math.min(330, H * 0.46), y = H / 2 - h / 2;
  tape(ctx, 16, y, 104, h, speedKnots(plane), 20, (v) => String(v), "KNOTS");
  tape(ctx, W - 120, y, 104, h, Math.max(0, altitudeFeet(plane)), 200, (v) => v.toLocaleString("en-US"), "FEET");
  const vs = Math.round(plane.verticalSpeed * 196.85);
  panel(ctx, W - 120, y + h + 10, 104, 52);
  label(ctx, "VERT FT/MIN", W - 68, y + h + 30, 11);
  label(ctx, `${vs > 0 ? "+" : ""}${vs}`, W - 68, y + h + 54, 18, vs < -700 ? "#ff8a7a" : INK);
}

export function drawHorizon(ctx, x, y, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.5;
  ctx.fillStyle = "#3d8fd1"; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = "#8a6a44"; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(-r * 1.6, pitchPx - 1.6, r * 3.2, 3.2);
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(160,215,255,0.8)"; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = ACCENT; ctx.lineWidth = 4; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + r * 0.14);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + r * 0.14);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 3.6, 0, Math.PI * 2); ctx.fillStyle = ACCENT; ctx.fill();
}

function bar(ctx, x, y, w, frac, colour, title, valueText) {
  label(ctx, title, x, y + 4, 12, "#9fd3f2", "left");
  ctx.beginPath(); ctx.roundRect(x + 74, y - 9, w, 15, 7);
  ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 74, y - 9, Math.max(4, w * clamp(frac, 0, 1)), 15, 7);
  ctx.fillStyle = colour; ctx.fill();
  label(ctx, valueText, x + 82 + w, y + 4, 13, INK, "left");
}

export function drawSystemsPanel(ctx, H, plane) {
  const x = 16, y = H - 158, w = 330, h = 142;
  panel(ctx, x, y, w, h);
  bar(ctx, x + 16, y + 32, 168, plane.throttle, "#ffb84d", "THROTTLE", `${Math.round(plane.throttle * 100)}%`);
  bar(ctx, x + 16, y + 62, 168, plane.fuel / 100, plane.fuel < 22 ? "#ff6b57" : "#5ad17a", "FUEL", `${Math.round(plane.fuel)}%`);
  bar(ctx, x + 16, y + 92, 168, plane.hull / 100, plane.hull < 40 ? "#ff6b57" : "#57b8e8", "HULL", `${Math.round(plane.hull)}%`);
  const flags = [
    plane.flaps ? "FLAPS ▼" : "FLAPS —",
    plane.brake ? "BRAKE ON" : "BRAKE —",
    plane.stalled ? "⚠ STALL" : plane.airborne ? "AIRBORNE" : "ON GROUND",
  ];
  flags.forEach((f, i) => {
    label(ctx, f, x + 18 + i * 108, y + 126, 13,
      f.includes("STALL") ? "#ff6b57" : f.includes("—") ? "#7d99ad" : ACCENT, "left");
  });
}

export function drawMinimap(ctx, W, H, plane, objective, activeRing) {
  const size = 196, x = W - size - 16, y = H - size - 16;
  panel(ctx, x, y, size, size, 16);
  const scale = size / 9800;
  const mx = (wx) => x + size / 2 + wx * scale;
  const my = (wz) => y + size / 2 + wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, size - 8, size - 8, 13); ctx.clip();
  ctx.fillStyle = "#14506e"; ctx.fillRect(x, y, size, size);
  for (let gx = -16; gx <= 16; gx++) {
    for (let gz = -16; gz <= 16; gz++) {
      const wx = gx * 300, wz = gz * 300;
      const h = groundHeight(wx, wz);
      if (h < 2) continue;
      ctx.fillStyle = h > 300 ? "#9aa3a8" : h > 130 ? "#3e7d43" : "#63a854";
      ctx.fillRect(mx(wx) - 3.4, my(wz) - 3.4, 6.8, 6.8);
    }
  }
  // Runway, town, cargo zone, rings.
  ctx.strokeStyle = "#f4f6f8"; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mx(RUNWAY.x), my(RUNWAY.z - RUNWAY.length / 2));
  ctx.lineTo(mx(RUNWAY.x), my(RUNWAY.z + RUNWAY.length / 2));
  ctx.stroke();
  ctx.beginPath(); ctx.arc(mx(TOWN.x), my(TOWN.z), 5, 0, Math.PI * 2);
  ctx.fillStyle = "#ffd9a0"; ctx.fill();
  ctx.beginPath(); ctx.arc(mx(CARGO_ZONE.x), my(CARGO_ZONE.z), 7, 0, Math.PI * 2);
  ctx.strokeStyle = "#ff9d4d"; ctx.lineWidth = 2.6; ctx.stroke();
  RINGS.forEach((r, i) => {
    ctx.beginPath(); ctx.arc(mx(r.x), my(r.z), i === activeRing ? 6 : 4, 0, Math.PI * 2);
    ctx.strokeStyle = i === activeRing ? ACCENT : i < activeRing ? "#7dff9a" : "rgba(170,225,255,0.8)";
    ctx.lineWidth = 2.4; ctx.stroke();
  });
  if (objective) {
    const pulse = 9 + Math.sin(performance.now() / 240) * 2.4;
    ctx.beginPath(); ctx.arc(mx(objective.x), my(objective.z), pulse, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,217,77,0.75)"; ctx.lineWidth = 2; ctx.stroke();
  }
  // Plane wedge.
  ctx.save();
  ctx.translate(mx(plane.x), my(plane.z));
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fillStyle = "#ffffff"; ctx.fill();
  ctx.strokeStyle = "#c7432f"; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.restore();
  ctx.restore();
  label(ctx, "LUMEN COAST", x + size / 2, y + 20, 12, "#cfeaff");
  label(ctx, "N ↑", x + size - 24, y + 20, 12, ACCENT);
}

export function drawObjectiveBanner(ctx, W, sortie, objective, plane) {
  if (!objective) return;
  const dist = Math.hypot(plane.x - objective.x, plane.z - objective.z);
  const distText = dist > 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  const text = `✈ ${objective.title}  ·  ${distText}`;
  ctx.font = "800 21px system-ui, sans-serif";
  const w = ctx.measureText(text).width + 52;
  panel(ctx, W / 2 - w / 2, 92, w, 44, 22);
  label(ctx, text, W / 2, 121, 21, "#fff3cf");
  const mins = Math.floor(sortie.time / 60), secs = Math.floor(sortie.time % 60);
  label(ctx, `SCORE ${sortie.score}   ·   ${mins}:${String(secs).padStart(2, "0")}`,
    W / 2, 158, 15, "#cfeaff");
}

export function drawObjectiveMarker(ctx, W, H, plane, objective, projectFn) {
  if (!objective) return;
  const p = projectFn(objective.x, objective.y, objective.z);
  let mx, my, offscreen = false;
  if (p && p.x > 30 && p.x < W - 30 && p.y > 150 && p.y < H - 60) {
    mx = p.x; my = p.y;
  } else {
    offscreen = true;
    const bearing = Math.atan2(objective.x - plane.x, -(objective.z - plane.z));
    const rel = wrapAngle(bearing - plane.heading);
    mx = clamp(W / 2 + Math.sin(rel) * W * 0.4, 56, W - 56);
    my = clamp(H * 0.42 - Math.cos(rel) * 60, 170, H - 190);
  }
  const pulse = 1 + Math.sin(performance.now() / 260) * 0.12;
  ctx.save();
  ctx.translate(mx, my);
  ctx.scale(pulse, pulse);
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(13, 0); ctx.lineTo(0, 17); ctx.lineTo(-13, 0);
  ctx.closePath();
  ctx.strokeStyle = ACCENT; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, Math.PI * 2); ctx.fillStyle = ACCENT; ctx.fill();
  ctx.restore();
  if (offscreen) label(ctx, "OBJECTIVE", mx, my + 34, 12, ACCENT);
}

export function drawWarning(ctx, W, H, text, colour = "#ff6b57") {
  if (!text) return;
  ctx.font = "900 34px system-ui, sans-serif";
  const w = ctx.measureText(text).width + 56;
  ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, H * 0.3, w, 56, 14);
  ctx.fillStyle = "rgba(60,10,8,0.72)"; ctx.fill();
  ctx.strokeStyle = colour; ctx.lineWidth = 2.6; ctx.stroke();
  label(ctx, text, W / 2, H * 0.3 + 39, 34, "#ffe2dc");
}

function gauge(ctx, x, y, r, title, frac, text, colour = "#9fd3f2") {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#101c28"; ctx.fill();
  ctx.strokeStyle = "#5b7185"; ctx.lineWidth = 3.4; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i % 5 === 0 ? INK : "rgba(200,230,255,0.5)";
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93);
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = ACCENT; ctx.lineWidth = 4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fillStyle = "#d8e6f0"; ctx.fill();
  label(ctx, title, x, y + r * 0.52, 11, colour);
  label(ctx, text, x, y + r + 19, 15, INK);
}

/** Cockpit dashboard: glareshield, six lit gauges, yoke, windshield frame. */
export function drawCockpit(ctx, W, H, plane, time) {
  // Nose + prop blur ahead of the windshield.
  ctx.beginPath();
  ctx.moveTo(W / 2 - 120, H * 0.66);
  ctx.quadraticCurveTo(W / 2, H * 0.56, W / 2 + 120, H * 0.66);
  ctx.lineTo(W / 2 + 150, H * 0.78); ctx.lineTo(W / 2 - 150, H * 0.78);
  ctx.closePath();
  const nose = ctx.createLinearGradient(W / 2 - 130, 0, W / 2 + 130, 0);
  nose.addColorStop(0, "#a93222"); nose.addColorStop(0.5, "#e05a3c"); nose.addColorStop(1, "#8c2f20");
  ctx.fillStyle = nose; ctx.fill();
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.6, 190, 22, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(28,32,38,${0.14 + plane.throttle * 0.2})`; ctx.fill();
  const blade = Math.sin(time * (16 + plane.throttle * 50)) * 0.14;
  ctx.save(); ctx.translate(W / 2, H * 0.6); ctx.rotate(blade);
  ctx.fillStyle = "rgba(26,30,36,0.8)"; ctx.fillRect(-186, -4.5, 372, 9);
  ctx.fillStyle = ACCENT; ctx.fillRect(-186, -4.5, 26, 9); ctx.fillRect(160, -4.5, 26, 9);
  ctx.restore();
  // Dashboard slab.
  const dashY = H * 0.74;
  const grad = ctx.createLinearGradient(0, dashY, 0, H);
  grad.addColorStop(0, "#2c3a48"); grad.addColorStop(0.14, "#1a2634"); grad.addColorStop(1, "#0d1620");
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, dashY + 42);
  ctx.quadraticCurveTo(W / 2, dashY - 46, W, dashY + 42);
  ctx.lineTo(W, H); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = "rgba(150,210,255,0.35)"; ctx.lineWidth = 2; ctx.stroke();
  // Windshield pillars.
  ctx.strokeStyle = "#141f2a"; ctx.lineWidth = 30; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(6, H * 0.78); ctx.lineTo(W * 0.13, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 6, H * 0.78); ctx.lineTo(W * 0.87, 0); ctx.stroke();
  ctx.lineWidth = 20;
  ctx.beginPath(); ctx.moveTo(W * 0.13, 8); ctx.lineTo(W * 0.87, 8); ctx.stroke();
  // Gauges row.
  const gy = H * 0.862, r = Math.min(58, W * 0.045);
  const spread = r * 2.45;
  gauge(ctx, W / 2 - spread * 2.5, gy, r, "KNOTS", speedKnots(plane) / 180, `${Math.round(speedKnots(plane))} kt`);
  drawHorizon(ctx, W / 2 - spread * 1.5, gy, r, plane);
  label(ctx, "HORIZON", W / 2 - spread * 1.5, gy + r + 19, 15, INK);
  gauge(ctx, W / 2 - spread * 0.5, gy, r, "FEET", altitudeFeet(plane) / 5200,
    `${Math.round(Math.max(0, altitudeFeet(plane))).toLocaleString("en-US")} ft`);
  gauge(ctx, W / 2 + spread * 0.5, gy, r, "HEADING", headingDegrees(plane) / 360,
    `${String(Math.round(headingDegrees(plane))).padStart(3, "0")}°`);
  gauge(ctx, W / 2 + spread * 1.5, gy, r, "VERTICAL", 0.5 + plane.verticalSpeed / 26,
    `${Math.round(plane.verticalSpeed * 197)} fpm`);
  gauge(ctx, W / 2 + spread * 2.5, gy, r, "FUEL", plane.fuel / 100, `${Math.round(plane.fuel)}%`,
    plane.fuel < 22 ? "#ff8a7a" : "#9fd3f2");
  // Yoke that answers the controls.
  const yokeX = W / 2, yokeY = H * 1.005;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(-plane.roll * 0.7);
  ctx.strokeStyle = "#0a121c"; ctx.lineWidth = 17; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(0, 26, 86, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.strokeStyle = "#33465c"; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.arc(0, 26, 86, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.fillStyle = "#1a2634";
  ctx.beginPath(); ctx.roundRect(-34, -8, 68, 34, 10); ctx.fill();
  label(ctx, "LUMEN", 0, 14, 13, ACCENT);
  ctx.restore();
}
