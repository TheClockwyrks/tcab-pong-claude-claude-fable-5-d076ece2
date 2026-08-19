import type { GameEvent } from "./core/game";

/**
 * Tiny Web Audio synth. Everything is generated from oscillators; there are no
 * audio files. The context is created lazily on the first user gesture, and
 * every failure is swallowed so the game always runs, sound or not.
 */
export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private failed = false;

  /** Call from a user-gesture handler; creates/resumes the context. */
  unlock(): void {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) {
          this.failed = true;
          return;
        }
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.35;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
    } catch {
      this.failed = true;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.01);
    }
  }

  play(events: readonly GameEvent[]): void {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== "running") return;
    let budget = 4;
    for (const e of events) {
      if (budget-- <= 0) break;
      try {
        switch (e) {
          case "paddle":
            this.blip(520, 880, 0.07, "square", 0.6);
            break;
          case "wall":
            this.blip(300, 220, 0.05, "triangle", 0.5);
            break;
          case "obstacle":
            this.blip(660, 440, 0.06, "sawtooth", 0.35);
            break;
          case "score":
            this.blip(440, 180, 0.3, "square", 0.5);
            this.blip(330, 140, 0.35, "triangle", 0.4, 0.05);
            break;
          case "serve":
            this.blip(400, 760, 0.08, "sine", 0.4);
            break;
          case "menu":
            this.blip(700, 700, 0.03, "square", 0.2);
            break;
          case "confirm":
            this.blip(600, 1200, 0.09, "square", 0.3);
            break;
          case "win":
            this.blip(523, 523, 0.12, "square", 0.4, 0);
            this.blip(659, 659, 0.12, "square", 0.4, 0.12);
            this.blip(784, 784, 0.12, "square", 0.4, 0.24);
            this.blip(1047, 1047, 0.3, "square", 0.4, 0.36);
            break;
        }
      } catch {
        /* never let audio break the game */
      }
    }
  }

  private blip(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
}
