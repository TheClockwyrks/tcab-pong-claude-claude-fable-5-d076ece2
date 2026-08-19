// All values are in logical pixels on the fixed 1280 x 720 play area.

export const FIELD_W = 1280;
export const FIELD_H = 720;
export const FIELD_CX = FIELD_W / 2;
export const FIELD_CY = FIELD_H / 2;

export const TICK_RATE = 120;
export const DT = 1 / TICK_RATE;

export const PADDLE_W = 16;
export const PADDLE_H = 110;
export const PADDLE_HALF_H = PADDLE_H / 2;
export const PADDLE_LEFT_X0 = 48;
export const PADDLE_LEFT_X1 = 64;
export const PADDLE_RIGHT_X0 = 1216;
export const PADDLE_RIGHT_X1 = 1232;
export const PADDLE_MIN_CY = 55;
export const PADDLE_MAX_CY = 665;
export const PADDLE_SPEED = 720;

export const AI_MAX_SPEED = 560;
export const AI_DELAY = 0.12;
export const AI_DEADZONE = 10;

export const BALL_R = 11;
export const SERVE_SPEED = 520;
export const HIT_SPEED_MULT = 1.04;
export const SPEED_CAP = 980;
export const MAX_BOUNCE_ANGLE = (55 * Math.PI) / 180;
export const SPIN_PER_PADDLE_VY = 0.85;
export const SPIN_MAX = 900;
export const SPIN_HALF_LIFE = 0.8;
export const SERVE_MAX_ANGLE = (30 * Math.PI) / 180;
export const SERVE_MIN_ANGLE = (7 * Math.PI) / 180;

export const COUNTDOWN_SECONDS = 1.0;
export const WIN_SCORE = 11;
export const WIN_LEAD = 2;

export const OBSTACLE_HW = 10;
export const OBSTACLE_HH = 70;
export const OBSTACLE_A = { cx: 490, cy: 220 };
export const OBSTACLE_B = { cx: 790, cy: 500 };
export const OBSTACLE_AMPLITUDE = 80;
export const OBSTACLE_PERIOD = 3.6;
export const OBSTACLE_ROT_DEG_PER_S = 60;

/** Seconds of recent travel the ball's motion trail represents. */
export const TRAIL_SECONDS = 0.12;
export const TRAIL_SAMPLES = Math.round(TRAIL_SECONDS * TICK_RATE);

export const COLORS = {
  background: "#0b0e14",
  p1: "#3ae7c4",
  p2: "#ff5c8a",
  ball: "#f2f5f7",
  obstacle: "#ffb454",
  net: "#243044",
  text: "#e6edf3",
  textDim: "#8a94a6",
} as const;

export const FONT_STACK =
  'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", "DejaVu Sans Mono", monospace';
