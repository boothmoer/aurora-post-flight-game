// terrain.js — the archipelago itself: procedural snow-capped island
// heightfields, flattened runway plateaus, villages, pine forests, ice
// floes and lighthouses. Deterministic from the isle seeds in data.js, so
// every pilot flies over the same seven isles.

import { ISLES } from './data.js';
import { clamp, fbm, lerp, makeRng, smoothstep } from './util.js';

export const SEA_LEVEL = 0;
export const RUNWAY_LENGTH = 560;
export const RUNWAY_WIDTH = 48;

/** Runway geometry for an isle: centre, direction, elevation. */
export function runwayOf(isle) {
  const h = isle.runwayHeading;
  const dir = { x: Math.sin(h), z: Math.cos(h) };
  const side = { x: dir.z, z: -dir.x };
  const cx = isle.x + side.x * isle.radius * 0.16;
  const cz = isle.z + side.z * isle.radius * 0.16;
  return {
    isle,
    cx,
    cz,
    dir,
    side,
    heading: h,
    elevation: 24 + (isle.seed % 5) * 3,
    length: RUNWAY_LENGTH,
    width: RUNWAY_WIDTH,
  };
}

const RUNWAYS = new Map(ISLES.map((isle) => [isle.id, runwayOf(isle)]));

export function runwayFor(isleId) {
  return RUNWAYS.get(isleId);
}

export function allRunways() {
  return [...RUNWAYS.values()];
}

/** Distance from a point to the runway centreline segment, plus along-track t. */
export function runwayDistance(rwy, x, z) {
  const dx = x - rwy.cx;
  const dz = z - rwy.cz;
  const along = dx * rwy.dir.x + dz * rwy.dir.z;
  const across = dx * rwy.side.x + dz * rwy.side.z;
  const clampedAlong = clamp(along, -rwy.length / 2, rwy.length / 2);
  const nearestX = rwy.cx + rwy.dir.x * clampedAlong;
  const nearestZ = rwy.cz + rwy.dir.z * clampedAlong;
  return {
    along,
    across,
    dist: Math.hypot(x - nearestX, z - nearestZ),
    onStrip: Math.abs(along) <= rwy.length / 2 && Math.abs(across) <= rwy.width / 2,
  };
}

/**
 * Terrain height at a world point. Each isle is a radial falloff shaped by
 * ridged fbm noise; near a runway the land is blended to the strip plateau
 * so approaches are fair, and the seabed shelves away under the water.
 */
export function heightAt(x, z) {
  let height = -26; // seabed
  for (const isle of ISLES) {
    const dx = x - isle.x;
    const dz = z - isle.z;
    const dist = Math.hypot(dx, dz);
    if (dist > isle.radius * 1.45) continue;
    const t = clamp(1 - dist / isle.radius, 0, 1);
    const falloff = Math.pow(smoothstep(0, 1, t), 1.35);
    const ridges = fbm(x * 0.0016 + isle.seed, z * 0.0016 - isle.seed, isle.seed, 4);
    const detail = fbm(x * 0.006, z * 0.006, isle.seed + 77, 3);
    let h = -14 + falloff * (isle.peak * (0.35 + ridges * 0.95) + detail * 26);
    // A shoulder of beach / snowfield just above the waterline.
    h += smoothstep(0.02, 0.16, t) * 7;
    // Flatten toward the runway plateau.
    const rwy = RUNWAYS.get(isle.id);
    const rd = runwayDistance(rwy, x, z);
    const flat = 1 - smoothstep(70, 330, rd.dist);
    if (flat > 0) h = lerp(h, rwy.elevation, Math.pow(flat, 1.4));
    if (h > height) height = h;
  }
  return height;
}

export function isWaterAt(x, z) {
  return heightAt(x, z) <= SEA_LEVEL + 0.5;
}

/** Which isle (if any) owns a point, for HUD labels and landing checks. */
export function nearestIsle(x, z) {
  let best = null;
  let bestDist = Infinity;
  for (const isle of ISLES) {
    const d = Math.hypot(x - isle.x, z - isle.z);
    if (d < bestDist) {
      bestDist = d;
      best = isle;
    }
  }
  return { isle: best, dist: bestDist };
}

// ------------------------------------------------------------ mesh colours

function terrainColour(h, slope, noise, isle) {
  // Returns an [r,g,b] triple; the renderer fogs and shades it.
  if (h < 1.5) return [38, 74, 92]; // wet shore rock under shallow water
  if (h < 7) return [196, 214, 222]; // snow beach
  const forestLine = 66 + noise * 55;
  const snowLine = isle.peak * 0.36 + noise * 34;
  if (h > snowLine || slope > 0.95) {
    const s = clamp((h - snowLine) / 80, 0, 1);
    return [lerp(168, 242, s), lerp(188, 249, s), lerp(208, 255, s)];
  }
  if (h < forestLine && slope < 0.6) {
    // Spruce forest dusted with snow, lit teal by the aurora.
    const dust = noise * 0.5;
    return [lerp(24, 132, dust), lerp(84, 168, dust), lerp(72, 176, dust)];
  }
  // Bare rock, blue-grey in the polar night.
  const v = 0.9 + noise * 0.45;
  return [104 * v, 122 * v, 144 * v];
}

