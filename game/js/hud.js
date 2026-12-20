// hud.js — flight instruments for AURORA POST: speed/altitude tapes,
// heading ribbon, artificial horizon, objective guidance, fuel/damage/
// throttle bars, minimap, and the full cockpit instrument panel with
// lit gauges for the cockpit camera.

import { ISLES } from './data.js';
import { clamp, formatClock, headingDeg, pad3, panel, roundRectPath, text, wrapAngle } from './util.js';

const CYAN = '#7df0ff';
const GOLD = '#ffd166';
const INK = '#e8fbff';
const DIM = '#9fd4e8';

function tape(ctx, x, y, h, value, step, label, unit, warnBelow = null, pxPerUnit = 1.15) {
  panel(ctx, x, y, 86, h, 10, 'rgba(3,16,32,0.58)', 'rgba(125,240,255,0.4)');
  text(ctx, label, x + 43, y + 15, { size: 11, color: DIM, align: 'center', weight: 700, spacing: 2 });
  const cy = y + h / 2;
  ctx.save();
  roundRectPath(ctx, x + 3, y + 26, 80, h - 52, 7);
  ctx.clip();
  const first = Math.floor((value - h / 2 / pxPerUnit) / step) * step;
  for (let v = first; v < value + h / 2 / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const ty = cy - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = warnBelow !== null && v < warnBelow ? 'rgba(255,120,120,0.9)' : 'rgba(190,240,255,0.75)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + 8, ty);
    ctx.lineTo(x + (major ? 30 : 20), ty);
    ctx.stroke();
    if (major) {
      text(ctx, String(Math.round(v)), x + 78, ty, { size: 13, color: INK, align: 'right', weight: 600 });
    }
  }
  ctx.restore();
  // Current-value window.
  panel(ctx, x + 6, cy - 17, 74, 34, 7, 'rgba(6,42,66,0.92)', GOLD);
  text(ctx, String(Math.round(value)), x + 43, cy - 1, { size: 21, color: '#ffffff', align: 'center', weight: 800 });
  text(ctx, unit, x + 43, y + h - 13, { size: 10, color: DIM, align: 'center', weight: 700, spacing: 2 });
}

function headingRibbon(ctx, heading) {
  const w = 420;
  const x = 640 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 52, 10, 'rgba(3,16,32,0.58)', 'rgba(125,240,255,0.4)');
  const deg = headingDeg(heading);
  ctx.save();
  roundRectPath(ctx, x + 4, y + 4, w - 8, 30, 7);
  ctx.clip();
  const pxPerDeg = 3.4;
  const start = Math.floor((deg - 62) / 5) * 5;
  for (let d = start; d < deg + 65; d += 5) {
    const sx = 640 + (d - deg) * pxPerDeg;
    const norm = ((d % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? CYAN : 'rgba(160,220,245,0.55)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, y + 26);
    ctx.lineTo(sx, y + (major ? 12 : 19));
    ctx.stroke();
    if (major) {
      const label = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : pad3(norm);
      text(ctx, label, sx, y + 8 + 2, {
        size: label.length === 1 ? 14 : 11,
        color: label.length === 1 ? GOLD : INK,
        align: 'center',
        weight: 800,
      });
    }
  }
  ctx.restore();
  // Lubber line + digital readout.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(640, y + 34);
  ctx.lineTo(633, y + 24);
  ctx.lineTo(647, y + 24);
  ctx.closePath();
  ctx.fill();
  text(ctx, `HDG ${pad3(deg)}°`, 640, y + 43, { size: 13, color: '#ffffff', align: 'center', weight: 800, spacing: 1 });
}

function artificialHorizon(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const pitchPx = clamp(pitch, -0.7, 0.7) * r * 1.5;
  const sky = ctx.createLinearGradient(0, -r, 0, pitchPx);
  sky.addColorStop(0, '#155e86');
  sky.addColorStop(1, '#3aa6c9');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 1.6 + pitchPx);
  const ground = ctx.createLinearGradient(0, pitchPx, 0, r);
  ground.addColorStop(0, '#e8f4fa');
  ground.addColorStop(0.25, '#8fb8cc');
  ground.addColorStop(1, '#33566e');
  ctx.fillStyle = ground;
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.6, pitchPx);
  ctx.lineTo(r * 1.6, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1;
  for (const deg of [-20, -10, 10, 20]) {
    const yy = pitchPx - deg * r * 0.026;
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, yy);
    ctx.lineTo(r * 0.32, yy);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol + bezel.
  ctx.save();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.12);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.12);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,240,255,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Bank ticks.
  for (const deg of [-60, -30, 0, 30, 60]) {
    const a = (deg * Math.PI) / 180 - Math.PI / 2;
    ctx.strokeStyle = deg === 0 ? GOLD : 'rgba(190,240,255,0.7)';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.lineTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    ctx.stroke();
  }
  ctx.restore();
}

