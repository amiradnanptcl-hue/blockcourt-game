// Loose cloth and hair: each piece hangs from a place on the body and trails after it.
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Sway } from "../../src/render/sway";

const FRAME = 1 / 60;

describe("something loose that hangs from a moving body", () => {
  it("hangs straight down from a body that is standing still", () => {
    const hem = new Sway(4, 0.3, 0.05);
    const at = new Vector3(3, 0.6, -2);
    for (let i = 0; i < 60; i++) hem.follow(at, FRAME);
    expect(hem.off.length()).toBeLessThan(1e-6);
  });

  it("is left behind when the body sets off, and swings past it when the body stops", () => {
    const hem = new Sway(4, 0.3, 0.2);
    const at = new Vector3(0, 0.6, 0);
    hem.follow(at, FRAME);
    let most = 0;
    for (let i = 0; i < 20; i++) {
      at.x += 4 * FRAME;
      hem.follow(at, FRAME);
      most = Math.min(most, hem.off.x);
    }
    expect(most).toBeLessThan(-0.02);
    let past = 0;
    for (let i = 0; i < 40; i++) {
      hem.follow(at, FRAME);
      past = Math.max(past, hem.off.x);
    }
    expect(past).toBeGreaterThan(0.01);
    for (let i = 0; i < 180; i++) hem.follow(at, FRAME);
    expect(hem.off.length()).toBeLessThan(0.002);
  });

  it("never strays further than it is sewn to reach", () => {
    const hem = new Sway(3, 0.2, 0.05);
    const at = new Vector3();
    for (let i = 0; i < 300; i++) {
      at.set(Math.sin(i * 0.9) * 2, Math.cos(i * 1.7), Math.sin(i * 0.31) * 3);
      hem.follow(at, FRAME);
      expect(hem.off.length()).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });

  it("does not fly across the floor when the body is put somewhere else", () => {
    const hem = new Sway(4, 0.3, 0.05);
    hem.follow(new Vector3(0, 0.6, 0), FRAME);
    hem.reset();
    hem.follow(new Vector3(9, 0.6, 9), FRAME);
    expect(hem.off.length()).toBe(0);
  });

  it("moves much the same at 30 frames a second as at 60", () => {
    const swing = (dt: number): number => {
      const hem = new Sway(4, 0.3, 0.2);
      let x = 0;
      for (let t = 0; t < 0.4; t += dt) {
        x += 4 * dt;
        hem.follow(new Vector3(x, 0, 0), dt);
      }
      return hem.off.x;
    };
    expect(swing(1 / 30)).toBeCloseTo(swing(1 / 60), 1);
    expect(Math.abs(swing(1 / 30) - swing(1 / 60))).toBeLessThan(0.03);
  });

  it("is not thrown by a frame that took no time, or a very long one", () => {
    const hem = new Sway(4, 0.3, 0.05);
    hem.follow(new Vector3(0, 0, 0), FRAME);
    hem.follow(new Vector3(0.1, 0, 0), 0);
    hem.follow(new Vector3(2, 0, 0), 3);
    expect(Number.isFinite(hem.off.x)).toBe(true);
    expect(hem.off.length()).toBeLessThanOrEqual(0.05 + 1e-9);
  });
});
