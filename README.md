# 🏁 Monoposto Racing

A browser-based 3D open-wheel multiplayer racing game — race your friends with nothing but a link.

## How to play

1. Open the game URL in a browser (desktop or mobile).
2. Enter your name and click **Create race** — you get a 4-letter room code.
3. Friends enter the code and click **Join** (up to 12 players).
4. Host picks a Grand Prix from the **2026 F1 calendar**.
5. Host clicks **Start race** → 3-2-1-GO → race 3 laps!

**Controls:** `W A S D` or arrow keys to drive, `Space` to brake. Touch buttons appear automatically on mobile.

## Circuits

Every circuit on the 2026 F1 calendar, with **real track geometry from OpenStreetMap**
(true-to-size length and layout), regenerated at true scale:

`scripts/fetch-tracks.js` pulls `highway=raceway` ways from the Overpass API, prunes pit
lanes/spurs, stitches the loop, resamples at 5 m and bakes everything into
`public/tracks.json`. Madring (brand new) uses a hand-drawn approximation until OSM catches up.

Track geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.

Each circuit gets a themed environment: forests (Monza, Spa, Suzuka…), city skylines for street
circuits (Monaco, Baku, Vegas, Marina Bay — with night modes), desert/rock (COTA, Lusail) and
dunes (Zandvoort, Yas Marina).

## Cars

A low-poly F1 car modeled in Blender (`scripts/blender/build-f1-car.py`, ~1.1k triangles,
5 materials), exported to `public/assets/f1-car.glb`. The white `Body` material is tinted per
player color at runtime and the wheels spin with speed. If the GLB ever fails to load, the game
falls back to procedural box cars. Rebuild after editing the script:

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' -b --python scripts\blender\build-f1-car.py
```

## Trackside

`scripts/blender/build-trackside.py` builds the start/finish gantry, Armco guardrail
segments and tire-wall segments into `public/assets/trackside.glb`. The game instanced them
along corners and the start/finish straight, with procedural red/white kerbs on corner
apexes and tire walls on the tightest corners. Rebuild after edits:

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' -b --python scripts\blender\build-trackside.py
```

## Tech

- **Client:** Three.js (WebGL), custom arcade physics, chase camera, touch controls
- **Server:** Node.js + Express (static) + `ws` (WebSocket) — rooms, countdown, live standings, finish detection
- **Netcode:** clients simulate their own car and broadcast state at 20 Hz; server relays and aggregates standings; remote cars are interpolated client-side

## Run locally

```bash
npm install
npm start
# open http://localhost:3000
```

## Deploy (Render)

- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check: `/healthz`

> Note: on Render's free plan the service sleeps after inactivity; the first request after idle takes ~50s to wake up.