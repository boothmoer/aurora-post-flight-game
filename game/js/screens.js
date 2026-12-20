// screens.js — every menu surface of AURORA POST, drawn on the same canvas
// as the game (over the live aurora scene): title, hangar with all
// 6 aircraft, mode select, the 28-route campaign board, briefing, pause,
// help, settings and the debrief/results screen.

import { AIRCRAFT, HELP_LINES, ISLES, MODES, ROUTES, ROUTE_TYPE_LABEL, SUBTITLE, TITLE, isleById } from './data.js';
import { clamp, formatTime, panel, roundRectPath, shade, text } from './util.js';

const CYAN = '#7df0ff';
const GOLD = '#ffd166';
const INK = '#eefbff';
const DIM = '#a8d8ec';

export function dimBackdrop(ctx, alpha = 0.42) {
  const grad = ctx.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, `rgba(2,10,24,${alpha})`);
  grad.addColorStop(0.6, `rgba(2,12,28,${alpha * 0.72})`);
  grad.addColorStop(1, `rgba(2,8,20,${alpha + 0.14})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);
}

export function drawButton(ctx, x, y, w, h, label, sub, { selected = false, hover = false, accent = CYAN } = {}) {
  const fill = selected
    ? 'rgba(14,80,110,0.88)'
    : hover
      ? 'rgba(10,52,84,0.88)'
      : 'rgba(4,24,46,0.78)';
  panel(ctx, x, y, w, h, 13, fill, selected || hover ? accent : 'rgba(125,240,255,0.32)');
  if (selected) {
    ctx.fillStyle = accent;
    roundRectPath(ctx, x, y + 10, 5, h - 20, 2.5);
    ctx.fill();
  }
  text(ctx, label, x + 26, y + (sub ? h / 2 - 13 : h / 2 + 1), {
    size: 21,
    color: selected ? '#ffffff' : INK,
    weight: 800,
    spacing: 0.5,
  });
  if (sub) {
    text(ctx, sub, x + 26, y + h / 2 + 16, { size: 13.5, color: DIM, weight: 600 });
  }
  if (selected) {
    text(ctx, '›', x + w - 26, y + h / 2, { size: 30, color: accent, align: 'center', weight: 800 });
  }
}

export function titleBlock(ctx, y = 92, scale = 1) {
  text(ctx, '✉  THE POLAR MAIL SERVICE  ✉', 640, y - 44 * scale, {
    size: 14 * scale, color: CYAN, align: 'center', weight: 800, spacing: 5, shadow: true,
  });
  // Gradient display title.
  ctx.save();
  ctx.font = `900 ${76 * scale}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const grad = ctx.createLinearGradient(340, y - 40, 940, y + 40);
  grad.addColorStop(0, '#a5f3fc');
  grad.addColorStop(0.45, '#ffffff');
  grad.addColorStop(0.75, '#6ee7b7');
  grad.addColorStop(1, '#c4b5fd');
  ctx.shadowColor = 'rgba(45,212,191,0.65)';
  ctx.shadowBlur = 26;
  ctx.fillStyle = grad;
  // Manual letter spacing for the masthead.
  const word = TITLE;
  const spacing = 10 * scale;
  const widths = [...word].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((s, w) => s + w, 0) + spacing * (word.length - 1);
  let cx = 640 - total / 2;
  ctx.textAlign = 'left';
  [...word].forEach((ch, i) => {
    ctx.fillText(ch, cx, y);
    cx += widths[i] + spacing;
  });
  ctx.restore();
  text(ctx, SUBTITLE, 640, y + 58 * scale, {
    size: 20 * scale, color: GOLD, align: 'center', weight: 800, spacing: 3, shadow: true,
  });
}

export const TITLE_MENU = [
  { id: 'fly', label: 'Fly the Post', sub: '4 modes: campaign · free flight · ring rush · landing' },
  { id: 'campaign', label: 'Campaign Routes', sub: '28 postal routes · 7 isles · graded deliveries' },
  { id: 'hangar', label: 'Hangar', sub: 'Choose from 6 mailplanes' },
  { id: 'help', label: 'How to Fly', sub: 'Controls, scoring and settings' },
];

