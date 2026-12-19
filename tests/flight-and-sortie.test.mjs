// Tests for the flight model, terrain and sortie logic (node --test).
import test from "node:test";
import assert from "node:assert/strict";
import {
  createPlane, stepFlight, headingDegrees, speedKnots, STALL_SPEED,
} from "../game/js/flight-model.js";
import { groundHeight, onRunway, RINGS, RUNWAY, CARGO_ZONE } from "../game/js/terrain.js";
import {
  createSortie, updateSortie, currentObjective, dropCargo, STAGES,
} from "../game/js/missions.js";

const flat = () => 18;
const strip = () => true;
const idle = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 };

function fly(plane, input, seconds, ground = flat, onStrip = strip) {
  const events = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    events.push(...stepFlight(plane, input, 1 / 60, ground, onStrip));
  }
  return events;
}

test("plane starts parked on runway 36 facing north", () => {
  const p = createPlane();
  assert.equal(headingDegrees(p), 0);
  assert.ok(onRunway(p.x, p.z));
  assert.equal(p.airborne, false);
});

test("full throttle and rotation lifts off", () => {
  const p = createPlane();
  fly(p, { ...idle, throttleDelta: 1 }, 2);
  const events = fly(p, { ...idle, pitch: 1, throttleDelta: 1 }, 14);
  assert.ok(events.includes("takeoff"));
  assert.ok(p.airborne);
  assert.ok(speedKnots(p) > 60);
});

test("banking turns the heading", () => {
  const p = createPlane();
  Object.assign(p, { airborne: true, speed: 60, y: 500, throttle: 0.8 });
  fly(p, { ...idle, roll: 1 }, 4);
  assert.ok(headingDegrees(p) > 25, `heading ${headingDegrees(p)}`);
});

test("slow flight stalls and drops the nose", () => {
  const p = createPlane();
  Object.assign(p, { airborne: true, speed: STALL_SPEED - 6, y: 600, pitch: 0.3, throttle: 0 });
  const events = fly(p, idle, 1.2);
  assert.ok(events.includes("stall"));
  assert.ok(p.pitch < 0.3);
});

test("fuel burns and empty tank kills throttle", () => {
  const p = createPlane();
  Object.assign(p, { airborne: true, speed: 60, y: 500, throttle: 1, fuel: 0.4 });
  const events = fly(p, { ...idle, throttleDelta: 1 }, 3);
  assert.ok(events.includes("fuel-empty"));
  assert.equal(p.throttle, 0);
});

test("gentle runway touchdown lands, steep arrival crashes", () => {
  const good = createPlane();
  Object.assign(good, {
    airborne: true, x: RUNWAY.x, z: RUNWAY.z + 200, y: 24,
    speed: 42, pitch: -0.06, throttle: 0.2, flaps: true,
  });
  const ev = fly(good, idle, 3, groundHeight, onRunway);
  assert.ok(ev.includes("touchdown"));
  assert.equal(good.crashed, false);

  const bad = createPlane();
  Object.assign(bad, {
    airborne: true, x: 400, z: -2900, y: groundHeight(400, -2900) + 30,
    speed: 70, pitch: -0.55, throttle: 0.4,
  });
  const ev2 = fly(bad, idle, 3, groundHeight, onRunway);
  assert.ok(ev2.includes("crash"));
  assert.ok(bad.crashed);
});

test("terrain: sea, islands, flat runway plateau", () => {
  assert.ok(groundHeight(0, 0) < 60);
  assert.ok(groundHeight(400, -2900) > 300, "volcano island rises");
  assert.ok(Math.abs(groundHeight(RUNWAY.x, RUNWAY.z) - RUNWAY.elevation) < 3);
  assert.ok(groundHeight(CARGO_ZONE.x, CARGO_ZONE.z) > 40);
});

test("sortie: climb, ring, cargo and landing stages advance in order", () => {
  const sortie = createSortie();
  const p = createPlane();
  Object.assign(p, { airborne: true, y: 400, speed: 60 });
  let ev = updateSortie(sortie, p, 0.1, [], groundHeight);
  assert.equal(sortie.stage, 1);
  assert.ok(currentObjective(sortie).title.includes("Bay Gate"));

  const ring = RINGS[0];
  Object.assign(p, { x: ring.x, y: ring.y, z: ring.z });
  ev = updateSortie(sortie, p, 0.1, [], groundHeight);
  assert.ok(ev.includes("ring"));
  assert.equal(sortie.ringsHit, 1);
  assert.ok(sortie.score > 0);
});

test("cargo drop falls under parachute and scores in the zone", () => {
  const sortie = createSortie();
  sortie.stage = STAGES.findIndex((s) => s.kind === "cargo");
  const p = createPlane();
  Object.assign(p, {
    airborne: true, x: CARGO_ZONE.x, z: CARGO_ZONE.z + 260,
    y: 260, speed: 30, heading: 0,
  });
  assert.ok(dropCargo(sortie, p));
  let ev = [];
  for (let t = 0; t < 40 && sortie.cargo === "falling"; t += 0.1) {
    ev = updateSortie(sortie, p, 0.1, [], groundHeight);
  }
  assert.equal(sortie.cargo, "delivered");
  assert.ok(ev.includes("cargo-hit"));
});

test("landing stage completes the sortie with a grade", () => {
  const sortie = createSortie();
  sortie.stage = STAGES.length - 1;
  sortie.score = 1600;
  const p = createPlane();
  Object.assign(p, { speed: 8, airborne: false });
  const ev = updateSortie(sortie, p, 0.1, ["touchdown"], groundHeight);
  assert.ok(ev.includes("complete"));
  assert.ok(sortie.finished);
  assert.ok(sortie.grade);
});
