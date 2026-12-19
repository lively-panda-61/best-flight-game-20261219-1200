// render-world.js — software 3D painter for the Lumen Coast: sky, sea,
// island terrain mesh, runway, harbour town, lighthouse, rings and the
// chase-view courier plane. Canvas 2D only; no libraries, no assets.
import { groundHeight, hash2, RUNWAY, TOWN, LIGHTHOUSE, CARGO_ZONE, RINGS } from "./terrain.js";
import { clamp, lerp } from "./flight-model.js";

export const SKIES = {
  golden: { top: "#2b5ea7", mid: "#7fb2dd", low: "#f6c177", sun: "#fff3c4", sunAz: -2.25, sunEl: 0.21, fog: "246,193,119", ambient: 1.0, lamps: 0.55 },
  noon: { top: "#1f6fd6", mid: "#6db7ec", low: "#cfeaf7", sun: "#ffffff", sunAz: 0.7, sunEl: 0.85, fog: "207,234,247", ambient: 1.12, lamps: 0.12 },
  dusk: { top: "#232a5e", mid: "#7a4a86", low: "#f08a4b", sun: "#ffb37a", sunAz: 2.5, sunEl: 0.07, fog: "240,138,75", ambient: 0.82, lamps: 1.0 },
  dawn: { top: "#35548f", mid: "#8fb0d8", low: "#f9d9a8", sun: "#fff0d0", sunAz: 1.65, sunEl: 0.16, fog: "249,217,168", ambient: 0.96, lamps: 0.4 },
};

export function makeCamera(plane, mode) {
  const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
  const back = mode === "cockpit" ? 0 : 36;
  const up = mode === "cockpit" ? 2.4 : 11.5;
  const camPitch = plane.pitch * 0.72 + (mode === "cockpit" ? 0 : 0.045);
  return {
    x: plane.x - fx * back, y: plane.y + up, z: plane.z - fz * back,
    heading: plane.heading, pitch: camPitch, roll: plane.roll * 0.38,
  };
}

function basis(cam) {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const fwd = [Math.sin(cam.heading) * cp, sp, -Math.cos(cam.heading) * cp];
  const right = [Math.cos(cam.heading), 0, Math.sin(cam.heading)];
  const up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  return { fwd, right, up };
}

export function project(cam, W, H, x, y, z) {
  const b = cam._b || (cam._b = basis(cam));
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cx = dx * b.right[0] + dy * b.right[1] + dz * b.right[2];
  const cy = dx * b.up[0] + dy * b.up[1] + dz * b.up[2];
  const cz = dx * b.fwd[0] + dy * b.fwd[1] + dz * b.fwd[2];
  if (cz < 3) return null;
  const focal = H * 1.12;
  let sx = W / 2 + (cx / cz) * focal;
  let sy = H / 2 - (cy / cz) * focal;
  if (cam.roll) {
    const rx = sx - W / 2, ry = sy - H / 2;
    const c = Math.cos(cam.roll), s = Math.sin(cam.roll);
    sx = W / 2 + rx * c - ry * s;
    sy = H / 2 + rx * s + ry * c;
  }
  return { x: sx, y: sy, depth: cz, scale: focal / cz };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255) | 0;
  const g = clamp(((n >> 8) & 255) * f, 0, 255) | 0;
  const b = clamp((n & 255) * f, 0, 255) | 0;
  return `rgb(${r},${g},${b})`;
}

function terrainColour(h, slope, jitter, sky) {
  let base;
  if (h < 1.5) base = jitter > 0.5 ? "#1d7f96" : "#1a7590"; // sea
  else if (h < 9) base = "#e3cf9a"; // sand
  else if (h < 60) base = jitter > 0.45 ? "#5a9c4c" : "#55954a"; // pasture
  else if (h < 170) base = jitter > 0.45 ? "#3d7a42" : "#39723e"; // forest
  else if (h < 300) base = "#6d7a5e"; // scrub rock
  else if (h < 430) base = "#7d7f85"; // bare rock
  else base = "#eef3f6"; // snow cap
  const light = clamp(1.06 - slope * 0.85, 0.55, 1.12) * sky.ambient;
  return shade(base, light * (0.97 + jitter * 0.06));
}

