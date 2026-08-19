import {
  AI_DEADZONE,
  AI_DELAY,
  AI_MAX_SPEED,
  BALL_R,
  COUNTDOWN_SECONDS,
  DT,
  FIELD_CX,
  FIELD_CY,
  FIELD_H,
  FIELD_W,
  HIT_SPEED_MULT,
  MAX_BOUNCE_ANGLE,
  OBSTACLE_A,
  OBSTACLE_AMPLITUDE,
  OBSTACLE_B,
  OBSTACLE_HH,
  OBSTACLE_HW,
  OBSTACLE_PERIOD,
  OBSTACLE_ROT_DEG_PER_S,
  PADDLE_HALF_H,
  PADDLE_LEFT_X0,
  PADDLE_LEFT_X1,
  PADDLE_MAX_CY,
  PADDLE_MIN_CY,
  PADDLE_RIGHT_X0,
  PADDLE_RIGHT_X1,
  PADDLE_SPEED,
  SERVE_MAX_ANGLE,
  SERVE_MIN_ANGLE,
  SERVE_SPEED,
  SPEED_CAP,
  SPIN_HALF_LIFE,
  SPIN_MAX,
  SPIN_PER_PADDLE_VY,
  TICK_RATE,
  TRAIL_SAMPLES,
  WIN_LEAD,
  WIN_SCORE,
} from "./constants";
import { Rng } from "./rng";

export type Screen = "title" | "howto" | "countdown" | "playing" | "paused" | "matchover";
export type Mode = "solo" | "versus";
export type Side = "left" | "right";
export type GameEvent = "paddle" | "wall" | "obstacle" | "score" | "serve" | "menu" | "confirm" | "win";

export interface Paddle {
  cy: number;
  /** Actual vertical velocity this step (px/s), after clamping. */
  vy: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  held: boolean;
}

export interface ObstaclePose {
  cx: number;
  cy: number;
  theta: number;
}

export interface TrailPoint {
  x: number;
  y: number;
}

export const TITLE_ITEMS = ["SOLO", "VERSUS", "HOW TO PLAY"] as const;
export const PAUSE_ITEMS = ["RESUME", "RESTART", "QUIT TO MENU"] as const;
export const OVER_ITEMS = ["PLAY AGAIN", "MENU"] as const;

const TAU = Math.PI * 2;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Pose of both obstacles at obstacle clock `t` (seconds). */
export function obstaclePoses(t: number): [ObstaclePose, ObstaclePose] {
  const sway = OBSTACLE_AMPLITUDE * Math.sin((TAU * t) / OBSTACLE_PERIOD);
  const theta = (((OBSTACLE_ROT_DEG_PER_S * t) % 360) * Math.PI) / 180;
  return [
    { cx: OBSTACLE_A.cx, cy: OBSTACLE_A.cy + sway, theta },
    { cx: OBSTACLE_B.cx, cy: OBSTACLE_B.cy - sway, theta },
  ];
}

/**
 * The whole game: a render-free, deterministic state machine plus the physics
 * simulation. It advances only through `step()` (one fixed 1/120 s tick) and
 * `keyDown`/`keyUp`, and never reads the clock, the canvas, or the DOM.
 */
export class Game {
  readonly rng: Rng;

  screen: Screen = "title";
  /** Screen to return to when un-pausing. */
  private resumeScreen: "countdown" | "playing" = "countdown";
  mode: Mode = "solo";
  menuIndex = 0;
  pauseIndex = 0;
  overIndex = 0;
  howtoFrom: "title" = "title";

  score = { p1: 0, p2: 0 };
  winner: Side | null = null;
  muted = false;
  debugOverlay = false;

  left: Paddle = { cy: FIELD_CY, vy: 0 };
  right: Paddle = { cy: FIELD_CY, vy: 0 };
  ball: Ball = { x: FIELD_CX, y: FIELD_CY, vx: 0, vy: 0, spin: 0, held: true };
  /** Recent ball centers, oldest first, newest last. Render-only data kept in the sim for determinism. */
  trail: TrailPoint[] = [];

  countdown = 0;
  /** +1 serves toward the right (player two), -1 toward the left (player one). */
  serveDir: 1 | -1 = -1;
  obstacleClock = 0;
  simTime = 0;
  /** Whole ticks stepped since the match began (for the AI delay line). */
  tick = 0;

  /** Pressed keys (KeyboardEvent.code). */
  readonly keys = new Set<string>();

