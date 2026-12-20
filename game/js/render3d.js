// render3d.js — hand-written 3D renderer for AURORA POST.
// Canvas 2D with a real perspective projection: world points are rotated
// into camera space, clipped against the near plane, projected, and
// painter-sorted back to front. Sky, aurora ribbons, stars, moon, sea,
// island meshes, villages, lighthouses, delivery rings and the aircraft
// (built from primitives) are all drawn here. No images, no libraries.

import { clamp, cross, dot, forwardOf, lerp, makeRng, rgbString, shade } from './util.js';
import { RUNWAY_LENGTH, RUNWAY_WIDTH } from './terrain.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const FOCAL = 625;
const NEAR = 2.2;

// ------------------------------------------------------------------ camera

export function makeCamera(pos, heading, pitch, roll) {
  const fwd = forwardOf(heading, pitch);
  const right0 = { x: Math.cos(heading), y: 0, z: -Math.sin(heading) };
  const up0 = cross(fwd, right0);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const right = {
    x: right0.x * cr - up0.x * sr,
    y: right0.y * cr - up0.y * sr,
    z: right0.z * cr - up0.z * sr,
  };
  const up = {
    x: right0.x * sr + up0.x * cr,
    y: right0.y * sr + up0.y * cr,
    z: right0.z * sr + up0.z * cr,
  };
  return { pos, heading, pitch, roll, fwd, right, up };
}

/** World point -> camera space {x right, y up, z forward}. */
export function toCamera(cam, p) {
  const dx = p.x - cam.pos.x;
  const dy = p.y - cam.pos.y;
  const dz = p.z - cam.pos.z;
  return {
    x: dx * cam.right.x + dy * cam.right.y + dz * cam.right.z,
    y: dx * cam.up.x + dy * cam.up.y + dz * cam.up.z,
    z: dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z,
  };
}

/** Camera-space point -> screen, or null behind the near plane. */
export function projectCam(c) {
  if (c.z < NEAR) return null;
  return {
    x: VIEW_W / 2 + (c.x / c.z) * FOCAL,
    y: VIEW_H / 2 - (c.y / c.z) * FOCAL,
    z: c.z,
    scale: FOCAL / c.z,
  };
}

export function project(cam, p) {
  return projectCam(toCamera(cam, p));
}

/** Clip a camera-space polygon against z >= NEAR (Sutherland–Hodgman). */
function clipNear(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const aIn = a.z >= NEAR;
    const bIn = b.z >= NEAR;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (NEAR - a.z) / (b.z - a.z);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: NEAR,
      });
    }
  }
  return out;
}

// --------------------------------------------------------------- sky / sea

const starRng = makeRng(20261220);
const STARS = Array.from({ length: 520 }, () => {
  const az = starRng() * Math.PI * 2;
  const el = Math.asin(starRng() * 0.98 + 0.02);
  return {
    dir: {
      x: Math.sin(az) * Math.cos(el),
      y: Math.sin(el),
      z: Math.cos(az) * Math.cos(el),
    },
    size: 0.6 + starRng() * 1.7,
    twinkle: starRng() * Math.PI * 2,
    warm: starRng() > 0.82,
  };
});

const MOON_DIR = (() => {
  const az = -0.85;
  const el = 0.52;
  return { x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: Math.cos(az) * Math.cos(el) };
})();

