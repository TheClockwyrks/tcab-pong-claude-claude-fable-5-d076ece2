// Captures the proof-of-implementation artifacts described in specs/proof.md
// from the production build in dist/, using the project-local Playwright.
//
//   npm run build && npm run proof
import { chromium } from "playwright";
import { mkdir, rename, rm, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serveDir } from "./serve.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const proofDir = path.join(root, "proof");
await mkdir(proofDir, { recursive: true });

const { server, url } = await serveDir(dist);
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const viewport = { width: 1280, height: 720 };

/** Page-side helper: steer both paddles toward the ball with real key input. */
const STEER = `
  (function steer() {
    const c = window.__carom;
    const s = c.snapshot();
    const by = s.ball.y;
    const aim = (cy, up, down) => {
      const d = by - cy;
      if (d < -8) { c.keyDown(up); c.keyUp(down); }
      else if (d > 8) { c.keyDown(down); c.keyUp(up); }
      else { c.keyUp(up); c.keyUp(down); }
    };
    aim(s.paddles.left.cy, "KeyW", "KeyS");
    aim(s.paddles.right.cy, "ArrowUp", "ArrowDown");
  })();
`;

async function nextFrame(page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function fail(msg) {
  console.error(msg);
  await browser.close();
  server.close();
  process.exit(1);
}

// ---- title.png --------------------------------------------------------------
{
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => !!window.__carom);
  await nextFrame(page);
  await page.screenshot({ path: path.join(proofDir, "title.png") });
  if (errors.length) await fail("console errors on load: " + errors.join("\n"));

  // ---- gameplay.png ---------------------------------------------------------
  const play = await page.evaluate((steer) => {
    const c = window.__carom;
    c.reset({ seed: 11 });
    c.press("ArrowDown"); // VERSUS
    c.press("Enter");
    c.step(121); // countdown -> serve
    // Play a steered rally until the ball has been hit several times and sits mid-field.
    let hits = 0;
    let lastSpeed = c.snapshot().ball.speed;
    for (let i = 0; i < 120 * 40; i++) {
      new Function(steer)();
      c.step(1);
      const s = c.snapshot();
      if (s.screen !== "playing") continue;
      if (s.ball.speed > lastSpeed + 1) hits++;
      lastSpeed = s.ball.speed;
      if (hits >= 6 && s.ball.x > 380 && s.ball.x < 900 && Math.abs(s.ball.vx) > 200) break;
    }
    c.keyUp("KeyW"); c.keyUp("KeyS"); c.keyUp("ArrowUp"); c.keyUp("ArrowDown");
    c.setScore(4, 3);
    return c.snapshot();
  }, STEER);
  await nextFrame(page);
  await page.screenshot({ path: path.join(proofDir, "gameplay.png") });
  console.log("gameplay:", play.screen, "speed", play.ball.speed.toFixed(0), "ball", play.ball.x.toFixed(0), play.ball.y.toFixed(0));
  if (play.screen !== "playing") await fail("gameplay capture is not mid-rally");

  // ---- game-over.png --------------------------------------------------------
  const over = await page.evaluate(() => {
    const c = window.__carom;
    c.reset({ seed: 5 });
    c.startMatch("solo");
    c.serve();
    c.setScore(10, 9);
    c.setPaddle("right", { cy: 640 });
    c.setBall(0, { x: 1150, y: 240, vx: 760, vy: -40, spin: 0 });
    c.step(60);
    return c.snapshot();
  });
  await nextFrame(page);
  await page.screenshot({ path: path.join(proofDir, "game-over.png") });
  console.log("game-over:", over.screen, over.winner, over.score);
  if (over.screen !== "matchover") await fail("game-over capture is not on the match-over screen");
  await page.close();
}

// ---- rally.webm -------------------------------------------------------------
{
  const videoDir = path.join(root, "test-results", "video");
  await rm(videoDir, { recursive: true, force: true });
  const context = await browser.newContext({ viewport, recordVideo: { dir: videoDir, size: viewport } });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => !!window.__carom);
  await page.evaluate((steer) => {
    const c = window.__carom;
    c.reset({ seed: 23 });
    c.press("ArrowDown"); // VERSUS
    c.press("Enter");
    c.setAutoStep(true);
    const fn = new Function(steer);
    window.__steer = setInterval(fn, 1000 / 60);
  }, STEER);
  await page.waitForTimeout(9000);
  const snap = await page.evaluate(() => {
    clearInterval(window.__steer);
    return window.__carom.snapshot();
  });
  console.log("rally clip end:", snap.screen, "speed", snap.ball.speed.toFixed(0), "score", snap.score);
  const video = page.video();
  await page.close();
  await context.close();
  const produced = video ? await video.path() : path.join(videoDir, (await readdir(videoDir))[0]);
  await rename(produced, path.join(proofDir, "rally.webm"));
  await rm(videoDir, { recursive: true, force: true });
}

await browser.close();
server.close();
console.log("proof artifacts written to", proofDir);