  // ---- Driver (debug API) control ----
  driven = false;
  driverVy = { left: 0, right: 0 };
  aiControl = false;

  // ---- AI memory ----
  private aiHistory: number[] = [];
  private aiTarget = FIELD_CY;

  /** Events raised since last drained; the audio layer consumes them. */
  events: GameEvent[] = [];

  constructor(seed = 1) {
    this.rng = new Rng(seed);
  }

  // ------------------------------------------------------------------
  // Lifecycle
  // ------------------------------------------------------------------

  /** Return to the initial title state. Reseeds the RNG when `seed` is given. */
  reset(seed?: number): void {
    if (seed !== undefined) this.rng.reseed(seed);
    this.screen = "title";
    this.resumeScreen = "countdown";
    this.mode = "solo";
    this.menuIndex = 0;
    this.pauseIndex = 0;
    this.overIndex = 0;
    this.score = { p1: 0, p2: 0 };
    this.winner = null;
    this.left = { cy: FIELD_CY, vy: 0 };
    this.right = { cy: FIELD_CY, vy: 0 };
    this.ball = { x: FIELD_CX, y: FIELD_CY, vx: 0, vy: 0, spin: 0, held: true };
    this.trail = [];
    this.countdown = 0;
    this.serveDir = -1;
    this.obstacleClock = 0;
    this.simTime = 0;
    this.tick = 0;
    this.keys.clear();
    this.driven = false;
    this.driverVy = { left: 0, right: 0 };
    this.aiControl = false;
    this.aiHistory = [];
    this.aiTarget = FIELD_CY;
    this.events.length = 0;
  }

  /** Start a fresh match in `mode`, opening on the pre-serve countdown. */
  startMatch(mode: Mode): void {
    this.mode = mode;
    this.score = { p1: 0, p2: 0 };
    this.winner = null;
    this.left = { cy: FIELD_CY, vy: 0 };
    this.right = { cy: FIELD_CY, vy: 0 };
    this.obstacleClock = 0;
    this.simTime = 0;
    this.tick = 0;
    this.serveDir = -1; // first serve always travels toward player one
    this.aiHistory = [];
    this.aiTarget = FIELD_CY;
    this.pauseIndex = 0;
    this.overIndex = 0;
    this.beginCountdown();
  }

  private beginCountdown(): void {
    this.ball = { x: FIELD_CX, y: FIELD_CY, vx: 0, vy: 0, spin: 0, held: true };
    this.trail = [];
    this.countdown = COUNTDOWN_SECONDS;
    this.screen = "countdown";
    this.resumeScreen = "countdown";
  }

  /** Launch the held ball now (or re-serve a live rally from the center). */
  serve(): void {
    if (!this.isLive()) return;
    const angle = this.rng.range(SERVE_MIN_ANGLE, SERVE_MAX_ANGLE) * this.rng.sign();
    this.ball.x = FIELD_CX;
    this.ball.y = FIELD_CY;
    this.ball.vx = this.serveDir * SERVE_SPEED * Math.cos(angle);
    this.ball.vy = SERVE_SPEED * Math.sin(angle);
    this.ball.spin = 0;
    this.ball.held = false;
    this.trail = [];
    this.countdown = 0;
    this.screen = "playing";
    this.resumeScreen = "playing";
    this.events.push("serve");
  }

  isLive(): boolean {
    return this.screen === "countdown" || this.screen === "playing";
  }

  private quitToMenu(): void {
    this.screen = "title";
    this.menuIndex = 0;
    this.winner = null;
  }

  private pause(): void {
    if (!this.isLive()) return;
    this.resumeScreen = this.screen as "countdown" | "playing";
    this.screen = "paused";
    this.pauseIndex = 0;
  }

  private resume(): void {
    if (this.screen !== "paused") return;
    this.screen = this.resumeScreen;
  }

  // ------------------------------------------------------------------
  // Input
  // ------------------------------------------------------------------

