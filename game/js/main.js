// main.js — Lumen Coast Courier game loop: states (menu / flying / paused /
// ended), physics + sortie wiring, particles, camera modes, screenshot poses.
import { createPlane, stepFlight, clamp } from "./flight-model.js";
import { groundHeight, onRunway, townBuildings, pineTrees, sailboats, cloudBank, RINGS } from "./terrain.js";
import { createSortie, updateSortie, currentObjective, dropCargo, STAGES } from "./missions.js";
import {
  SKIES, makeCamera, project, drawSky, drawTerrain, drawTownAndField,
  drawLighthouse, drawScatter, drawClouds, drawRings, drawChasePlane,
} from "./render-world.js";
import {
  drawCompassTape, drawSpeedAltitudeTapes, drawHorizon, drawSystemsPanel,
  drawMinimap, drawObjectiveBanner, drawObjectiveMarker, drawWarning, drawCockpit,
} from "./hud-instruments.js";
import { createInput, CONTROL_HELP } from "./input-controls.js";
import { createAudio } from "./audio-engine.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height;
const $ = (id) => document.getElementById(id);

const buildings = townBuildings();
const trees = pineTrees();
const boats = sailboats();
const clouds = cloudBank();
const audio = createAudio();
const SKY_ORDER = ["golden", "noon", "dusk", "dawn"];

let plane = createPlane();
let sortie = createSortie();
let mode = "menu"; // menu | flying | paused | ended
let cameraMode = "chase";
let skyName = "golden";
let time = 0;
let toastTimer = 0;
let warningText = "";
let warningTimer = 0;
let stallBeepAt = 0;
const particles = [];

const params = new URLSearchParams(location.search);
const shot = params.get("shot");

function toast(text) {
  const el = $("toast");
  el.textContent = text;
  el.classList.remove("hidden");
  toastTimer = 3.4;
}
function warn(text, seconds = 2.2) { warningText = text; warningTimer = seconds; }

function resetSortie() {
  plane = createPlane();
  sortie = createSortie();
  particles.length = 0;
  warningText = "";
}

function startFlying() {
  audio.unlock();
  audio.click();
  resetSortie();
  mode = "flying";
  $("menu-overlay").classList.add("hidden");
  $("end-overlay").classList.add("hidden");
  $("pause-overlay").classList.add("hidden");
  toast("Throttle up with Shift — rotate at 65 kt with ↑");
}

function endSortie(crashed) {
  mode = "ended";
  const mins = Math.floor(sortie.time / 60), secs = Math.floor(sortie.time % 60);
  $("end-kicker").textContent = crashed ? "SORTIE CUT SHORT" : "SORTIE COMPLETE";
  $("end-title").textContent = crashed
    ? "The coast wins this round"
    : sortie.grade || "Mail delivered";
  $("end-detail").textContent = crashed
    ? "The courier plane is down, but the route is still there. Check speed on final, mind the stall, and fly it again."
    : "Every gate threaded, the crate parachuted onto Kite Island, and a landing back at Lumen Field. The coast post office salutes you.";
  $("end-stats").innerHTML = [
    [sortie.score, "SCORE"],
    [`${sortie.ringsHit} / ${RINGS.length}`, "GATES THREADED"],
    [`${mins}:${String(secs).padStart(2, "0")}`, "SORTIE TIME"],
    [`${Math.round(plane.fuel)}% · ${Math.round(plane.hull)}%`, "FUEL · HULL LEFT"],
  ].map(([v, k]) => `<div><b>${v}</b><span>${k}</span></div>`).join("");
  $("end-overlay").classList.remove("hidden");
  if (crashed) audio.crash(); else audio.fanfare();
}

const input = createInput(canvas, {
  onFlaps() {
    if (mode !== "flying") return;
    plane.flaps = !plane.flaps;
    toast(plane.flaps ? "Flaps down — slower stall, steeper approach" : "Flaps up");
    audio.click();
  },
  onDrop() {
    if (mode !== "flying") return;
    if (dropCargo(sortie, plane)) toast("Mail crate away — parachute open!");
    else if (sortie.cargo !== "aboard") toast("The crate is already gone");
    else toast("Get airborne before dropping the crate");
  },
  onCamera() {
    cameraMode = cameraMode === "chase" ? "cockpit" : "chase";
    toast(cameraMode === "cockpit" ? "Cockpit view — gauges live" : "Chase view");
  },
  onPause() {
    if (mode === "flying") { mode = "paused"; $("pause-overlay").classList.remove("hidden"); }
    else if (mode === "paused") { mode = "flying"; $("pause-overlay").classList.add("hidden"); }
  },
  onMute() {
    audio.setMuted(!audio.muted);
    toast(audio.muted ? "Sound off" : "Sound on");
  },
  onRestart() { if (mode !== "menu") startFlying(); },
  onConfirm() {
    audio.unlock();
    if (mode === "menu") startFlying();
    else if (mode === "paused") { mode = "flying"; $("pause-overlay").classList.add("hidden"); }
  },
  onTimeOfDay() {
    skyName = SKY_ORDER[(SKY_ORDER.indexOf(skyName) + 1) % SKY_ORDER.length];
    toast(`Time of day: ${skyName}`);
  },
});
$("start-button").addEventListener("click", startFlying);
$("resume-button").addEventListener("click", () => {
  mode = "flying"; $("pause-overlay").classList.add("hidden");
});
$("again-button").addEventListener("click", startFlying);
$("controls-grid").innerHTML = CONTROL_HELP
  .map(([key, what]) => `<div><b>${key}</b><span>${what}</span></div>`).join("");

