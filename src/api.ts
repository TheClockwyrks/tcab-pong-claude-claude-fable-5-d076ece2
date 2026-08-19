import { FIELD_H, FIELD_W, PADDLE_MAX_CY, PADDLE_MIN_CY } from "./core/constants";
import type { Game, Mode, Side } from "./core/game";

export interface Loop {
  /** Whether the animation loop advances the simulation from the wall clock. */
  autoStep: boolean;
}

export interface CaromSnapshot {
  version: 1;
  screen: Game["screen"];
  mode: Mode;
  score: { p1: number; p2: number };
  winner: Side | null;
  muted: boolean;
  paddles: { left: { cy: number; vy: number }; right: { cy: number; vy: number } };
  ball: { x: number; y: number; vx: number; vy: number; speed: number; spin: number; held: boolean };
  obstacles: { cx: number; cy: number; theta: number }[];
  simTime: number;
  countdown: number;
  obstacleClock: number;
  tick: number;
  debugOverlay: boolean;
  driven: boolean;
  aiControl: boolean;
}

export interface CaromApi {
  version: 1;
  reset(options?: { seed?: number }): void;
  step(ticks: number): void;
  setAutoStep(enabled: boolean): void;
  snapshot(): CaromSnapshot;
  startMatch(mode: Mode): void;
  serve(): void;
  setScore(p1: number, p2: number): void;
  setPaddle(side: Side, state: { cy?: number; vy?: number }): void;
  setBall(index: number, state: { x?: number; y?: number; vx?: number; vy?: number; spin?: number }): void;
  setAiControl(enabled: boolean): void;
  setObstacleClock(t: number): void;
  keyDown(code: string): void;
  keyUp(code: string): void;
  press(code: string): void;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function num(v: unknown, name: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`__carom: ${name} must be a finite number, got ${String(v)}`);
  return v;
}

/** Build the `window.__carom` debugging and automation surface. */
export function createApi(game: Game, loop: Loop): CaromApi {
  const takeControl = () => {
    game.driven = true;
  };

  const api: CaromApi = {
    version: 1,

    reset(options) {
      const seed = options && options.seed !== undefined ? num(options.seed, "options.seed") : undefined;
      game.reset(seed);
      loop.autoStep = false;
    },

    step(ticks) {
      if (typeof ticks !== "number" || !Number.isInteger(ticks) || ticks < 0) {
        throw new RangeError(`__carom.step: ticks must be a non-negative integer, got ${String(ticks)}`);
      }
      loop.autoStep = false;
      for (let i = 0; i < ticks; i++) game.step();
    },

    setAutoStep(enabled) {
      loop.autoStep = Boolean(enabled);
    },

    snapshot() {
      const b = game.ball;
      return {
        version: 1,
        screen: game.screen,
        mode: game.mode,
        score: { p1: game.score.p1, p2: game.score.p2 },
        winner: game.winner,
        muted: game.muted,
        paddles: {
          left: { cy: game.left.cy, vy: game.left.vy },
          right: { cy: game.right.cy, vy: game.right.vy },
        },
        ball: { x: b.x, y: b.y, vx: b.vx, vy: b.vy, speed: game.ballSpeed(), spin: b.spin, held: b.held },
        obstacles: game.obstacles().map((o) => ({ cx: o.cx, cy: o.cy, theta: o.theta })),
        simTime: game.simTime,
        countdown: Math.max(0, game.countdown),
        obstacleClock: game.obstacleClock,
        tick: game.tick,
        debugOverlay: game.debugOverlay,
        driven: game.driven,
        aiControl: game.aiControl,
      };
    },

    startMatch(mode) {
      if (mode !== "solo" && mode !== "versus") throw new RangeError(`__carom.startMatch: mode must be "solo" or "versus", got ${String(mode)}`);
      takeControl();
      game.startMatch(mode);
    },

    serve() {
      takeControl();
      game.serve();
    },

    setScore(p1, p2) {
      takeControl();
      game.score.p1 = Math.max(0, Math.floor(num(p1, "p1")));
      game.score.p2 = Math.max(0, Math.floor(num(p2, "p2")));
    },

    setPaddle(side, state) {
      if (side !== "left" && side !== "right") throw new RangeError(`__carom.setPaddle: side must be "left" or "right", got ${String(side)}`);
      takeControl();
      const p = side === "left" ? game.left : game.right;
      const s = state ?? {};
      if (s.cy !== undefined) p.cy = clamp(num(s.cy, "state.cy"), PADDLE_MIN_CY, PADDLE_MAX_CY);
      if (s.vy !== undefined) {
        const vy = num(s.vy, "state.vy");
        game.driverVy[side] = vy;
        p.vy = vy;
      }
    },

    setBall(index, state) {
      if (index !== 0) throw new RangeError(`__carom.setBall: index must be 0 (one ball in play), got ${String(index)}`);
      takeControl();
      const b = game.ball;
      const s = state ?? {};
      if (s.x !== undefined) b.x = num(s.x, "state.x");
      if (s.y !== undefined) b.y = num(s.y, "state.y");
      if (s.vx !== undefined) b.vx = num(s.vx, "state.vx");
      if (s.vy !== undefined) b.vy = num(s.vy, "state.vy");
      if (s.spin !== undefined) b.spin = num(s.spin, "state.spin");
      // Aiming a held ball releases it: the scenario wants it in flight.
      if ((s.vx !== undefined || s.vy !== undefined) && (b.vx !== 0 || b.vy !== 0) && b.held && game.isLive()) {
        b.held = false;
        game.countdown = 0;
        game.screen = "playing";
        game.trail = [];
      }
      // Keep a placed ball on the field.
      b.x = clamp(b.x, -FIELD_W, FIELD_W * 2);
      b.y = clamp(b.y, -FIELD_H, FIELD_H * 2);
    },

    setAiControl(enabled) {
      takeControl();
      game.aiControl = Boolean(enabled);
    },

    setObstacleClock(t) {
      takeControl();
      game.obstacleClock = num(t, "t");
    },

    keyDown(code) {
      game.keyDown(String(code));
    },

    keyUp(code) {
      game.keyUp(String(code));
    },

    press(code) {
      game.keyDown(String(code));
      game.keyUp(String(code));
    },
  };

  return api;
}

declare global {
  interface Window {
    __carom: CaromApi;
  }
}
