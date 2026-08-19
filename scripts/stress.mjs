import { chromium } from "playwright";
import { serveDir } from "./serve.mjs";
const { server, url } = await serveDir(new URL("../dist", import.meta.url).pathname);
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.goto(url); await page.waitForFunction(() => !!window.__carom);
console.log(await page.evaluate(() => {
  const c = window.__carom;
  // 1) Perfect trackers in versus for 120 s of game time: count points and max speed, check ball never behind a paddle face while moving toward it.
  c.reset({ seed: 99 }); c.press("ArrowDown"); c.press("Enter");
  let maxSpeed = 0, points = 0, anomalies = 0, hits = 0, lastSpeed = 0, last = c.snapshot();
  for (let i = 0; i < 120 * 120; i++) {
    const s = c.snapshot();
    const aim = (cy, up, down) => { const d = s.ball.y - cy; if (d < -6) { c.keyDown(up); c.keyUp(down); } else if (d > 6) { c.keyDown(down); c.keyUp(up); } else { c.keyUp(up); c.keyUp(down); } };
    aim(s.paddles.left.cy, "KeyW", "KeyS"); aim(s.paddles.right.cy, "ArrowUp", "ArrowDown");
    c.step(1);
    const n = c.snapshot();
    maxSpeed = Math.max(maxSpeed, n.ball.speed);
    if (n.ball.speed > lastSpeed + 1 && !n.ball.held) hits++;
    lastSpeed = n.ball.speed;
    if (n.score.p1 + n.score.p2 > last.score.p1 + last.score.p2) {
      points++;
      // was the paddle covering the ball when it passed? (anomaly = tunneling)
      const b = last.ball; const side = b.vx < 0 ? last.paddles.left : last.paddles.right;
      if (Math.abs(b.y - side.cy) < 55 - 11) anomalies++;
    }
    last = n;
    if (n.screen === "matchover") break;
  }
  const r1 = { maxSpeed, points, anomalies, hits, score: last.score, screen: last.screen, simTime: last.simTime };
  // 2) Solo: human tracker with reaction lag vs AI for 3 minutes.
  c.reset({ seed: 5 }); c.press("Enter");
  const hist = [];
  for (let i = 0; i < 180 * 120; i++) {
    const s = c.snapshot(); hist.push(s.ball.y); if (hist.length > 30) hist.shift();
    const target = hist[0]; const d = target - s.paddles.left.cy;
    if (d < -10) { c.keyDown("KeyW"); c.keyUp("KeyS"); } else if (d > 10) { c.keyDown("KeyS"); c.keyUp("KeyW"); } else { c.keyUp("KeyW"); c.keyUp("KeyS"); }
    c.step(1);
    if (c.snapshot().screen === "matchover") break;
  }
  const s2 = c.snapshot();
  const r2 = { score: s2.score, screen: s2.screen, winner: s2.winner, simTime: s2.simTime };
  // 3) Idle human vs AI: AI should win.
  c.reset({ seed: 8 }); c.press("Enter");
  for (let i = 0; i < 240 * 120 && c.snapshot().screen !== "matchover"; i++) c.step(1);
  const s3 = c.snapshot();
  return JSON.stringify({ r1, r2, r3: { score: s3.score, winner: s3.winner, simTime: s3.simTime } });
}));
await browser.close(); server.close();
