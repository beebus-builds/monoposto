# Monoposto Racing — Vehicle Controller, Scene Graph & Asset Guide

Target: **Three.js / Web (browser desktop)**, 60 FPS budget.
Engine stack: ES modules, no build step. Physics is pure JS (headless-testable in Node);
rendering is Three.js r187 via import map.

---

## 1. Project folder structure

```
monoposto-racing/
├── server.js                  # express static + WebSocket lobby/relay/rejoin (port 3000)
├── package.json               # npm start | npm test | npm run tracks
├── public/
│   ├── index.html             # screens (menu/lobby/garage/results) + HUD DOM
│   ├── style.css              # HUD + screens styling (DRS lamp lives here)
│   ├── tracks.json            # 2026 calendar, real OSM centerlines
│   ├── assets/
│   │   ├── f1-car.glb         # Blender-built car: wheel nodes, BrakeDisc, DRSFlap
│   │   ├── trackside.glb      # Gantry / Armco / TireWall / Grandstand /
│   │   │                      # PitBuilding / RoadsideStand / Billboard roots
│   │   └── cars/manifest.json # optional drop-in GLB cars (id/name/file)
│   └── src/
│       ├── main.js            # orchestration: modes, fixed-step loop, audio routing
│       ├── core/              # engine.js (renderer/quality), input.js, rng.js, settings.js
│       ├── physics/           # carPhysics.js (vehicle model), collisions.js
│       ├── vehicles/          # carModel.js (GLB inspect/normalise), carEntity.js (bind+animate)
│       ├── tracks/            # trackData.js (spline, speed profile, DRS zones),
│       │                      # trackside.js (prop templates), worldBuilder.js (instancing)
│       ├── ai/                # aiDriver.js (spline follower), roster.js (20-car grid)
│       ├── race/              # session.js (state machine, laps, flags, aero env)
│       ├── ui/                # hud.js, screens.js
│       ├── audio/ weather/ camera/ multiplayer/
├── scripts/
│   ├── test-physics.mjs       # 18 headless checks (accel, braking, DRS, draft, tyres…)
│   ├── test-track-ai.mjs      # 150 s 5-car AI race integration test
│   ├── smoke.js               # WebSocket lobby/rejoin/finish smoke test
│   ├── fetch-tracks.js        # OSM → tracks.json
│   └── blender/               # build-f1-car.py, build-trackside.py (+ .blend sources)
└── docs/                      # this file
```

---

## 2. Vehicle physics & input controller

### 2.1 `physics/carPhysics.js` — the controller contract

Fixed timestep `step(dt, input, env)`, 120 Hz, bicycle model with per-axle wheel
dynamics, slip-curve tyres (friction ellipse), 8-speed gearbox, weight transfer,
downforce-scaling aero, tyre temp/wear, damage.

```js
input = { throttle 0..1, brake 0..1, steer -1..1 (+right), handbrake bool, drs bool }
env   = { gripMul, tc, abs, stability, drsAllowed bool, draft 0..1 }
```

Aero devices (added this round):

| System | Behaviour | Constants (`DEFAULT_SPEC`) |
|---|---|---|
| DRS | flap opens on request above floor speed; closes on brake/lift/zone-exit/grass. Drag ×0.62, downforce ×0.78 while open | `drsDragMul 0.62`, `drsDownforceMul 0.78`, `drsMinSpeed 27 m/s`, `drsFlapAnimRate 10` |
| Slipstream | `draft` 0..1 from the race layer; drag lerps to `draftDragMul` at full tow | `draftRange 24 m`, `draftMinGap 5 m`, `draftDragMul 0.70`, `draftLateralMax 2.2 m` |

DRS zones are derived in `trackData.buildTrack()` (samples with
`speedProfile ≥ 50 m/s` and `|curvatureSmooth| < 0.0012`, runs ≥ 90 m) — no
per-track hand-authoring. `drsZoneAt(track, idx)` answers "in a zone?".

The race layer (`race/session.js::_updateAero`) computes, once per step and
shared by player/AI/physics: zone liveness (green only — no DRS under SC/yellow)
and the tow from the car directly ahead (nose-to-tail gap, lateral miss,
heading alignment).

Chassis "inspector values" (all in `DEFAULT_SPEC`, override per car via
`CarPhysics(spec)`):

