// The soft dark patch where a shoe meets the floor. The lamps' own shadows are too coarse to
// show it, and without it a player looks pasted on.
import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Contacts } from "../../src/render/contact";

const at = new Matrix4();
const place = new Vector3();

/** Where patch `n` lies, and how large and how dark it is. */
function patch(c: Contacts, n: number): { x: number; z: number; y: number; wide: number; long: number; dark: number } {
  c.mesh.getMatrixAt(n, at);
  place.setFromMatrixPosition(at);
  const e = at.elements;
  return { x: place.x, y: place.y, z: place.z, wide: Math.hypot(e[0]!, e[1]!, e[2]!), long: Math.hypot(e[8]!, e[9]!, e[10]!), dark: c.dark(n) };
}

describe("the patch of shade under a shoe", () => {
  it("lies on the floor under the foot, longer than it is wide and turned with it", () => {
    const c = new Contacts(2);
    c.set(1, 2, 0.02, -3, 0, 1);
    const p = patch(c, 1);
    expect([p.x, p.z]).toEqual([2, -3]);
    expect(p.y).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(0.02);
    expect(p.long).toBeGreaterThan(p.wide * 1.3);
    // Turned a quarter round, its long side lies along x.
    c.set(1, 2, 0.02, -3, 1, 0);
    c.mesh.getMatrixAt(1, at);
    expect(Math.abs(at.elements[8]!)).toBeGreaterThan(Math.abs(at.elements[10]!) * 100);
  });

  it("is darkest with the foot down, and spreads and fades as the foot leaves the floor", () => {
    const c = new Contacts(1);
    c.set(0, 0, 0, 0, 0, 1);
    const down = patch(c, 0);
    c.set(0, 0, 0.12, 0, 0, 1);
    const up = patch(c, 0);
    c.set(0, 0, 0.9, 0, 0, 1);
    const high = patch(c, 0);
    expect(down.dark).toBeGreaterThan(0.3);
    expect(up.dark).toBeLessThan(down.dark);
    expect(up.dark).toBeGreaterThan(0);
    expect(up.wide).toBeGreaterThan(down.wide);
    expect(high.dark).toBe(0);
  });

  it("lies under the ball too, round, straight below it, and only when it is low", () => {
    const c = new Contacts(3);
    c.ball(2, 1, 0.12, 4);
    const down = patch(c, 2);
    expect([down.x, down.z]).toEqual([1, 4]);
    expect(down.wide).toBeCloseTo(down.long, 6);
    expect(down.wide).toBeLessThan(0.16);
    expect(down.dark).toBeGreaterThan(0.3);
    c.ball(2, 1, 0.3, 4);
    const up = patch(c, 2);
    expect(up.dark).toBeLessThan(down.dark);
    expect(up.wide).toBeGreaterThan(down.wide);
    c.ball(2, 1, 1.1, 4);
    expect(patch(c, 2).dark).toBe(0);
  });

  it("costs one draw for everyone", () => {
    const c = new Contacts(20);
    expect(c.mesh.count).toBe(20);
    expect(c.mesh.geometry.index!.count / 3).toBeLessThanOrEqual(2);
  });
});