export function titleMenuRect(i) {
  return { x: 400, y: 268 + i * 76, w: 480, h: 64 };
}

export function drawTitle(ctx, { selected, hover, save, completed, total }) {
  dimBackdrop(ctx, 0.3);
  titleBlock(ctx, 118);
  TITLE_MENU.forEach((item, i) => {
    const r = titleMenuRect(i);
    drawButton(ctx, r.x, r.y, r.w, r.h, item.label, item.sub, {
      selected: i === selected,
      hover: i === hover,
    });
  });
  const aircraft = AIRCRAFT.find((a) => a.id === save.aircraftId) || AIRCRAFT[0];
  text(ctx, `Aircraft: ${aircraft.name}   ·   Routes delivered: ${completed}/28   ·   Campaign score: ${total}`, 640, 682, {
    size: 15, color: DIM, align: 'center', weight: 700, shadow: true,
  });
  text(ctx, '↑↓ choose · Enter select · mouse works too · C camera in flight', 640, 704, {
    size: 12.5, color: 'rgba(168,216,236,0.75)', align: 'center', weight: 600,
  });
}

// ------------------------------------------------------------------ hangar

export function hangarCardRect(i) {
  const col = i % 3;
  const row = Math.floor(i / 3);
  return { x: 56 + col * 404, y: 196 + row * 222, w: 384, h: 204 };
}

