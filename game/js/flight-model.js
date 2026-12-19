// flight-model.js — the courier plane's flight physics. Pure and testable:
// stepFlight(state, input, dt) advances one tick and reports what happened.

export const STALL_SPEED = 25; // m/s, about 49 knots
export const MAX_SPEED = 92; // m/s, about 179 knots
export const CEILING = 1600; // metres

export function createPlane() {
  return {
    x: -2600, y: 20, z: 2320, // on the runway threshold, facing north
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, verticalSpeed: 0,
    fuel: 100, hull: 100, flaps: false, brake: false,
    airborne: false, stalled: false, crashed: false, landed: false,
    distanceFlown: 0,
  };
}

/** Compass heading in degrees, 0 = north, clockwise. */
export function headingDegrees(plane) {
  const deg = (plane.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function speedKnots(plane) { return plane.speed * 1.94384; }
export function altitudeFeet(plane) { return plane.y * 3.28084; }

/**
 * Advance the plane. input: { pitch, roll, yaw } each in [-1, 1],
 * throttleDelta in [-1, 1] per second, plus groundHeight(x, z) callback and
 * onRunway(x, z) callback supplied by the caller so this stays pure.
 * Returns an array of event strings: "takeoff", "stall", "touchdown",
 * "hard-landing", "crash", "fuel-empty".
 */
export function stepFlight(plane, input, dt, groundHeight, onRunway) {
  const events = [];
  if (plane.crashed) return events;
  dt = Math.min(dt, 0.05);

  plane.throttle = clamp(plane.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);
  if (plane.fuel <= 0) {
    plane.throttle = 0;
    if (!plane._fuelWarned) { plane._fuelWarned = true; events.push("fuel-empty"); }
  }
  plane.fuel = Math.max(0, plane.fuel - dt * (0.12 + plane.throttle * 0.85));

  const authority = clamp(plane.speed / 46, 0.12, 1); // controls bite with airflow
  const stallNow = plane.airborne && plane.speed < STALL_SPEED && !plane.flaps;
  if (stallNow && !plane.stalled) events.push("stall");
  plane.stalled = stallNow;

  if (plane.airborne) {
    plane.pitch = clamp(plane.pitch + (input.pitch || 0) * dt * 0.85 * authority, -0.62, 0.55);
    if (plane.stalled) plane.pitch = Math.max(-0.45, plane.pitch - dt * 0.7); // nose drops
    const targetRoll = (input.roll || 0) * 1.05;
    plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 3.2 * authority + dt * 0.4);
    const turnRate = (Math.sin(plane.roll) * 9.81) / Math.max(plane.speed, 18);
    plane.heading += (turnRate + (input.yaw || 0) * 0.22 * authority) * dt;
  } else {
    plane.pitch *= Math.max(0, 1 - dt * 4);
    plane.roll *= Math.max(0, 1 - dt * 4);
    plane.heading += (input.yaw || 0) * dt * clamp(plane.speed / 22, 0, 1) * 0.5;
  }

  // Longitudinal: thrust, drag, gravity along the flight path, brakes/flaps.
  const thrust = plane.throttle * 13.5;
  const drag = 0.0016 * plane.speed * plane.speed + (plane.flaps ? 1.1 : 0) + (plane.brake ? 3.4 : 0);
  const gravity = plane.airborne ? Math.sin(plane.pitch) * 9.81 * 0.82 : 0;
  plane.speed = clamp(plane.speed + (thrust - drag - gravity) * dt, 0, MAX_SPEED);
  if (!plane.airborne && plane.throttle < 0.05) {
    plane.speed = Math.max(0, plane.speed - dt * (plane.brake ? 9 : 2.2));
  }

  const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
  const climb = plane.airborne
    ? Math.sin(plane.pitch) * plane.speed - (plane.stalled ? 7.5 : 0)
    : 0;
  plane.verticalSpeed = climb;
  plane.x += fx * Math.cos(plane.pitch) * plane.speed * dt;
  plane.z += fz * Math.cos(plane.pitch) * plane.speed * dt;
  plane.y += climb * dt;
  plane.distanceFlown += plane.speed * dt;
  if (plane.y > CEILING) { plane.y = CEILING; plane.pitch = Math.min(plane.pitch, 0); }

  const ground = groundHeight(plane.x, plane.z);
  const floorY = Math.max(ground, 0) + 2.2; // gear height; sea is a floor too
  if (!plane.airborne) {
    plane.y = floorY;
    const liftOff = plane.flaps ? 27 : 33;
    if (plane.speed > liftOff && (input.pitch || 0) > 0.25) {
      plane.airborne = true;
      plane.landed = false;
      plane.pitch = 0.16;
      events.push("takeoff");
    } else if (plane.speed > liftOff + 14) {
      plane.airborne = true;
      plane.landed = false;
      plane.pitch = 0.08;
      events.push("takeoff");
    }
  } else if (plane.y <= floorY) {
    plane.y = floorY;
    const onStrip = onRunway(plane.x, plane.z);
    const gentle = plane.verticalSpeed > -5.2 && Math.abs(plane.roll) < 0.34;
    if (onStrip && gentle && plane.speed < 58) {
      plane.airborne = false;
      plane.landed = true;
      plane.pitch = 0;
      if (plane.verticalSpeed < -3.4) { plane.hull -= 7; events.push("hard-landing"); }
      events.push("touchdown");
    } else if (ground <= 0.5) {
      plane.hull -= 34;
      plane.airborne = false;
      plane.crashed = plane.hull <= 0 || plane.verticalSpeed < -9;
      events.push(plane.crashed ? "crash" : "hard-landing");
      plane.speed *= 0.25;
    } else {
      plane.hull -= gentle ? 16 : 46;
      plane.airborne = false;
      plane.crashed = plane.hull <= 0 || !gentle;
      events.push(plane.crashed ? "crash" : "hard-landing");
      plane.speed *= 0.2;
    }
    if (plane.hull <= 0) { plane.hull = 0; plane.crashed = true; }
  }
  return events;
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