function bar(ctx, x, y, w, frac, colour, label, valueText) {
  text(ctx, label, x, y + 7, { size: 11, color: DIM, weight: 700, spacing: 1 });
  panel(ctx, x + 62, y, w, 13, 6, 'rgba(8,30,52,0.85)', 'rgba(125,240,255,0.3)');
  const fw = Math.max(0, Math.min(1, frac)) * (w - 4);
  if (fw > 2) {
    roundRectPath(ctx, x + 64, y + 2, fw, 9, 4);
    ctx.fillStyle = colour;
    ctx.fill();
  }
  text(ctx, valueText, x + 70 + w, y + 7, { size: 12, color: INK, weight: 700 });
}

function minimap(ctx, flight, rings, objectiveIndex, objectivePos) {
  const w = 204;
  const h = 168;
  const x = VIEW_RIGHT - w - 16;
  const y = 720 - h - 16;
  panel(ctx, x, y, w, h, 12, 'rgba(3,16,32,0.62)', 'rgba(125,240,255,0.4)');
  text(ctx, 'ARCHIPELAGO', x + 12, y + 15, { size: 10, color: DIM, weight: 700, spacing: 2 });
  text(ctx, 'N ↑', x + w - 24, y + 15, { size: 11, color: GOLD, weight: 800 });
  const scale = 0.0108;
  const cx = x + w / 2;
  const cy = y + h / 2 + 8;
  const toMap = (wx, wz) => [
    cx + (wx - flight.pos.x) * scale,
    cy - (wz - flight.pos.z) * scale,
  ];
  ctx.save();
  roundRectPath(ctx, x + 4, y + 26, w - 8, h - 32, 8);
  ctx.clip();
  ctx.fillStyle = 'rgba(8,44,74,0.65)';
  ctx.fillRect(x, y, w, h);
  for (const isle of ISLES) {
    const [mx, my] = toMap(isle.x, isle.z);
    const r = Math.max(4, isle.radius * scale);
    if (mx < x - r || mx > x + w + r || my < y - r || my > y + h + r) continue;
    ctx.fillStyle = 'rgba(214,238,250,0.9)';
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(45,110,90,0.85)';
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, isle.short, mx, my + r + 8, { size: 8, color: INK, align: 'center', weight: 700 });
  }
  rings.forEach((ring, i) => {
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.strokeStyle = ring.done ? '#5eead4' : i === objectiveIndex ? GOLD : CYAN;
    ctx.lineWidth = i === objectiveIndex ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.arc(mx, my, i === objectiveIndex ? 6 : 4, 0, Math.PI * 2);
    ctx.stroke();
  });
  if (objectivePos) {
    const [mx, my] = toMap(objectivePos.x, objectivePos.z);
    ctx.fillStyle = GOLD;
    ctx.save();
    ctx.translate(clamp(mx, x + 10, x + w - 10), clamp(my, y + 34, y + h - 10));
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.restore();
  }
  // Aircraft arrow.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(flight.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0b2a44';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

const VIEW_RIGHT = 1280;

/**
 * Chase-view HUD. state: {flight, objective:{label, dist, bearing}|null,
 * score, timer, timerLabel, modeLabel, message, subMessage, windSpeed,
 * windDir, rings, objectiveIndex, objectivePos, combo}
 */
