import { createApi } from "./api";
import { Audio } from "./audio";
import { DT } from "./core/constants";
import { Game } from "./core/game";
import { Renderer } from "./render/renderer";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const game = new Game(0x5eed);
const renderer = new Renderer(canvas);
const audio = new Audio();

/** Wall-clock driven fixed-step loop. The sim itself never sees the clock. */
const loop = { autoStep: true };
let accumulator = 0;
let lastFrame = performance.now();
const MAX_FRAME = 0.25; // seconds of catch-up allowed after a stall

function frame(now: number): void {
  const elapsed = Math.min(MAX_FRAME, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;

  if (loop.autoStep) {
    accumulator += elapsed;
    while (accumulator >= DT) {
      game.step();
      accumulator -= DT;
    }
  } else {
    accumulator = 0;
  }

  audio.setMuted(game.muted);
  audio.play(game.drainEvents());
  renderer.render(game, now / 1000);
  requestAnimationFrame(frame);
}

// ---- Keyboard ----
const HANDLED = new Set([
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyS", "KeyP", "KeyM",
  "Enter", "NumpadEnter", "Space", "Escape", "Backquote",
]);

window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  audio.unlock();
  if (HANDLED.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  game.keyDown(e.code);
});
window.addEventListener("keyup", (e) => {
  game.keyUp(e.code);
});
window.addEventListener("blur", () => {
  // Never leave a paddle running when focus leaves the page.
  for (const k of [...game.keys]) game.keyUp(k);
});
window.addEventListener("pointerdown", () => audio.unlock());
window.addEventListener("resize", () => renderer.resize());

// ---- Debug / automation API ----
window.__carom = createApi(game, loop);

canvas.focus();
requestAnimationFrame(frame);
