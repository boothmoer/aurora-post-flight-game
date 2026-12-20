// data.js — the AURORA POST world book: 7 isles, 28 postal routes,
// 6 aircraft and 4 modes. Everything the title screen promises is counted
// from these tables, so the numbers can never drift from the game.

export const TITLE = 'AURORA POST';
export const SUBTITLE = '7 isles · 28 routes · 6 aircraft · 4 modes';
export const WORLD_RADIUS = 6200; // soft boundary of the archipelago, metres

// ------------------------------------------------------------------- isles
// x/z in metres (east/north), radius of the landmass, peak height, terrain
// seed, runway heading (radians, clockwise from north) and village size.
export const ISLES = [
  {
    id: 'kestrel', name: 'Kestrel Home', short: 'KESTREL',
    x: 0, z: 0, radius: 1150, peak: 210, seed: 1103,
    runwayHeading: 0.42, village: 46, lighthouse: true,
    blurb: 'The sorting office, the kettle, and the only heated hangar for a hundred miles.',
  },
  {
    id: 'marrow', name: 'Marrow Rock', short: 'MARROW',
    x: -2650, z: 1750, radius: 900, peak: 300, seed: 2207,
    runwayHeading: -0.65, village: 28, lighthouse: true,
    blurb: 'A whaleback of black rock. The lighthouse keeper orders books by the crate.',
  },
  {
    id: 'sister', name: 'Sister Fenn', short: 'SISTER',
    x: 2350, z: 2050, radius: 980, peak: 175, seed: 3311,
    runwayHeading: 1.15, village: 38, lighthouse: false,
    blurb: 'Low pine isle, famous for smoked fish and a choir that rehearses on the strip.',
  },
  {
    id: 'vardo', name: 'Vardo Light', short: 'VARDO',
    x: -1500, z: -2750, radius: 820, peak: 260, seed: 4417,
    runwayHeading: 2.35, village: 22, lighthouse: true,
    blurb: 'The southern beacon. Every letter here smells faintly of lamp oil.',
  },
  {
    id: 'ember', name: 'Ember Holm', short: 'EMBER',
    x: 2950, z: -1450, radius: 1050, peak: 330, seed: 5521,
    runwayHeading: -1.85, village: 34, lighthouse: false,
    blurb: 'A rust-red cinder cone with hot springs under the snowfield.',
  },
  {
    id: 'tide', name: 'Tidepool Cay', short: 'TIDEPOOL',
    x: 450, z: 3850, radius: 760, peak: 120, seed: 6637,
    runwayHeading: 0.08, village: 18, lighthouse: true,
    blurb: 'Barely above the swell. Land soft, the strip floods at spring tide.',
  },
  {
    id: 'crown', name: 'Crown of Winter', short: 'CROWN',
    x: -3450, z: -650, radius: 1250, peak: 470, seed: 7741,
    runwayHeading: 0.95, village: 30, lighthouse: true,
    blurb: 'The high isle. Its summit postbox is emptied twice a year, weather permitting.',
  },
];

export function isleById(id) {
  return ISLES.find((i) => i.id === id) || ISLES[0];
}

// ---------------------------------------------------------------- aircraft
// speed: cruise m/s · climb: m/s at full throttle · turn: roll authority
// stall: m/s · fuel: minutes of endurance · toughness: damage multiplier
export const AIRCRAFT = [
  {
    id: 'puffin', name: 'Puffin Post', role: 'All-round mailplane',
    body: '#f2f6f8', accent: '#ff7847', wing: '#ffd166',
    speed: 68, climb: 11, turn: 1.0, stall: 24, fuel: 14, toughness: 1.0,
    blurb: 'Forgiving, cheerful, carries a full sack and a thermos.',
  },
  {
    id: 'skua', name: 'Skua Dart', role: 'Fast courier',
    body: '#dbeafe', accent: '#2563eb', wing: '#93c5fd',
    speed: 92, climb: 14, turn: 1.18, stall: 33, fuel: 9, toughness: 0.8,
    blurb: 'Built for the timed runs. Lands hot, forgives nothing.',
  },
  {
    id: 'eider', name: 'Eider Hauler', role: 'Heavy freight',
    body: '#e7e5e4', accent: '#0f766e', wing: '#5eead4',
    speed: 56, climb: 8, turn: 0.78, stall: 20, fuel: 20, toughness: 1.45,
    blurb: 'Slow, stubborn, and nearly impossible to bend.',
  },
  {
    id: 'tern', name: 'Tern Feather', role: 'Agile scout',
    body: '#fdf4ff', accent: '#c026d3', wing: '#f0abfc',
    speed: 74, climb: 13, turn: 1.42, stall: 22, fuel: 11, toughness: 0.72,
    blurb: 'Threads ring courses like a needle. Mind the gusts.',
  },
  {
    id: 'orca', name: 'Orca Night', role: 'Night runner',
    body: '#1e293b', accent: '#22d3ee', wing: '#e2e8f0',
    speed: 84, climb: 12, turn: 1.08, stall: 29, fuel: 16, toughness: 1.1,
    blurb: 'Black-and-white, lit like a harbour.',
  },
  {
    id: 'fox', name: 'Foxfire Cub', role: 'Bush stripper',
    body: '#fff7ed', accent: '#dc2626', wing: '#fca5a5',
    speed: 61, climb: 15, turn: 0.92, stall: 17, fuel: 12, toughness: 1.25,
    blurb: 'Huge flaps, tiny stall speed. Made for Crown of Winter.',
  },
];

