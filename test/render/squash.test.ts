// The ball gives where it is hit, and is round again at once.
import { Matrix4, Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Squash } from "../../src/render/squash";

/** How long the ball is along `way`, as a share of what it is at rest. */
function along(q: Squash, x: number, y: number, z: number): number {
  const spun = new Object3D();
  spun.quaternion.set(0.3, 0.5, -0.2, 0.7).normalize();
  spun.updateMatrix();
  const m = new Matrix4();
  q.shape(m, spun.quaternion);
  // The furthest any point of the ball reaches that way.
  const p = new Vector3();
  let most = 0;
  for (let i = 0; i < 4000; i++) {
    const v = 1 - (2 * (i + 0.5)) / 4000;
    const r = Math.sqrt(1 - v * v);
    p.set(r * Math.cos(i * 2.39996), v, r * Math.sin(i * 2.39996)).applyMatrix4(m);
    most = Math.max(most, p.x * x + p.y * y + p.z * z);
  }
  return most;
}

describe("the give in the ball", () => {
  it("is flatter the way it was hit and wider across, by a little, and round again within a tenth of a second", () => {
    const q = new Squash();
    q.hit(0, 1, 0, 6);
    let least = 1;
    let wide = 1;
    for (let t = 0; t < 0.1; t += 1 / 240) {
      q.update(1 / 240);
      least = Math.min(least, along(q, 0, 1, 0));
      wide = Math.max(wide, along(q, 1, 0, 0));
    }
    expect(least).toBeLessThan(0.93);
    expect(least).toBeGreaterThan(0.84);
    expect(wide).toBeGreaterThan(1.02);
    expect(along(q, 0, 1, 0)).toBeCloseTo(1, 3);
    expect(q.on).toBe(false);
  });

  it("gives the way of the ring or the board when it hits that, however the ball is turned", () => {
    const q = new Squash();
    q.hit(0.6, 0, 0.8, 6);
    q.update(1 / 90);
    expect(along(q, 0.6, 0, 0.8)).toBeLessThan(0.95);
    expect(along(q, 0, 1, 0)).toBeGreaterThan(1.01);
  });

  it("gives less to a softer hit, and nothing to a touch", () => {
    const at = (speed: number): number => {
      const q = new Squash();
      q.hit(0, 1, 0, speed);
      q.update(1 / 90);
      return along(q, 0, 1, 0);
    };
    expect(at(3)).toBeGreaterThan(at(6));
    expect(at(3)).toBeLessThan(0.985);
    expect(at(0.8)).toBeCloseTo(1, 3);
    // However hard it is hit it is still a ball.
    expect(at(40)).toBeGreaterThan(0.84);
  });

  it("is not lost between two pictures of a slow phone", () => {
    const q = new Squash();
    q.hit(0, 1, 0, 6);
    q.update(1 / 30);
    expect(along(q, 0, 1, 0)).toBeLessThan(0.97);
  });
});