/**
 * Build the renderable world: one quad mesh per isle (painter-sorted by the
 * renderer), plus instanced decoration lists (trees, houses, floes).
 */
export function buildWorld(quality = 'high') {
  const stepDivisor = quality === 'low' ? 26 : quality === 'medium' ? 34 : 42;
  const meshes = [];
  const trees = [];
  const houses = [];
  const floes = [];
  const lighthouses = [];

  for (const isle of ISLES) {
    const rng = makeRng(isle.seed * 7919);
    const extent = isle.radius * 1.18;
    const step = (extent * 2) / stepDivisor;
    const quads = [];
    const heights = [];
    for (let j = 0; j <= stepDivisor; j++) {
      heights.push([]);
      for (let i = 0; i <= stepDivisor; i++) {
        const x = isle.x - extent + i * step;
        const z = isle.z - extent + j * step;
        heights[j].push(heightAt(x, z));
      }
    }
    for (let j = 0; j < stepDivisor; j++) {
      for (let i = 0; i < stepDivisor; i++) {
        const x0 = isle.x - extent + i * step;
        const z0 = isle.z - extent + j * step;
        const h00 = heights[j][i];
        const h10 = heights[j][i + 1];
        const h01 = heights[j + 1][i];
        const h11 = heights[j + 1][i + 1];
        const hMax = Math.max(h00, h10, h01, h11);
        if (hMax < -6) continue; // deep water: the sea plane covers it
        const hAvg = (h00 + h10 + h01 + h11) / 4;
        const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
        const noise = fbm(x0 * 0.004, z0 * 0.004, isle.seed + 31, 2);
        quads.push({
          pts: [
            { x: x0, y: h00, z: z0 },
            { x: x0 + step, y: h10, z: z0 },
            { x: x0 + step, y: h11, z: z0 + step },
            { x: x0, y: h01, z: z0 + step },
          ],
          cx: x0 + step / 2,
          cy: hAvg,
          cz: z0 + step / 2,
          rgb: terrainColour(hAvg, slope, noise, isle),
          // Cheap lambert-ish shading from the height gradient.
          shade: clamp(0.78 + (h00 - h11) / (step * 1.6) + (h10 - h01) / (step * 2.4), 0.55, 1.18),
        });
      }
    }
    meshes.push({ isle, quads });

    // Pine forest on the lower slopes.
    const treeCount = Math.round(isle.radius * 0.34);
    let planted = 0;
    for (let n = 0; n < treeCount * 3 && planted < treeCount; n++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * isle.radius * 0.92;
      const x = isle.x + Math.cos(a) * r;
      const z = isle.z + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < 9 || h > 105) continue;
      const rwy = RUNWAYS.get(isle.id);
      if (runwayDistance(rwy, x, z).dist < 95) continue;
      trees.push({ x, y: h, z, s: 7 + rng() * 8, tone: rng() });
      planted++;
    }

    // Village: warm windows clustered beside the strip.
    const rwy = RUNWAYS.get(isle.id);
    for (let n = 0; n < isle.village; n++) {
      const along = (rng() - 0.5) * rwy.length * 0.95;
      const sideSign = rng() > 0.35 ? 1 : -1;
      const across = sideSign * (85 + rng() * 190);
      const x = rwy.cx + rwy.dir.x * along + rwy.side.x * across;
      const z = rwy.cz + rwy.dir.z * along + rwy.side.z * across;
      const h = heightAt(x, z);
      if (h < 3) continue;
      houses.push({
        x, y: h, z,
        w: 9 + rng() * 9,
        d: 8 + rng() * 8,
        hgt: 6 + rng() * 7,
        rot: rwy.heading + (rng() - 0.5) * 0.7,
        warm: 0.65 + rng() * 0.35,
        roof: rng() > 0.5 ? '#6d2432' : '#2e4258',
      });
    }

    // Ice floes drifting off the shore.
    for (let n = 0; n < 42; n++) {
      const a = rng() * Math.PI * 2;
      const r = isle.radius * (1.04 + rng() * 0.85);
      const x = isle.x + Math.cos(a) * r;
      const z = isle.z + Math.sin(a) * r;
      if (heightAt(x, z) > 2) continue;
      const pts = [];
      const sides = 5 + Math.floor(rng() * 3);
      const rad = 16 + rng() * 46;
      for (let s = 0; s < sides; s++) {
        const aa = (s / sides) * Math.PI * 2 + rng() * 0.5;
        const rr = rad * (0.65 + rng() * 0.55);
        pts.push({ x: x + Math.cos(aa) * rr, y: 0.7, z: z + Math.sin(aa) * rr });
      }
      floes.push({ pts, cx: x, cz: z, tone: 0.75 + rng() * 0.25 });
    }

    if (isle.lighthouse) {
      // On the coast point facing away from the village, on solid rock.
      const a = isle.seed % (Math.PI * 2);
      let placed = null;
      for (let r = isle.radius * 0.98; r > isle.radius * 0.4; r -= 40) {
        const x = isle.x + Math.cos(a) * r;
        const z = isle.z + Math.sin(a) * r;
        const h = heightAt(x, z);
        if (h > 10) {
          placed = { x, y: h, z, isle, phase: rng() * Math.PI * 2 };
          break;
        }
      }
      if (placed) lighthouses.push(placed);
    }
  }

  return { meshes, trees, houses, floes, lighthouses, runways: allRunways() };
}