export function drawSky(ctx, W, H, cam, sky, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, sky.top);
  grad.addColorStop(0.52, sky.mid);
  grad.addColorStop(0.72, sky.low);
  grad.addColorStop(1, sky.low);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Sun disc + glow in its true direction.
  const sunPos = project(cam, W, H,
    cam.x + Math.sin(sky.sunAz) * 9000,
    cam.y + Math.tan(sky.sunEl) * 9000,
    cam.z - Math.cos(sky.sunAz) * 9000);
  if (sunPos) {
    const glow = ctx.createRadialGradient(sunPos.x, sunPos.y, 4, sunPos.x, sunPos.y, 260);
    glow.addColorStop(0, "rgba(255,244,200,0.95)");
    glow.addColorStop(0.25, "rgba(255,220,150,0.45)");
    glow.addColorStop(1, "rgba(255,220,150,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sunPos.x - 260, sunPos.y - 260, 520, 520);
    ctx.beginPath();
    ctx.arc(sunPos.x, sunPos.y, 30, 0, Math.PI * 2);
    ctx.fillStyle = sky.sun;
    ctx.fill();
  }
  void time;
}

export function drawTerrain(ctx, W, H, cam, sky) {
  const step = 150, extent = 4500;
  const cx = Math.round(cam.x / step) * step;
  const cz = Math.round(cam.z / step) * step;
  const quads = [];
  for (let gx = -extent; gx < extent; gx += step) {
    for (let gz = -extent; gz < extent; gz += step) {
      const x = cx + gx, z = cz + gz;
      const h00 = groundHeight(x, z), h10 = groundHeight(x + step, z);
      const h01 = groundHeight(x, z + step), h11 = groundHeight(x + step, z + step);
      const avg = (h00 + h10 + h01 + h11) / 4;
      const slope = (Math.abs(h10 - h00) + Math.abs(h01 - h00)) / step;
      const midDepth = Math.hypot(x + step / 2 - cam.x, z + step / 2 - cam.z);
      quads.push({ x, z, h00, h10, h01, h11, avg, slope, midDepth });
    }
  }
  quads.sort((a, b) => b.midDepth - a.midDepth);
  for (const q of quads) {
    const sea = q.avg < 1.5;
    const y00 = Math.max(q.h00, 0), y10 = Math.max(q.h10, 0);
    const y01 = Math.max(q.h01, 0), y11 = Math.max(q.h11, 0);
    const pts = [
      project(cam, W, H, q.x, y00, q.z),
      project(cam, W, H, q.x + step, y10, q.z),
      project(cam, W, H, q.x + step, y11, q.z + step),
      project(cam, W, H, q.x, y01, q.z + step),
    ];
    if (pts.some((p) => !p)) continue;
    if (pts.every((p) => p.x < -80 || p.x > W + 80 || p.y < -80 || p.y > H + 80)) continue;
    const jitter = hash2(q.x / step, q.z / step);
    poly(ctx, pts, terrainColour(q.avg, q.slope, jitter, sky));
    if (sea && q.midDepth < 2600 && jitter > 0.72) {
      // Sun glitter flecks on the water.
      const c = project(cam, W, H, q.x + step / 2, 0.4, q.z + step / 2);
      if (c) {
        ctx.strokeStyle = "rgba(255,240,200,0.5)";
        ctx.lineWidth = Math.max(1, c.scale * 1.6);
        ctx.beginPath();
        ctx.moveTo(c.x - c.scale * 14, c.y);
        ctx.lineTo(c.x + c.scale * 14, c.y);
        ctx.stroke();
      }
    }
    if (q.midDepth > 2400) {
      const fogA = clamp((q.midDepth - 2400) / 5200, 0, 0.62);
      poly(ctx, pts, `rgba(${sky.fog},${fogA.toFixed(3)})`);
    }
  }
}

function box(ctx, W, H, cam, x, z, w, d, baseY, topY, colour, sky) {
  const corners = [
    [x - w / 2, z - d / 2], [x + w / 2, z - d / 2],
    [x + w / 2, z + d / 2], [x - w / 2, z + d / 2],
  ];
  const faces = [];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    const pts = [
      project(cam, W, H, ax, baseY, az), project(cam, W, H, bx, baseY, bz),
      project(cam, W, H, bx, topY, bz), project(cam, W, H, ax, topY, az),
    ];
    if (pts.some((p) => !p)) continue;
    const depth = pts.reduce((s, p) => s + p.depth, 0) / 4;
    faces.push({ pts, depth, side: i });
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const f of faces) {
    poly(ctx, f.pts, shade(colour, (f.side % 2 ? 0.78 : 0.95) * sky.ambient));
  }
  const roof = corners.map(([px, pz]) => project(cam, W, H, px, topY, pz));
  if (roof.every(Boolean)) poly(ctx, roof, shade(colour, 1.18 * sky.ambient));
  return project(cam, W, H, x, topY, z);
}