function burst(x, y, z, colour, n = 42) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 14 + Math.random() * 38;
    particles.push({
      x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 + 8, vz: (Math.random() - 0.5) * v,
      life: 1.4 + Math.random() * 0.8, colour,
    });
  }
}

function handleFlightEvents(events) {
  for (const e of events) {
    if (e === "takeoff") toast("Airborne — climb to 1,000 ft");
    if (e === "stall") { warn("⚠ STALL — nose down, add throttle"); audio.stall(); }
    if (e === "fuel-empty") warn("⛽ FUEL EMPTY — glide for the runway");
    if (e === "hard-landing") { warn("Hard landing — hull damaged"); audio.thud(); }
    if (e === "touchdown") {
      toast(sortie.stage >= STAGES.length - 1 ? "Touchdown at Lumen Field" : "Touchdown");
      audio.thud();
    }
    if (e === "crash") endSortie(true);
  }
}

function handleSortieEvents(events) {
  for (const e of events) {
    if (e === "ring") {
      audio.ring();
      const obj = currentObjective(sortie);
      burst(plane.x, plane.y, plane.z, "#ffd94d");
      if (obj) toast(`Gate threaded! Next: ${obj.title}`);
    }
    if (e === "cargo-hit") { audio.cargoHit(); toast("📦 Mail delivered to Kite Island!"); }
    if (e === "cargo-missed") toast("Crate missed the drop zone");
    if (e === "complete") endSortie(false);
  }
  while (sortie.messages.length) sortie.messages.shift();
}

function activeRingIndex() {
  const stage = STAGES[sortie.stage];
  if (stage && stage.kind === "ring") return stage.ring;
  // Before the first / after the last ring stage, mark progress by count.
  return clamp(sortie.ringsHit, 0, RINGS.length);
}

function drawWorld() {
  const sky = SKIES[skyName];
  const cam = makeCamera(plane, cameraMode);
  drawSky(ctx, W, H, cam, sky, time);
  drawTerrain(ctx, W, H, cam, sky);
  drawTownAndField(ctx, W, H, cam, sky, buildings, time);
  drawLighthouse(ctx, W, H, cam, sky, time);
  drawScatter(ctx, W, H, cam, sky, trees, boats, time);
  drawRings(ctx, W, H, cam, activeRingIndex(), time);
  if (sortie.crate) {
    const c = sortie.crate;
    const p = project(cam, W, H, c.x, c.y, c.z);
    if (p) {
      const s = clamp(p.scale * 7, 3, 30);
      ctx.fillStyle = "#b5793c";
      ctx.fillRect(p.x - s / 2, p.y, s, s * 0.8);
      ctx.beginPath();
      ctx.arc(p.x, p.y - s * 0.55, s * 0.95, Math.PI, 0);
      ctx.fillStyle = "#ff9d4d";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x - s * 0.95, p.y - s * 0.55); ctx.lineTo(p.x, p.y);
      ctx.moveTo(p.x + s * 0.95, p.y - s * 0.55); ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }
  // Particles (ring bursts).
  for (const pt of particles) {
    const p = project(cam, W, H, pt.x, pt.y, pt.z);
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.scale * 2.2, 1.5, 7), 0, Math.PI * 2);
    ctx.fillStyle = pt.colour;
    ctx.globalAlpha = clamp(pt.life, 0, 1);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  drawClouds(ctx, W, H, cam, sky, clouds, time);
  if (cameraMode === "chase") drawChasePlane(ctx, W, H, plane, time);
  else drawCockpit(ctx, W, H, plane, time);
  return cam;
}

