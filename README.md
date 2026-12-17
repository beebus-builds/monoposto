# 🏁 Monoposto Racing

A browser-based 3D open-wheel multiplayer racing game — race your friends with nothing but a link.

## How to play

1. Open the game URL in a browser (desktop or mobile).
2. Enter your name and click **Create race** — you get a 4-letter room code.
3. Friends enter the code and click **Join** (up to 12 players).
4. Host clicks **Start race** → 3-2-1-GO → race 3 laps!

**Controls:** `W A S D` or arrow keys to drive, `Space` to brake. Touch buttons appear automatically on mobile.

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