| Group | Value | Default |
|---|---|---|
| Mass / inertia | kg / kg·m² | 795 / 1050 |
| Wheelbase / CG height | m | 3.6 / 0.32 |
| Wheel radius / inertia | m / kg·m² | 0.36 / 1.15 |
| Aero | Cl·A f+r, Cd·A | 1.25 + 1.75, 1.22 |
| Engine | idle→max rpm, shift band | 3600→13200, up 12700 / down 7600 |
| Gearbox | ratios × final | 4.9…1.42 × 3.4 |
| Tyres | μ peak, wear rate, optimal °C | 1.64, 0.0028/s, 94 |
| Compounds | grip / wear | S 1.035/1.55 · M 1.0/1.0 · H 0.965/0.62 · W 0.62/1.2 |
| Brakes | N·m per axle, bias | 4600, 0.62 front |
| Assists | TC slip m/s, ABS lock ratio | 4.5, 0.22 |

### 2.2 `core/input.js` — bindings

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Throttle / brake | W/S or ↑/↓ | RT / LT (buttons 7/6) | `data-key` buttons |
| Steer | A/D or ←/→ | axis 0 (>0.12 deadzone) | left/right |
| Handbrake | Space | — | brake |
| **DRS** | **Shift (either)** | **RB / R1 (button 5)** | `data-key="drs"` |
| Camera / reset / pit / pause / mute | C / R / P / Esc / M | — | — |
| Compound | 1 S · 2 M · 3 H · 4 W | — | — |

Steering is rate-limited and speed-scaled (`maxSteerAt(speed)`, 24°→9°) and the
AI shares the same function, so player and AI commands map to identical geometry.

### 2.3 Frame flow

```
input.update → main._playerInput (adds drs)
  → session.step(dt, playerInput)
      → _updateAero()            // drsAllowed + draft per car
      → aiUpdate() per AI car    // requests drs on straights, uses tow
      → car.step(dt, input, env) // physics consumes drs/draft
  → carEntity.applyRender(alpha) // wheel omegas, steer pivots, brake glow,
                                  // DRS flap ease, pitch/roll
  → hud.update()                 // DRS lamp, shift lights, tyres, tower
```

---

## 3. Scene hierarchy & node attachments (Three.js)

```
Scene
├── world (Group, rebuilt per track by worldBuilder.buildWorld)
│   ├── ground / road ribbon / edge lines / start stripe / grid boxes
│   ├── Gantry            clone of trackside.glb ▸ LightLamp0..4 (emissive, start lights)
│   ├── Grandstand ×4, PitBuilding, RoadsideStand ×2   (clones, rot.y = track tangent)
│   ├── Billboard ×≤10, Armco, TireWall, kerbs, crowd (InstancedMesh)
│   └── themed scenery (trees / urban / desert / dunes, instanced)
└── per-car CarEntity.group
    ├── imported chassis nodes  (Chassis, FrontWing, RearWing, Halo, …)
    ├── wheel nodes  Wheel_FL / Wheel_FR / Wheel_RL / Wheel_RR
    │     └── each wrapped in steer pivot (front) + spin node (rotation.x)
    │           └── child mesh named "BrakeDisc" → emissive glow
    ├── DRSFlap node  (named DRS/DRSFlap in imports, RearWing fallback)
    │     └── carEntity eases rotation.x 0 → 0.55 rad while DRS open
    └── name-tag Sprite (depthTest off, distance-faded below 14 m)
```

### Importing a Sketchfab / BlendSwap formula car (.glb/.fbx)

`vehicles/carModel.js::inspectModel` auto-rigs the model, so name nodes before export:

1. **Face +Z**, Y-up after export (glTF handles the flip).
2. **Wheels:** nodes matching `/wheel|tire|roue|rim/i` → auto steer+spin pivots.
   Prefer the convention names `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`.
3. **Brake discs:** child mesh named `BrakeDisc` inside each wheel → glows under braking.
4. **DRS flap:** mesh named `DRSFlap`/`DRS` (falls back to `RearWing`) → animated by physics state.
5. **Body paint:** any material named `Body` / `*paint*` / `*livery*` is tinted per team
   (fallback: largest light-coloured material).
6. Scale/position are normalised automatically: car length → 5.3 m, origin recentred,
   bbox min.y → 0. No manual pivot work needed.
7. Drop the file in `public/assets/cars/` and list it in `cars/manifest.json`:
   `[{"id":"mycar","name":"My Car","file":"assets/cars/mycar.glb"}]`.

### Trackside / prop kits (Kenney CC0, Grab3D CC0)

