// AURORA POST — 7 isles · 28 routes · 6 aircraft · 4 modes.
// Entry program for the make.fun flight-game bounty (Node 22, standard
// library only). The game itself is the static site under game/ — plain
// HTML/CSS/ES modules, no build step, no network, no external assets.
// This program copies game/ and screenshots/ to the output directory
// (/output in the grader, or $MAKEFUN_OUTPUT_DIR locally) and writes
// dossier.json with the vendored make.fun library, exactly as the
// scorer will recompute it.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: serve game/ with any static server and open index.html.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this bounty: dossier text budget, at most
// 4 screenshots of 256 KiB each, and the game tree limits.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`AURORA POST: dossier.json written (${dossier.length} bytes) to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`AURORA POST: dossier refused — ${err.message}`);
    console.error('Check game/ and screenshots/ against the caps in main.ts, then re-run.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