export function drawHUD(ctx, state) {
  const { flight } = state;
  headingRibbon(ctx, flight.heading);
  if (!state.cockpit) {
    tape(ctx, 16, 196, 300, flight.knots, 10, 'SPEED', 'KNOTS', flight.aircraft.stall * 1.944);
    tape(ctx, VIEW_RIGHT - 102, 196, 300, Math.max(0, flight.feet), 100, 'ALT', 'FEET', null, 0.5);
  }

  // Objective card, top-left.
  if (state.objective) {
    panel(ctx, 16, 14, 318, 78, 12, 'rgba(3,16,32,0.62)', 'rgba(255,209,102,0.45)');
    text(ctx, state.modeLabel || 'OBJECTIVE', 32, 32, { size: 11, color: GOLD, weight: 800, spacing: 2 });
    text(ctx, state.objective.label, 32, 56, { size: 19, color: '#ffffff', weight: 800 });
    const distText = state.objective.dist >= 1000
      ? `${(state.objective.dist / 1000).toFixed(2)} km`
      : `${Math.round(state.objective.dist)} m`;
    text(ctx, `${distText}  ·  steer ${pad3(headingDeg(state.objective.bearing))}°`, 32, 78, { size: 13, color: DIM, weight: 600 });
  }

  // Score / clock card, top-right.
  panel(ctx, VIEW_RIGHT - 252, 14, 236, 78, 12, 'rgba(3,16,32,0.62)', 'rgba(125,240,255,0.4)');
  text(ctx, 'SCORE', VIEW_RIGHT - 236, 32, { size: 11, color: DIM, weight: 800, spacing: 2 });
  text(ctx, String(Math.round(state.score)), VIEW_RIGHT - 32, 38, { size: 27, color: '#ffffff', align: 'right', weight: 800 });
  text(ctx, state.timerLabel || 'TIME', VIEW_RIGHT - 236, 66, { size: 11, color: DIM, weight: 800, spacing: 2 });
  text(ctx, formatClock(state.timer), VIEW_RIGHT - 32, 70, {
    size: 20,
    color: state.timerUrgent ? '#ff9d9d' : GOLD,
    align: 'right',
    weight: 800,
  });
  if (state.combo > 1) {
    text(ctx, `COMBO ×${state.combo}`, VIEW_RIGHT - 134, 108, { size: 14, color: GOLD, align: 'center', weight: 800, shadow: true });
  }

  // Centre reticle + objective steering arrow.
  ctx.save();
  ctx.strokeStyle = 'rgba(190,245,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(640, 348, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(640 - 34, 348);
  ctx.lineTo(640 - 22, 348);
  ctx.moveTo(640 + 22, 348);
  ctx.lineTo(640 + 34, 348);
  ctx.moveTo(640, 348 - 34);
  ctx.lineTo(640, 348 - 22);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(640, 348, 2.6, 0, Math.PI * 2);
  ctx.fill();
  if (state.objective) {
    const rel = wrapAngle(state.objective.bearing - flight.heading);
    const ax = 640 + Math.sin(rel) * 74;
    const ay = 348 - Math.cos(rel) * 74;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = GOLD;
    ctx.shadowColor = 'rgba(255,180,60,0.9)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 3);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  if (state.cockpit) {
    // The instrument panel carries systems/minimap duties in cockpit view;
    // only warnings and messages below still apply.
    drawWarnings(ctx, state);
    return;
  }

  // Bottom-left systems panel.
  panel(ctx, 16, 560, 292, 144, 12, 'rgba(3,16,32,0.62)', 'rgba(125,240,255,0.4)');
  bar(ctx, 32, 578, 128, flight.throttle, '#38e1c6', 'THR', `${Math.round(flight.throttle * 100)}%`);
  bar(ctx, 32, 604, 128, flight.fuel, flight.fuel < 0.18 ? '#ff7b7b' : '#ffd166', 'FUEL', `${Math.round(flight.fuel * 100)}%`);
  bar(ctx, 32, 630, 128, 1 - flight.damage / 100, flight.damage > 55 ? '#ff7b7b' : '#7dd87d', 'HULL', `${Math.round(100 - flight.damage)}%`);
  const vs = flight.verticalSpeed * 196.85;
  text(ctx, `V/S ${vs >= 0 ? '+' : ''}${Math.round(vs)} fpm`, 32, 664, { size: 13, color: DIM, weight: 700 });
  text(ctx, `WIND ${state.windSpeed.toFixed(0)} m/s ${pad3(headingDeg(state.windDir))}°`, 32, 686, { size: 13, color: DIM, weight: 700 });
  const gearText = flight.gearAnim > 0.9 ? 'GEAR ▼ DOWN' : flight.gearAnim < 0.1 ? 'GEAR ▲ UP' : 'GEAR …';
  text(ctx, gearText, 292, 664, {
    size: 13,
    color: flight.gearAnim > 0.9 ? '#7dffb0' : GOLD,
    align: 'right',
    weight: 800,
  });
  text(ctx, flight.onGround ? 'ON GROUND' : flight.stalled ? 'STALL!' : `${flight.aircraft.name}`, 292, 686, {
    size: 13,
    color: flight.stalled ? '#ff8a8a' : DIM,
    align: 'right',
    weight: 800,
  });

  // Artificial horizon, bottom-centre.
  artificialHorizon(ctx, 640, 636, 54, flight.pitch, flight.roll);

  minimap(ctx, flight, state.rings || [], state.objectiveIndex ?? -1, state.objectivePos || null);
  drawWarnings(ctx, state);
}