  keyDown(code: string): void {
    const wasHeld = this.keys.has(code);
    this.keys.add(code);
    if (wasHeld) return; // auto-repeat: no new one-shot action

    if (code === "KeyM") {
      this.muted = !this.muted;
      return;
    }
    if (code === "Backquote") {
      this.debugOverlay = !this.debugOverlay;
      return;
    }

    const up = code === "ArrowUp" || code === "KeyW";
    const down = code === "ArrowDown" || code === "KeyS";
    const confirm = code === "Enter" || code === "Space" || code === "NumpadEnter";
    const back = code === "Escape";

    switch (this.screen) {
      case "title":
        if (up) this.moveMenu("menuIndex", -1, TITLE_ITEMS.length);
        else if (down) this.moveMenu("menuIndex", 1, TITLE_ITEMS.length);
        else if (confirm) this.confirmTitle();
        break;
      case "howto":
        if (back || confirm) {
          this.screen = "title";
          this.events.push("menu");
        }
        break;
      case "countdown":
      case "playing":
        if (back || code === "KeyP") this.pause();
        break;
      case "paused":
        if (up) this.moveMenu("pauseIndex", -1, PAUSE_ITEMS.length);
        else if (down) this.moveMenu("pauseIndex", 1, PAUSE_ITEMS.length);
        else if (confirm) this.confirmPause();
        else if (back || code === "KeyP") this.resume();
        break;
      case "matchover":
        if (up) this.moveMenu("overIndex", -1, OVER_ITEMS.length);
        else if (down) this.moveMenu("overIndex", 1, OVER_ITEMS.length);
        else if (confirm) this.confirmOver();
        else if (back) this.quitToMenu();
        break;
    }
  }

  keyUp(code: string): void {
    this.keys.delete(code);
  }

  private moveMenu(field: "menuIndex" | "pauseIndex" | "overIndex", delta: number, n: number): void {
    this[field] = (this[field] + delta + n) % n;
    this.events.push("menu");
  }

  private confirmTitle(): void {
    this.events.push("confirm");
    switch (this.menuIndex) {
      case 0:
        this.startMatch("solo");
        break;
      case 1:
        this.startMatch("versus");
        break;
      case 2:
        this.screen = "howto";
        break;
    }
  }

  private confirmPause(): void {
    this.events.push("confirm");
    switch (this.pauseIndex) {
      case 0:
        this.resume();
        break;
      case 1:
        this.startMatch(this.mode);
        break;
      case 2:
        this.quitToMenu();
        break;
    }
  }

  private confirmOver(): void {
    this.events.push("confirm");
    if (this.overIndex === 0) this.startMatch(this.mode);
    else this.quitToMenu();
  }

  // ------------------------------------------------------------------
  // Simulation
  // ------------------------------------------------------------------

  /** Advance the live field by exactly one fixed tick. Does nothing on menu screens. */
  step(): void {
    if (!this.isLive()) return;
    const dt = DT;

    if (!this.driven) this.obstacleClock += dt;

    this.updatePaddles(dt);

    if (this.ball.held) {
      this.countdown -= dt;
      if (this.countdown <= 1e-9) this.serve();
    } else {
      this.updateBall(dt);
    }

    this.recordTrail();
    this.simTime += dt;
    this.tick += 1;
  }

  // ---- Paddles ----

  private leftKeyInput(): number {
    let dir = 0;
    if (this.keys.has("KeyW")) dir -= 1;
    if (this.keys.has("KeyS")) dir += 1;
    if (this.mode === "solo") {
      if (this.keys.has("ArrowUp")) dir -= 1;
      if (this.keys.has("ArrowDown")) dir += 1;
    }
    return clamp(dir, -1, 1) * PADDLE_SPEED;
  }

  private rightKeyInput(): number {
    if (this.mode !== "versus") return 0;
    let dir = 0;
    if (this.keys.has("ArrowUp")) dir -= 1;
    if (this.keys.has("ArrowDown")) dir += 1;
    return dir * PADDLE_SPEED;
  }

  private updatePaddles(dt: number): void {
    let leftVy: number;
    let rightVy: number;

    if (this.driven) {
      // Under driver control the paddles follow setPaddle velocities; injected
      // held keys may still move a paddle the driver has left stationary.
      leftVy = this.driverVy.left !== 0 ? this.driverVy.left : this.leftKeyInput();
      if (this.mode === "solo" && this.aiControl) rightVy = this.aiVelocity(dt);
      else rightVy = this.driverVy.right !== 0 ? this.driverVy.right : this.rightKeyInput();
    } else {
      leftVy = this.leftKeyInput();
      rightVy = this.mode === "solo" ? this.aiVelocity(dt) : this.rightKeyInput();
    }

    this.movePaddle(this.left, leftVy, dt);
    this.movePaddle(this.right, rightVy, dt);
  }

  private movePaddle(p: Paddle, vy: number, dt: number): void {
    const before = p.cy;
    p.cy = clamp(p.cy + vy * dt, PADDLE_MIN_CY, PADDLE_MAX_CY);
    p.vy = (p.cy - before) / dt;
  }

