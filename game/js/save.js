// save.js — localStorage persistence for AURORA POST: campaign progress,
// best scores, chosen aircraft and settings. Everything is best-effort:
// if storage is unavailable (private mode, file:// quirks) the game still
// plays with in-memory defaults.

const KEY = 'aurora-post-save-v1';

const DEFAULTS = {
  aircraftId: 'puffin',
  camera: 'chase',
  settings: {
    quality: 'high', // 'high' | 'medium' | 'low'
    invertY: false,
    sound: true,
    mouseSteer: true,
    hudScale: 1,
  },
  routes: {}, // routeId -> { best, grade, done }
  rushBest: 0,
  landingBest: 0,
  flights: 0,
  landings: 0,
  ringsTotal: 0,
};

let memory = null;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function loadSave() {
  if (memory) return memory;
  let data = clone(DEFAULTS);
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      data = {
        ...clone(DEFAULTS),
        ...parsed,
        settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) },
        routes: parsed.routes || {},
      };
    }
  } catch (err) {
    // Storage blocked: fall through with defaults.
  }
  memory = data;
  return memory;
}

export function storeSave() {
  if (!memory) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory));
  } catch (err) {
    // In-memory only this session.
  }
}

export function recordRoute(routeId, score, grade) {
  const save = loadSave();
  const prev = save.routes[routeId];
  if (!prev || score > prev.best) {
    save.routes[routeId] = { best: Math.round(score), grade, done: true };
  } else {
    prev.done = true;
  }
  storeSave();
  return save.routes[routeId];
}

export function routeRecord(routeId) {
  return loadSave().routes[routeId] || null;
}

export function completedRoutes() {
  return Object.values(loadSave().routes).filter((r) => r.done).length;
}

export function totalScore() {
  return Object.values(loadSave().routes).reduce((sum, r) => sum + (r.best || 0), 0);
}

export function recordRush(score) {
  const save = loadSave();
  if (score > save.rushBest) save.rushBest = Math.round(score);
  storeSave();
  return save.rushBest;
}

export function recordLanding(score) {
  const save = loadSave();
  if (score > save.landingBest) save.landingBest = Math.round(score);
  storeSave();
  return save.landingBest;
}

export function bumpCounter(name, by = 1) {
  const save = loadSave();
  save[name] = (save[name] || 0) + by;
  storeSave();
}

export function setSetting(name, value) {
  const save = loadSave();
  save.settings[name] = value;
  storeSave();
}

export function settings() {
  return loadSave().settings;
}

export function resetProgress() {
  const keep = loadSave().settings;
  memory = clone(DEFAULTS);
  memory.settings = keep;
  storeSave();
}
