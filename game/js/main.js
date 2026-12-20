// main.js — AURORA POST game director: state machine (title / hangar /
// mode & route select / briefing / flying / pause / help / settings /
// results), the 4 modes' objectives and scoring, cameras (chase and
// cockpit), wind, messages, the attract autopilot and the deterministic
// photo poses used for screenshots (?shot=cover|cockpit|hangar|aurora).
//
// AURORA POST — 7 isles · 28 routes · 6 aircraft · 4 modes.
// Offline, keyboard + mouse, no network, no external assets.

import { AIRCRAFT, ISLES, MODES, ROUTES, aircraftById, gradeFor, isleById } from './data.js';
import { Flight } from './flight.js';
import { drawCockpit, drawHUD } from './hud.js';
import { Input } from './input.js';
import { drawScene, makeCamera } from './render3d.js';
import {
  PAUSE_MENU, RESULT_MENU, SETTING_ROWS, TITLE_MENU,
  dimBackdrop, drawBriefing, drawHangar, drawHelp, drawModeSelect,
  drawPause, drawResults, drawRouteSelect, drawSettings, drawTitle,
  hangarCardRect, modeCardRect, pauseRect, resultRect, routeRowRect,
  settingRect, titleMenuRect,
} from './screens.js';
import { SoundBank } from './audio.js';
import {
  bumpCounter, completedRoutes, loadSave, recordLanding, recordRoute,
  recordRush, routeRecord, setSetting, settings, storeSave, totalScore,
} from './save.js';
import { buildWorld, heightAt, nearestIsle, runwayDistance, runwayFor } from './terrain.js';
import { clamp, distance, formatTime, lerp, text, wrapAngle } from './util.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
if (!ctx) document.getElementById('fallback').hidden = false;
canvas.tabIndex = 0;
canvas.focus();

const save = loadSave();
const input = new Input(canvas);
const sound = new SoundBank();
sound.setMuted(!settings().sound);

let world = buildWorld(settings().quality);
let aircraft = aircraftById(save.aircraftId);
let flight = new Flight(aircraft);
flight.attachRunways(world.runways);

// ------------------------------------------------------------- game state

const game = {
  state: 'title', // title|hangar|mode|routes|briefing|flying|paused|help|settings|results
  returnTo: 'title',
  time: 0,
  dusk: 0.18,
  mode: MODES[0],
  route: ROUTES[0],
  sel: { title: 0, hangar: AIRCRAFT.indexOf(aircraft), mode: 0, routes: 0, pause: 0, results: 0, settings: 0 },
  hover: -1,
  cameraMode: save.camera || 'chase',
  rings: [],
  objectiveIndex: -1,
  objective: null, // {label, x,y,z, kind}
  score: 0,
  combo: 0,
  ringsHit: 0,
  timer: 0,
  elapsed: 0,
  windDir: 0.8,
  windBase: 4,
  message: '',
  subMessage: '',
  messageUntil: 0,
  phase: 'fly', // fly|done|failed|roundEnd
  phaseTimer: 0,
  landingRound: 0,
  landingScores: [],
  servicedAt: '',
  autopilot: false,
  shot: null,
  result: null,
  demoAngle: 0,
  camHeading: 0,
  camPitch: 0,
  stallBeepAt: 0,
};

function say(message, sub = '', seconds = 3.2) {
  game.message = message;
  game.subMessage = sub;
  game.messageUntil = game.time + seconds;
}

function currentWind() {
  const gust = Math.sin(game.time * 0.45) * 0.35 + Math.sin(game.time * 1.37) * 0.2;
  const speed = Math.max(0, game.windBase * (1 + gust));
  return {
    x: Math.sin(game.windDir) * speed,
    z: Math.cos(game.windDir) * speed,
    speed,
    dir: game.windDir,
  };
}

// ---------------------------------------------------------- session setup

function ringAt(x, y, z, heading, radius = 46) {
  return { x, y, z, heading, radius, done: false, phase: Math.random() * 6.28, prevSide: null };
}

function ringsBetween(from, to, count, altitude = 330) {
  const rings = [];
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const heading = Math.atan2(dx, dz);
  const sideX = Math.cos(heading);
  const sideZ = -Math.sin(heading);
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / (count + 1);
    const sway = Math.sin(t * Math.PI * 2.2) * 340 * (1 - Math.abs(t - 0.5));
    const x = from.x + dx * t + sideX * sway;
    const z = from.z + dz * t + sideZ * sway;
    const ground = Math.max(0, heightAt(x, z));
    const y = Math.max(altitude + Math.sin(t * 9) * 55, ground + 150);
    rings.push(ringAt(x, y, z, heading));
  }
  return rings;
}

function placeOnRunway(isleId, throttle = 0) {
  const rwy = runwayFor(isleId);
  const back = rwy.length / 2 - 70;
  flight.reset(
    {
      x: rwy.cx - rwy.dir.x * back,
      y: rwy.elevation + 2.4,
      z: rwy.cz - rwy.dir.z * back,
    },
    rwy.heading,
    0,
  );
  flight.onGround = true;
  flight.throttle = throttle;
  flight.gearDown = true;
  flight.gearAnim = 1;
}

function placeAirborne(x, y, z, heading, speed) {
  flight.reset({ x, y, z }, heading, speed);
  flight.throttle = 0.66;
  flight.gearDown = false;
  flight.gearAnim = 0;
}

