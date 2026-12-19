// missions.js — the courier sortie: climb out, thread the rings, drop the
// mail crate on Kite Island, thread home and land. Pure logic, testable.
import { RINGS, CARGO_ZONE, RUNWAY } from "./terrain.js";

export const STAGES = [
  { kind: "climb", title: "Take off and climb to 1,000 ft", points: 100 },
  { kind: "ring", ring: 0, title: "Thread the Bay Gate", points: 150 },
  { kind: "ring", ring: 1, title: "Thread the Islet Gate", points: 150 },
  { kind: "ring", ring: 2, title: "Thread the Ridge Gate", points: 175 },
  { kind: "ring", ring: 3, title: "Thread the Kite Approach", points: 175 },
  { kind: "cargo", title: "Drop the mail crate on Kite Island (X)", points: 300 },
  { kind: "ring", ring: 4, title: "Thread the Volcano Gate", points: 200 },
  { kind: "ring", ring: 5, title: "Thread the West Gate", points: 200 },
  { kind: "ring", ring: 6, title: "Thread the Home Gate", points: 200 },
  { kind: "land", title: "Land on Lumen Field runway 36", points: 400 },
];

export function createSortie() {
  return {
    stage: 0, score: 0, time: 0, ringsHit: 0, cargo: "aboard",
    crate: null, finished: false, grade: null, messages: [],
  };
}

/** Where the pilot should head next, for the HUD marker and minimap. */
export function currentObjective(sortie) {
  const stage = STAGES[sortie.stage];
  if (!stage) return null;
  if (stage.kind === "ring") {
    const r = RINGS[stage.ring];
    return { x: r.x, y: r.y, z: r.z, radius: r.r, title: stage.title };
  }
  if (stage.kind === "cargo") {
    return { x: CARGO_ZONE.x, y: 130, z: CARGO_ZONE.z, radius: CARGO_ZONE.radius, title: stage.title };
  }
  if (stage.kind === "land") {
    return { x: RUNWAY.x, y: RUNWAY.elevation + 30, z: RUNWAY.z, radius: 220, title: stage.title };
  }
  return { x: RUNWAY.x, y: 320, z: RUNWAY.z - 1400, radius: 500, title: stage.title };
}

export function dropCargo(sortie, plane) {
  if (sortie.cargo !== "aboard" || !plane.airborne) return false;
  sortie.cargo = "falling";
  sortie.crate = {
    x: plane.x, y: plane.y - 3, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.82,
    vz: -Math.cos(plane.heading) * plane.speed * 0.82,
    vy: 0,
  };
  return true;
}

function advance(sortie, stage, note) {
  sortie.score += stage.points;
  sortie.stage += 1;
  sortie.messages.push(note);
  if (sortie.stage >= STAGES.length) {
    sortie.finished = true;
    sortie.grade = gradeFor(sortie);
  }
}

export function gradeFor(sortie) {
  const total = STAGES.reduce((s, x) => s + x.points, 0);
  const ratio = sortie.score / total;
  if (ratio >= 0.95 && sortie.time < 420) return "S — Postmaster of the Coast";
  if (ratio >= 0.85) return "A — Swift Courier";
  if (ratio >= 0.65) return "B — Steady Courier";
  if (ratio >= 0.45) return "C — Fair-weather Courier";
  return "D — The mail got there. Mostly.";
}

/**
 * Advance the sortie. flightEvents come from stepFlight. Returns event
 * strings for sound/HUD: "ring", "cargo-hit", "cargo-missed", "complete".
 */
export function updateSortie(sortie, plane, dt, flightEvents, groundHeight) {
  const out = [];
  if (sortie.finished) return out;
  sortie.time += dt;
  const stage = STAGES[sortie.stage];
  if (!stage) return out;

  if (sortie.crate && sortie.cargo === "falling") {
    const c = sortie.crate;
    c.vy -= 9.81 * dt;
    c.vx *= 1 - dt * 0.55; c.vz *= 1 - dt * 0.55; // parachute drag
    if (c.vy < -11) c.vy = -11;
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    const ground = Math.max(groundHeight(c.x, c.z), 0);
    if (c.y <= ground + 1) {
      const dist = Math.hypot(c.x - CARGO_ZONE.x, c.z - CARGO_ZONE.z);
      if (dist <= CARGO_ZONE.radius) {
        sortie.cargo = "delivered";
        out.push("cargo-hit");
        if (stage.kind === "cargo") advance(sortie, stage, "Mail delivered to Kite Island");
      } else {
        sortie.cargo = "lost";
        out.push("cargo-missed");
        if (stage.kind === "cargo") {
          sortie.messages.push("Crate missed the zone — sortie continues");
          sortie.stage += 1;
        }
      }
      sortie.crate = null;
    }
  }

  if (stage.kind === "climb" && plane.airborne && plane.y >= 305) {
    advance(sortie, stage, "Climb complete — head for the Bay Gate");
    out.push("ring");
  } else if (stage.kind === "ring") {
    const r = RINGS[stage.ring];
    const dist = Math.hypot(plane.x - r.x, plane.y - r.y, plane.z - r.z);
    if (dist <= r.r) {
      sortie.ringsHit += 1;
      advance(sortie, stage, `${r.label} threaded`);
      out.push("ring");
    }
  } else if (stage.kind === "land") {
    if (flightEvents.includes("touchdown") && plane.speed < 20) {
      const smooth = flightEvents.includes("hard-landing") ? 0.55 : 1;
      sortie.score += Math.round(stage.points * smooth);
      sortie.stage += 1;
      sortie.finished = true;
      sortie.grade = gradeFor(sortie);
      sortie.messages.push("Sortie complete — mail round flown");
      out.push("complete");
    }
  }
  return out;
}