/** Side-profile portrait of a mailplane, drawn from shapes. */
export function drawAircraftProfile(ctx, ac, cx, cy, scale = 1, flip = false) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale((flip ? -1 : 1) * scale, scale);
  // Soft shadow ellipse.
  ctx.fillStyle = 'rgba(0,10,24,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 44, 118, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tail fin + tailplane.
  ctx.fillStyle = ac.accent;
  ctx.beginPath();
  ctx.moveTo(-104, -6);
  ctx.lineTo(-116, -52);
  ctx.quadraticCurveTo(-96, -58, -84, -46);
  ctx.lineTo(-70, -12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(ac.wing, 0.85);
  ctx.beginPath();
  ctx.moveTo(-118, 2);
  ctx.lineTo(-66, -4);
  ctx.lineTo(-62, 6);
  ctx.lineTo(-112, 12);
  ctx.closePath();
  ctx.fill();
  // Fuselage.
  const bodyGrad = ctx.createLinearGradient(0, -34, 0, 30);
  bodyGrad.addColorStop(0, shade(ac.body, 1.02));
  bodyGrad.addColorStop(0.55, ac.body);
  bodyGrad.addColorStop(1, shade(ac.body, 0.62));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-108, -8);
  ctx.quadraticCurveTo(-40, -26, 30, -24);
  ctx.quadraticCurveTo(96, -22, 118, -4);
  ctx.quadraticCurveTo(124, 8, 104, 18);
  ctx.quadraticCurveTo(40, 30, -30, 26);
  ctx.quadraticCurveTo(-88, 20, -108, 6);
  ctx.closePath();
  ctx.fill();
  // Cheatline + mail roundel.
  ctx.fillStyle = ac.accent;
  ctx.beginPath();
  ctx.moveTo(-100, 8);
  ctx.quadraticCurveTo(0, 16, 112, 4);
  ctx.lineTo(108, 14);
  ctx.quadraticCurveTo(0, 26, -96, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-52, -2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ac.accent;
  text(ctx, '✉', -52, -1, { size: 13, color: ac.accent, align: 'center', weight: 900 });
  // Canopy.
  const glass = ctx.createLinearGradient(0, -46, 0, -18);
  glass.addColorStop(0, '#c8f2ff');
  glass.addColorStop(1, '#4aa8dd');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(6, -22);
  ctx.quadraticCurveTo(18, -46, 48, -44);
  ctx.quadraticCurveTo(74, -42, 82, -20);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,40,70,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // High wing (perspective slab) + strut.
  ctx.fillStyle = shade(ac.wing, 0.96);
  ctx.beginPath();
  ctx.moveTo(-6, -30);
  ctx.lineTo(58, -34);
  ctx.lineTo(96, -58);
  ctx.lineTo(38, -54);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = ac.accent;
  ctx.beginPath();
  ctx.moveTo(82, -56.5);
  ctx.lineTo(96, -58);
  ctx.lineTo(58, -34);
  ctx.lineTo(48, -35);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = shade(ac.body, 0.6);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(26, 18);
  ctx.lineTo(52, -32);
  ctx.stroke();
  // Engine cowl + propeller.
  ctx.fillStyle = shade(ac.accent, 0.9);
  ctx.beginPath();
  ctx.ellipse(112, 2, 15, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2b2118';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, -38);
  ctx.lineTo(128, 42);
  ctx.stroke();
  ctx.fillStyle = ac.accent;
  ctx.beginPath();
  ctx.arc(128, -38, 5, 0, Math.PI * 2);
  ctx.arc(128, 42, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(126, 2, 7, 0, Math.PI * 2);
  ctx.fill();
  // Gear + skis.
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(52, 24);
  ctx.lineTo(62, 44);
  ctx.moveTo(18, 26);
  ctx.lineTo(30, 44);
  ctx.stroke();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(64, 46, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  roundRectPath(ctx, 22, 54, 92, 6, 3);
  ctx.fill();
  ctx.restore();
}

function statBar(ctx, x, y, label, frac, colour) {
  text(ctx, label, x, y + 6, { size: 10.5, color: DIM, weight: 800, spacing: 1 });
  panel(ctx, x + 44, y, 104, 11, 5, 'rgba(8,30,52,0.9)', 'rgba(125,240,255,0.25)');
  const w = clamp(frac, 0, 1) * 100;
  if (w > 3) {
    roundRectPath(ctx, x + 46, y + 2, w, 7, 3.5);
    ctx.fillStyle = colour;
    ctx.fill();
  }
}

export function drawHangar(ctx, { selected, hover, chosenId }) {
  dimBackdrop(ctx, 0.46);
  text(ctx, 'THE HANGAR', 640, 58, { size: 40, color: '#ffffff', align: 'center', weight: 900, spacing: 8, shadow: true });
  text(ctx, '6 aircraft · pick your mailplane — speed, climb, agility and endurance all differ', 640, 96, {
    size: 16, color: GOLD, align: 'center', weight: 700, shadow: true,
  });
  AIRCRAFT.forEach((ac, i) => {
    const r = hangarCardRect(i);
    const isSel = i === selected;
    const isChosen = ac.id === chosenId;
    panel(ctx, r.x, r.y, r.w, r.h, 16,
      isSel ? 'rgba(10,58,92,0.92)' : i === hover ? 'rgba(8,42,72,0.9)' : 'rgba(4,24,46,0.84)',
      isSel ? GOLD : 'rgba(125,240,255,0.3)');
    if (isChosen) {
      panel(ctx, r.x + r.w - 108, r.y + 12, 94, 26, 8, 'rgba(255,209,102,0.92)', null);
      text(ctx, '★ IN SERVICE', r.x + r.w - 61, r.y + 26, { size: 11, color: '#3a2a05', align: 'center', weight: 900 });
    }
    drawAircraftProfile(ctx, ac, r.x + 124, r.y + 72, 0.8);
    text(ctx, ac.name, r.x + 20, r.y + 136, { size: 21, color: '#ffffff', weight: 800 });
    text(ctx, ac.role, r.x + 20, r.y + 158, { size: 13, color: CYAN, weight: 700 });
    wrapText(ctx, ac.blurb, r.x + 20, r.y + 178, 182, 15, { size: 11.5, color: DIM, weight: 600 });
    const bx = r.x + 222;
    statBar(ctx, bx, r.y + 130, 'SPD', (ac.speed - 48) / 52, '#38e1c6');
    statBar(ctx, bx, r.y + 148, 'CLB', ac.climb / 16, '#7dd87d');
    statBar(ctx, bx, r.y + 166, 'TURN', ac.turn / 1.55, '#f0abfc');
    statBar(ctx, bx, r.y + 184, 'FUEL', ac.fuel / 21, GOLD);
  });
  const ac = AIRCRAFT[selected];
  text(ctx, `${ac.name}: cruise ${Math.round(ac.speed * 1.944)} kt · stall ${Math.round(ac.stall * 1.944)} kt · endurance ${ac.fuel} min — Enter to fly her, Esc to go back`, 640, 686, {
    size: 15, color: INK, align: 'center', weight: 700, shadow: true,
  });
}

// -------------------------------------------------------------- mode select

export function modeCardRect(i) {
  return { x: 190 + (i % 2) * 462, y: 238 + Math.floor(i / 2) * 172, w: 438, h: 152 };
}

export function drawModeSelect(ctx, { selected, hover }) {
  dimBackdrop(ctx, 0.42);
  titleBlock(ctx, 104, 0.72);
  text(ctx, 'CHOOSE YOUR DUTY', 640, 196, { size: 17, color: CYAN, align: 'center', weight: 800, spacing: 4 });
  MODES.forEach((mode, i) => {
    const r = modeCardRect(i);
    const isSel = i === selected;
    panel(ctx, r.x, r.y, r.w, r.h, 16,
      isSel ? 'rgba(10,58,92,0.92)' : i === hover ? 'rgba(8,42,72,0.9)' : 'rgba(4,24,46,0.84)',
      isSel ? GOLD : 'rgba(125,240,255,0.3)');
    text(ctx, ['✉', '✦', '◎', '⬇'][i], r.x + 42, r.y + 46, { size: 34, color: GOLD, align: 'center', weight: 900 });
    text(ctx, mode.name, r.x + 78, r.y + 40, { size: 25, color: '#ffffff', weight: 800 });
    text(ctx, mode.tag, r.x + 78, r.y + 68, { size: 14, color: CYAN, weight: 700 });
    wrapText(ctx, mode.blurb, r.x + 26, r.y + 102, r.w - 52, 19, { size: 14, color: DIM, weight: 600 });
  });
  text(ctx, 'Enter to continue · Esc back', 640, 676, { size: 14, color: DIM, align: 'center', weight: 600 });
}

export function wrapText(ctx, str, x, y, maxWidth, lineHeight, opts = {}) {
  const words = str.split(' ');
  let line = '';
  let ly = y;
  ctx.save();
  ctx.font = `${opts.weight || 600} ${opts.size || 15}px "Segoe UI", Arial, sans-serif`;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      text(ctx, line, x, ly, opts);
      line = word;
      ly += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) text(ctx, line, x, ly, opts);
  ctx.restore();
  return ly;
}

// ------------------------------------------------------------- route board

export function routeRowRect(i) {
  const col = Math.floor(i / 14);
  const row = i % 14;
  return { x: 64 + col * 592, y: 158 + row * 36, w: 560, h: 32 };
}

export function drawRouteSelect(ctx, { selected, hover, records }) {
  dimBackdrop(ctx, 0.5);
  text(ctx, 'CAMPAIGN ROUTES', 640, 52, { size: 38, color: '#ffffff', align: 'center', weight: 900, spacing: 7, shadow: true });
  text(ctx, '28 routes · every pair of the 7 isles, plus 7 named specials · ★ = delivered', 640, 88, {
    size: 15.5, color: GOLD, align: 'center', weight: 700,
  });
  const done = ROUTES.filter((r) => records[r.id]?.done).length;
  text(ctx, `Delivered ${done}/28`, 640, 116, { size: 14, color: CYAN, align: 'center', weight: 800, spacing: 2 });
  ROUTES.forEach((route, i) => {
    const r = routeRowRect(i);
    const isSel = i === selected;
    const rec = records[route.id];
    panel(ctx, r.x, r.y, r.w, r.h, 8,
      isSel ? 'rgba(12,70,108,0.94)' : i === hover ? 'rgba(8,44,76,0.9)' : 'rgba(4,24,46,0.8)',
      isSel ? GOLD : 'rgba(125,240,255,0.2)');
    text(ctx, `${String(i + 1).padStart(2, '0')}`, r.x + 26, r.y + 17, { size: 13, color: DIM, align: 'center', weight: 800 });
    text(ctx, route.name, r.x + 52, r.y + 17, { size: 15.5, color: '#ffffff', weight: 750 });
    text(ctx, `${isleById(route.from).short} → ${isleById(route.to).short}`, r.x + 330, r.y + 17, {
      size: 12.5, color: CYAN, align: 'center', weight: 700,
    });
    text(ctx, ROUTE_TYPE_LABEL[route.type], r.x + 448, r.y + 17, { size: 12, color: DIM, align: 'center', weight: 600 });
    text(ctx, rec?.done ? `★ ${rec.best}` : `${route.reward}`, r.x + r.w - 16, r.y + 17, {
      size: 13, color: rec?.done ? GOLD : 'rgba(168,216,236,0.8)', align: 'right', weight: 800,
    });
  });
  text(ctx, '↑↓←→ choose · Enter for briefing · Esc back', 640, 692, { size: 14, color: DIM, align: 'center', weight: 600 });
}

// ---------------------------------------------------------------- briefing

export function drawBriefing(ctx, { mode, route, aircraft, hoverStart }) {
  dimBackdrop(ctx, 0.48);
  panel(ctx, 290, 96, 700, 470, 20, 'rgba(4,22,44,0.92)', 'rgba(255,209,102,0.5)');
  text(ctx, 'FLIGHT BRIEFING', 640, 140, { size: 15, color: CYAN, align: 'center', weight: 800, spacing: 5 });
  const title = route ? route.name : mode.name;
  text(ctx, title, 640, 182, { size: 36, color: '#ffffff', align: 'center', weight: 900, shadow: true });
  const lines = [];
  if (route) {
    const from = isleById(route.from);
    const to = isleById(route.to);
    lines.push([`${from.name}  →  ${to.name}`, CYAN, 19]);
    lines.push([`${ROUTE_TYPE_LABEL[route.type]} · ${(route.distance / 1000).toFixed(1)} km · par ${formatTime(route.par)} · reward ${route.reward}`, DIM, 15]);
    lines.push([to.blurb, DIM, 14.5]);
    const task = {
      rings: `Thread ${route.rings} glowing rings on the way, then land at ${to.name}.`,
      lighthouse: `Pass close by the ${to.name} lighthouse beam, then land.`,
      landing: `Fly direct and grease the landing at ${to.name} — touchdown is graded.`,
      timed: `Beat the par time to ${to.name}. Rings on the way buy bonus points.`,
    }[route.type];
    lines.push([task, INK, 16]);
    lines.push([`Wind ≈ ${route.wind.toFixed(0)} m/s with gusts · dusk deepens en route`, GOLD, 14.5]);
  } else if (mode.id === 'free') {
    lines.push(['Depart Kestrel Home. The whole archipelago is yours.', INK, 16]);
    lines.push(['Land anywhere, thread rings for fun, press Esc when done.', DIM, 15]);
  } else if (mode.id === 'rush') {
    lines.push(['12 rings over the sea, 90 seconds on the clock.', INK, 16]);
    lines.push(['Each ring adds 6 seconds. Chain them for combo points.', DIM, 15]);
  } else if (mode.id === 'landing') {
    lines.push(['5 approaches, rising crosswind, deepening dusk.', INK, 16]);
    lines.push(['Graded on touchdown sink, speed, alignment and centreline.', DIM, 15]);
  }
  let ly = 232;
  for (const [str, colour, size] of lines) {
    ly = wrapTextCentered(ctx, str, 640, ly, 600, size + 7, { size, color: colour, weight: 650 }) + 12;
  }
  drawAircraftProfile(ctx, aircraft, 470, 452, 0.78);
  text(ctx, aircraft.name, 640, 420, { size: 20, color: '#ffffff', weight: 800 });
  text(ctx, `${aircraft.role} · cruise ${Math.round(aircraft.speed * 1.944)} kt · fuel ${aircraft.fuel} min`, 640, 446, {
    size: 14, color: DIM, weight: 650,
  });
  text(ctx, 'H toggles hangar before departure', 640, 472, { size: 12.5, color: 'rgba(168,216,236,0.8)', weight: 600 });
  drawButton(ctx, 470, 584, 340, 58, '✈  Take Off', null, { selected: true, hover: hoverStart, accent: GOLD });
  text(ctx, 'Enter to fly · Esc back', 640, 676, { size: 14, color: DIM, align: 'center', weight: 600 });
}

function wrapTextCentered(ctx, str, cx, y, maxWidth, lineHeight, opts) {
  const words = str.split(' ');
  let line = '';
  let ly = y;
  ctx.save();
  ctx.font = `${opts.weight || 600} ${opts.size || 15}px "Segoe UI", Arial, sans-serif`;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      text(ctx, line, cx, ly, { ...opts, align: 'center' });
      line = word;
      ly += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) text(ctx, line, cx, ly, { ...opts, align: 'center' });
  ctx.restore();
  return ly;
}

// ------------------------------------------------------- pause/help/settings

export const PAUSE_MENU = ['Resume', 'Restart Flight', 'Settings', 'How to Fly', 'Abandon to Title'];

export function pauseRect(i) {
  return { x: 470, y: 238 + i * 64, w: 340, h: 54 };
}

export function drawPause(ctx, { selected, hover }) {
  dimBackdrop(ctx, 0.55);
  panel(ctx, 420, 140, 440, 470, 20, 'rgba(4,22,44,0.94)', 'rgba(125,240,255,0.45)');
  text(ctx, 'PAUSED', 640, 188, { size: 34, color: '#ffffff', align: 'center', weight: 900, spacing: 8 });
  text(ctx, 'The aurora waits for no one. Well — except now.', 640, 218, {
    size: 13.5, color: DIM, align: 'center', weight: 600,
  });
  PAUSE_MENU.forEach((label, i) => {
    const r = pauseRect(i);
    drawButton(ctx, r.x, r.y, r.w, r.h, label, null, { selected: i === selected, hover: i === hover });
  });
}

export function drawHelp(ctx) {
  dimBackdrop(ctx, 0.55);
  panel(ctx, 300, 70, 680, 580, 20, 'rgba(4,22,44,0.94)', 'rgba(125,240,255,0.45)');
  text(ctx, 'HOW TO FLY', 640, 114, { size: 32, color: '#ffffff', align: 'center', weight: 900, spacing: 6 });
  text(ctx, 'Bank to turn · pull gently to climb · land slow, aligned, gear down', 640, 146, {
    size: 14.5, color: GOLD, align: 'center', weight: 700,
  });
  HELP_LINES.forEach(([keys, what], i) => {
    const y = 184 + i * 31;
    panel(ctx, 348, y - 13, 196, 26, 7, 'rgba(10,44,76,0.9)', 'rgba(125,240,255,0.25)');
    text(ctx, keys, 446, y + 1, { size: 13.5, color: CYAN, align: 'center', weight: 800 });
    text(ctx, what, 566, y + 1, { size: 14.5, color: INK, weight: 600 });
  });
  text(ctx, 'Scoring: rings +100 (combo multiplies) · lighthouse pass +150 · landing up to +300', 640, 600, {
    size: 13.5, color: DIM, align: 'center', weight: 650,
  });
  text(ctx, 'Esc / Enter to go back', 640, 628, { size: 13, color: DIM, align: 'center', weight: 600 });
}

export const SETTING_ROWS = [
  { id: 'quality', label: 'Graphics quality', values: ['low', 'medium', 'high'] },
  { id: 'invertY', label: 'Invert Y (stick)', values: [false, true] },
  { id: 'mouseSteer', label: 'Mouse steering', values: [false, true] },
  { id: 'sound', label: 'Sound', values: [false, true] },
];

export function settingRect(i) {
  return { x: 400, y: 236 + i * 72, w: 480, h: 60 };
}

export function drawSettings(ctx, { selected, hover, settings }) {
  dimBackdrop(ctx, 0.55);
  panel(ctx, 340, 120, 600, 470, 20, 'rgba(4,22,44,0.94)', 'rgba(125,240,255,0.45)');
  text(ctx, 'SETTINGS', 640, 168, { size: 32, color: '#ffffff', align: 'center', weight: 900, spacing: 7 });
  SETTING_ROWS.forEach((row, i) => {
    const r = settingRect(i);
    const isSel = i === selected;
    panel(ctx, r.x, r.y, r.w, r.h, 12,
      isSel ? 'rgba(12,70,108,0.94)' : i === hover ? 'rgba(8,44,76,0.9)' : 'rgba(6,32,58,0.85)',
      isSel ? GOLD : 'rgba(125,240,255,0.28)');
    text(ctx, row.label, r.x + 26, r.y + r.h / 2, { size: 18, color: INK, weight: 750 });
    const value = settings[row.id];
    const shown = typeof value === 'boolean' ? (value ? 'ON' : 'OFF') : value.toUpperCase();
    text(ctx, `‹  ${shown}  ›`, r.x + r.w - 26, r.y + r.h / 2, {
      size: 18, color: GOLD, align: 'right', weight: 800,
    });
  });
  text(ctx, '←→ change · Esc back · saved automatically', 640, 556, {
    size: 14, color: DIM, align: 'center', weight: 600,
  });
}

// ----------------------------------------------------------------- results

export const RESULT_MENU = ['Fly Again', 'Next Route', 'Title Screen'];

export function resultRect(i) {
  return { x: 330 + i * 220, y: 596, w: 200, h: 54 };
}

export function drawResults(ctx, { title, grade, score, lines, selected, hover, success }) {
  dimBackdrop(ctx, 0.5);
  panel(ctx, 300, 78, 680, 492, 20, 'rgba(4,22,44,0.94)', success ? 'rgba(255,209,102,0.55)' : 'rgba(255,130,130,0.5)');
  text(ctx, success ? '✉ DELIVERY REPORT' : '✉ INCIDENT REPORT', 640, 120, {
    size: 15, color: CYAN, align: 'center', weight: 800, spacing: 5,
  });
  text(ctx, title, 640, 156, { size: 32, color: '#ffffff', align: 'center', weight: 900 });
  // Grade medallion.
  const medGrad = ctx.createRadialGradient(612, 196, 8, 640, 224, 62);
  medGrad.addColorStop(0, success ? '#fff3c4' : '#fecaca');
  medGrad.addColorStop(0.7, success ? '#f5b93f' : '#b4534a');
  medGrad.addColorStop(1, success ? '#b97e14' : '#7c2d24');
  ctx.fillStyle = medGrad;
  ctx.beginPath();
  ctx.arc(640, 224, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  text(ctx, grade.split(' ')[0], 640, 226, { size: 46, color: '#2a1c04', align: 'center', weight: 900 });
  text(ctx, grade, 640, 298, { size: 19, color: GOLD, align: 'center', weight: 800, spacing: 1 });
  text(ctx, `SCORE  ${Math.round(score)}`, 640, 330, { size: 24, color: '#ffffff', align: 'center', weight: 900, spacing: 2 });
  let ly = 372;
  for (const [label, value] of lines.slice(0, 7)) {
    text(ctx, label, 420, ly, { size: 15, color: DIM, weight: 650 });
    text(ctx, value, 860, ly, { size: 15, color: INK, align: 'right', weight: 750 });
    ctx.strokeStyle = 'rgba(125,240,255,0.14)';
    ctx.beginPath();
    ctx.moveTo(420, ly + 13);
    ctx.lineTo(860, ly + 13);
    ctx.stroke();
    ly += 28;
  }
  RESULT_MENU.forEach((label, i) => {
    const r = resultRect(i);
    drawButton(ctx, r.x, r.y, r.w, r.h, label, null, { selected: i === selected, hover: i === hover, accent: GOLD });
  });
}

export function isleListText() {
  return ISLES.map((i) => i.name).join(' · ');
}