function drawWarnings(ctx, state) {
  const { flight } = state;
  if (flight.stalled && !flight.onGround) {
    const blink = Math.floor(performance.now() / 280) % 2 === 0;
    if (blink) text(ctx, '⚠ STALL — nose down, add power', 640, 150, { size: 22, color: '#ff9d9d', align: 'center', weight: 800, shadow: true });
  } else if (flight.fuel < 0.15 && flight.fuel > 0) {
    text(ctx, 'LOW FUEL — land soon', 640, 150, { size: 19, color: GOLD, align: 'center', weight: 800, shadow: true });
  }
  if (state.message) {
    text(ctx, state.message, 640, 196, { size: 30, color: '#ffffff', align: 'center', weight: 800, shadow: true });
    if (state.subMessage) {
      text(ctx, state.subMessage, 640, 228, { size: 16, color: CYAN, align: 'center', weight: 700, shadow: true });
    }
  }
}

// ------------------------------------------------------------- cockpit

function gauge(ctx, cx, cy, r, label, value, min, max, unit, ticks, colour = CYAN) {
  ctx.save();
  const bezel = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.2, cx, cy, r);
  bezel.addColorStop(0, '#2c4258');
  bezel.addColorStop(0.8, '#101e30');
  bezel.addColorStop(1, '#050d18');
  ctx.fillStyle = bezel;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,220,250,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  for (let i = 0; i <= ticks; i++) {
    const t = i / ticks;
    const a = a0 + (a1 - a0) * t;
    const major = i % 2 === 0;
    ctx.strokeStyle = major ? '#dff4ff' : 'rgba(190,230,250,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * (major ? 0.64 : 0.7), cy + Math.sin(a) * r * (major ? 0.64 : 0.7));
    ctx.stroke();
    if (major) {
      const v = min + (max - min) * t;
      text(ctx, String(Math.round(v)), cx + Math.cos(a) * r * 0.54, cy + Math.sin(a) * r * 0.54, {
        size: Math.max(10, r * 0.2),
        color: INK,
        align: 'center',
        weight: 700,
      });
    }
  }
  const frac = clamp((value - min) / (max - min), 0, 1);
  const na = a0 + (a1 - a0) * frac;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.shadowColor = colour;
  ctx.shadowBlur = 7;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
  ctx.lineTo(cx + Math.cos(na) * r * 0.74, cy + Math.sin(na) * r * 0.74);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#e8fbff';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, label, cx, cy + r * 0.42, { size: Math.max(9, r * 0.15), color: DIM, align: 'center', weight: 800, spacing: 1 });
  if (unit) text(ctx, unit, cx, cy + r * 0.64, { size: Math.max(9, r * 0.15), color: DIM, align: 'center', weight: 600 });
  ctx.restore();
}

/**
 * Cockpit overlay: glareshield, pillars, lit instrument panel.
 * Drawn over the 3D scene; HUD tapes still show above it.
 */
