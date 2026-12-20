# AURORA POST — 7 isles · 28 routes · 6 aircraft · 4 modes

An original, offline flight game for the desktop browser. You fly the polar
mail service over an aurora-lit arctic archipelago: seven snow-capped isles
in a dark sea, lighthouses sweeping their beams, villages glowing beside
snow-packed strips, and the aurora ribbons overhead. Deliver the post —
thread glowing rings, buzz the lighthouses, and put her down gently.

No build step, no network, no external assets. Everything is hand-written
JavaScript: a Canvas-2D renderer with real 3D projection (procedural
island heightfields, aurora curtains, stars, moon, sea glitter, ice floes,
pine forests, village lights), a flight model with stall/fuel/damage and
graded landings, and fully synthesized WebAudio sound.

## Play

Serve the `game/` folder with any static HTTP server and open `index.html`:

```sh
cd game && python3 -m http.server 8080
# then open http://localhost:8080
```

## Modes (4)

- **Campaign Routes** — 28 postal routes across the 7 isles (every pair of
  isles plus 7 named specials): ring deliveries, lighthouse passes, landing
  deliveries and timed mail, with par times, rewards and saved grades.
- **Free Flight** — no clock, no cargo. Wander, thread rings, land anywhere
  (strips refuel and repair you), come home when ready.
- **Ring Rush** — 12 rings over the sea against a 90-second clock; each ring
  buys 6 seconds, combos multiply points.
- **Landing Challenge** — 5 graded approaches in rising crosswind and
  deepening dusk, judged on sink, speed, alignment and centreline.

## Aircraft (6)

Puffin Post (all-rounder), Skua Dart (fast courier), Eider Hauler (heavy
freight), Tern Feather (agile scout), Orca Night (night runner) and Foxfire
Cub (bush stripper) — different cruise/stall speeds, climb, turn authority,
endurance and toughness, chosen in the hangar.

## Controls

| Keys | Action |
|---|---|
| ↑/W · ↓/S | Pitch down / up (invert Y in settings) |
| ←→ / A D | Bank — bank turns the aircraft |
| Q / E | Rudder yaw |
| Shift / Ctrl (or +/−, mouse wheel) | Throttle |
| Mouse | Hold and move to steer; click menus |
| C | Camera: chase ⇄ cockpit (lit instrument panel) |
| G | Landing gear |
| B | Wheel brakes |
| Space | Centre the stick |
| F | Autopilot (attract mode) |
| P / Esc | Pause |
| M | Mute |
| R | Restart the flight |

The HUD shows speed and altitude tapes, a heading ribbon, artificial
horizon, objective arrow and distance, fuel/hull/throttle, wind, and a
minimap of the archipelago. Progress, best scores and settings persist in
`localStorage`.

Photo poses for screenshots are built in as a photo mode:
`index.html?shot=cover`, `?shot=cockpit`, `?shot=hangar`, `?shot=aurora`.

## Source layout

- `game/index.html`, `game/css/style.css` — page shell
- `game/js/data.js` — 7 isles, 28 routes, 6 aircraft, 4 modes
- `game/js/terrain.js` — procedural island heightfields, runways, villages
- `game/js/render3d.js` — 3D projection renderer: sky, aurora, sea, world, aircraft
- `game/js/flight.js` — flight model, stall, damage, graded landings
- `game/js/hud.js` — tapes, heading ribbon, minimap, cockpit gauges
- `game/js/screens.js` — title, hangar, route board, briefing, debrief
- `game/js/audio.js` — synthesized engine/wind/aurora-pad sound
- `game/js/input.js`, `game/js/save.js`, `game/js/util.js` — input, persistence, math
- `game/js/main.js` — game director: states, modes, objectives, scoring
- `main.ts` — dossier builder for the bounty (Node 22)
- `vendor/makefun-game.ts` — vendored make.fun library, copied unchanged

## License

MIT — see `LICENSE`.
