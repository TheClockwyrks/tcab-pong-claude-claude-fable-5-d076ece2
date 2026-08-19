# Carom — Neon Paddle Duel

Carom is a neon, top-down paddle duel that runs entirely in the browser. Two
paddles face each other across a dark field while a single ball ricochets
between them, off the top and bottom walls, and off two swaying, spinning
obstacles in the middle of the field. Score by getting the ball past your
opponent's paddle; first to 11 wins, and you must lead by 2.

The defining mechanic is **spin**: the motion of your paddle at the moment it
strikes the ball curves the ball's flight afterward. Swipe through the ball to
bend it around the obstacles or wrong-foot your opponent. Each paddle hit also
speeds the ball up, and the obstacles turn the open field into a bank-shot
puzzle.

Everything is drawn in code with Canvas 2D and all sound is synthesized with the
Web Audio API — there are no art or audio files, no backend, no network calls,
and no credentials.

## Requirements

- Node.js 18+ and npm.

## Install

```sh
npm ci
```

(`npm install` also works; `npm ci` installs exactly what `package-lock.json`
pins.)

## Run in development

```sh
npm run dev
```

Vite prints a local URL (normally `http://localhost:5173`). Open it in a
browser; edits to `src/` hot-reload.

## Production build

```sh
npm run build
```

This type-checks the project and writes the complete static site to `dist/`,
with `index.html` at its root. Serve `dist/` as-is from the root of any static
file server — for example `npm run preview`, or `npx serve dist`. Asset paths are
relative, so the folder also works from a sub-path.

## Controls

| Context | Keys |
| --- | --- |
| Menus, pause, match over | `↑`/`↓` or `W`/`S` move the selection, `Enter` / `Space` confirms, `Esc` goes back |
| Solo — player one (left, teal) | `W`/`S` or `↑`/`↓` |
| Versus — player one (left, teal) | `W`/`S` |
| Versus — player two (right, pink) | `↑`/`↓` |
| During a match | `Esc` or `P` pauses |
| Anywhere | `M` toggles mute, `` ` `` (backtick) toggles the debug overlay |

Paddles move at a constant speed while a key is held. A paddle moving as it
strikes the ball puts spin on it; hitting near a paddle's edge sends the ball off
at a sharper angle.

### Ways to play

- **SOLO** — you on the left against the AI on the right. The AI tracks the ball
  with a short reaction delay and moves a little slower than you, so well-placed
  or curving shots beat it.
- **VERSUS** — two players on one keyboard.
- **HOW TO PLAY** — an in-game summary of the controls and mechanics.

## Debug and automation API

The game exposes `window.__carom` (version `1`) for driving and inspecting the
simulation from code, plus an on-screen debug overlay (backtick). The simulation
is deterministic and steppable: a fixed 120 Hz timestep, seedable randomness,
and a core that never reads the clock or the canvas.

```js
const c = window.__carom;
c.reset({ seed: 42 });        // title screen, seeded, manual stepping
c.startMatch("versus");       // opens on the pre-serve countdown
c.serve();                    // launch now
c.setPaddle("left", { cy: 360, vy: 720 });
c.setBall(0, { x: 100, y: 360, vx: -600, vy: 0, spin: 0 });
c.step(10);                   // exactly 10 ticks of 1/120 s
c.snapshot();                 // plain JSON state: screen, scores, paddles, ball, obstacles, simTime…
c.setAutoStep(true);          // hand the clock back to the animation loop
```

Also available: `setScore(p1, p2)`, `setAiControl(enabled)`,
`setObstacleClock(t)`, and injected keyboard input via `keyDown(code)`,
`keyUp(code)`, and `press(code)` using standard `KeyboardEvent.code` values.
`step` requires a non-negative integer and throws otherwise. See
`specs/instrumentation.md` for the full contract.

## Proof artifacts

`proof/` holds screenshots and a short clip captured from the production build
with the project's Playwright (`npm run build && npm run proof` regenerates
them). `scripts/verify.mjs` and `scripts/stress.mjs` drive the built game
headlessly to check the API, physics, and AI balance.

## Project layout

```
index.html            entry point
src/main.ts           animation loop, keyboard wiring, API install
src/core/game.ts      the render-free simulation and state machine
src/core/constants.ts all tuning values from the specification
src/core/rng.ts       seedable PRNG
src/render/renderer.ts Canvas 2D renderer (screens, HUD, neon, trail, overlay)
src/audio.ts          Web Audio blips
src/api.ts            window.__carom
scripts/              Playwright-based proof capture and verification
specs/                the game specification
```