export function drawCockpit(ctx, flight, time) {
  const top = 468;
  ctx.save();
  // Window pillars.
  const pillar = ctx.createLinearGradient(0, 0, 190, 0);
  pillar.addColorStop(0, 'rgba(6,14,24,0.96)');
  pillar.addColorStop(1, 'rgba(6,14,24,0)');
  ctx.fillStyle = pillar;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(150, 0);
  ctx.lineTo(96, top + 40);
  ctx.lineTo(0, top + 90);
  ctx.closePath();
  ctx.fill();
  const pillarR = ctx.createLinearGradient(1280, 0, 1090, 0);
  pillarR.addColorStop(0, 'rgba(6,14,24,0.96)');
  pillarR.addColorStop(1, 'rgba(6,14,24,0)');
  ctx.fillStyle = pillarR;
  ctx.beginPath();
  ctx.moveTo(1280, 0);
  ctx.lineTo(1130, 0);
  ctx.lineTo(1184, top + 40);
  ctx.lineTo(1280, top + 90);
  ctx.closePath();
  ctx.fill();
  // Nose hint below the glareshield line.
  ctx.fillStyle = shadeHex(flight.aircraft.accent, 0.72);
  ctx.beginPath();
  ctx.moveTo(548, top + 26);
  ctx.quadraticCurveTo(640, top - 16, 732, top + 26);
  ctx.lineTo(760, top + 62);
  ctx.lineTo(520, top + 62);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.ellipse(640, top + 18, 62, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Panel body.
  const panelGrad = ctx.createLinearGradient(0, top, 0, 720);
  panelGrad.addColorStop(0, '#1b2f47');
  panelGrad.addColorStop(0.16, '#122539');
  panelGrad.addColorStop(1, '#060f1c');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(0, 720);
  ctx.lineTo(0, top + 74);
  ctx.quadraticCurveTo(320, top + 6, 640, top + 2);
  ctx.quadraticCurveTo(960, top + 6, 1280, top + 74);
  ctx.lineTo(1280, 720);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(125,240,255,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, top + 74);
  ctx.quadraticCurveTo(320, top + 6, 640, top + 2);
  ctx.quadraticCurveTo(960, top + 6, 1280, top + 74);
  ctx.stroke();
  // Panel screws + placard.
  ctx.fillStyle = 'rgba(190,220,240,0.5)';
  for (const [sx, sy] of [[36, 560], [36, 690], [1244, 560], [1244, 690], [640, 492]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, `AURORA POST · ${flight.aircraft.name.toUpperCase()}`, 640, 700, {
    size: 12,
    color: 'rgba(159,212,232,0.85)',
    align: 'center',
    weight: 700,
    spacing: 3,
  });

  // Six-pack: ASI, horizon, altimeter / turn, compass, VSI.
  gauge(ctx, 352, 592, 74, 'SPEED', flight.knots, 0, 200, 'knots', 10);
  artificialHorizon(ctx, 512, 592, 76, flight.pitch, flight.roll);
  text(ctx, 'ATTITUDE', 512, 592 + 62, { size: 11, color: DIM, align: 'center', weight: 800, spacing: 1 });
  gauge(ctx, 672, 592, 74, 'ALT', (flight.feet % 1000) / 10, 0, 100, `${Math.round(flight.feet)} ft`, 10, GOLD);
  gauge(ctx, 832, 592, 74, 'HDG', headingDeg(flight.heading), 0, 360, `${pad3(headingDeg(flight.heading))}°`, 12, '#7dffb0');
  // Vertical speed + throttle + fuel cluster.
  gauge(ctx, 972, 556, 52, 'V/S', clamp(flight.verticalSpeed * 196.85, -2000, 2000), -2000, 2000, 'fpm', 8, '#f0abfc');
  gauge(ctx, 972, 664, 42, 'THR', flight.throttle * 100, 0, 100, '%', 5, '#38e1c6');
  gauge(ctx, 1086, 592, 58, 'FUEL', flight.fuel * 100, 0, 100, '%', 5, flight.fuel < 0.18 ? '#ff8a8a' : GOLD);

  // Warning lamps.
  const lamps = [
    ['STALL', flight.stalled && !flight.onGround, '#ff5252'],
    ['GEAR', flight.gearAnim > 0.9, '#52ff8a'],
    ['FUEL', flight.fuel < 0.15, '#ffb020'],
    ['HULL', flight.damage > 55, '#ff5252'],
  ];
  lamps.forEach(([label, on, colour], i) => {
    const lx = 150 + i * 4;
    const ly = 540 + i * 42;
    const blink = label === 'STALL' && Math.floor(time * 3.4) % 2 === 0;
    panel(ctx, lx, ly, 118, 32, 7, on && !blink ? colour : 'rgba(10,26,44,0.9)', 'rgba(160,220,250,0.35)');
    text(ctx, label, lx + 59, ly + 17, {
      size: 14,
      color: on && !blink ? '#08131f' : 'rgba(159,212,232,0.6)',
      align: 'center',
      weight: 800,
      spacing: 2,
    });
  });

  // Control yoke hint at the bottom centre, tilting with roll.
  ctx.save();
  ctx.translate(640, 742);
  ctx.rotate(flight.roll * 0.55);
  ctx.strokeStyle = '#0a1626';
  ctx.lineWidth = 17;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-92, -6);
  ctx.quadraticCurveTo(0, -34, 92, -6);
  ctx.stroke();
  ctx.strokeStyle = '#27435f';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-92, -9);
  ctx.quadraticCurveTo(0, -37, 92, -9);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function shadeHex(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return `rgb(${r},${g},${b})`;
}
