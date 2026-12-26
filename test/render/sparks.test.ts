// Sparks, rings and stars: fixed pools that are written to and never grow.
import { describe, expect, it } from "vitest";
import { Bursts, Shape } from "../../src/render/bursts";
import { OURS } from "../../src/render/ink";
import { Sparks } from "../../src/render/sparks";

const SPRAY = { count: 12, x: 1, y: 3, z: -10, dx: 0, dy: 1, dz: 0, spread: 1, speed: 4, life: 0.5, size: 0.03, fall: 9.8, drag: 2, fire: OURS, soft: false };

describe("sparks", () => {
  it("live for their time and no longer", () => {
    const sparks = new Sparks(64);
    expect(sparks.mesh.visible).toBe(false);
    sparks.spray(SPRAY);
    sparks.update(0.1);
    expect(sparks.alive()).toBe(12);
    expect(sparks.mesh.visible).toBe(true);
    sparks.update(0.7);
    expect(sparks.alive()).toBe(0);
    expect(sparks.mesh.visible).toBe(false);
  });

  it("give up the oldest for the newest when there are too many", () => {
    const sparks = new Sparks(30);
    for (let i = 0; i < 10; i++) {
      sparks.spray(SPRAY);
      sparks.update(0.01);
    }
    expect(sparks.alive()).toBe(30);
    expect(sparks.mesh.geometry.instanceCount).toBe(30);
  });

  it("do not come back to life when their clock starts again", () => {
    const sparks = new Sparks(64);
    sparks.spray(SPRAY);
    for (let i = 0; i < 100; i++) sparks.update(1);
    sparks.spray({ ...SPRAY, count: 3, life: 1 });
    for (let i = 0; i < 40; i++) {
      sparks.update(0.01);
      expect(sparks.alive()).toBe(3);
    }
  });

  it("are all gone after a cut", () => {
    const sparks = new Sparks(64);
    sparks.spray(SPRAY);
    sparks.update(0.01);
    sparks.clear();
    expect(sparks.alive()).toBe(0);
    expect(sparks.mesh.visible).toBe(false);
  });
});

describe("rings and stars", () => {
  const ring = { shape: Shape.Floor, x: 0, y: 0.02, z: -10, from: 0.3, to: 3, life: 0.4, wait: 0, fire: OURS, strength: 1 };

  it("wait their turn", () => {
    const bursts = new Bursts(6);
    bursts.add({ ...ring, wait: 0.2 });
    bursts.update(0.1);
    expect(bursts.alive()).toBe(0);
    expect(bursts.mesh.visible).toBe(true);
    bursts.update(0.15);
    expect(bursts.alive()).toBe(1);
    bursts.update(0.4);
    expect(bursts.alive()).toBe(0);
    expect(bursts.mesh.visible).toBe(false);
  });

  it("live for their time and no longer", () => {
    const bursts = new Bursts(6);
    bursts.add(ring);
    bursts.add({ ...ring, shape: Shape.Star, life: 0.2 });
    bursts.update(0.1);
    expect(bursts.alive()).toBe(2);
    bursts.update(0.15);
    expect(bursts.alive()).toBe(1);
    bursts.update(0.3);
    expect(bursts.alive()).toBe(0);
    expect(bursts.mesh.visible).toBe(false);
  });

  it("never grow past the pool", () => {
    const bursts = new Bursts(6);
    for (let i = 0; i < 20; i++) bursts.add(ring);
    bursts.update(0.01);
    expect(bursts.alive()).toBe(6);
    expect(bursts.mesh.geometry.instanceCount).toBe(6);
  });
});