- **Scale & pivot:** both kits ship metre-scale with the pivot at the base — drop-in
  compatible with `worldBuilder` placements (y = 0).
- **Trackside template roots:** the game picks templates from `trackside.glb` by exact
  root name (`Gantry`, `Armco`, `TireWall`, `Grandstand`, `PitBuilding`,
  `RoadsideStand`, `Billboard`). To swap in a kit prop, rename its root in Blender to
  one of these and rebuild (`blender -b -P scripts/blender/build-trackside.py`), or
  instance it yourself with `trackside.cloneProp` + `addPropInstances`.
- **Grab3D Racing Pack mapping** (all CC0, no attribution required):
  | Kit | Use here |
  |---|---|
  | Cozy Race Track Kit (10 m grid tiles, kerbs, pit garage, grandstand) | reference shape language for kerb/curb and pit props; tiles inform track-side dressing density |
  | Cozy Gas Station & Roadside Kit | **implemented**: `RoadsideStand` (canopy + pumps + kiosk) and `Billboard` in `build-trackside.py`, placed by `worldBuilder` |
  | Cozy Car Parts & Garage Kit | garage-screen backdrop props (lift, pumps, engine stands) |
  | Cozy Terrain Kit | hill/mountain silhouettes beyond the fog line |
  | Cozy Cars / Retro Cars / Interior kits | show-room / career flavour assets |
- **Kenney Racing Kit (CC0):** modular straights/curbs/pit tiles are the fastest way to
  mock a new circuit before authoring real OSM geometry in `tracks.json`.

---

## 4. Researched sources (GitHub `topic:racing-game`, fetched 2026-12-17)

| Repo | License | What to take |
|---|---|---|
| [ahacker-1/apex-formula-2026](https://github.com/ahacker-1/apex-formula-2026) | Apache-2.0 | closest stack match (Three.js browser open-wheel): DRS/tow feel, browser telemetry UX |
| [stuntrally/stuntrally3](https://github.com/stuntrally/stuntrally3) | GPL-3.0 | track-editor workflow + VDrift-style car data; **reference only** (GPL) |
| [TinyPedal/TinyPedal](https://github.com/TinyPedal/TinyPedal) | GPL-3.0 | telemetry overlay layout (speed/gear/tyre widgets); reference only |
| [sanskarIN/latebrake](https://github.com/sanskarIN/latebrake) | BSD-3 | tyre-model & physics-sim write-ups; adapt with attribution |
| [Jibby-Games/Flappy-Race](https://github.com/Jibby-Games/Flappy-Race) | MIT | Godot multiplayer session/lobby patterns |
| [bhanu2006-24/neon-velocity](https://github.com/bhanu2006-24/neon-velocity) | MIT | Three.js browser perf tricks (instancing, fog budgets) |
| [retrospec13/skyrally-public](https://github.com/retrospec13/skyrally-public) | MIT code / CC-BY art | art-direction reference; CC-BY art needs attribution |
| [PipeKnight/drig-race-driver](https://github.com/PipeKnight/drig-race-driver) | GPL-3.0 | Race Director GRID reimplementation: race-flow logic; reference only |
| SpeedBreaker / FH1-ReImagined / gt5-recomp / OpenCMR2 | various | recomp projects — no reusable assets (BYO game files) |

License rule for this repo: **CC0** (Kenney, Grab3D) usable as-is; **Apache/MIT/BSD**
usable with the attribution notice kept; **GPL** code is read-for-reference only.

Other spec sources still valid: Sketchfab `formula1` tag + F1 tracks collection
(meshes), BlendSwap formula-1 section, Kenney Racing Kit, Grab3D Racing Pack,
F1-Track-Gen (procedural Blender tracks), Pixabay/Audio.com F1 SFX (engine stems),
Monoposto Championship Manager (24-driver/12-team standings structure — the career
mode here already tracks a 4-race season; expanding to 24/12 is a roster change in
`ai/roster.js`).

---

## 5. Run & test

```powershell
npm start                                  # server on http://localhost:3000
npm test                                   # physics + track/AI + server smoke
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' -b `
    --python scripts\blender\build-trackside.py   # rebuild trackside.glb
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' -b `
    --python scripts\blender\build-f1-car.py      # rebuild f1-car.glb
```

In-game: **Shift** (or RB) opens DRS in a live zone; the HUD lamp goes cyan when the
flap is open. Tow is automatic when you sit in the dirty-air-free window (5–24 m
behind, aligned) — the AI uses it too.