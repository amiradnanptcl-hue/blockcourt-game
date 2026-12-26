// ?debug=1 overlay: frame rate, draw calls, triangles, pixel ratio. Judge speed on a real
// phone: a computer without a graphics chip reports false frame rates, so we flag it.

import { SIM_HZ } from "../sim/constants";

export interface DebugSample {
  calls: number;
  triangles: number;
  pixelRatio: number;
  width: number;
  height: number;
  tick: number;
  gpu: string;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|softpipe|software|basic render/i;
const REFRESH_MS = 500;

export class DebugOverlay {
  private readonly el: HTMLElement;
  private readonly text: HTMLElement;
  private elapsed = 0;
  private frames = 0;
  private worst = 0;
  private lastTick = -1;
  private readonly errors: number[] = [];
  private lastLag = 0;

  constructor(
    host: HTMLElement,
    private readonly latencyMs: number,
    onLoseContext: () => void,
    /** The step rate and release timing lines. Off where there is no game running. */
    private readonly gameLines = true,
  ) {
    this.el = document.createElement("div");
    this.el.className = "debug";
    this.el.dataset["ui"] = "";
    this.text = document.createElement("pre");
    const lose = document.createElement("button");
    lose.type = "button";
    lose.textContent = "Lose WebGL context";
    lose.addEventListener("click", onLoseContext);
    this.el.append(this.text, lose);
    host.append(this.el);
  }

  /** Records a release, in ticks from ideal. A steady bias over many shots means the latency is set wrong. */
  release(errorTicks: number, lagTicks: number): void {
    this.errors.push((errorTicks * 1000) / SIM_HZ);
    if (this.errors.length > 20) this.errors.shift();
    this.lastLag = (lagTicks * 1000) / SIM_HZ;
  }

  private releaseLine(): string {
    const n = this.errors.length;
    if (n === 0) return `Release: none yet (latency ${this.latencyMs} ms)`;
    const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(0)}`;
    const mean = this.errors.reduce((sum, v) => sum + v, 0) / n;
    return `Release ${signed(this.errors[n - 1] ?? 0)} ms  avg ${signed(mean)} over ${n}\nLag ${this.lastLag.toFixed(0)} ms, latency setting ${this.latencyMs} ms`;
  }

  frame(frameMs: number, s: DebugSample): void {
    this.elapsed += frameMs;
    this.frames++;
    if (frameMs > this.worst) this.worst = frameMs;
    if (this.elapsed < REFRESH_MS) return;
    const fps = (this.frames * 1000) / this.elapsed;
    const stepsPerSecond = this.lastTick < 0 ? 0 : ((s.tick - this.lastTick) * 1000) / this.elapsed;
    const software = SOFTWARE_GPU.test(s.gpu);
    this.text.textContent =
      `FPS ${fps.toFixed(0)}  (avg ${(this.elapsed / this.frames).toFixed(1)} ms, worst ${this.worst.toFixed(1)} ms)\n` +
      `Draw calls ${s.calls}   Triangles ${s.triangles.toLocaleString("en-GB")}\n` +
      `Pixel ratio ${s.pixelRatio.toFixed(2)}   ${s.width} x ${s.height} px\n` +
      (this.gameLines ? `Sim ${stepsPerSecond.toFixed(0)} steps/s   tick ${s.tick}\n${this.releaseLine()}\n` : "") +
      `GPU ${s.gpu}` +
      (software ? "\nSoftware GPU: frame rate here means nothing" : "");
    this.el.classList.toggle("is-software", software);
    this.lastTick = s.tick;
    this.elapsed = 0;
    this.frames = 0;
    this.worst = 0;
  }
}
