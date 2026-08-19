import { chromium } from "playwright";
import { serveDir } from "./serve.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { server, url } = await serveDir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist"));
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
await page.goto(url);
await page.waitForFunction(() => !!window.__carom);
await page.screenshot({ path: "/tmp/title.png" });

const r = await page.evaluate(() => {
  const c = window.__carom;
  const out = {};
  c.reset({ seed: 42 });
  out.title = c.snapshot().screen;
  // menu navigation by key
  c.press("ArrowDown"); c.press("Enter");
  out.afterVersus = c.snapshot().screen + "/" + c.snapshot().mode;
  c.reset({ seed: 42 });
  c.press("Enter");
  out.afterSolo = c.snapshot().screen + "/" + c.snapshot().mode;
  // keyboard-driven paddle
  c.keyDown("KeyW"); c.step(60); c.keyUp("KeyW");
  out.leftAfterW = c.snapshot().paddles.left.cy; // expect 360-360=0 -> clamp 55
  // countdown -> serve
  c.step(120);
  const s1 = c.snapshot();
  out.afterCountdown = { screen: s1.screen, held: s1.ball.held, speed: s1.ball.speed, vx: s1.ball.vx, simTime: s1.simTime };
  // determinism check
  c.reset({ seed: 7 }); c.startMatch("versus"); c.step(600); const a = c.snapshot();
  c.reset({ seed: 7 }); c.startMatch("versus"); c.step(600); const b = c.snapshot();
  out.deterministic = JSON.stringify(a) === JSON.stringify(b);
  out.stateAfter600 = { x: a.ball.x, y: a.ball.y, speed: a.ball.speed, score: a.score, obst: a.obstacles, simTime: a.simTime };
  // paddle spin scenario
  c.reset({ seed: 1 }); c.startMatch("versus"); c.serve();
  c.setPaddle("left", { cy: 360, vy: 720 });
  c.setBall(0, { x: 100, y: 360, vx: -600, vy: 0, spin: 0 });
  c.step(10);
  const s2 = c.snapshot();
  out.spinHit = { vx: s2.ball.vx, vy: s2.ball.vy, spin: s2.ball.spin, speed: s2.ball.speed, leftCy: s2.paddles.left.cy, leftVy: s2.paddles.left.vy };
  // obstacle hit
  c.reset({ seed: 1 }); c.startMatch("versus"); c.serve(); c.setObstacleClock(0);
  c.setBall(0, { x: 400, y: 220, vx: 600, vy: 0, spin: 0 });
  c.step(30);
  const s3 = c.snapshot();
  out.obstacleHit = { x: s3.ball.x, vx: s3.ball.vx, vy: s3.ball.vy, obst: s3.obstacles[0] };
  // AI
  c.reset({ seed: 1 }); c.startMatch("solo"); c.serve(); c.setAiControl(true);
  c.setBall(0, { x: 700, y: 100, vx: 500, vy: 0 }); c.step(60);
  out.ai = c.snapshot().paddles.right;
  // score / matchover
  c.reset({ seed: 1 }); c.startMatch("versus"); c.serve(); c.setScore(10, 5);
  c.setBall(0, { x: 1200, y: 300, vx: 900, vy: 0 }); c.setPaddle("right", { cy: 650 }); c.step(30);
  const s4 = c.snapshot();
  out.over = { screen: s4.screen, winner: s4.winner, score: s4.score };
  // step validation
  try { c.step(1.5); out.stepFrac = "no throw"; } catch (e) { out.stepFrac = "threw: " + e.message; }
  // mute
  c.reset(); c.press("KeyM"); out.muted = c.snapshot().muted; c.press("KeyM");
  // pause
  c.startMatch("solo"); c.press("Escape"); out.paused = c.snapshot().screen; c.press("Escape"); out.resumed = c.snapshot().screen;
  return out;
});
console.log(JSON.stringify(r, null, 1));

// Screens for viewing
await page.evaluate(() => { const c = window.__carom; c.reset({seed: 3}); c.startMatch("versus"); c.serve(); c.step(200); c.setAutoStep(false); });
await page.screenshot({ path: "/tmp/play.png" });
await page.evaluate(() => { window.__carom.press("Escape"); });
await page.screenshot({ path: "/tmp/pause.png" });
await page.evaluate(() => { const c = window.__carom; c.reset(); c.press("ArrowDown"); c.press("ArrowDown"); c.press("Enter"); });
await page.screenshot({ path: "/tmp/howto.png" });
await page.evaluate(() => { const c = window.__carom; c.reset(); c.startMatch("solo"); c.serve(); c.setScore(10,9); c.setBall(0,{x:1250,y:300,vx:900,vy:0}); c.setPaddle("right",{cy:650}); c.step(30); c.press("Backquote"); });
await page.screenshot({ path: "/tmp/over.png" });
await page.evaluate(() => { const c = window.__carom; c.reset(); c.startMatch("solo"); c.step(30); c.press("Backquote"); });
await page.screenshot({ path: "/tmp/countdown.png" });
console.log("errors:", errors);
await browser.close();
server.close();
