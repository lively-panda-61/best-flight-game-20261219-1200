// terrain.js — the Lumen Coast archipelago: analytic heightfield, runway,
// harbour town, lighthouse and the ring route. Pure data + maths, no drawing.

export const RUNWAY = {
  x: -2600, z: 1900, heading: 0, length: 980, width: 48, elevation: 18,
  name: "Lumen Field 36",
};
export const TOWN = { x: -2050, z: 2350, radius: 520, name: "Port Lumen" };
export const LIGHTHOUSE = { x: -1250, z: 3050, height: 64 };
export const CARGO_ZONE = { x: 2350, z: -1750, radius: 240, name: "Kite Island drop zone" };

// Island peaks: [x, z, radius, height]. A crescent of islands around a bay.
const ISLANDS = [
  [-2700, 2300, 1500, 150], // home island (runway + town)
  [-900, 3400, 1100, 260], // lighthouse headland
  [900, 2600, 1300, 340], // green ridge island
  [2700, 900, 1200, 300],
  [2500, -1800, 1350, 380], // Kite Island (cargo)
  [400, -2900, 1500, 520], // snow-capped volcano island
  [-1900, -2100, 1250, 300],
  [-3400, -500, 1100, 240],
  [3600, -600, 800, 170],
  [-400, 600, 620, 90], // low islet in the bay
];

function ridgeNoise(x, z) {
  return (
    Math.sin(x * 0.0016 + Math.sin(z * 0.0011) * 2.1) * 0.55 +
    Math.sin(z * 0.0023 + Math.sin(x * 0.0009) * 1.7) * 0.3 +
    Math.sin((x + z) * 0.0042) * 0.15
  );
}

function smoothstep(a, b, t) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

/** Ground height in metres at world (x, z). Sea level is 0. */
export function groundHeight(x, z) {
  let h = -26; // seabed
  for (const [ix, iz, r, peak] of ISLANDS) {
    const dx = x - ix, dz = z - iz;
    const d2 = (dx * dx + dz * dz) / (r * r);
    if (d2 < 4) {
      const dome = Math.exp(-d2 * 1.55);
      const crag = 1 + ridgeNoise(x, z) * 0.42 * Math.min(1, dome * 2);
      h = Math.max(h, peak * dome * crag - 14);
    }
  }
  // Flatten the airfield plateau and the town bench so both read as built.
  const rx = Math.abs(x - RUNWAY.x), rz = Math.abs(z - RUNWAY.z);
  const fieldBlend = smoothstep(760, 340, Math.max(rx * 1.6, rz));
  h = h * (1 - fieldBlend) + RUNWAY.elevation * fieldBlend;
  const td = Math.hypot(x - TOWN.x, z - TOWN.z);
  const townBlend = smoothstep(TOWN.radius, TOWN.radius * 0.45, td);
  h = h * (1 - townBlend * 0.85) + 22 * (townBlend * 0.85);
  const cd = Math.hypot(x - CARGO_ZONE.x, z - CARGO_ZONE.z);
  const cargoBlend = smoothstep(430, 190, cd);
  h = h * (1 - cargoBlend * 0.8) + 96 * (cargoBlend * 0.8);
  return h;
}

/** Is (x, z) on the runway strip (with a small shoulder)? */
export function onRunway(x, z) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + 6 &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2
  );
}

/** Deterministic hash in [0, 1) for scatter placement and colour jitter. */
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Town buildings: deterministic blocks on streets east of the runway. */
export function townBuildings() {
  const out = [];
  for (let i = 0; i < 84; i++) {
    const gx = (i % 12) - 5.5, gz = Math.floor(i / 12) - 3;
    const x = TOWN.x + gx * 74 + (hash2(i, 7) - 0.5) * 26;
    const z = TOWN.z + gz * 86 + (hash2(i, 13) - 0.5) * 30;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) > TOWN.radius) continue;
    const tall = hash2(i, 29);
    out.push({
      x, z, w: 26 + hash2(i, 3) * 22, d: 26 + hash2(i, 5) * 22,
      h: 16 + tall * tall * 74, tone: hash2(i, 11), seed: i,
    });
  }
  return out;
}

/** Pine trees scattered on land below the rock line. */
export function pineTrees() {
  const out = [];
  for (let i = 0; i < 420 && out.length < 190; i++) {
    const x = (hash2(i, 41) - 0.5) * 8600;
    const z = (hash2(i, 43) - 0.5) * 8600;
    const h = groundHeight(x, z);
    if (h < 14 || h > 210) continue;
    if (onRunway(x, z) || Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.radius) continue;
    out.push({ x, z, h, s: 0.8 + hash2(i, 47) * 0.9 });
  }
  return out;
}

/** Sailboats riding the bay. */
export function sailboats() {
  const spots = [[-700, 1500], [300, 900], [1500, 300], [-1500, -900], [900, -1500], [-300, -400]];
  return spots.map(([x, z], i) => ({ x, z, heading: hash2(i, 53) * Math.PI * 2, seed: i }));
}

/** Clouds: soft billboards drifting over the archipelago. */
export function cloudBank() {
  const out = [];
  for (let i = 0; i < 46; i++) {
    out.push({
      x: (hash2(i, 61) - 0.5) * 11000,
      z: (hash2(i, 67) - 0.5) * 11000,
      y: 620 + hash2(i, 71) * 420,
      s: 260 + hash2(i, 73) * 520,
      seed: i,
    });
  }
  return out;
}

// The sortie route: rings thread the islands, then a cargo drop, then home.
export const RINGS = [
  { x: -1900, y: 300, z: 900, r: 62, label: "Bay Gate" },
  { x: -350, y: 380, z: -250, r: 58, label: "Islet Gate" },
  { x: 1250, y: 460, z: -950, r: 58, label: "Ridge Gate" },
  { x: 2150, y: 420, z: -1500, r: 64, label: "Kite Approach" },
  { x: 900, y: 520, z: -2350, r: 58, label: "Volcano Gate" },
  { x: -900, y: 430, z: -1700, r: 60, label: "West Gate" },
  { x: -2150, y: 320, z: 350, r: 66, label: "Home Gate" },
];