  /** The Solo opponent: tracks a delayed view of the ball, slower than a human, with a deadzone. */
  private aiVelocity(dt: number): number {
    const b = this.ball;
    this.aiHistory.push(b.y);
    const delayTicks = Math.round(AI_DELAY * TICK_RATE);
    if (this.aiHistory.length > delayTicks + 1) this.aiHistory.shift();
    const delayedY = this.aiHistory[0];

    const approaching = !b.held && b.vx > 0;
    let maxSpeed = AI_MAX_SPEED;
    if (approaching) {
      this.aiTarget = delayedY;
    } else {
      // Ease back toward the vertical center while the ball is away.
      this.aiTarget = FIELD_CY;
      maxSpeed = AI_MAX_SPEED * 0.5;
    }

    const diff = this.aiTarget - this.right.cy;
    if (Math.abs(diff) <= AI_DEADZONE) return 0;
    const wanted = approaching ? Math.abs(diff) / dt : Math.min(Math.abs(diff) * 4, Math.abs(diff) / dt);
    return Math.sign(diff) * Math.min(maxSpeed, wanted);
  }

  // ---- Ball ----

  private updateBall(dt: number): void {
    const b = this.ball;

    // 1. Spin: lateral acceleration perpendicular to travel, speed preserved.
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0 && b.spin !== 0) {
      const dx = b.vx / speed;
      const dy = b.vy / speed;
      // perpendicular (-dy, dx): positive spin curves a right-moving ball downward
      b.vx += -dy * b.spin * dt;
      b.vy += dx * b.spin * dt;
      const s2 = Math.hypot(b.vx, b.vy);
      if (s2 > 0) {
        b.vx *= speed / s2;
        b.vy *= speed / s2;
      }
    }
    b.spin *= Math.pow(0.5, dt / SPIN_HALF_LIFE);
    if (Math.abs(b.spin) < 1e-3) b.spin = 0;

    // 2. Integrate.
    const prevX = b.x;
    const prevY = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // 3. Collisions.
    this.collideWalls();
    this.collidePaddles(prevX, prevY);
    this.collideObstacles();
    this.collideWalls();

