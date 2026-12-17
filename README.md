# 🏁 Monoposto Racing

A complete browser-based Formula racing game — real vehicle physics, 20-car AI grids,
race weekends with qualifying & pit strategy, dynamic weather, synthesized audio,
a garage, a career mode and code-share multiplayer. No installs: open a URL and race.

```bash
npm install
npm start          # http://localhost:3000
```

## What's in the game

**Driving** — fixed-timestep (120 Hz) vehicle model with slip-curve tyres, combined-slip
friction ellipse, per-axle wheel dynamics (real wheelspin & lockup), traction control,
ABS, stability control, 8-speed gearbox with torque-curve shifts, weight transfer,
downforce, tyre temperature & degradation, damage and performance loss. The car behaves
differently at low and high speed; catches slides instead of gluing to the road.

**Racing** — practice / qualifying / race sessions, formation grid with F1 light
sequence, sector & lap timing, fastest lap, live timing tower with gaps, yellow flags,
safety car, blue flags, chequered flag, pit stops with compound choice, pit-speed
penalties and jump-start penalties, marshal recovery for wrecked cars, results with
championship points.

**AI** — 20-car fields. Drivers follow a computed racing line and a feasible speed
profile, overtake on straights, defend, follow at a safe gap, make believable seeded
mistakes scaled by skill, plan pit stops and react to flags. Three difficulties plus
per-driver personality variation. The same code runs the AI backfill in multiplayer
(deterministic from the room seed).

**Circuits** — every 2026-calendar circuit with OSM data, regenerated at true scale
into `public/tracks.json` (`npm run tracks`). Each gets themed scenery, kerbs, Armco,
tyre walls, gantry with start lights, grandstands, pit lane with garages and ad boards.

**Multiplayer** — room codes, host-controlled laps/track/weather/AI backfill,
20 Hz state relay, server-authoritative standings & finishes, slot reconnection
after a drop, interpolated remote cars.

**Presentation** — six camera modes (chase / cockpit / T-cam / rear / trackside /
cinematic), trauma-based shake, speed FOV; fully synthesized WebAudio (V6-hybrid
engine note that tracks RPM & throttle, positional AI engines, tyres, wind, rain,
crowd, collisions, countdown beeps); clear → storm weather with wet grip, rain
particles, spray and wet-track sheen; day/dusk/night lighting; four graphics presets.

## Controls

| Key | Action |
| --- | --- |
| `W` / `↑` | throttle |
| `S` / `↓` | brake |
| `A D` / `← →` | steer |
| `Space` | handbrake |
| `C` | cycle camera |
| `P` | request pit stop |
| `1 2 3 4` | tyre compound (soft / medium / hard / wet) before pitting |
| `R` | reset to track |
| `Esc` | pause |
| `M` | mute |

Gamepads and touch buttons are supported automatically.

## Architecture

```
server.js                  Express static + ws rooms (authoritative race state)
public/
  index.html style.css     UI shell + motorsport design system
  tracks.json              baked circuit geometry (OSM, ODbL)
  assets/
    f1-car.glb             Blender-modeled car          trackside.glb  props
    cars/                  ← drop your own GLB cars here (see below)
  src/
    main.js                game orchestration, loop, modes, career, MP flow
    core/                  engine (renderer/quality), input, settings, rng
    physics/               carPhysics (vehicle model), collisions
    vehicles/              carModel (GLB inspect/normalize), carEntity
    tracks/                trackData (pure JS track model), worldBuilder, trackside
    ai/                    aiDriver (racing brain), roster (teams/drivers)
    race/                  session (state machine, timing, flags, pits)
    camera/ audio/ weather/
    ui/                    screens.js (menus), hud.js (race HUD)
    multiplayer/           net.js (ws client)
scripts/
  test-physics.mjs         headless vehicle-model validation (node)
  test-track-ai.mjs        headless track+AI+pit integration race (node)
  smoke.js                 server protocol smoke test (node, needs server up)
  fetch-tracks.js          OSM → tracks.json
npm test                   runs all three suites
```

The physics, track and AI layers are pure JavaScript with no Three.js dependency,
which is why they can be race-tested headlessly in Node (`npm test`).

## Importing your own cars (Tripo AI & friends)

1. Put the GLB/GLTF file in `public/assets/cars/`.
2. List it in `public/assets/cars/manifest.json`:

```json
[
  { "id": "my-car", "name": "My Tripo Car", "file": "cars/my-car.glb" }
]
```

3. That's it — the garage lists it and races use it.

The loader **inspects the scene graph before trusting it**:

- Wheel nodes are found by name (`wheel`, `tire`, `rim`, …). Front/rear and spin are
  derived from their positions; missing wheels get procedural ones placed from the
  bounding box.
- Scale is normalized so every car is ~5.3 m long; the origin is recentred and the
  chassis sits on the ground.
- A material named `Body` (or `paint`/`livery`) is tinted with your team colour;
  `Accent`/`stripe` materials get the secondary colour.
- Model should face **+Z**. Anything else still drives — you just get fallback wheels.

Models without separated components (a single merged mesh) work fine: you get the
procedural-wheel fallback and full physics.

## Track data

`scripts/fetch-tracks.js` pulls `highway=raceway` ways from the Overpass API, prunes
pit lanes/spurs, stitches the loop and resamples at 5 m. Track geometry
© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
Circuits OSM doesn't have yet fall back to hand-drawn approximations.

## Notes & limits

- Three.js loads from a CDN (importmap in `index.html`); the first load needs internet.
- Multiplayer AI backfill is simulated locally per client from the server seed —
  tiny drift between clients is possible over long races (positions are cosmetic;
  standings stay server-authoritative).
- All team/driver names are fictional; no affiliation with any motorsport series.