function drawSky(ctx, cam, time, dusk) {
  const horizonY = VIEW_H / 2 + Math.tan(cam.pitch) * FOCAL;
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  // Polar night teal/indigo, warming toward the horizon at dusk.
  grad.addColorStop(0, dusk > 0.55 ? '#101a3d' : '#04102b');
  grad.addColorStop(0.38, dusk > 0.55 ? '#1d2f5e' : '#072544');
  grad.addColorStop(0.62, dusk > 0.55 ? '#5b3a63' : '#0a3a54');
  grad.addColorStop(0.8, dusk > 0.55 ? '#c65d3f' : '#0e4d5c');
  grad.addColorStop(1, dusk > 0.55 ? '#e88a4e' : '#0d4356');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.rotate(cam.roll * 0.92);
  ctx.translate(-VIEW_W / 2, -VIEW_H / 2);

  // Stars.
  for (const star of STARS) {
    const c = {
      x: dot(star.dir, cam.right),
      y: dot(star.dir, cam.up),
      z: dot(star.dir, cam.fwd),
    };
    if (c.z < 0.08) continue;
    const sx = VIEW_W / 2 + (c.x / c.z) * FOCAL;
    const sy = VIEW_H / 2 - (c.y / c.z) * FOCAL;
    if (sx < -4 || sx > VIEW_W + 4 || sy < -4 || sy > horizonY + 30) continue;
    const tw = 0.55 + 0.45 * Math.sin(time * 2.1 + star.twinkle);
    ctx.globalAlpha = tw * (1 - dusk * 0.55);
    ctx.fillStyle = star.warm ? '#ffe9c4' : '#dff4ff';
    ctx.beginPath();
    ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Moon with halo and maria.
  const mc = {
    x: dot(MOON_DIR, cam.right),
    y: dot(MOON_DIR, cam.up),
    z: dot(MOON_DIR, cam.fwd),
  };
  if (mc.z > 0.05) {
    const mx = VIEW_W / 2 + (mc.x / mc.z) * FOCAL;
    const my = VIEW_H / 2 - (mc.y / mc.z) * FOCAL;
    if (mx > -140 && mx < VIEW_W + 140 && my > -140 && my < VIEW_H + 80) {
      const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 120);
      halo.addColorStop(0, 'rgba(220,240,255,0.5)');
      halo.addColorStop(0.35, 'rgba(170,215,255,0.16)');
      halo.addColorStop(1, 'rgba(170,215,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, 120, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4f9ff';
      ctx.beginPath();
      ctx.arc(mx, my, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(178,200,224,0.55)';
      for (const [ox, oy, r] of [[-9, -6, 7], [8, 4, 9], [-3, 12, 5], [13, -11, 4.5]]) {
        ctx.beginPath();
        ctx.arc(mx + ox, my + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawAurora(ctx, cam, time, dusk, horizonY);
  ctx.restore();
}

function drawAurora(ctx, cam, time, dusk, horizonY) {
  const strength = (1 - dusk * 0.45) * (0.82 + 0.18 * Math.sin(time * 0.13));
  if (strength <= 0.05) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pitchShift = Math.tan(cam.pitch) * FOCAL * 0.92;
  const headingPhase = cam.heading * 2.4;
  const ribbons = [
    { base: 92, amp: 34, height: 220, hue: ['rgba(52,255,170,', 'rgba(45,212,191,', 'rgba(124,58,237,'], speed: 0.16, alpha: 0.5 },
    { base: 164, amp: 40, height: 180, hue: ['rgba(74,222,128,', 'rgba(34,211,238,', 'rgba(59,130,246,'], speed: -0.11, alpha: 0.34 },
    { base: 42, amp: 22, height: 150, hue: ['rgba(167,243,208,', 'rgba(52,211,153,', 'rgba(168,85,247,'], speed: 0.07, alpha: 0.28 },
  ];
  for (const ribbon of ribbons) {
    const topPts = [];
    const botPts = [];
    for (let sx = -80; sx <= VIEW_W + 80; sx += 26) {
      const u = sx / VIEW_W;
      const wave =
        Math.sin(u * 5.2 + headingPhase + time * ribbon.speed) * ribbon.amp +
        Math.sin(u * 11.7 - headingPhase * 0.6 + time * ribbon.speed * 1.7) * ribbon.amp * 0.34;
      const topY = ribbon.base + pitchShift + wave;
      const depth = ribbon.height * (0.72 + 0.28 * Math.sin(u * 7.3 + time * 0.21 + headingPhase));
      topPts.push([sx, topY]);
      botPts.push([sx, Math.min(topY + depth, horizonY + 46)]);
    }
    const grad = ctx.createLinearGradient(0, ribbon.base + pitchShift - 30, 0, ribbon.base + pitchShift + ribbon.height);
    grad.addColorStop(0, `${ribbon.hue[2]}0)`);
    grad.addColorStop(0.22, `${ribbon.hue[0]}${0.34 * strength * ribbon.alpha * 2})`);
    grad.addColorStop(0.55, `${ribbon.hue[1]}${0.22 * strength * ribbon.alpha * 2})`);
    grad.addColorStop(1, `${ribbon.hue[1]}0)`);
    ctx.beginPath();
    ctx.moveTo(topPts[0][0], topPts[0][1]);
    for (const [x, y] of topPts.slice(1)) ctx.lineTo(x, y);
    for (let i = botPts.length - 1; i >= 0; i--) ctx.lineTo(botPts[i][0], botPts[i][1]);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Vertical rays shimmering inside the curtain.
    ctx.lineWidth = 3;
    for (let i = 0; i < topPts.length; i++) {
      const [x, yTop] = topPts[i];
      const yBot = botPts[i][1];
      const ray = 0.5 + 0.5 * Math.sin(x * 0.055 + time * 1.35 + headingPhase * 3);
      if (ray < 0.58) continue;
      ctx.strokeStyle = `${ribbon.hue[0]}${(ray - 0.58) * 0.3 * strength})`;
      ctx.beginPath();
      ctx.moveTo(x, yTop + 8);
      ctx.lineTo(x + Math.sin(time * 0.4 + x * 0.01) * 9, yBot);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSea(ctx, cam, time, dusk) {
  // One vast clipped quad for the sea surface, gradient-filled, then
  // moon/aurora glitter points scattered on a jittered grid.
  const R = 15000;
  const corners = [
    { x: cam.pos.x - R, y: 0, z: cam.pos.z - R },
    { x: cam.pos.x + R, y: 0, z: cam.pos.z - R },
    { x: cam.pos.x + R, y: 0, z: cam.pos.z + R },
    { x: cam.pos.x - R, y: 0, z: cam.pos.z + R },
  ].map((p) => toCamera(cam, p));
  const clipped = clipNear(corners);
  if (clipped.length < 3) return;
  const grad = ctx.createLinearGradient(0, VIEW_H * 0.34, 0, VIEW_H);
  grad.addColorStop(0, dusk > 0.55 ? '#274b6e' : '#0d3a56');
  grad.addColorStop(0.45, dusk > 0.55 ? '#173a5c' : '#082c46');
  grad.addColorStop(1, '#041a30');
  ctx.beginPath();
  clipped.forEach((c, i) => {
    const s = projectCam(c);
    if (!s) return;
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Glitter: deterministic sparkle field that twinkles with time.
  const rng = makeRng(99173);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 340; i++) {
    const gx = Math.floor(cam.pos.x / 260) * 260 + (rng() - 0.5) * 5200;
    const gz = Math.floor(cam.pos.z / 260) * 260 + (rng() - 0.5) * 5200;
    const s = project(cam, { x: gx, y: 0.4, z: gz });
    if (!s || s.x < 0 || s.x > VIEW_W || s.y < 0 || s.y > VIEW_H) continue;
    const tw = 0.5 + 0.5 * Math.sin(time * 2.6 + i * 1.71);
    if (tw < 0.55) continue;
    const w = clamp(s.scale * 7, 1, 26);
    ctx.globalAlpha = (tw - 0.55) * 0.5 * clamp(900 / s.z, 0.15, 1);
    ctx.fillStyle = i % 3 === 0 ? '#5eead4' : '#a5e8ff';
    ctx.fillRect(s.x - w / 2, s.y, w, Math.max(1, s.scale * 0.5));
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------ polygon soup

class PolySoup {
  constructor(ctx, cam) {
    this.ctx = ctx;
    this.cam = cam;
    this.items = [];
  }

  poly(pts, fill, { stroke = null, alpha = 1, glow = false } = {}) {
    const camPts = pts.map((p) => toCamera(this.cam, p));
    const depth = camPts.reduce((s, c) => s + c.z, 0) / camPts.length;
    if (depth < NEAR) {
      // Still keep it if part crosses the near plane (runway under camera).
      if (!camPts.some((c) => c.z >= NEAR)) return;
    }
    this.items.push({ camPts, depth, fill, stroke, alpha, glow });
  }

  point(p, radius, fill, alpha = 1) {
    const c = toCamera(this.cam, p);
    if (c.z < NEAR) return;
    this.items.push({ point: c, depth: c.z, radius, fill, alpha });
  }

  draw() {
    const { ctx } = this;
    this.items.sort((a, b) => b.depth - a.depth);
    for (const item of this.items) {
      if (item.point) {
        const s = projectCam(item.point);
        if (!s) continue;
        const r = clamp(item.radius * s.scale, 0.7, 26);
        ctx.globalAlpha = item.alpha;
        ctx.fillStyle = item.fill;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const clipped = clipNear(item.camPts);
      if (clipped.length < 3) continue;
      ctx.beginPath();
      let ok = true;
      clipped.forEach((c, i) => {
        const s = projectCam(c);
        if (!s) {
          ok = false;
          return;
        }
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      if (!ok) continue;
      ctx.closePath();
      ctx.globalAlpha = item.alpha;
      if (item.glow) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = item.fill;
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = item.fill;
        ctx.fill();
      }
      if (item.stroke) {
        ctx.strokeStyle = item.stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}

function fogRgb(rgb, dist, dusk) {
  const t = 1 - Math.exp(-dist * 0.00034);
  const fog = dusk > 0.55 ? [74, 62, 92] : [18, 48, 74];
  return rgbString(
    lerp(rgb[0], fog[0], t),
    lerp(rgb[1], fog[1], t),
    lerp(rgb[2], fog[2], t),
  );
}

// ------------------------------------------------------------ world pieces

function addTerrain(soup, world, cam, dusk, drawDist) {
  for (const mesh of world.meshes) {
    const isleDist = Math.hypot(cam.pos.x - mesh.isle.x, cam.pos.z - mesh.isle.z);
    if (isleDist > drawDist + mesh.isle.radius) continue;
    for (const quad of mesh.quads) {
      const dx = quad.cx - cam.pos.x;
      const dz = quad.cz - cam.pos.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > drawDist * drawDist) continue;
      // Cheap facing cull: skip quads well behind the camera.
      const ahead = dx * cam.fwd.x + dz * cam.fwd.z + (quad.cy - cam.pos.y) * cam.fwd.y;
      if (ahead < -160) continue;
      const dist = Math.sqrt(dist2);
      const rgb = [
        quad.rgb[0] * quad.shade,
        quad.rgb[1] * quad.shade,
        quad.rgb[2] * quad.shade,
      ];
      soup.poly(quad.pts, fogRgb(rgb, dist, dusk));
    }
  }
}

function addFloes(soup, world, cam, dusk, drawDist) {
  for (const floe of world.floes) {
    const dist = Math.hypot(floe.cx - cam.pos.x, floe.cz - cam.pos.z);
    if (dist > drawDist) continue;
    const rgb = [205 * floe.tone, 228 * floe.tone, 240 * floe.tone];
    soup.poly(floe.pts, fogRgb(rgb, dist, dusk), { stroke: 'rgba(190,230,250,0.35)' });
  }
}

function addRunway(soup, rwy, cam, time) {
  const dist = Math.hypot(rwy.cx - cam.pos.x, rwy.cz - cam.pos.z);
  if (dist > 5200) return;
  const y = rwy.elevation + 0.55;
  const corner = (along, across, lift = 0) => ({
    x: rwy.cx + rwy.dir.x * along + rwy.side.x * across,
    y: y + lift,
    z: rwy.cz + rwy.dir.z * along + rwy.side.z * across,
  });
  const L = RUNWAY_LENGTH / 2;
  const W = RUNWAY_WIDTH / 2;
  // Apron of packed snow, then the dark strip itself.
  soup.poly(
    [corner(-L - 26, -W - 20, -0.25), corner(L + 26, -W - 20, -0.25), corner(L + 26, W + 20, -0.25), corner(-L - 26, W + 20, -0.25)],
    'rgba(214,232,242,0.9)',
  );
  soup.poly(
    [corner(-L, -W), corner(L, -W), corner(L, W), corner(-L, W)],
    '#1c2b3a',
    { stroke: 'rgba(220,245,255,0.5)' },
  );
  // Centreline dashes.
  for (let a = -L + 34; a < L - 20; a += 52) {
    soup.poly(
      [corner(a, -1.6, 0.12), corner(a + 26, -1.6, 0.12), corner(a + 26, 1.6, 0.12), corner(a, 1.6, 0.12)],
      'rgba(240,249,255,0.92)',
    );
  }
  // Threshold bars at both ends.
  for (const end of [-L + 12, L - 30]) {
    for (let s = -3; s <= 3; s++) {
      soup.poly(
        [corner(end, s * 6 - 1.8, 0.12), corner(end + 18, s * 6 - 1.8, 0.12), corner(end + 18, s * 6 + 1.8, 0.12), corner(end, s * 6 + 1.8, 0.12)],
        'rgba(240,249,255,0.9)',
      );
    }
  }
  // Edge lights: amber jewels down both sides, brighter at the thresholds.
  const pulse = 0.75 + 0.25 * Math.sin(time * 2.4);
  for (let a = -L; a <= L; a += 56) {
    for (const sideSign of [-1, 1]) {
      const p = corner(a, sideSign * (W + 4), 1.6);
      soup.point(p, 1.5, `rgba(255,190,90,${pulse})`);
      soup.point(p, 3.4, 'rgba(255,160,60,0.18)');
    }
  }
  for (const end of [-L, L]) {
    for (let s = -2; s <= 2; s++) {
      soup.point(corner(end, s * 10, 1.8), 1.7, 'rgba(110,255,190,0.95)');
    }
  }
}

function addHouses(soup, world, cam, time) {
  for (const house of world.houses) {
    const dist = Math.hypot(house.x - cam.pos.x, house.z - cam.pos.z);
    if (dist > 3400) continue;
    const sin = Math.sin(house.rot);
    const cos = Math.cos(house.rot);
    const local = (lx, ly, lz) => ({
      x: house.x + lx * cos + lz * sin,
      y: house.y + ly,
      z: house.z - lx * sin + lz * cos,
    });
    const w = house.w / 2;
    const d = house.d / 2;
    const h = house.hgt;
    const wall = dist > 1600 ? '#2b3d52' : '#41576f';
    // Four walls + pitched roof (two slabs). Painter sort handles faces.
    soup.poly([local(-w, 0, d), local(w, 0, d), local(w, h, d), local(-w, h, d)], wall);
    soup.poly([local(w, 0, -d), local(-w, 0, -d), local(-w, h, -d), local(w, h, -d)], shade('#41576f', 0.72));
    soup.poly([local(w, 0, d), local(w, 0, -d), local(w, h, -d), local(w, h, d)], shade('#41576f', 0.86));
    soup.poly([local(-w, 0, -d), local(-w, 0, d), local(-w, h, d), local(-w, h, -d)], shade('#41576f', 0.6));
    soup.poly([local(-w - 1, h, d + 1), local(w + 1, h, d + 1), local(w + 1, h + h * 0.55, 0), local(-w - 1, h + h * 0.55, 0)], house.roof);
    soup.poly([local(w + 1, h, -d - 1), local(-w - 1, h, -d - 1), local(-w - 1, h + h * 0.55, 0), local(w + 1, h + h * 0.55, 0)], shade(house.roof, 0.75));
    soup.poly([local(-w - 1, h + h * 0.55, 0), local(w + 1, h + h * 0.55, 0), local(w + 1, h + h * 0.55 + 0.6, 0), local(-w - 1, h + h * 0.55 + 0.6, 0)], 'rgba(238,248,255,0.95)');
    // Lit windows: the village glow that sells the polar night.
    const flicker = 0.85 + 0.15 * Math.sin(time * 3 + house.x * 0.37);
    soup.point(local(-w * 0.45, h * 0.55, d + 0.4), 1.15, `rgba(255,${Math.round(196 * house.warm)},110,${flicker})`);
    soup.point(local(w * 0.45, h * 0.55, d + 0.4), 1.15, `rgba(255,214,140,${flicker})`);
    soup.point(local(0, h * 0.8, d + 0.4), 2.6, 'rgba(255,180,90,0.16)');
  }
}

function addTrees(soup, world, cam) {
  for (const tree of world.trees) {
    const dx = tree.x - cam.pos.x;
    const dz = tree.z - cam.pos.z;
    const dist2 = dx * dx + dz * dz;
    if (dist2 > 1900 * 1900) continue;
    const ahead = dx * cam.fwd.x + dz * cam.fwd.z;
    if (ahead < -60) continue;
    // Billboarded spruce: two stacked triangles facing the camera.
    const rx = cam.right.x;
    const rz = cam.right.z;
    const w = tree.s * 0.34;
    const base = { x: tree.x, y: tree.y - 0.5, z: tree.z };
    const left = { x: tree.x - rx * w, y: tree.y, z: tree.z - rz * w };
    const right = { x: tree.x + rx * w, y: tree.y, z: tree.z + rz * w };
    const midL = { x: tree.x - rx * w * 0.62, y: tree.y + tree.s * 0.52, z: tree.z - rz * w * 0.62 };
    const midR = { x: tree.x + rx * w * 0.62, y: tree.y + tree.s * 0.52, z: tree.z + rz * w * 0.62 };
    const tip = { x: tree.x, y: tree.y + tree.s, z: tree.z };
    const tone = 0.75 + tree.tone * 0.5;
    soup.poly([left, right, midR, midL], rgbString(13 * tone, 52 * tone, 46 * tone));
    soup.poly([midL, midR, tip], rgbString(20 * tone, 72 * tone, 60 * tone));
    soup.point({ x: tree.x, y: tree.y + tree.s * 0.96, z: tree.z }, 0.8, 'rgba(235,248,255,0.85)');
    void base;
  }
}

function addLighthouse(soup, light, cam, time) {
  const dist = Math.hypot(light.x - cam.pos.x, light.z - cam.pos.z);
  if (dist > 7000) return;
  const height = 46;
  const baseY = light.y;
  const segments = 8;
  // Tapered striped tower.
  for (let band = 0; band < 4; band++) {
    const y0 = baseY + (height * band) / 4;
    const y1 = baseY + (height * (band + 1)) / 4;
    const r0 = lerp(6.4, 3.6, band / 4);
    const r1 = lerp(6.4, 3.6, (band + 1) / 4);
    const colour = band % 2 === 0 ? '#e8eef4' : '#c22f3d';
    for (let s = 0; s < segments; s++) {
      const a0 = (s / segments) * Math.PI * 2;
      const a1 = ((s + 1) / segments) * Math.PI * 2;
      soup.poly(
        [
          { x: light.x + Math.cos(a0) * r0, y: y0, z: light.z + Math.sin(a0) * r0 },
          { x: light.x + Math.cos(a1) * r0, y: y0, z: light.z + Math.sin(a1) * r0 },
          { x: light.x + Math.cos(a1) * r1, y: y1, z: light.z + Math.sin(a1) * r1 },
          { x: light.x + Math.cos(a0) * r1, y: y1, z: light.z + Math.sin(a0) * r1 },
        ],
        colour,
      );
    }
  }
  const lampY = baseY + height + 4;
  soup.poly(
    [
      { x: light.x - 4.6, y: baseY + height, z: light.z - 4.6 },
      { x: light.x + 4.6, y: baseY + height, z: light.z - 4.6 },
      { x: light.x + 4.6, y: baseY + height + 2, z: light.z - 4.6 },
      { x: light.x - 4.6, y: baseY + height + 2, z: light.z - 4.6 },
    ],
    '#22344a',
  );
  soup.point({ x: light.x, y: lampY, z: light.z }, 3.2, 'rgba(255,240,190,0.98)');
  soup.point({ x: light.x, y: lampY, z: light.z }, 9, 'rgba(255,220,150,0.22)');

  // Twin rotating beams.
  const beamAngle = time * 0.55 + light.phase;
  for (const flip of [0, Math.PI]) {
    const a = beamAngle + flip;
    const dir = { x: Math.sin(a), y: -0.045, z: Math.cos(a) };
    const len = 1500;
    const tip = { x: light.x + dir.x * len, y: lampY + dir.y * len, z: light.z + dir.z * len };
    const side = { x: dir.z, y: 0, z: -dir.x };
    const spread = 95;
    soup.poly(
      [
        { x: light.x, y: lampY, z: light.z },
        { x: tip.x + side.x * spread, y: tip.y + 26, z: tip.z + side.z * spread },
        { x: tip.x - side.x * spread, y: tip.y - 26, z: tip.z - side.z * spread },
      ],
      'rgba(255,236,180,0.10)',
      { glow: true },
    );
    soup.poly(
      [
        { x: light.x, y: lampY, z: light.z },
        { x: tip.x + side.x * spread * 0.4, y: tip.y + 10, z: tip.z + side.z * spread * 0.4 },
        { x: tip.x - side.x * spread * 0.4, y: tip.y - 10, z: tip.z - side.z * spread * 0.4 },
      ],
      'rgba(255,244,200,0.13)',
      { glow: true },
    );
  }
}

export function addRing(soup, ring, time, isObjective) {
  const segments = 30;
  const tube = isObjective ? 2.6 : 1.9;
  const pulse = 0.82 + 0.18 * Math.sin(time * 3.2 + ring.phase);
  const baseColour = ring.done ? 'rgba(94,234,212,' : isObjective ? 'rgba(255,209,102,' : 'rgba(103,232,249,';
  const right = { x: Math.cos(ring.heading), y: 0, z: -Math.sin(ring.heading) };
  const up = { x: 0, y: 1, z: 0 };
  const pt = (angle, rad) => ({
    x: ring.x + (right.x * Math.cos(angle) + up.x * Math.sin(angle)) * rad,
    y: ring.y + Math.sin(angle) * rad,
    z: ring.z + (right.z * Math.cos(angle) + up.z * Math.sin(angle)) * rad,
  });
  for (let s = 0; s < segments; s++) {
    const a0 = (s / segments) * Math.PI * 2;
    const a1 = ((s + 1) / segments) * Math.PI * 2;
    // Outer glow pass then the bright core.
    soup.poly(
      [pt(a0, ring.radius - tube * 2.1), pt(a1, ring.radius - tube * 2.1), pt(a1, ring.radius + tube * 2.1), pt(a0, ring.radius + tube * 2.1)],
      `${baseColour}${0.13 * pulse})`,
      { glow: true },
    );
    soup.poly(
      [pt(a0, ring.radius - tube), pt(a1, ring.radius - tube), pt(a1, ring.radius + tube), pt(a0, ring.radius + tube)],
      `${baseColour}${0.92 * pulse})`,
      { glow: true },
    );
  }
  // Orbiting sparkle beads so the ring reads at distance.
  for (let s = 0; s < 6; s++) {
    const a = time * 1.4 + ring.phase + (s / 6) * Math.PI * 2;
    soup.point(pt(a, ring.radius), 1.7, `${baseColour}0.95)`);
  }
  if (isObjective && !ring.done) {
    // Faint membrane inside the objective ring.
    const disc = [];
    for (let s = 0; s < 18; s++) disc.push(pt((s / 18) * Math.PI * 2, ring.radius - tube));
    soup.poly(disc, `rgba(255,209,102,${0.055 + 0.03 * pulse})`, { glow: true });
  }
}

// --------------------------------------------------------------- aircraft

/**
 * The mailplane, built from primitives in local space
 * (x right, y up, z toward the nose) and transformed by attitude.
 */
export function addAircraft(soup, flight, time) {
  const ac = flight.aircraft;
  const camBasis = makeCamera(flight.pos, flight.heading, flight.pitch, flight.roll);
  const local = (x, y, z) => ({
    x: flight.pos.x + camBasis.right.x * x + camBasis.up.x * y + camBasis.fwd.x * z,
    y: flight.pos.y + camBasis.right.y * x + camBasis.up.y * y + camBasis.fwd.y * z,
    z: flight.pos.z + camBasis.right.z * x + camBasis.up.z * y + camBasis.fwd.z * z,
  });
  const box = (cx, cy, cz, w, h, d, colours) => {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const y0 = cy - h / 2;
    const y1 = cy + h / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    soup.poly([local(x0, y1, z0), local(x1, y1, z0), local(x1, y1, z1), local(x0, y1, z1)], colours.top);
    soup.poly([local(x0, y0, z1), local(x1, y0, z1), local(x1, y0, z0), local(x0, y0, z0)], colours.bottom);
    soup.poly([local(x1, y0, z0), local(x1, y0, z1), local(x1, y1, z1), local(x1, y1, z0)], colours.side);
    soup.poly([local(x0, y0, z1), local(x0, y0, z0), local(x0, y1, z0), local(x0, y1, z1)], shade(colours.side.startsWith('#') ? colours.side : '#888888', 0.78));
    soup.poly([local(x0, y0, z1), local(x1, y0, z1), local(x1, y1, z1), local(x0, y1, z1)], colours.front || colours.side);
    soup.poly([local(x1, y0, z0), local(x0, y0, z0), local(x0, y1, z0), local(x1, y1, z0)], colours.back || colours.side);
  };

  const bodyTop = shade(ac.body, 1.0);
  const bodySide = shade(ac.body, 0.82);
  const bodyBottom = shade(ac.body, 0.55);
  const accent = ac.accent;
  const wingTop = shade(ac.wing, 0.98);
  const wingBottom = shade(ac.wing, 0.6);

  // Fuselage: nose cowl, cabin block, tapering tail cone (3 boxes).
  box(0, 0, 2.55, 1.5, 1.55, 1.7, { top: shade(accent, 0.95), side: shade(accent, 0.8), bottom: shade(accent, 0.5), front: shade(accent, 0.66) });
  box(0, 0.12, 0.7, 1.72, 1.85, 2.6, { top: bodyTop, side: bodySide, bottom: bodyBottom });
  box(0, 0.28, -1.9, 1.18, 1.3, 2.7, { top: bodyTop, side: bodySide, bottom: bodyBottom });
  box(0, 0.45, -4.15, 0.62, 0.85, 1.9, { top: bodyTop, side: bodySide, bottom: bodyBottom });
  // Cheatline stripe along the cabin.
  box(0, -0.18, 0.55, 1.78, 0.34, 3.4, { top: accent, side: accent, bottom: shade(accent, 0.6) });
  // Canopy glass.
  box(0, 1.02, 1.05, 1.3, 0.78, 1.9, { top: 'rgba(150,225,255,0.92)', side: 'rgba(96,180,235,0.9)', bottom: 'rgba(60,120,180,0.9)', front: 'rgba(190,240,255,0.95)' });
  // Mail sack bulge behind the cabin.
  box(0, 0.72, -1.15, 1.3, 0.8, 1.3, { top: '#b45309', side: '#92400e', bottom: '#78350f' });

  // High wing with accent tips.
  box(0, 1.18, 0.55, 11.6, 0.24, 2.15, { top: wingTop, side: shade(ac.wing, 0.8), bottom: wingBottom });
  box(-5.45, 1.18, 0.55, 0.85, 0.3, 2.2, { top: accent, side: shade(accent, 0.8), bottom: shade(accent, 0.55) });
  box(5.45, 1.18, 0.55, 0.85, 0.3, 2.2, { top: accent, side: shade(accent, 0.8), bottom: shade(accent, 0.55) });
  // Wing struts.
  for (const s of [-1, 1]) {
    soup.poly([local(s * 0.8, -0.6, 1.15), local(s * 2.7, 1.08, 1.15), local(s * 2.7, 1.08, 0.85), local(s * 0.8, -0.6, 0.85)], shade(ac.body, 0.7));
    soup.poly([local(s * 0.8, -0.6, -0.1), local(s * 2.7, 1.08, -0.1), local(s * 2.7, 1.08, -0.4), local(s * 0.8, -0.6, -0.4)], shade(ac.body, 0.62));
  }
  // Tailplane + fin with accent flash.
  box(0, 0.62, -4.9, 4.3, 0.18, 1.25, { top: wingTop, side: shade(ac.wing, 0.8), bottom: wingBottom });
  soup.poly([local(0, 0.6, -5.55), local(0, 2.35, -5.35), local(0, 2.5, -4.35), local(0, 0.75, -3.95)], accent);
  soup.poly([local(0.09, 0.6, -5.55), local(0.09, 2.35, -5.35), local(0.09, 2.5, -4.35), local(0.09, 0.75, -3.95)], shade(accent, 0.82));

  // Landing gear: legs, wheels and snow skis, animated by gearAnim.
  const gear = flight.gearAnim;
  if (gear > 0.03) {
    const drop = gear;
    for (const s of [-1, 1]) {
      soup.poly(
        [local(s * 0.75, -0.75, 1.15), local(s * 1.25, -0.75 - 1.15 * drop, 1.3), local(s * 1.45, -0.75 - 1.15 * drop, 1.3), local(s * 0.95, -0.75, 1.15)],
        '#334155',
      );
      box(s * 1.35, -0.95 - 1.15 * drop, 1.3, 0.42, 0.95, 0.95, { top: '#1f2937', side: '#111827', bottom: '#030712' });
      box(s * 1.35, -1.5 - 1.15 * drop, 1.35, 0.55, 0.14, 3.1, { top: '#cbd5e1', side: '#94a3b8', bottom: '#64748b' });
    }
    box(0, -0.8 - 0.9 * drop, -4.5, 0.3, 0.6, 0.6, { top: '#1f2937', side: '#111827', bottom: '#030712' });
  }

  // Propeller: spinner, two blades and a translucent disc.
  const propZ = 3.55;
  box(0, 0, propZ - 0.12, 0.5, 0.5, 0.55, { top: '#e2e8f0', side: '#cbd5e1', bottom: '#94a3b8' });
  const disc = [];
  for (let s = 0; s < 20; s++) {
    const a = (s / 20) * Math.PI * 2;
    disc.push(local(Math.cos(a) * 1.95, Math.sin(a) * 1.95, propZ));
  }
  soup.poly(disc, 'rgba(220,240,255,0.10)', { glow: true });
  for (const flip of [0, Math.PI]) {
    const a = flight.propAngle + flip;
    const tipX = Math.cos(a) * 1.95;
    const tipY = Math.sin(a) * 1.95;
    const px = -Math.sin(a) * 0.17;
    const py = Math.cos(a) * 0.17;
    soup.poly(
      [local(px, py, propZ), local(tipX + px * 0.5, tipY + py * 0.5, propZ), local(tipX - px * 0.5, tipY - py * 0.5, propZ), local(-px, -py, propZ)],
      '#2b2118',
    );
    soup.point(local(tipX, tipY, propZ), 0.22, accent);
  }

  // Navigation lights: red port, green starboard, white tail, strobe.
  const strobe = (time * 1.4) % 1 < 0.07;
  soup.point(local(-5.9, 1.18, 0.55), 0.34, 'rgba(255,70,70,0.98)');
  soup.point(local(5.9, 1.18, 0.55), 0.34, 'rgba(70,255,150,0.98)');
  soup.point(local(0, 0.62, -5.6), 0.3, 'rgba(255,255,255,0.95)');
  if (strobe) {
    soup.point(local(-5.9, 1.18, 0.55), 1.5, 'rgba(255,255,255,0.5)');
    soup.point(local(5.9, 1.18, 0.55), 1.5, 'rgba(255,255,255,0.5)');
  }
  // Landing light beam when the gear is down.
  if (flight.gearAnim > 0.6 && !flight.onGround) {
    const from = local(0, -0.4, 3.2);
    const to = local(0, -7, 46);
    soup.poly([from, { x: to.x - 4, y: to.y, z: to.z }, { x: to.x + 4, y: to.y, z: to.z }], 'rgba(255,244,200,0.07)', { glow: true });
  }
}

// ------------------------------------------------------------------- scene

/**
 * Draw the whole 3D scene. scene: {world, flight, cam, rings,
 * objectiveIndex, time, dusk, quality, showAircraft}
 */
export function drawScene(ctx, scene) {
  const { world, flight, cam, rings, objectiveIndex, time, dusk, quality, showAircraft } = scene;
  drawSky(ctx, cam, time, dusk);
  drawSea(ctx, cam, time, dusk);

  const drawDist = quality === 'low' ? 3300 : quality === 'medium' ? 4600 : 6200;
  const soup = new PolySoup(ctx, cam);
  addTerrain(soup, world, cam, dusk, drawDist);
  addFloes(soup, world, cam, dusk, drawDist);
  for (const rwy of world.runways) addRunway(soup, rwy, cam, time);
  addHouses(soup, world, cam, time);
  addTrees(soup, world, cam);
  for (const light of world.lighthouses) addLighthouse(soup, light, cam, time);
  rings.forEach((ring, i) => {
    const dist = Math.hypot(ring.x - cam.pos.x, ring.z - cam.pos.z);
    if (dist < 6500) addRing(soup, ring, time, i === objectiveIndex);
  });
  if (showAircraft) addAircraft(soup, flight, time);
  soup.draw();

  // Falling snow motes near the camera for speed sensation.
  if (quality !== 'low') {
    ctx.save();
    ctx.fillStyle = 'rgba(240,250,255,0.75)';
    const rng = makeRng(Math.floor(time * 2.2) + 4242);
    for (let i = 0; i < 46; i++) {
      const sx = rng() * VIEW_W;
      const sy = (rng() * VIEW_H + time * 46 * (0.4 + rng())) % VIEW_H;
      const r = 0.7 + rng() * 1.6;
      ctx.globalAlpha = 0.16 + rng() * 0.3;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