    // Goals.
    if (b.x + BALL_R < 0) this.scorePoint("right");
    else if (b.x - BALL_R > FIELD_W) this.scorePoint("left");
  }

  private collideWalls(): void {
    const b = this.ball;
    if (b.y - BALL_R < 0) {
      b.y = BALL_R;
      if (b.vy < 0) {
        b.vy = -b.vy;
        this.events.push("wall");
      }
    } else if (b.y + BALL_R > FIELD_H) {
      b.y = FIELD_H - BALL_R;
      if (b.vy > 0) {
        b.vy = -b.vy;
        this.events.push("wall");
      }
    }
  }

  private collidePaddles(prevX: number, prevY: number): void {
    const b = this.ball;
    if (b.vx < 0) {
      this.collidePaddle(this.left, PADDLE_LEFT_X0, PADDLE_LEFT_X1, +1, prevX, prevY);
    } else if (b.vx > 0) {
      this.collidePaddle(this.right, PADDLE_RIGHT_X0, PADDLE_RIGHT_X1, -1, prevX, prevY);
    }
  }

  /**
   * Circle-vs-AABB test against one paddle, plus a swept test on its striking
   * face so a fast ball can never tunnel through. `dir` is the direction the
   * ball leaves in (+1 toward the right goal, -1 toward the left goal).
   */
  private collidePaddle(p: Paddle, x0: number, x1: number, dir: 1 | -1, prevX: number, prevY: number): void {
    const b = this.ball;
    const top = p.cy - PADDLE_HALF_H;
    const bottom = p.cy + PADDLE_HALF_H;
    const faceX = dir > 0 ? x1 : x0;

    let hit = false;
    let contactY = b.y;

    // Swept: did the ball's leading edge cross the face plane this step?
    const prevLead = prevX - dir * BALL_R;
    const lead = b.x - dir * BALL_R;
    const crossed = dir > 0 ? prevLead >= faceX && lead < faceX : prevLead <= faceX && lead > faceX;
    if (crossed) {
      const span = prevLead - lead;
      const f = span !== 0 ? (prevLead - faceX) / span : 0;
      contactY = prevY + (b.y - prevY) * f;
      if (contactY >= top - BALL_R && contactY <= bottom + BALL_R) hit = true;
    }

    // Overlap: circle against the paddle rectangle.
    if (!hit) {
      const qx = clamp(b.x, x0, x1);
      const qy = clamp(b.y, top, bottom);
      const ddx = b.x - qx;
      const ddy = b.y - qy;
      if (ddx * ddx + ddy * ddy < BALL_R * BALL_R) {
        // Only a hit if the ball has not already gone past the face (behind the paddle).
        const behind = dir > 0 ? b.x < x0 : b.x > x1;
        if (!behind) {
          hit = true;
          contactY = b.y;
        }
      }
    }

    if (!hit) return;

    const offset = clamp((contactY - p.cy) / PADDLE_HALF_H, -1, 1);
    const theta = offset * MAX_BOUNCE_ANGLE;
    const speed = Math.min(Math.hypot(b.vx, b.vy) * HIT_SPEED_MULT, SPEED_CAP);
    b.vx = dir * speed * Math.cos(theta);
    b.vy = speed * Math.sin(theta);
    b.spin = clamp(b.spin + p.vy * SPIN_PER_PADDLE_VY, -SPIN_MAX, SPIN_MAX);
    b.x = faceX + dir * BALL_R;
    b.y = clamp(contactY, BALL_R, FIELD_H - BALL_R);
    this.events.push("paddle");
  }

  private collideObstacles(): void {
    const poses = obstaclePoses(this.obstacleClock);
    for (const o of poses) this.collideObstacle(o);
  }

  /** Circle vs oriented rectangle, per specs/playfield.md. */
  private collideObstacle(o: ObstaclePose): void {
    const b = this.ball;
    const cos = Math.cos(o.theta);
    const sin = Math.sin(o.theta);
    const dx = b.x - o.cx;
    const dy = b.y - o.cy;
    // Into the obstacle's local frame.
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    const qx = clamp(lx, -OBSTACLE_HW, OBSTACLE_HW);
    const qy = clamp(ly, -OBSTACLE_HH, OBSTACLE_HH);
    const ex = lx - qx;
    const ey = ly - qy;
    const dist2 = ex * ex + ey * ey;
    if (dist2 >= BALL_R * BALL_R) return;

    let nlx: number;
    let nly: number;
    let pushLocal: number; // how far to move along the local normal
    if (dist2 > 1e-12) {
      const d = Math.sqrt(dist2);
      nlx = ex / d;
      nly = ey / d;
      pushLocal = BALL_R - d;
    } else {
      // Center inside the rectangle: axis of least penetration.
      const penX = OBSTACLE_HW - Math.abs(lx);
      const penY = OBSTACLE_HH - Math.abs(ly);
      if (penX < penY) {
        nlx = lx >= 0 ? 1 : -1;
        nly = 0;
        pushLocal = penX + BALL_R;
      } else {
        nlx = 0;
        nly = ly >= 0 ? 1 : -1;
        pushLocal = penY + BALL_R;
      }
    }

    // Back to world.
    const nx = nlx * cos - nly * sin;
    const ny = nlx * sin + nly * cos;

    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= 2 * vn * nx;
      b.vy -= 2 * vn * ny;
      this.events.push("obstacle");
    }
    b.x += nx * pushLocal;
    b.y += ny * pushLocal;
  }

  private scorePoint(scorer: Side): void {
    if (scorer === "left") this.score.p1 += 1;
    else this.score.p2 += 1;
    this.events.push("score");

    // The serve goes toward the receiver: the player just scored on.
    this.serveDir = scorer === "left" ? 1 : -1;

    const { p1, p2 } = this.score;
    const lead = Math.abs(p1 - p2);
    if ((p1 >= WIN_SCORE || p2 >= WIN_SCORE) && lead >= WIN_LEAD) {
      this.winner = p1 > p2 ? "left" : "right";
      this.screen = "matchover";
      this.overIndex = 0;
      this.ball.held = true;
      this.ball.vx = 0;
      this.ball.vy = 0;
      this.events.push("win");
      return;
    }
    this.beginCountdown();
  }

  private recordTrail(): void {
    if (this.ball.held) {
      this.trail.length = 0;
      return;
    }
    this.trail.push({ x: this.ball.x, y: this.ball.y });
    if (this.trail.length > TRAIL_SAMPLES) this.trail.shift();
  }

  // ------------------------------------------------------------------
  // Queries
  // ------------------------------------------------------------------

  obstacles(): [ObstaclePose, ObstaclePose] {
    return obstaclePoses(this.obstacleClock);
  }

  ballSpeed(): number {
    return Math.hypot(this.ball.vx, this.ball.vy);
  }

  /** Drain and return queued events. */
  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }
}