function startSession() {
  aircraft = aircraftById(save.aircraftId);
  flight = new Flight(aircraft);
  flight.attachRunways(world.runways);
  game.score = 0;
  game.combo = 0;
  game.ringsHit = 0;
  game.elapsed = 0;
  game.phase = 'fly';
  game.phaseTimer = 0;
  game.autopilot = false;
  game.servicedAt = '';
  bumpCounter('flights');

  if (game.mode.id === 'campaign') {
    const route = game.route;
    const from = isleById(route.from);
    const to = isleById(route.to);
    placeOnRunway(route.from);
    game.dusk = route.dusk;
    game.windBase = route.wind;
    game.windDir = Math.atan2(to.x - from.x, to.z - from.z) + 1.9;
    game.timer = route.par;
    if (route.type === 'rings' || route.type === 'timed') {
      game.rings = ringsBetween(from, to, route.rings);
      game.objectiveIndex = 0;
      setRingObjective(`Thread the rings to ${to.name}`);
    } else if (route.type === 'lighthouse') {
      game.rings = ringsBetween(from, to, 2);
      game.objectiveIndex = 0;
      setRingObjective(`Warm-up rings, then the ${to.name} light`);
    } else {
      game.rings = [];
      game.objectiveIndex = -1;
      setLandingObjective(to);
    }
    say(route.name, `${from.name} → ${to.name} · throttle up (Shift) and pull gently`, 4.5);
  } else if (game.mode.id === 'free') {
    const home = ISLES[0];
    const sister = ISLES[2];
    placeAirborne(home.x - 500, 360, home.z - 1100, Math.atan2(sister.x - home.x, sister.z - home.z), aircraft.speed * 0.85);
    game.dusk = 0.22;
    game.windBase = 3.5;
    game.windDir = 2.4;
    game.timer = 0;
    game.rings = [];
    for (let i = 0; i < 8; i++) {
      const isle = ISLES[i % ISLES.length];
      const a = i * 2.4;
      game.rings.push(ringAt(isle.x + Math.cos(a) * 900, 300 + (i % 3) * 70, isle.z + Math.sin(a) * 900, a + 1.2, 52));
    }
    game.objectiveIndex = -1;
    game.objective = { label: 'Free flight — land home to finish', x: home.x, y: 60, z: home.z, kind: 'home' };
    say('Free Flight', 'The archipelago is yours. C for cockpit, F for autopilot.', 4);
  } else if (game.mode.id === 'rush') {
    const home = ISLES[0];
    placeAirborne(home.x, 330, home.z - 1250, 0.15, aircraft.speed * 0.95);
    game.dusk = 0.3;
    game.windBase = 4.5;
    game.windDir = 1.1;
    game.timer = 90;
    game.rings = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 1500 + Math.sin(i * 1.7) * 420;
      const x = home.x + Math.sin(a) * r;
      const z = home.z + Math.cos(a) * r;
      game.rings.push(ringAt(x, 270 + Math.sin(i * 2.3) * 95, z, a + Math.PI / 2, 44));
    }
    game.objectiveIndex = 0;
    setRingObjective('Ring Rush — chase the gold ring');
    say('Ring Rush', '12 rings · each one buys 6 seconds', 3.5);
  } else if (game.mode.id === 'landing') {
    game.landingRound = 0;
    game.landingScores = [];
    startLandingRound();
  }
  game.state = 'flying';
  game.camHeading = flight.heading;
  game.camPitch = flight.pitch;
}

function startLandingRound() {
  const round = game.landingRound;
  const isle = ISLES[[0, 2, 4, 1, 6][round]];
  const rwy = runwayFor(isle.id);
  const approach = 2100;
  placeAirborne(
    rwy.cx - rwy.dir.x * approach,
    rwy.elevation + 235,
    rwy.cz - rwy.dir.z * approach,
    rwy.heading,
    aircraft.stall * 1.55,
  );
  flight.gearDown = true;
  flight.gearAnim = 1;
  flight.throttle = 0.34;
  game.dusk = 0.25 + round * 0.15;
  game.windBase = 3 + round * 3.2;
  game.windDir = rwy.heading + Math.PI / 2 + (round % 2 ? 0.5 : -0.5);
  game.timer = 150;
  game.rings = [ringAt(
    rwy.cx - rwy.dir.x * 950,
    rwy.elevation + 118,
    rwy.cz - rwy.dir.z * 950,
    rwy.heading,
    40,
  )];
  game.objectiveIndex = 0;
  game.objective = {
    label: `Approach ${round + 1}/5 — land at ${isle.name}`,
    x: rwy.cx, y: rwy.elevation, z: rwy.cz, kind: 'landing', isleId: isle.id,
  };
  game.phase = 'fly';
  say(`Approach ${round + 1} of 5`, `${isle.name} · crosswind ${game.windBase.toFixed(0)} m/s · gear is down`, 4);
}

function setRingObjective(prefix) {
  const ring = game.rings[game.objectiveIndex];
  if (!ring) return;
  game.objective = {
    label: `${prefix} (${game.objectiveIndex + 1}/${game.rings.length})`,
    x: ring.x, y: ring.y, z: ring.z, kind: 'ring',
  };
}

function setLandingObjective(isle) {
  const rwy = runwayFor(isle.id);
  game.objective = {
    label: `Land at ${isle.name}`,
    x: rwy.cx, y: rwy.elevation, z: rwy.cz, kind: 'landing', isleId: isle.id,
  };
}

function setLighthouseObjective(isle) {
  const light = world.lighthouses.find((l) => l.isle.id === isle.id);
  if (light) {
    game.objective = {
      label: `Buzz the ${isle.name} lighthouse`,
      x: light.x, y: light.y + 50, z: light.z, kind: 'lighthouse', isleId: isle.id,
    };
  } else {
    setLandingObjective(isle);
  }
}

// ------------------------------------------------------------- objectives