function drawHud(cam) {
  const objective = currentObjective(sortie);
  drawCompassTape(ctx, W, plane);
  drawSpeedAltitudeTapes(ctx, W, H, plane);
  if (cameraMode === "chase") {
    drawSystemsPanel(ctx, H, plane);
    drawMinimap(ctx, W, H, plane, objective, activeRingIndex());
  }
  drawObjectiveBanner(ctx, W, sortie, objective, plane);
  drawObjectiveMarker(ctx, W, H, plane, objective,
    (x, y, z) => project(cam, W, H, x, y, z));
  if (cameraMode === "chase") drawHorizon(ctx, W / 2, H - 76, 48, plane);
  if (plane.stalled && mode === "flying") drawWarning(ctx, W, H, "⚠ STALL");
  else if (warningTimer > 0) drawWarning(ctx, W, H, warningText);
  if (plane.fuel < 22 && plane.airborne) {
    ctx.fillStyle = "#ffb84d";
    ctx.font = "800 17px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("⛽ LOW FUEL", W / 2, 186);
  }
}

// Deterministic screenshot poses (?shot=1..4): the game's own render, posed.
function applyShotPose(n) {
  mode = "flying";
  $("menu-overlay").classList.add("hidden");
  const poses = {
    1: { // Cover: Home Gate ahead, runway + harbour town beyond, golden hour.
      sky: "golden", camera: "chase", stage: 8, score: 1450, rings: 6, time: 312,
      plane: { x: -1630, y: 332, z: -110, heading: -2.62, pitch: 0.02, roll: -0.3, speed: 63, throttle: 0.82, fuel: 71, hull: 100 },
    },
    2: { // Cockpit final approach to runway 36, town lights on the right.
      sky: "dusk", camera: "cockpit", stage: 9, score: 1850, rings: 7, time: 438,
      plane: { x: -2600, y: 168, z: 3560, heading: 0, pitch: -0.045, roll: 0.02, speed: 47, throttle: 0.44, fuel: 38, hull: 93, flaps: true },
    },
    3: { // Cargo drop over Kite Island at dawn, crate under parachute.
      sky: "dawn", camera: "chase", stage: 5, score: 750, rings: 4, time: 205,
      plane: { x: 1520, y: 478, z: -1020, heading: 0.88, pitch: 0.03, roll: 0.34, speed: 58, throttle: 0.74, fuel: 82, hull: 100 },
      crate: { x: 1860, y: 436, z: -1240, vx: 20, vy: -11, vz: -16 },
    },
    4: { // Banking through the Volcano Gate at noon, snow cap beyond.
      sky: "noon", camera: "chase", stage: 6, score: 1050, rings: 5, time: 268,
      plane: { x: -520, y: 548, z: -1280, heading: 1.04, pitch: 0.05, roll: 0.52, speed: 66, throttle: 0.88, fuel: 64, hull: 100 },
    },
  };
  const pose = poses[n] || poses[1];
  skyName = pose.sky;
  cameraMode = pose.camera;
  sortie.stage = pose.stage;
  sortie.score = pose.score;
  sortie.ringsHit = pose.rings;
  sortie.time = pose.time;
  Object.assign(plane, pose.plane);
  plane.airborne = true;
  plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed;
  if (pose.crate) { sortie.cargo = "falling"; sortie.crate = pose.crate; }
  time = 12.5;
}

let lastStamp = performance.now();
function frame(stamp) {
  requestAnimationFrame(frame);
  const dt = clamp((stamp - lastStamp) / 1000, 0, 0.05);
  lastStamp = stamp;
  if (mode === "paused") return;
  time += dt;

  if (shot) {
    // Posed still: keep prop/exhaust alive, hold the scene.
    plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed;
  } else if (mode === "menu") {
    // Attract flight: gentle circuit over the bay behind the menu card.
    const a = time * 0.055;
    plane.x = -900 + Math.cos(a) * 1750;
    plane.z = 500 + Math.sin(a) * 1750;
    plane.y = 390 + Math.sin(time * 0.4) * 36;
    plane.heading = Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.PI;
    plane.roll = -0.34;
    plane.pitch = 0.03;
    plane.speed = 64;
    plane.throttle = 0.8;
    plane.airborne = true;
  } else if (mode === "flying" || mode === "ended") {
    const controls = mode === "flying"
      ? input.poll()
      : { pitch: 0, roll: 0, yaw: 0, throttleDelta: -1 };
    plane.brake = input.isBraking();
    const flightEvents = stepFlight(plane, controls, dt, groundHeight, onRunway);
    handleFlightEvents(flightEvents);
    if (mode === "flying") {
      const sortieEvents = updateSortie(sortie, plane, dt, flightEvents, groundHeight);
      handleSortieEvents(sortieEvents);
    }
    if (plane.stalled && time > stallBeepAt) { audio.stall(); stallBeepAt = time + 0.9; }
    audio.update(plane, mode === "flying");
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 16 * dt;
    if (pt.life <= 0) particles.splice(i, 1);
  }
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) $("toast").classList.add("hidden");
  }
  if (warningTimer > 0) warningTimer -= dt;

  const cam = drawWorld();
  if (mode !== "menu") drawHud(cam);
}

if (shot) applyShotPose(Number(shot));
requestAnimationFrame(frame);