export function drawTownAndField(ctx, W, H, cam, sky, buildings, time) {
  // Runway strip with threshold bars, centreline dashes and edge lights.
  const rw = RUNWAY, y = rw.elevation + 0.4;
  const strip = [
    project(cam, W, H, rw.x - rw.width / 2, y, rw.z - rw.length / 2),
    project(cam, W, H, rw.x + rw.width / 2, y, rw.z - rw.length / 2),
    project(cam, W, H, rw.x + rw.width / 2, y, rw.z + rw.length / 2),
    project(cam, W, H, rw.x - rw.width / 2, y, rw.z + rw.length / 2),
  ];
  if (strip.every(Boolean)) poly(ctx, strip, shade("#3c4148", sky.ambient));
  const marking = (x0, z0, x1, z1, colour) => {
    const pts = [
      project(cam, W, H, x0, y + 0.3, z0), project(cam, W, H, x1, y + 0.3, z0),
      project(cam, W, H, x1, y + 0.3, z1), project(cam, W, H, x0, y + 0.3, z1),
    ];
    if (pts.every(Boolean)) poly(ctx, pts, colour);
  };
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    marking(rw.x + i * 6 - 1.6, rw.z + rw.length / 2 - 46, rw.x + i * 6 + 1.6, rw.z + rw.length / 2 - 8, "#f4f6f8");
    marking(rw.x + i * 6 - 1.6, rw.z - rw.length / 2 + 8, rw.x + i * 6 + 1.6, rw.z - rw.length / 2 + 46, "#f4f6f8");
  }
  for (let z = -rw.length / 2 + 70; z < rw.length / 2 - 60; z += 64) {
    marking(rw.x - 1.1, rw.z + z, rw.x + 1.1, rw.z + z + 34, "#f7d774");
  }
  for (let z = -rw.length / 2; z <= rw.length / 2; z += 82) {
    for (const side of [-1, 1]) {
      const p = project(cam, W, H, rw.x + side * (rw.width / 2 + 3), y + 1.2, rw.z + z);
      if (!p) continue;
      const r = clamp(p.scale * 1.5, 1, 5);
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,214,120,${0.35 * sky.lamps + 0.1})`; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = "#ffe9a8"; ctx.fill();
    }
  }
  // Hangars + control tower beside the strip.
  box(ctx, W, H, cam, rw.x + 130, rw.z + 260, 90, 60, rw.elevation, rw.elevation + 26, "#8a4f3d", sky);
  box(ctx, W, H, cam, rw.x + 130, rw.z + 120, 90, 60, rw.elevation, rw.elevation + 26, "#54687a", sky);
  const towerTop = box(ctx, W, H, cam, rw.x + 105, rw.z - 40, 20, 20, rw.elevation, rw.elevation + 52, "#d8dde2", sky);
  if (towerTop) {
    ctx.beginPath(); ctx.arc(towerTop.x, towerTop.y - 4, 4 + Math.sin(time * 4) * 1.5, 0, Math.PI * 2);
    ctx.fillStyle = "#7dff9a"; ctx.fill();
  }
  // Harbour town blocks with lit windows.
  const sorted = [...buildings].sort((a, b) =>
    Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  const palette = ["#e8dcc8", "#d9b48f", "#b7c9d4", "#e3a58f", "#cfe0c3", "#f0e6da"];
  for (const b of sorted) {
    const dist = Math.hypot(b.x - cam.x, b.z - cam.z);
    if (dist > 5200) continue;
    const base = groundHeight(b.x, b.z);
    const colour = palette[Math.floor(b.tone * palette.length) % palette.length];
    box(ctx, W, H, cam, b.x, b.z, b.w, b.d, base - 2, base + b.h, colour, sky);
    if (sky.lamps > 0.25 && dist < 3400) {
      for (let wy = 0; wy < 3; wy++) {
        for (let wx = 0; wx < 3; wx++) {
          if (hash2(b.seed * 10 + wx, wy * 7 + b.seed) < 0.45) continue;
          const p = project(cam, W, H,
            b.x - b.w / 2 + (wx + 0.5) * (b.w / 3),
            base + 8 + wy * (b.h / 3.4),
            b.z - b.d / 2 - 0.4);
          if (!p) continue;
          const s = clamp(p.scale * 2.4, 1, 6);
          ctx.fillStyle = `rgba(255,205,110,${0.9 * sky.lamps})`;
          ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 1.3);
        }
      }
    }
  }
  void TOWN;
}

export function drawLighthouse(ctx, W, H, cam, sky, time) {
  const { x, z, height } = LIGHTHOUSE;
  const base = Math.max(groundHeight(x, z), 2);
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const y0 = base + (height / bands) * i, y1 = base + (height / bands) * (i + 1);
    const w0 = 13 - i * 1.4, w1 = 13 - (i + 1) * 1.4;
    const pts = [
      project(cam, W, H, x - w0, y0, z), project(cam, W, H, x + w0, y0, z),
      project(cam, W, H, x + w1, y1, z), project(cam, W, H, x - w1, y1, z),
    ];
    if (pts.every(Boolean)) poly(ctx, pts, shade(i % 2 ? "#f2ede2" : "#c33f36", sky.ambient));
  }
  const lamp = project(cam, W, H, x, base + height + 5, z);
  if (lamp) {
    const pulse = 0.6 + 0.4 * Math.sin(time * 1.7);
    const glow = ctx.createRadialGradient(lamp.x, lamp.y, 1, lamp.x, lamp.y, 90 * pulse + 30);
    glow.addColorStop(0, `rgba(255,236,170,${0.85 * sky.lamps})`);
    glow.addColorStop(1, "rgba(255,236,170,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(lamp.x - 130, lamp.y - 130, 260, 260);
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y, clamp(lamp.scale * 4, 2, 9), 0, Math.PI * 2);
    ctx.fillStyle = "#fff2c0"; ctx.fill();
  }
}

export function drawScatter(ctx, W, H, cam, sky, trees, boats, time) {
  for (const t of trees) {
    const dist = Math.hypot(t.x - cam.x, t.z - cam.z);
    if (dist > 3800) continue;
    const top = project(cam, W, H, t.x, t.h + 17 * t.s, t.z);
    const left = project(cam, W, H, t.x - 6 * t.s, t.h, t.z);
    const right = project(cam, W, H, t.x + 6 * t.s, t.h, t.z);
    if (!top || !left || !right) continue;
    poly(ctx, [top, right, left], shade("#2c5c33", sky.ambient * (0.85 + hash2(t.x, t.z) * 0.3)));
  }
  for (const boat of boats) {
    const bob = Math.sin(time * 0.9 + boat.seed * 2) * 0.7;
    const hull = [
      project(cam, W, H, boat.x - 14, 1 + bob, boat.z),
      project(cam, W, H, boat.x + 14, 1 + bob, boat.z),
      project(cam, W, H, boat.x + 9, 4 + bob, boat.z),
      project(cam, W, H, boat.x - 9, 4 + bob, boat.z),
    ];
    const sail = [
      project(cam, W, H, boat.x, 4 + bob, boat.z),
      project(cam, W, H, boat.x, 26 + bob, boat.z),
      project(cam, W, H, boat.x + 13, 5 + bob, boat.z),
    ];
    if (hull.every(Boolean)) poly(ctx, hull, shade("#7a4632", sky.ambient));
    if (sail.every(Boolean)) poly(ctx, sail, shade("#f7f2e4", sky.ambient));
  }
}

export function drawClouds(ctx, W, H, cam, sky, clouds, time) {
  const sorted = [...clouds].sort((a, b) =>
    Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  for (const c of sorted) {
    const drift = ((time * 7 + c.seed * 130) % 2400) - 1200;
    const p = project(cam, W, H, c.x + drift, c.y, c.z);
    if (!p || p.depth > 9000 || p.depth < 420) continue;
    const w = c.s * p.scale * 0.82, h = w * 0.4;
    if (w < 8) continue;
    ctx.fillStyle = `rgba(255,252,248,${clamp(0.82 - p.depth / 14000, 0.25, 0.8)})`;
    for (const [ox, oy, s] of [[0, 0, 0.78], [-0.3, 0.16, 0.58], [0.32, 0.14, 0.62], [-0.08, -0.3, 0.55], [0.18, -0.22, 0.48]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * h, (w / 2) * s, (h / 2) * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(190,205,225,0.35)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + h * 0.3, w * 0.42, h * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  void sky;
}

export function drawRings(ctx, W, H, cam, activeRing, time) {
  RINGS.forEach((ring, index) => {
    const active = index === activeRing;
    const done = index < activeRing;
    const colour = active ? "#ffd94d" : done ? "rgba(140,255,170,0.55)" : "rgba(160,220,255,0.75)";
    const pulse = active ? 1 + Math.sin(time * 3.2) * 0.035 : 1;
    for (const [width, alpha] of [[13, 0.16], [6.5, 0.95]]) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        // Rings stand vertical, facing along the route through them.
        const prev = RINGS[Math.max(0, index - 1)], next = RINGS[Math.min(RINGS.length - 1, index + 1)];
        let nx = next.x - prev.x, nz = next.z - prev.z;
        const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
        const px = ring.x + (-nz) * Math.cos(a) * ring.r * pulse;
        const py = ring.y + Math.sin(a) * ring.r * pulse;
        const pz = ring.z + nx * Math.cos(a) * ring.r * pulse;
        const p = project(cam, W, H, px, py, pz);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = colour;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (active) {
      const c = project(cam, W, H, ring.x, ring.y, ring.z);
      if (c) {
        ctx.fillStyle = "#fff6d8";
        ctx.font = "700 17px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(ring.label.toUpperCase(), c.x, c.y - ring.r * c.scale - 16);
      }
    }
  });
  // Cargo drop target: painted circle + beacon column on Kite Island.
  const gy = groundHeight(CARGO_ZONE.x, CARGO_ZONE.z) + 1;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const p = project(cam, W, H,
      CARGO_ZONE.x + Math.cos(a) * CARGO_ZONE.radius * 0.55, gy,
      CARGO_ZONE.z + Math.sin(a) * CARGO_ZONE.radius * 0.55);
    if (!p) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = "#ff9d4d";
  ctx.lineWidth = 5;
  ctx.stroke();
}

/** The courier plane in chase view, drawn big and built-looking. */
export function drawChasePlane(ctx, W, H, plane, time) {
  const cx = W / 2, cy = H * 0.545 + plane.pitch * -46;
  const s = Math.min(W, H) / 720;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.55);
  ctx.scale(s * 1.06, s * 0.72); // foreshortened chase view
  // Soft shadow blob far below is handled by the world; here: exhaust puffs.
  for (let i = 0; i < 5; i++) {
    const t = (time * 2.4 + i / 5) % 1;
    ctx.beginPath();
    ctx.ellipse(-8 + Math.sin(time * 9 + i) * 4, 34 + t * 66, 7 + t * 17, 5 + t * 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(240,244,248,${0.20 * (1 - t) * (0.4 + plane.throttle)})`;
    ctx.fill();
  }
  const wing = (side) => {
    const grad = ctx.createLinearGradient(0, -10, side * 230, 46);
    grad.addColorStop(0, "#f2f4f6");
    grad.addColorStop(0.55, "#d84f35");
    grad.addColorStop(1, "#a93222");
    ctx.beginPath();
    ctx.moveTo(side * 16, 6);
    ctx.lineTo(side * 228, 40);
    ctx.quadraticCurveTo(side * 240, 48, side * 226, 58);
    ctx.lineTo(side * 30, 44);
    ctx.quadraticCurveTo(side * 12, 30, side * 16, 6);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(60,20,14,0.55)";
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // Aileron hinge line + registration stripe.
    ctx.beginPath();
    ctx.moveTo(side * 120, 30); ctx.lineTo(side * 222, 50);
    ctx.strokeStyle = "rgba(70,24,16,0.5)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#ffd94d";
    ctx.fillRect(side > 0 ? 176 : -196, 38, 20, 13);
    // Nav light.
    const blink = Math.sin(time * 5.2) > 0.55;
    ctx.beginPath(); ctx.arc(side * 232, 49, blink ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? "#ff4d4d" : "#39e07a";
    ctx.fill();
  };
  wing(-1); wing(1);
  // Tailplane + fin behind the fuselage.
  ctx.beginPath();
  ctx.moveTo(-86, 92); ctx.lineTo(86, 92); ctx.lineTo(64, 112); ctx.lineTo(-64, 112);
  ctx.closePath(); ctx.fillStyle = "#c7432f"; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-7, 96); ctx.quadraticCurveTo(0, 34, 9, 92); ctx.lineTo(14, 112); ctx.lineTo(-13, 112);
  ctx.closePath(); ctx.fillStyle = "#a93222"; ctx.fill();
  ctx.fillStyle = "#ffd94d";
  ctx.beginPath(); ctx.arc(0, 84, 7, 0, Math.PI * 2); ctx.fill();
  // Fuselage: tapered body with cream top and coral belly stripe.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, "#b9c2ca"); body.addColorStop(0.32, "#f6f1e6");
  body.addColorStop(0.62, "#fffaf0"); body.addColorStop(1, "#9fb0bc");
  ctx.beginPath();
  ctx.moveTo(0, -128);
  ctx.quadraticCurveTo(30, -104, 33, -38);
  ctx.quadraticCurveTo(34, 42, 17, 104);
  ctx.quadraticCurveTo(0, 122, -17, 104);
  ctx.quadraticCurveTo(-34, 42, -33, -38);
  ctx.quadraticCurveTo(-30, -104, 0, -128);
  ctx.closePath(); ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = "rgba(50,60,70,0.5)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-31, 18); ctx.quadraticCurveTo(0, 34, 31, 18);
  ctx.lineTo(24, 52); ctx.quadraticCurveTo(0, 66, -24, 52);
  ctx.closePath(); ctx.fillStyle = "#d84f35"; ctx.fill();
  // Canopy glass with sky reflection.
  const glass = ctx.createLinearGradient(-18, -92, 18, -30);
  glass.addColorStop(0, "#bfe6f7"); glass.addColorStop(0.5, "#3d7ea6"); glass.addColorStop(1, "#173d57");
  ctx.beginPath();
  ctx.moveTo(0, -96);
  ctx.quadraticCurveTo(21, -82, 20, -44);
  ctx.quadraticCurveTo(12, -24, 0, -24);
  ctx.quadraticCurveTo(-12, -24, -20, -44);
  ctx.quadraticCurveTo(-21, -82, 0, -96);
  ctx.closePath(); ctx.fillStyle = glass; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-13, -84); ctx.quadraticCurveTo(-4, -90, 3, -62); ctx.lineTo(-6, -52);
  ctx.quadraticCurveTo(-12, -66, -13, -84);
  ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.fill();
  // Pilot helmet silhouette.
  ctx.beginPath(); ctx.arc(0, -52, 10.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(24,32,42,0.85)"; ctx.fill();
  ctx.fillStyle = "#ffd94d"; ctx.fillRect(-10.5, -60, 21, 4.5);
  // Propeller blur disc at the nose.
  ctx.beginPath(); ctx.ellipse(0, -130, 74, 13, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(30,34,40,${0.16 + plane.throttle * 0.22})`; ctx.fill();
  const bladeA = time * (14 + plane.throttle * 46);
  for (const off of [0, Math.PI]) {
    ctx.save(); ctx.translate(0, -130); ctx.rotate(Math.sin(bladeA + off) * 0.16);
    ctx.fillStyle = "rgba(26,30,36,0.75)";
    ctx.fillRect(-72, -3.4, 144, 6.8);
    ctx.fillStyle = "#ffd94d"; ctx.fillRect(-72, -3.4, 13, 6.8); ctx.fillRect(59, -3.4, 13, 6.8);
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, -130, 11, 0, Math.PI * 2);
  ctx.fillStyle = "#8c2f20"; ctx.fill();
  ctx.beginPath(); ctx.arc(-3, -134, 4, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.fill();
  // Landing gear struts + wheels (visible when slow / flaps down).
  if (plane.speed < 46 || plane.flaps) {
    ctx.strokeStyle = "#39424c"; ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 20, 40); ctx.lineTo(side * 40, 86); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(side * 42, 94, 10, 14, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#22262c"; ctx.fill();
      ctx.beginPath(); ctx.arc(side * 42, 94, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#c8d2da"; ctx.fill();
    }
  }
  ctx.restore();
  void lerp;
}