function checkObjectives(dt) {
  const obj = game.objective;
  if (!obj || game.phase !== 'fly') return;

  // Ring passing: plane-crossing test so flying around a ring won't count.
  if (obj.kind === 'ring') {
    const ring = game.rings[game.objectiveIndex];
    if (ring && !ring.done) {
      const normal = { x: Math.sin(ring.heading), z: Math.cos(ring.heading) };
      const rel = { x: flight.pos.x - ring.x, y: flight.pos.y - ring.y, z: flight.pos.z - ring.z };
      const side = rel.x * normal.x + rel.z * normal.z;
      const radial = Math.hypot(rel.x - normal.x * side, rel.y, rel.z - normal.z * side);
      if (ring.prevSide !== null && Math.sign(side) !== Math.sign(ring.prevSide) && radial < ring.radius) {
        ring.done = true;
        game.ringsHit++;
        game.combo++;
        bumpCounter('ringsTotal');
        const points = 100 * Math.min(game.combo, 5);
        game.score += points;
        sound.ring(game.combo);
        if (game.mode.id === 'rush') game.timer += 6;
        say(`Ring! +${points}`, game.combo > 1 ? `Combo ×${game.combo}` : '', 1.8);
        advanceAfterRing();
      } else if (ring.prevSide !== null && Math.sign(side) !== Math.sign(ring.prevSide) && radial < ring.radius * 2.1) {
        game.combo = 0;
        say('Missed the ring', 'Circle back — the gold ring is still waiting', 2.2);
      }
      ring.prevSide = side;
    }
    return;
  }

  if (obj.kind === 'lighthouse') {
    const d = distance(flight.pos, obj);
    if (d < 300) {
      game.score += 150;
      sound.beacon();
      say('Lighthouse pass! +150', 'The keeper waves. Now put her down.', 3);
      setLandingObjective(isleById(obj.isleId));
    }
    return;
  }

  if (obj.kind === 'landing' || obj.kind === 'home') {
    if (flight.onGround && flight.speed < 9) {
      const rwy = runwayFor(obj.isleId || 'kestrel');
      const rd = runwayDistance(rwy, flight.pos.x, flight.pos.z);
      if (rd.onStrip || rd.dist < 130) {
        finishFlight(true);
      }
    }
  }
}

function advanceAfterRing() {
  game.objectiveIndex++;
  if (game.mode.id === 'rush') {
    if (game.objectiveIndex >= game.rings.length) {
      finishFlight(true);
    } else {
      setRingObjective('Ring Rush — chase the gold ring');
    }
    return;
  }
  if (game.mode.id === 'landing') {
    // Approach gate cleared; the landing itself is the objective.
    const isle = ISLES[[0, 2, 4, 1, 6][game.landingRound]];
    game.objective = {
      label: `Approach ${game.landingRound + 1}/5 — land at ${isle.name}`,
      x: runwayFor(isle.id).cx, y: runwayFor(isle.id).elevation, z: runwayFor(isle.id).cz,
      kind: 'landing', isleId: isle.id,
    };
    game.objectiveIndex = -1;
    return;
  }
  if (game.objectiveIndex < game.rings.length) {
    const to = isleById(game.route.to);
    setRingObjective(game.route.type === 'lighthouse' ? `Warm-up rings, then the ${to.name} light` : `Thread the rings to ${to.name}`);
  } else if (game.route.type === 'lighthouse') {
    setLighthouseObjective(isleById(game.route.to));
  } else {
    setLandingObjective(isleById(game.route.to));
  }
}

function finishFlight(success, reason = '') {
  if (game.phase !== 'fly') return;
  game.phase = success ? 'done' : 'failed';
  game.phaseTimer = success ? 1.4 : 2.0;
  const td = flight.touchdown;
  const lines = [];
  let title = game.mode.name;
  let finalScore = game.score;

  if (game.mode.id === 'campaign') {
    title = game.route.name;
    lines.push(['Rings threaded', `${game.ringsHit}/${game.rings.length || 0}`]);
    lines.push(['Flight time', `${formatTime(game.elapsed)} (par ${formatTime(game.route.par)})`]);
    if (success) {
      const timeBonus = Math.max(0, Math.round((game.route.par - game.elapsed) * 2));
      const landingBonus = td ? td.score * 3 : 0;
      const fuelBonus = Math.round(flight.fuel * 80);
      const damagePenalty = Math.round(flight.damage * 1.6);
      finalScore += game.route.reward + timeBonus + landingBonus + fuelBonus - damagePenalty;
      lines.push(['Route reward', `+${game.route.reward}`]);
      lines.push(['Time bonus', `+${timeBonus}`]);
      lines.push(['Landing', td ? `${td.label} · +${landingBonus}` : '—']);
      lines.push(['Fuel remaining', `${Math.round(flight.fuel * 100)}% · +${fuelBonus}`]);
      if (damagePenalty) lines.push(['Damage', `−${damagePenalty}`]);
      recordRoute(game.route.id, Math.max(0, finalScore), gradeFor(clamp(finalScore / 9, 0, 100)));
    } else {
      lines.push(['Outcome', reason || 'The mail did not arrive']);
    }
  } else if (game.mode.id === 'rush') {
    title = 'Ring Rush';
    lines.push(['Rings', `${game.ringsHit}/12`]);
    lines.push(['Time', formatTime(game.elapsed)]);
    if (success) finalScore += Math.round(game.timer) * 12;
    lines.push(['Best', String(recordRush(Math.max(0, finalScore)))]);
  } else if (game.mode.id === 'landing') {
    title = 'Landing Challenge';
    game.landingScores.forEach((s, i) => lines.push([`Approach ${i + 1}`, `${s} / 100`]));
    finalScore = game.landingScores.reduce((a, b) => a + b, 0) * 4;
    lines.push(['Best', String(recordLanding(Math.max(0, finalScore)))]);
  } else {
    title = 'Free Flight';
    lines.push(['Rings for fun', String(game.ringsHit)]);
    lines.push(['Distance flown', `${(flight.distanceFlown / 1000).toFixed(1)} km`]);
    lines.push(['Airborne', formatTime(flight.airborneTime)]);
    if (td) lines.push(['Last landing', td.label]);
  }
  if (td && success && game.mode.id !== 'campaign') {
    lines.push(['Touchdown', `${td.label} · sink ${Math.abs(td.sink).toFixed(1)} m/s`]);
  }
  game.score = Math.max(0, Math.round(finalScore));
  const gradeScore = game.mode.id === 'landing'
    ? (game.landingScores.reduce((a, b) => a + b, 0) / Math.max(1, game.landingScores.length))
    : clamp(game.score / (game.mode.id === 'campaign' ? 9 : 14), 0, 100);
  game.result = {
    title,
    success,
    score: game.score,
    grade: success ? gradeFor(gradeScore) : 'E — Returned to sender',
    lines,
  };
  game.sel.results = success && game.mode.id === 'campaign' ? 1 : 0;
  sound.fanfare(success);
}

