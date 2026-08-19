import {
  BALL_R,
  COLORS,
  FIELD_CX,
  FIELD_CY,
  FIELD_H,
  FIELD_W,
  FONT_STACK,
  OBSTACLE_HH,
  OBSTACLE_HW,
  PADDLE_H,
  PADDLE_LEFT_X0,
  PADDLE_RIGHT_X0,
  PADDLE_W,
} from "../core/constants";
import { Game, OVER_ITEMS, PAUSE_ITEMS, TITLE_ITEMS, obstaclePoses, type ObstaclePose, type TrailPoint } from "../core/game";

type Align = "left" | "center" | "right";

/**
 * Canvas 2D renderer. Reads the game state and draws it; never mutates it.
 * The 1280 x 720 logical field is scaled uniformly to fit the canvas and
 * centered, with the background color filling the letterbox.
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private scale = 1;
  private offX = 0;
  private offY = 0;
  private ambient = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.scale = Math.min(w / FIELD_W, h / FIELD_H);
    this.offX = (w - FIELD_W * this.scale) / 2;
    this.offY = (h - FIELD_H * this.scale) / 2;
  }

  /** Draw one frame. `wallSeconds` only drives decorative ambient motion on menu screens. */
  render(game: Game, wallSeconds: number): void {
    const ctx = this.ctx;
    this.ambient = wallSeconds;

    // Letterbox + background.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Into logical field space.
    const s = this.scale * this.dpr;
    ctx.setTransform(s, 0, 0, s, this.offX * this.dpr, this.offY * this.dpr);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, FIELD_W, FIELD_H);
    ctx.clip();

    this.drawFieldBase();

    switch (game.screen) {
      case "title":
        this.drawAttractField();
        this.drawTitle(game);
        break;
      case "howto":
        this.drawAttractField();
        this.drawHowTo();
        break;
      case "countdown":
      case "playing":
        this.drawMatch(game);
        if (game.screen === "countdown") this.drawCountdown(game);
        break;
      case "paused":
        this.drawMatch(game);
        this.drawPaused(game);
        break;
      case "matchover":
        this.drawMatch(game, 0.35);
        this.drawMatchOver(game);
        break;
    }

    if (game.muted) this.drawMuteBadge();
    if (game.debugOverlay) this.drawDebugOverlay(game);

    ctx.restore();
  }

  // ------------------------------------------------------------------
  // Field furniture
  // ------------------------------------------------------------------

  private drawFieldBase(): void {
    const ctx = this.ctx;
    // Subtle vignette so the field reads as a lit table.
    const g = ctx.createRadialGradient(FIELD_CX, FIELD_CY, 120, FIELD_CX, FIELD_CY, 820);
    g.addColorStop(0, "rgba(20, 27, 40, 0.55)");
    g.addColorStop(1, "rgba(11, 14, 20, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);

    // Center net.
    ctx.save();
    ctx.strokeStyle = COLORS.net;
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 16]);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(FIELD_CX, 10);
    ctx.lineTo(FIELD_CX, FIELD_H - 10);
    ctx.stroke();
    ctx.restore();
  }

  /** Dimmed, slowly drifting furniture behind the menus. */
  private drawAttractField(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.28;
    const t = this.ambient;
    // Obstacles drift and turn slowly, kept clear of the title and menu.
    const base = obstaclePoses(t * 0.5);
    this.drawObstacle({ cx: 360, cy: 560 + (base[0].cy - 220) * 0.5, theta: base[0].theta });
    this.drawObstacle({ cx: 920, cy: 160 + (base[1].cy - 500) * 0.5, theta: base[1].theta });
    this.drawPaddle(PADDLE_LEFT_X0, 300 + Math.sin(t * 0.7) * 60, COLORS.p1);
    this.drawPaddle(PADDLE_RIGHT_X0, 430 + Math.sin(t * 0.9 + 1.3) * 60, COLORS.p2);
    const bx = 640 + Math.cos(t * 0.6) * 330;
    const by = 470 + Math.sin(t * 1.1) * 70;
    this.drawBall(bx, by, []);
    ctx.restore();
  }

  private roundedRect(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx;
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
  }

  private neonFill(color: string, blur: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fill();
    ctx.restore();
    // Bright core.
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#ffffff";
    ctx.globalCompositeOperation = "overlay";
    ctx.fill();
    ctx.restore();
  }

  private drawPaddle(x0: number, cy: number, color: string): void {
    this.roundedRect(x0, cy - PADDLE_H / 2, PADDLE_W, PADDLE_H, 8);
    this.neonFill(color, 22);
  }

  private drawObstacle(o: ObstaclePose): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(o.cx, o.cy);
    ctx.rotate(o.theta);
    this.roundedRect(-OBSTACLE_HW, -OBSTACLE_HH, OBSTACLE_HW * 2, OBSTACLE_HH * 2, 9);
    this.neonFill(COLORS.obstacle, 22);
    ctx.restore();
  }

  private drawBall(x: number, y: number, trail: readonly TrailPoint[]): void {
    const ctx = this.ctx;
    this.drawTrail(x, y, trail);
    ctx.beginPath();
    ctx.arc(x, y, BALL_R, 0, Math.PI * 2);
    this.neonFill(COLORS.ball, 20);
  }

  /** A tapered comet: one polygon around the recent path, faded with a gradient toward its tail. */
  private drawTrail(bx: number, by: number, trail: readonly TrailPoint[]): void {
    if (trail.length < 2) return;
    const ctx = this.ctx;
    const pts: TrailPoint[] = [...trail, { x: bx, y: by }];
    // Drop consecutive duplicates so normals are well defined.
    const path: TrailPoint[] = [];
    for (const p of pts) {
      const last = path[path.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.01) path.push(p);
    }
    const n = path.length;
    if (n < 2) return;

    const leftSide: TrailPoint[] = [];
    const rightSide: TrailPoint[] = [];
    for (let i = 0; i < n; i++) {
      const prev = path[Math.max(0, i - 1)];
      const next = path[Math.min(n - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      const u = i / (n - 1); // 0 = oldest, 1 = at the ball
      const w = BALL_R * 0.92 * Math.pow(u, 1.4);
      leftSide.push({ x: path[i].x - ty * w, y: path[i].y + tx * w });
      rightSide.push({ x: path[i].x + ty * w, y: path[i].y - tx * w });
    }

    const head = path[n - 1];
    const tail = path[0];
    const grad = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
    grad.addColorStop(0, "rgba(242, 245, 247, 0.85)");
    grad.addColorStop(0.35, "rgba(242, 245, 247, 0.42)");
    grad.addColorStop(1, "rgba(242, 245, 247, 0)");

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(leftSide[0].x, leftSide[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(leftSide[i].x, leftSide[i].y);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(rightSide[i].x, rightSide[i].y);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.shadowColor = COLORS.ball;
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.restore();
  }

  // ------------------------------------------------------------------
  // Text helpers
  // ------------------------------------------------------------------

  private font(px: number, weight = 400): string {
    return `${weight} ${px}px ${FONT_STACK}`;
  }

  /** Draw text with manual letter spacing (works on every browser). */
  private spacedText(text: string, x: number, y: number, px: number, spacing: number, color: string, align: Align = "center", weight = 400, glow = 0): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = this.font(px, weight);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillStyle = color;
    if (glow > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
    }
    const widths = Array.from(text).map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, widths.length - 1);
    let cx = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx, y);
      if (glow > 0) ctx.fillText(chars[i], cx, y);
      cx += widths[i] + spacing;
    }
    ctx.restore();
  }

  private text(text: string, x: number, y: number, px: number, color: string, align: Align = "center", weight = 400, glow = 0): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = this.font(px, weight);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = align;
    ctx.fillStyle = color;
    if (glow > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
      ctx.fillText(text, x, y);
    }
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  private menuItem(label: string, x: number, y: number, selected: boolean, px = 30): void {
    if (selected) {
      this.spacedText(label, x, y, px, 8, COLORS.text, "center", 700, 14);
      const ctx = this.ctx;
      ctx.save();
      ctx.font = this.font(px, 700);
      const halfWidth = this.measureSpaced(label, px, 8, 700) / 2;
      ctx.fillStyle = COLORS.p1;
      ctx.shadowColor = COLORS.p1;
      ctx.shadowBlur = 10;
      const ay = y - px * 0.33;
      this.triangle(x - halfWidth - 26, ay, 1);
      this.triangle(x + halfWidth + 26, ay, -1);
      ctx.restore();
    } else {
      this.spacedText(label, x, y, px, 8, COLORS.textDim, "center", 400);
    }
  }

  private measureSpaced(text: string, px: number, spacing: number, weight: number): number {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = this.font(px, weight);
    const chars = Array.from(text);
    const w = chars.reduce((a, ch) => a + ctx.measureText(ch).width, 0) + spacing * Math.max(0, chars.length - 1);
    ctx.restore();
    return w;
  }

  private triangle(x: number, y: number, dir: 1 | -1): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x - 6 * dir, y - 7);
    ctx.lineTo(x + 6 * dir, y);
    ctx.lineTo(x - 6 * dir, y + 7);
    ctx.closePath();
    ctx.fill();
  }

  private panel(x: number, y: number, w: number, h: number): void {
    const ctx = this.ctx;
    ctx.save();
    this.roundedRect(x, y, w, h, 18);
    ctx.fillStyle = "rgba(16, 21, 31, 0.92)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
    ctx.shadowBlur = 30;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(138, 148, 166, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  private dim(alpha: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(11, 14, 20, ${alpha})`;
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  }

  // ------------------------------------------------------------------
  // Screens
  // ------------------------------------------------------------------

  private drawTitle(game: Game): void {
    this.dim(0.45);
    const pulse = 0.5 + 0.5 * Math.sin(this.ambient * 2.2);
    this.spacedText("CAROM", FIELD_CX, 262, 128, 22, COLORS.p1, "center", 700, 26 + pulse * 10);
    this.spacedText("NEON PADDLE DUEL", FIELD_CX, 348, 24, 12, COLORS.textDim, "center", 400);

    const startY = 436;
    TITLE_ITEMS.forEach((item, i) => {
      this.menuItem(item, FIELD_CX, startY + i * 52, i === game.menuIndex);
    });

    this.spacedText("▲ ▼ MOVE     ENTER SELECT     M MUTE", FIELD_CX, 690, 16, 6, COLORS.textDim, "center");
  }

  private drawHowTo(): void {
    this.dim(0.6);
    this.spacedText("HOW TO PLAY", FIELD_CX, 96, 40, 14, COLORS.p1, "center", 700, 18);

    const colL = 120;
    const colR = 680;
    const head = (t: string, x: number, yy: number) => this.spacedText(t, x, yy, 18, 6, COLORS.obstacle, "left", 700);
    const line = (t: string, x: number, yy: number, c: string = COLORS.text) => this.text(t, x, yy, 19, c, "left");

    let y = 170;
    head("CONTROLS", colL, y);
    y += 36;
    line("SOLO     W / S  or  ↑ / ↓   move paddle", colL, y);
    y += 30;
    line("VERSUS   P1  W / S      P2  ↑ / ↓", colL, y);
    y += 30;
    line("ESC / P  pause          M   mute", colL, y);
    y += 30;
    line("MENUS    ↑ / ↓  ENTER  ESC back", colL, y, COLORS.textDim);

    y += 62;
    head("SCORING", colL, y);
    y += 36;
    line("Get the ball past your opponent's paddle.", colL, y);
    y += 30;
    line("First to 11 wins, and you must lead by 2.", colL, y);

    let ry = 170;
    head("SPIN", colR, ry);
    ry += 36;
    line("Swipe your paddle as you strike: its motion", colR, ry);
    ry += 30;
    line("puts spin on the ball, which curves the", colR, ry);
    ry += 30;
    line("flight afterward. Spin fades over time.", colR, ry);
    ry += 30;
    line("Hit near a paddle's edge for sharp angles.", colR, ry, COLORS.textDim);

    ry += 62;
    head("OBSTACLES", colR, ry);
    ry += 36;
    line("Two bars sway and spin mid-field. The ball", colR, ry);
    ry += 30;
    line("banks off their tilted faces, so read them", colR, ry);
    ry += 30;
    line("and shape shots around them. Every paddle", colR, ry);
    ry += 30;
    line("hit speeds the ball up.", colR, ry);

    // Legend, drawn at reduced scale.
    const ly = 600;
    const legend = (x: number, label: string, draw: () => void) => {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, ly);
      ctx.scale(0.4, 0.4);
      draw();
      ctx.restore();
      this.text(label, x + 34, ly + 6, 16, COLORS.textDim, "left");
    };
    legend(colL + 30, "PLAYER ONE", () => this.drawPaddle(-PADDLE_W / 2, 0, COLORS.p1));
    legend(colL + 250, "PLAYER TWO / AI", () => this.drawPaddle(-PADDLE_W / 2, 0, COLORS.p2));
    legend(colR + 30, "OBSTACLE", () => this.drawObstacle({ cx: 0, cy: 0, theta: 0.5 }));
    legend(colR + 250, "BALL", () => this.drawBall(0, 0, []));

    this.spacedText("ESC  BACK TO MENU", FIELD_CX, 690, 16, 6, COLORS.textDim, "center");
  }

  private drawMatch(game: Game, alpha = 1): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;

    // HUD scores.
    const p1 = String(game.score.p1).padStart(2, "0");
    const p2 = String(game.score.p2).padStart(2, "0");
    ctx.save();
    ctx.font = this.font(76, 700);
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.text;
    ctx.shadowColor = "rgba(230, 237, 243, 0.35)";
    ctx.shadowBlur = 14;
    ctx.fillText(p1, 520, 40);
    ctx.fillText(p2, 760, 40);
    ctx.restore();

    // Mode label.
    this.spacedText(game.mode === "solo" ? "SOLO" : "VERSUS", 32, 42, 17, 7, COLORS.textDim, "left");

    // Obstacles, paddles, ball.
    for (const o of game.obstacles()) this.drawObstacle(o);
    this.drawPaddle(PADDLE_LEFT_X0, game.left.cy, COLORS.p1);
    this.drawPaddle(PADDLE_RIGHT_X0, game.right.cy, COLORS.p2);
    this.drawBall(game.ball.x, game.ball.y, game.trail);

    ctx.restore();
  }

  private drawCountdown(game: Game): void {
    const ctx = this.ctx;
    const frac = Math.max(0, Math.min(1, game.countdown)); // 1 -> 0 over the hold
    ctx.save();
    // Shrinking ring around the held ball.
    ctx.strokeStyle = COLORS.ball;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 3;
    ctx.shadowColor = COLORS.ball;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(game.ball.x, game.ball.y, BALL_R + 10 + 40 * frac, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();
    ctx.restore();

    const receiver = game.serveDir < 0 ? "P1" : "P2";
    this.spacedText("READY", FIELD_CX, 300, 26, 10, COLORS.text, "center", 700, 12);
    this.spacedText(`SERVE TO ${receiver}`, FIELD_CX, 440, 15, 6, COLORS.textDim, "center");
  }

  private drawPaused(game: Game): void {
    this.dim(0.55);
    const w = 520;
    const h = 330;
    const x = FIELD_CX - w / 2;
    const y = FIELD_CY - h / 2;
    this.panel(x, y, w, h);
    this.spacedText("PAUSED", FIELD_CX, y + 72, 38, 14, COLORS.text, "center", 700, 14);
    PAUSE_ITEMS.forEach((item, i) => {
      this.menuItem(item, FIELD_CX, y + 150 + i * 52, i === game.pauseIndex, 26);
    });
    this.spacedText("ESC RESUME", FIELD_CX, y + h - 22, 13, 5, COLORS.textDim, "center");
  }

  private drawMatchOver(game: Game): void {
    this.dim(0.35);
    const w = 560;
    const h = 390;
    const x = FIELD_CX - w / 2;
    const y = FIELD_CY - h / 2;
    this.panel(x, y, w, h);
    this.spacedText("MATCH OVER", FIELD_CX, y + 58, 18, 10, COLORS.textDim, "center");
    const leftWon = game.winner === "left";
    const who = leftWon ? "PLAYER ONE WINS" : game.mode === "solo" ? "THE AI WINS" : "PLAYER TWO WINS";
    this.spacedText(who, FIELD_CX, y + 126, 40, 6, leftWon ? COLORS.p1 : COLORS.p2, "center", 700, 18);
    const p1 = String(game.score.p1);
    const p2 = String(game.score.p2);
    this.text(p1, FIELD_CX - 110, y + 196, 44, COLORS.text, "center", 700);
    this.text("—", FIELD_CX, y + 196, 44, COLORS.textDim, "center", 400);
    this.text(p2, FIELD_CX + 110, y + 196, 44, COLORS.text, "center", 700);
    OVER_ITEMS.forEach((item, i) => {
      this.menuItem(item, FIELD_CX, y + 282 + i * 54, i === game.overIndex, 28);
    });
  }

  private drawMuteBadge(): void {
    this.spacedText("MUTED", FIELD_W - 32, 42, 15, 6, COLORS.textDim, "right");
  }

  private drawDebugOverlay(game: Game): void {
    const ctx = this.ctx;
    const b = game.ball;
    const [oa, ob] = game.obstacles();
    const f = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : String(v));
    const lines = [
      `DEBUG  screen=${game.screen}  mode=${game.mode}`,
      `score p1=${game.score.p1} p2=${game.score.p2}  winner=${game.winner ?? "-"}  muted=${game.muted}`,
      `ball  x=${f(b.x)} y=${f(b.y)}  vx=${f(b.vx)} vy=${f(b.vy)}`,
      `      speed=${f(game.ballSpeed())}  spin=${f(b.spin)}  held=${b.held}`,
      `left  cy=${f(game.left.cy)} vy=${f(game.left.vy)}   right cy=${f(game.right.cy)} vy=${f(game.right.vy)}`,
      `obsA  cx=${f(oa.cx)} cy=${f(oa.cy)} th=${f(oa.theta, 3)}   obsB cx=${f(ob.cx)} cy=${f(ob.cy)} th=${f(ob.theta, 3)}`,
      `simTime=${f(game.simTime, 3)}  tick=${game.tick}  obstacleClock=${f(game.obstacleClock, 3)}  countdown=${f(game.countdown, 2)}`,
      `driven=${game.driven}  aiControl=${game.aiControl}  serveDir=${game.serveDir}  keys=[${[...game.keys].join(" ")}]`,
    ];
    ctx.save();
    ctx.font = this.font(14, 400);
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    const lh = 18;
    const pad = 10;
    let w = 0;
    for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
    const x = 16;
    const y = FIELD_H - (lines.length * lh + pad * 2) - 16;
    ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
    ctx.fillRect(x, y, w + pad * 2, lines.length * lh + pad * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w + pad * 2, lines.length * lh + pad * 2);
    ctx.fillStyle = "#d9ffe9";
    lines.forEach((l, i) => ctx.fillText(l, x + pad, y + pad + i * lh));
    ctx.restore();
  }
}