export function aircraftById(id) {
  return AIRCRAFT.find((a) => a.id === id) || AIRCRAFT[0];
}

// ------------------------------------------------------------------- modes
export const MODES = [
  {
    id: 'campaign', name: 'Campaign Routes',
    tag: '28 postal routes across the 7 isles',
    blurb: 'Deliver the mail: thread glowing rings, buzz the lighthouses, and put her down gently on the far strip.',
  },
  {
    id: 'free', name: 'Free Flight',
    tag: 'No clock, no cargo, all aurora',
    blurb: 'Wander the archipelago. Land anywhere, chase the lights, come home when the kettle boils.',
  },
  {
    id: 'rush', name: 'Ring Rush',
    tag: 'Timed ring course over the sea',
    blurb: 'Twelve rings, one ticking clock. Every clean ring buys you seconds.',
  },
  {
    id: 'landing', name: 'Landing Challenge',
    tag: 'Graded approaches, worsening wind',
    blurb: 'Five approaches in rising crosswind and deepening dusk. Touchdown speed, sink and alignment are judged.',
  },
];

// ------------------------------------------------------------------ routes
// 28 campaign routes: every pair of isles (21) plus 7 named specials.
// Types rotate through ring deliveries, lighthouse passes, landing
// deliveries and timed mail so the campaign never repeats itself.
const ROUTE_TYPES = ['rings', 'lighthouse', 'landing', 'timed'];
export const ROUTE_TYPE_LABEL = {
  rings: 'Ring delivery',
  lighthouse: 'Lighthouse pass',
  landing: 'Landing delivery',
  timed: 'Timed mail',
};

function routeName(from, to, type, index) {
  const specials = [
    'First Light Post', 'The Kettle Run', 'Letters for the Keeper',
    'Smoked Fish Express', 'Hot Spring Parcels', 'Spring Tide Letters',
    'The Summit Postbox',
  ];
  if (index >= 21) return specials[index - 21];
  const flavour = {
    rings: 'Ring Road',
    lighthouse: 'Beacon Line',
    landing: 'Strip to Strip',
    timed: 'Clockwork Post',
  }[type];
  return `${from.short}–${to.short} ${flavour}`;
}

function buildRoutes() {
  const routes = [];
  const pairs = [];
  for (let i = 0; i < ISLES.length; i++) {
    for (let j = i + 1; j < ISLES.length; j++) pairs.push([ISLES[i], ISLES[j]]);
  }
  // 7 specials: the long diagonals and the home-isle returns.
  const specialPairs = [
    [ISLES[0], ISLES[5]], [ISLES[0], ISLES[6]], [ISLES[1], ISLES[4]],
    [ISLES[3], ISLES[2]], [ISLES[4], ISLES[6]], [ISLES[5], ISLES[3]],
    [ISLES[6], ISLES[0]],
  ];
  const all = [...pairs, ...specialPairs];
  all.forEach(([from, to], index) => {
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    const type = ROUTE_TYPES[index % ROUTE_TYPES.length];
    const tier = index < 7 ? 1 : index < 15 ? 2 : index < 21 ? 3 : 4;
    routes.push({
      id: `route-${index + 1}`,
      index,
      name: routeName(from, to, type, index),
      from: from.id,
      to: to.id,
      type,
      tier,
      distance: Math.round(dist),
      rings: type === 'rings' ? 5 + tier : type === 'timed' ? 4 : 3,
      par: Math.round(dist / 52 + 55 + tier * 8),
      wind: 2 + tier * 1.6,
      dusk: Math.min(0.85, 0.15 + tier * 0.16),
      reward: 120 + tier * 90 + Math.round(dist / 28),
    });
  });
  return routes;
}

export const ROUTES = buildRoutes();

// ------------------------------------------------------------- ring course
export const RUSH_RINGS = 12;
export const LANDING_ROUNDS = 5;

export const HELP_LINES = [
  ['↑ / W · ↓ / S', 'Pitch down / up (invert Y in settings)'],
  ['← → / A D', 'Bank left / right — bank turns the aircraft'],
  ['Q / E', 'Rudder yaw'],
  ['Shift / Ctrl', 'Throttle up / down  (also + / −)'],
  ['Mouse', 'Hold and move to steer; wheel trims throttle'],
  ['C', 'Camera: chase ⇄ cockpit'],
  ['G', 'Landing gear up / down'],
  ['B', 'Wheel brakes on the ground'],
  ['Space', 'Centre the stick'],
  ['P / Esc', 'Pause'],
  ['M', 'Mute / unmute'],
  ['R', 'Reset to the start of the route'],
  ['F', 'Photo pose (attract autopilot)'],
];

export const GRADE_WORDS = [
  [92, 'S — Postmaster'],
  [80, 'A — First-class'],
  [65, 'B — Air mail'],
  [50, 'C — Second class'],
  [35, 'D — Surface mail'],
  [0, 'E — Returned to sender'],
];

export function gradeFor(score) {
  for (const [min, word] of GRADE_WORDS) if (score >= min) return word;
  return GRADE_WORDS[GRADE_WORDS.length - 1][1];
}