function handleFlightEvents(events) {
  for (const event of events) {
    if (event === 'takeoff') {
      say('Airborne', 'Gear up with G when you are climbing away', 2.4);
      sound.select();
    } else if (event === 'touchdown' || event === 'touchdown-hard') {
      bumpCounter('landings');
      const td = flight.touchdown;
      sound.thud(event === 'touchdown-hard' ? 0.9 : 0.4);
      if (game.mode.id === 'landing' && game.phase === 'fly') {
        // Round scored on touchdown; roll-out then next approach.
        game.landingScores.push(td ? td.score : 0);
        game.score += td ? td.score * 4 : 0;
        say(`Touchdown ${td ? td.score : 0}/100`, td ? td.notes.join(' · ') : '', 4.5);
        game.phase = 'roundEnd';
        game.phaseTimer = 3.4;
      } else if (td) {
        say(`Touchdown — ${td.label}`, td.notes.join(' · '), 4);
      }
    } else if (event === 'crash' || event === 'splash') {
      sound.crash();
      if (game.mode.id === 'landing' && game.phase === 'fly') {
        game.landingScores.push(0);
        say('That approach ended badly', 'The rescue boat is already on its way', 3.5);
        game.phase = 'roundEnd';
        game.phaseTimer = 3.2;
      } else {
        say(event === 'splash' ? 'Ditched in the sea' : 'Crashed', 'The mail is soggy, but the pilot is fine', 3.5);
        finishFlight(false, event === 'splash' ? 'Ditched in the sea' : 'Crashed on arrival');
      }
    } else if (event === 'splash-soft') {
      sound.splash();
      say('Floating — gently does it', 'A boat will tow you in', 3.5);
      finishFlight(false, 'Set down on the water');
    } else if (event === 'stall') {
      say('Stall!', 'Nose down, add power', 1.6);
    } else if (event === 'fuel-empty') {
      say('Fuel exhausted', 'Glide to the nearest strip', 4);
    } else if (event === 'boundary') {
      say('Weather wall', 'Turn back toward the isles', 3);
    } else if (event === 'ran-off') {
      say('Off the end!', 'Full power — fly her off the cliff', 2.5);
    }
  }
}

// ---------------------------------------------------------------- autopilot

function autopilotStick() {
  const obj = game.objective;
  if (!obj) return { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, brake: false };
  const desiredHeading = Math.atan2(obj.x - flight.pos.x, obj.z - flight.pos.z);
  const headingError = wrapAngle(desiredHeading - flight.heading);
  const roll = clamp(headingError * 1.15, -0.85, 0.85);
  const dist = Math.hypot(obj.x - flight.pos.x, obj.z - flight.pos.z);
  const targetAlt = obj.kind === 'landing' ? obj.y + clamp(dist * 0.09, 8, 240) : obj.y;
  const pitch = clamp((targetAlt - flight.pos.y) * 0.006 - flight.pitch * 0.8, -0.7, 0.7);
  const targetThrottle = obj.kind === 'landing' && dist < 1400 ? 0.3 : 0.72;
  return {
    pitch,
    roll,
    yaw: 0,
    throttleDelta: clamp((targetThrottle - flight.throttle) * 2.2, -1, 1),
    brake: flight.onGround && obj.kind === 'landing',
  };
}

// ------------------------------------------------------------------ update

