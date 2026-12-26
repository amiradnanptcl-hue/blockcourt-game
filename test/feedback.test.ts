import { describe, expect, it } from "vitest";
import { SOUNDS, synthesise } from "../src/audio/synth";
import { eventTick } from "../src/input/timing";
import { level1 } from "../src/levels/level1";
import { paceFor } from "../src/render/pace";
import { Game } from "../src/sim/game";
import { IDEAL_TICK } from "../src/sim/shot";
import { Mode, Phase } from "../src/sim/state";

describe("when a touch happened, in ticks", () => {
  const TICK = 1000 / 120;

  it("places a touch between two frames on its own tick", () => {
    // Drawn at 5000 ms with 2 ms banked. A touch 20 ms later is 22 ms on from tick 600.
    expect(eventTick(600, 2, 5000, 5020, 5030)).toBeCloseTo(600 + 22 / TICK, 6);
  });

  it("places a touch the browser reports late in the past", () => {
    expect(eventTick(600, 0, 5000, 4975, 5001)).toBeCloseTo(597, 6);
  });

  it("falls back to now if the browser's event clock makes no sense", () => {
    expect(eventTick(600, 0, 5000, 1.7e12, 5010)).toBeCloseTo(600 + 10 / TICK, 6);
    expect(eventTick(600, 0, 5000, 0, 5010)).toBeCloseTo(600 + 10 / TICK, 6);
  });

  it("counts a touch in slowed time at the pace the picture was going by", () => {
    // At a third of the pace, 30 ms of a thumb is only 10 ms of the game. What was banked was banked in the game's own.
    expect(eventTick(600, 2, 5000, 5030, 5040, 1 / 3)).toBeCloseTo(600 + 12 / TICK, 6);
    expect(eventTick(600, 2, 5000, 5030, 5040, 1)).toBe(eventTick(600, 2, 5000, 5030, 5040));
  });
});

describe("synthesised sounds", () => {
  for (const name of SOUNDS) {
    it(`${name} is clean: no clipping, no clicks at the ends, short`, () => {
      const rate = 24000;
      const data = synthesise(name, rate);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v)); // NaN sticks, and fails below
      expect(peak).toBeGreaterThan(0.2);
      expect(peak).toBeLessThanOrEqual(1);
      expect(Math.abs(data[0] ?? 1)).toBeLessThan(0.05);
      expect(Math.abs(data[data.length - 1] ?? 1)).toBeLessThan(0.01);
      expect(data.length / rate).toBeLessThan(1.3);
    });
  }
});

describe("slow motion", () => {
  /** Reaches the buzzer with `behind` points still needed, a perfect ball in the air. */
  function lastShot(behind: number): { slowMs: number; slowest: number } {
    const g = new Game(1, level1.rules);
    g.press();
    for (let i = 0; i < IDEAL_TICK; i++) g.step();
    g.release();
    while (g.state.timeLeft > 40) g.step();
    g.state.score = level1.rules.target - behind;
    g.press();
    for (let i = 0; i < IDEAL_TICK; i++) g.step();
    g.release();
    let slowMs = 0;
    let slowest = 1;
    while (g.state.phase !== Phase.Over) {
      const pace = paceFor(g.state, level1.rules.target);
      if (pace < 1) slowMs += 1000 / 120 / pace;
      slowest = Math.min(slowest, pace);
      g.step();
    }
    expect(g.state.player.mode).not.toBe(Mode.Shoot);
    return { slowMs, slowest };
  }

  it("marks a winning shot at the buzzer, for under a second", () => {
    const { slowMs, slowest } = lastShot(2);
    expect(slowest).toBeLessThan(0.6);
    expect(slowMs).toBeGreaterThan(300);
    expect(slowMs).toBeLessThan(1000);
  });

  it("leaves every other shot alone", () => {
    expect(lastShot(9).slowest).toBe(1);
    expect(lastShot(-5).slowest).toBe(1);
  });
});