function updateFlying(dt) {
  game.elapsed += dt;
  if (game.mode.id === 'rush' && game.phase === 'fly') {
    game.timer -= dt;
    if (game.timer <= 0) {
      game.timer = 0;
      say('Time!', `${game.ringsHit} of 12 rings`, 3);
      finishFlight(game.ringsHit >= 12, 'The clock ran out');
    }
  } else if (game.mode.id === 'campaign' || game.mode.id === 'landing') {
    game.timer = Math.max(0, game.timer - dt);
  } else {
    game.timer = game.elapsed;
  }

  let controls;
  if (game.autopilot && game.phase === 'fly') {
    controls = autopilotStick();
    if (flight.onGround && flight.speed < aircraft.stall && game.objective?.kind !== 'landing') {
      controls = { pitch: flight.speed > aircraft.stall * 0.92 ? 0.8 : 0, roll: 0, yaw: 0, throttleDelta: 1, brake: false };
    }
  } else {
    const stick = input.stick(settings().invertY, settings().mouseSteer);
    controls = {
      pitch: stick.pitch,
      roll: stick.roll,
      yaw: input.yaw(),
      throttleDelta: input.throttleDelta() + (input.mouse.wheel ? -input.mouse.wheel * 2.4 : 0),
      brake: input.brake(),
    };
  }
  if (input.hit('KeyC')) {
    game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
    save.camera = game.cameraMode;
    storeSave();
    sound.click();
    say(game.cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view', '', 1.4);
  }
  if (input.hit('KeyG')) {
    if (flight.toggleGear()) {
      sound.gear();
      say(flight.gearDown ? 'Gear down' : 'Gear up', '', 1.3);
    } else {
      say('Gear stays down on the ground', '', 1.6);
    }
  }
  if (input.hit('KeyM')) toggleSound();
  if (input.hit('KeyF')) {
    game.autopilot = !game.autopilot;
    say(game.autopilot ? 'Autopilot on' : 'You have control', game.autopilot ? 'Sit back and watch the aurora' : '', 2.2);
    sound.click();
  }
  if (input.hit('KeyR') && game.phase === 'fly') {
    startSession();
    say('Back to the start', '', 1.8);
    return;
  }
  if (input.hit('KeyP', 'Escape')) {
    game.state = 'paused';
    game.sel.pause = 0;
    sound.click();
    return;
  }

  const wind = currentWind();
  const events = flight.update(dt, controls, wind, game.time);
  handleFlightEvents(events);
  checkObjectives(dt);

  // Free-flight rings are optional fun: check them all.
  if (game.mode.id === 'free') {
    for (const ring of game.rings) {
      if (ring.done) continue;
      if (distance(flight.pos, ring) < ring.radius * 0.85) {
        ring.done = true;
        game.ringsHit++;
        game.score += 100;
        sound.ring(game.ringsHit);
        say('Ring! +100', `${game.ringsHit} threaded`, 1.8);
      }
    }
  }

  // Ground service: stopped on a strip that is not the destination.
  if (flight.onGround && flight.speed < 2 && game.phase === 'fly' && game.mode.id !== 'landing') {
    const { isle, dist } = nearestIsle(flight.pos.x, flight.pos.z);
    if (dist < isle.radius) {
      const rd = runwayDistance(runwayFor(isle.id), flight.pos.x, flight.pos.z);
      const isDestination = game.objective?.kind === 'landing' && game.objective.isleId === isle.id;
      if (rd.onStrip && !isDestination && game.servicedAt !== isle.id) {
        game.servicedAt = isle.id;
        flight.refuel();
        flight.repair();
        say(`Serviced at ${isle.name}`, 'Fuel, oil, hot soup. Ready when you are.', 3.4);
        sound.beacon();
      }
    }
  }
  if (!flight.onGround) game.servicedAt = '';

  if (flight.stalled && game.time - game.stallBeepAt > 0.85) {
    game.stallBeepAt = game.time;
    sound.stallWarning();
  }
  sound.update(flight.throttle, flight.speed, flight.alive);

  if (game.phase === 'roundEnd') {
    game.phaseTimer -= dt;
    if (game.phaseTimer <= 0) {
      game.landingRound++;
      if (game.landingRound >= 5) {
        game.phase = 'fly'; // finishFlight guards on phase
        finishFlight(true);
      } else {
        startLandingRound();
      }
    }
  } else if (game.phase === 'done' || game.phase === 'failed') {
    game.phaseTimer -= dt;
    if (game.phaseTimer <= 0) game.state = 'results';
  }
}

function toggleSound() {
  const on = !settings().sound;
  setSetting('sound', on);
  sound.ensure();
  sound.setMuted(!on);
  say(on ? 'Sound on' : 'Muted', '', 1.4);
}

// ------------------------------------------------------------------- menus

function hitRect(r) {
  return input.mouse.x >= r.x && input.mouse.x <= r.x + r.w && input.mouse.y >= r.y && input.mouse.y <= r.y + r.h;
}

function menuNav(count, cols = 1) {
  let sel = game.sel[game.state] ?? 0;
  if (input.hit('ArrowDown', 'KeyS')) sel = (sel + 1) % count;
  if (input.hit('ArrowUp', 'KeyW')) sel = (sel - 1 + count) % count;
  if (cols > 1) {
    if (input.hit('ArrowRight', 'KeyD')) sel = (sel + cols) % count;
    if (input.hit('ArrowLeft', 'KeyA')) sel = (sel - cols + count) % count;
  }
  if (sel !== game.sel[game.state]) sound.click();
  game.sel[game.state] = sel;
  return sel;
}

function updateMenus() {
  game.hover = -1;
  const confirm = input.hit('Enter', 'Space', 'NumpadEnter');
  const back = input.hit('Escape', 'KeyP');

  if (game.state === 'title') {
    const sel = menuNav(TITLE_MENU.length);
    TITLE_MENU.forEach((item, i) => {
      if (hitRect(titleMenuRect(i))) {
        game.hover = i;
        if (input.mouse.clicked) activateTitle(i);
      }
    });
    if (confirm) activateTitle(sel);
  } else if (game.state === 'mode') {
    let sel = game.sel.mode;
    if (input.hit('ArrowRight', 'KeyD')) sel = (sel + 1) % 4;
    if (input.hit('ArrowLeft', 'KeyA')) sel = (sel + 3) % 4;
    if (input.hit('ArrowDown', 'KeyS')) sel = (sel + 2) % 4;
    if (input.hit('ArrowUp', 'KeyW')) sel = (sel + 2) % 4;
    game.sel.mode = sel;
    MODES.forEach((mode, i) => {
      if (hitRect(modeCardRect(i))) {
        game.hover = i;
        if (input.mouse.clicked) chooseMode(i);
      }
    });
    if (confirm) chooseMode(sel);
    if (back) game.state = 'title';
  } else if (game.state === 'routes') {
    const sel = menuNav(ROUTES.length, 14);
    ROUTES.forEach((route, i) => {
      if (hitRect(routeRowRect(i))) {
        game.hover = i;
        if (input.mouse.clicked) {
          game.sel.routes = i;
          chooseRoute(i);
        }
      }
    });
    if (confirm) chooseRoute(sel);
    if (back) game.state = 'mode';
  } else if (game.state === 'hangar') {
    let sel = game.sel.hangar;
    if (input.hit('ArrowRight', 'KeyD')) sel = (sel + 1) % 6;
    if (input.hit('ArrowLeft', 'KeyA')) sel = (sel + 5) % 6;
    if (input.hit('ArrowDown', 'KeyS')) sel = (sel + 3) % 6;
    if (input.hit('ArrowUp', 'KeyW')) sel = (sel + 3) % 6;
    game.sel.hangar = sel;
    AIRCRAFT.forEach((ac, i) => {
      if (hitRect(hangarCardRect(i))) {
        game.hover = i;
        if (input.mouse.clicked) {
          game.sel.hangar = i;
          chooseAircraft(i);
        }
      }
    });
    if (confirm) chooseAircraft(sel);
    if (back) game.state = game.returnTo;
  } else if (game.state === 'briefing') {
    if (input.hit('KeyH')) {
      game.returnTo = 'briefing';
      game.state = 'hangar';
    }
    if (confirm || (input.mouse.clicked && hitRect({ x: 470, y: 584, w: 340, h: 58 }))) {
      sound.ensure();
      sound.select();
      startSession();
    }
    if (back) game.state = game.mode.id === 'campaign' ? 'routes' : 'mode';
  } else if (game.state === 'paused') {
    const sel = menuNav(PAUSE_MENU.length);
    PAUSE_MENU.forEach((label, i) => {
      if (hitRect(pauseRect(i))) {
        game.hover = i;
        if (input.mouse.clicked) activatePause(i);
      }
    });
    if (confirm) activatePause(sel);
    if (back) game.state = 'flying';
  } else if (game.state === 'help') {
    if (confirm || back || input.mouse.clicked) game.state = game.returnTo;
  } else if (game.state === 'settings') {
    const sel = menuNav(SETTING_ROWS.length);
    let dir = 0;
    if (input.hit('ArrowRight', 'KeyD')) dir = 1;
    if (input.hit('ArrowLeft', 'KeyA')) dir = -1;
    SETTING_ROWS.forEach((row, i) => {
      if (hitRect(settingRect(i))) {
        game.hover = i;
        if (input.mouse.clicked) {
          game.sel.settings = i;
          cycleSetting(i, input.mouse.x > 760 ? 1 : -1);
        }
      }
    });
    if (dir) cycleSetting(sel, dir);
    if (confirm) cycleSetting(sel, 1);
    if (back) game.state = game.returnTo;
  } else if (game.state === 'results') {
    let sel = game.sel.results;
    if (input.hit('ArrowRight', 'KeyD')) sel = (sel + 1) % 3;
    if (input.hit('ArrowLeft', 'KeyA')) sel = (sel + 2) % 3;
    game.sel.results = sel;
    RESULT_MENU.forEach((label, i) => {
      if (hitRect(resultRect(i))) {
        game.hover = i;
        if (input.mouse.clicked) activateResult(i);
      }
    });
    if (confirm) activateResult(sel);
    if (back) game.state = 'title';
  }
}

function activateTitle(i) {
  sound.ensure();
  sound.select();
  const id = TITLE_MENU[i].id;
  if (id === 'fly') {
    game.state = 'mode';
  } else if (id === 'hangar') {
    game.returnTo = 'title';
    game.state = 'hangar';
  } else if (id === 'help') {
    game.returnTo = 'title';
    game.state = 'help';
  } else {
    game.sel.mode = MODES.findIndex((m) => m.id === id);
    chooseMode(game.sel.mode);
  }
}

function chooseMode(i) {
  sound.ensure();
  sound.select();
  game.mode = MODES[i];
  game.sel.mode = i;
  if (game.mode.id === 'campaign') {
    game.state = 'routes';
  } else {
    game.route = null;
    game.state = 'briefing';
  }
}

function chooseRoute(i) {
  sound.ensure();
  sound.select();
  game.route = ROUTES[i];
  game.mode = MODES[0];
  game.state = 'briefing';
}

function chooseAircraft(i) {
  sound.ensure();
  sound.select();
  save.aircraftId = AIRCRAFT[i].id;
  aircraft = AIRCRAFT[i];
  storeSave();
  game.state = game.returnTo;
}

function activatePause(i) {
  sound.select();
  const label = PAUSE_MENU[i];
  if (label === 'Resume') game.state = 'flying';
  else if (label === 'Restart Flight') startSession();
  else if (label === 'Settings') {
    game.returnTo = 'paused';
    game.state = 'settings';
  } else if (label === 'How to Fly') {
    game.returnTo = 'paused';
    game.state = 'help';
  } else {
    game.state = 'title';
    sound.update(0, 0, false);
  }
}

function activateResult(i) {
  sound.select();
  if (i === 0) {
    startSession();
  } else if (i === 1) {
    if (game.mode.id === 'campaign') {
      const next = Math.min(ROUTES.length - 1, game.route.index + 1);
      game.sel.routes = next;
      game.route = ROUTES[next];
      game.state = 'briefing';
    } else {
      game.state = 'mode';
    }
  } else {
    game.state = 'title';
  }
}

function cycleSetting(i, dir) {
  const row = SETTING_ROWS[i];
  const current = settings()[row.id];
  const idx = row.values.indexOf(current);
  const next = row.values[(idx + dir + row.values.length) % row.values.length];
  setSetting(row.id, next);
  sound.click();
  if (row.id === 'quality') {
    world = buildWorld(next);
    flight.attachRunways(world.runways);
  }
  if (row.id === 'sound') {
    sound.ensure();
    sound.setMuted(!next);
  }
}

// ------------------------------------------------------------------ render

function demoFlightPose() {
  // Attract mode: the mailplane circles Kestrel Home under the aurora.
  const home = ISLES[0];
  const a = game.demoAngle;
  const radius = 1050;
  flight.pos = {
    x: home.x + Math.sin(a) * radius,
    y: 330 + Math.sin(a * 2.3) * 46,
    z: home.z + Math.cos(a) * radius,
  };
  flight.heading = a + Math.PI / 2 + Math.PI;
  flight.pitch = Math.cos(a * 2.3) * 0.08;
  flight.roll = 0.34;
  flight.speed = 62;
  flight.throttle = 0.64;
  flight.gearAnim = 0;
  flight.gearDown = false;
  flight.propAngle += 0.55;
  return flight;
}

function chaseCamera(dt) {
  const back = 25;
  const up = 6.2;
  const side = 4.6; // slight offset: a three-quarter view of the mailplane
  const targetHeading = flight.heading;
  game.camHeading += wrapAngle(targetHeading - game.camHeading) * Math.min(1, dt * 5.2);
  game.camPitch = lerp(game.camPitch, flight.pitch, Math.min(1, dt * 4));
  const h = game.camHeading;
  const shake = flight.shake * 0.5;
  const sx = (Math.random() - 0.5) * shake;
  const sy = (Math.random() - 0.5) * shake;
  const pos = {
    x: flight.pos.x - Math.sin(h) * back + Math.cos(h) * side + sx,
    y: Math.max(flight.pos.y + up - Math.sin(game.camPitch) * back * 0.55 + sy, heightAt(flight.pos.x, flight.pos.z) + 4),
    z: flight.pos.z - Math.cos(h) * back - Math.sin(h) * side,
  };
  return makeCamera(pos, h, game.camPitch * 0.62 - 0.055, flight.roll * 0.52);
}

function cockpitCamera() {
  const fwd = { x: Math.sin(flight.heading), z: Math.cos(flight.heading) };
  const pos = {
    x: flight.pos.x + fwd.x * 1.1,
    y: flight.pos.y + 1.72,
    z: flight.pos.z + fwd.z * 1.1,
  };
  return makeCamera(pos, flight.heading, flight.pitch, flight.roll);
}

function objectiveForHud() {
  const obj = game.objective;
  if (!obj) return null;
  return {
    label: obj.label,
    dist: distance(flight.pos, obj),
    bearing: Math.atan2(obj.x - flight.pos.x, obj.z - flight.pos.z),
  };
}

function render(dt) {
  const inFlight = ['flying', 'paused', 'results'].includes(game.state) && !game.shotMenu;
  let cam;
  let showAircraft = true;
  if (inFlight || game.shot) {
    cam = game.cameraMode === 'cockpit' && (game.state === 'flying' || game.shot === 'cockpit')
      ? cockpitCamera()
      : chaseCamera(game.shot ? 10 : dt);
    showAircraft = !(game.cameraMode === 'cockpit' && (game.state === 'flying' || game.shot === 'cockpit'));
  } else {
    demoFlightPose();
    cam = chaseCamera(10);
    // Menu backdrop rings for depth.
    if (!game.menuRings) {
      game.menuRings = [
        ringAt(420, 330, 900, 0.4, 52),
        ringAt(-650, 380, 1500, 0.2, 58),
        ringAt(150, 300, 2300, 0.1, 64),
      ];
    }
  }

  drawScene(ctx, {
    world,
    flight,
    cam,
    rings: inFlight || game.shot ? game.rings : game.menuRings || [],
    objectiveIndex: inFlight || game.shot ? game.objectiveIndex : 0,
    time: game.time,
    dusk: game.dusk,
    quality: settings().quality,
    showAircraft,
  });

  if (game.state === 'flying' || game.state === 'paused' || game.shotFlight) {
    const wind = currentWind();
    if (game.cameraMode === 'cockpit') drawCockpit(ctx, flight, game.time);
    drawHUD(ctx, {
      flight,
      objective: objectiveForHud(),
      score: game.score,
      timer: game.timer,
      timerLabel: game.mode.id === 'rush' ? 'TIME LEFT' : game.mode.id === 'free' ? 'ELAPSED' : 'PAR CLOCK',
      timerUrgent: game.mode.id === 'rush' && game.timer < 15,
      modeLabel: game.mode.id === 'campaign' && game.route ? game.route.name.toUpperCase() : game.mode.name.toUpperCase(),
      message: game.time < game.messageUntil ? game.message : '',
      subMessage: game.time < game.messageUntil ? game.subMessage : '',
      windSpeed: wind.speed,
      windDir: wind.dir,
      rings: game.rings,
      objectiveIndex: game.objectiveIndex,
      objectivePos: game.objective,
      combo: game.combo,
      cockpit: game.cameraMode === 'cockpit',
    });
    if (game.autopilot && game.state === 'flying') {
      text(ctx, 'AUTOPILOT · F to take control', 640, 108, {
        size: 13, color: '#7dffb0', align: 'center', weight: 800, spacing: 2, shadow: true,
      });
    }
  }

  switch (game.state) {
    case 'title':
      drawTitle(ctx, {
        selected: game.sel.title, hover: game.hover, save,
        completed: completedRoutes(), total: totalScore(),
      });
      break;
    case 'mode':
      drawModeSelect(ctx, { selected: game.sel.mode, hover: game.hover });
      break;
    case 'routes':
      drawRouteSelect(ctx, { selected: game.sel.routes, hover: game.hover, records: save.routes });
      break;
    case 'hangar':
      drawHangar(ctx, { selected: game.sel.hangar, hover: game.hover, chosenId: save.aircraftId });
      break;
    case 'briefing':
      drawBriefing(ctx, {
        mode: game.mode, route: game.route, aircraft: aircraftById(save.aircraftId),
        hoverStart: hitRect({ x: 470, y: 584, w: 340, h: 58 }),
      });
      break;
    case 'paused':
      dimBackdrop(ctx, 0.25);
      drawPause(ctx, { selected: game.sel.pause, hover: game.hover });
      break;
    case 'help':
      drawHelp(ctx);
      break;
    case 'settings':
      drawSettings(ctx, { selected: game.sel.settings, hover: game.hover, settings: settings() });
      break;
    case 'results':
      if (game.result) {
        drawResults(ctx, {
          ...game.result,
          selected: game.sel.results,
          hover: game.hover,
        });
      }
      break;
    default:
      break;
  }
}

// -------------------------------------------------------------- photo poses

function setupShot(name) {
  game.shot = name;
  game.time = 8.4;
  game.message = '';
  aircraft = aircraftById('orca');
  flight = new Flight(aircraft);
  flight.attachRunways(world.runways);

  if (name === 'cover') {
    // Chase view: aurora overhead, Crown of Winter's snow peak ahead,
    // gold ring on the nose.
    const sister = ISLES[6];
    const heading = Math.atan2(sister.x + 1980, sister.z + 1780);
    placeAirborne(-1980, 392, -1780, heading, 74);
    flight.pitch = 0.045;
    flight.roll = -0.14;
    flight.throttle = 0.74;
    flight.fuel = 0.82;
    flight.propAngle = 0.7;
    game.dusk = 0.16;
    game.mode = MODES[0];
    game.route = ROUTES[5];
    game.rings = [
      ringAt(-1980 + Math.sin(heading) * 330, 398, -1780 + Math.cos(heading) * 330, heading, 48),
      ringAt(-1980 + Math.sin(heading) * 880, 424, -1780 + Math.cos(heading) * 880, heading, 52),
      ringAt(sister.x + 520, 430, sister.z - 420, heading, 56),
    ];
    game.objectiveIndex = 0;
    game.objective = { label: 'Thread the rings to Crown of Winter (1/3)', x: game.rings[0].x, y: 398, z: game.rings[0].z, kind: 'ring' };
    game.score = 1240;
    game.combo = 3;
    game.timer = 96;
    game.windBase = 5;
    game.windDir = 2.2;
    game.cameraMode = 'chase';
    game.state = 'flying';
    game.shotFlight = true;
  } else if (name === 'cockpit') {
    // Final approach to Kestrel Home: lit gauges, strip ahead.
    aircraft = aircraftById('puffin');
    flight = new Flight(aircraft);
    flight.attachRunways(world.runways);
    const rwy = runwayFor('kestrel');
    placeAirborne(rwy.cx - rwy.dir.x * 820, rwy.elevation + 108, rwy.cz - rwy.dir.z * 820, rwy.heading, 34);
    flight.pitch = -0.055;
    flight.roll = 0.03;
    flight.throttle = 0.36;
    flight.gearDown = true;
    flight.gearAnim = 1;
    flight.fuel = 0.64;
    game.dusk = 0.34;
    game.mode = MODES[3];
    game.rings = [ringAt(rwy.cx - rwy.dir.x * 440, rwy.elevation + 60, rwy.cz - rwy.dir.z * 440, rwy.heading, 32)];
    game.objectiveIndex = 0;
    game.objective = { label: 'Approach 1/5 — land at Kestrel Home', x: rwy.cx, y: rwy.elevation, z: rwy.cz, kind: 'landing', isleId: 'kestrel' };
    game.score = 860;
    game.timer = 74;
    game.windBase = 6;
    game.windDir = rwy.heading + 1.4;
    game.cameraMode = 'cockpit';
    game.state = 'flying';
    game.shotFlight = true;
  } else if (name === 'hangar') {
    game.dusk = 0.2;
    game.state = 'hangar';
    game.sel.hangar = 4; // Orca Night highlighted
    game.shotMenu = true;
    game.demoAngle = 2.4;
  } else if (name === 'aurora') {
    // Ring course over the sea at deep dusk, Crown of Winter to port.
    const heading = -0.62;
    placeAirborne(-1250, 405, -1250, heading, 82);
    flight.pitch = 0.02;
    flight.roll = 0.22;
    flight.throttle = 0.8;
    flight.fuel = 0.71;
    flight.propAngle = 1.9;
    game.dusk = 0.42;
    game.mode = MODES[2];
    game.rings = [];
    for (let i = 0; i < 5; i++) {
      const d = 320 + i * 430;
      const sway = Math.sin(i * 1.15) * 105;
      game.rings.push(ringAt(
        -1250 + Math.sin(heading) * d + Math.cos(heading) * sway,
        405 + Math.sin(i * 1.4) * 42,
        -1250 + Math.cos(heading) * d - Math.sin(heading) * sway,
        heading + Math.cos(i * 1.15) * 0.3,
        47,
      ));
    }
    game.objectiveIndex = 0;
    game.objective = { label: 'Ring Rush — chase the gold ring (1/12)', x: game.rings[0].x, y: game.rings[0].y, z: game.rings[0].z, kind: 'ring' };
    game.score = 2100;
    game.combo = 4;
    game.timer = 47;
    game.windBase = 7;
    game.windDir = 0.6;
    game.cameraMode = 'chase';
    game.state = 'flying';
    game.shotFlight = true;
  } else if (name === 'title') {
    game.state = 'title';
    game.shotMenu = true;
    game.demoAngle = 1.1;
  }
  game.camHeading = flight.heading;
  game.camPitch = flight.pitch;
}

// -------------------------------------------------------------------- loop

const params = new URLSearchParams(window.location.search);
if (params.has('shot')) setupShot(params.get('shot'));

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!game.shot) {
    game.time += dt;
    if (game.state === 'flying') updateFlying(dt);
    else {
      game.demoAngle += dt * 0.045;
      updateMenus();
      if (input.anyKey || input.mouse.clicked) sound.ensure();
    }
  }
  render(dt);
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for headless validation (console-error and state checks).
window.__auroraPost = { game, flight: () => flight, startSession, setupShot };
