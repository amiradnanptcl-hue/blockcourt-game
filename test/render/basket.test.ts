// What a basket does while the ball is on its way through it and while somebody hangs on it, at every place there is.
import { Mesh, type ShaderMaterial, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { level1 } from "../../src/levels/level1";
import { ArenaHoop } from "../../src/render/arenaHoop";
import type { Basket } from "../../src/render/basket";
import { Hoop } from "../../src/render/hoop";
import { NET_COLUMNS, NET_ROWS } from "../../src/render/net";
import { BACKBOARD_BOTTOM, BACKBOARD_FACE_Z, BACKBOARD_HEIGHT, BALL_RADIUS, RIM_HEIGHT, RIM_INNER_RADIUS, RIM_TUBE_RADIUS } from "../../src/sim/constants";

const FRAME = 1 / 60;

/** There is no page here: a picture that would be painted is not. */
function canvas(): object {
  const it = { width: 0, height: 0, getContext: () => g };
  const kept: Record<string, unknown> = { createRadialGradient: () => ({ addColorStop: () => {} }), createLinearGradient: () => ({ addColorStop: () => {} }) };
  const g = new Proxy(kept, { get: (all, name) => (name in all ? all[name as string] : () => {}), set: (all, name, value) => ((all[name as string] = value), true) });
  return it;
}
beforeEach(() => void vi.stubGlobal("document", { createElement: canvas }));
afterEach(() => void vi.unstubAllGlobals());

const KINDS: Record<string, () => Basket> = {
  "in the arena": () => new ArenaHoop({ shot: { value: 24 }, game: { value: 90 }, buzz: { value: 0 } }, { value: null }),
  "out of doors": () => new Hoop(level1.court),
};

const netOf = (b: Basket): Mesh => b.group.getObjectByName("net") as Mesh;
const knots = (b: Basket): Float32Array => (netOf(b).material as ShaderMaterial).uniforms["uKnots"]!.value as Float32Array;
/** Where a place on the ring or the board is now, in the basket's own terms. */
function placeOf(b: Basket, x: number, y: number, z: number): Vector3 {
  b.group.updateMatrixWorld(true);
  const ring = netOf(b).parent!;
  return new Vector3(x, y - RIM_HEIGHT, z - BACKBOARD_FACE_Z).applyMatrix4(ring.matrixWorld);
}

for (const [where, make] of Object.entries(KINDS)) {
  describe(`a basket ${where}`, () => {
    it("has a net of cord, which the ball pushes out of its way, and which jumps as it lets the ball go", () => {
      const b = make();
      const rest = Float32Array.from(knots(b));
      let wide = 0;
      for (let y = 0.4; y > -1.2; y -= 5 * FRAME) {
        b.update(FRAME, 0.04, RIM_HEIGHT + y, 0);
        const at = knots(b);
        for (let i = NET_COLUMNS * 3; i < at.length; i += 3) expect(Math.hypot(at[i]! - 0.04, at[i + 1]! - y, at[i + 2]!), `a cord in the ball at ${y.toFixed(2)}`).toBeGreaterThan(BALL_RADIUS * 0.8);
        const hem = (NET_ROWS - 1) * NET_COLUMNS * 3;
        for (let i = hem; i < at.length; i += 3) wide = Math.max(wide, Math.hypot(at[i]!, at[i + 2]!));
      }
      expect(wide).toBeGreaterThan(BALL_RADIUS);
      let jump = 0;
      for (let t = 0; t < 0.5; t += FRAME) {
        b.update(FRAME, 0, 0.12, 0);
        jump = Math.max(jump, knots(b)[knots(b).length - 2]! - rest[rest.length - 2]!);
      }
      expect(jump, "the hem flies up").toBeGreaterThan(0.05);
    });

    it("dips with its whole stand under somebody who hangs on it, and swings until it is still again", () => {
      const b = make();
      const top = (): Vector3 => placeOf(b, 0, BACKBOARD_BOTTOM + BACKBOARD_HEIGHT, BACKBOARD_FACE_Z);
      const was = top();
      b.hang(1 / 6);
      let down = 0;
      let up = 0;
      for (let t = 0; t < 1; t += FRAME) {
        b.update(FRAME, 0, 0.12, 6);
        const now = top();
        down = Math.max(down, was.y - now.y);
        up = Math.max(up, now.y - was.y);
        // What the hand has to follow is where the iron really is.
        const front = RIM_INNER_RADIUS + RIM_TUBE_RADIUS;
        const iron = placeOf(b, 0, RIM_HEIGHT, front);
        expect(iron.y).toBeCloseTo(RIM_HEIGHT - b.sunk - b.bent * (front - BACKBOARD_FACE_Z), 2);
        expect(iron.z).toBeCloseTo(front + b.leant, 2);
      }
      expect(down).toBeGreaterThan(0.015);
      expect(down).toBeLessThan(0.08);
      expect(up).toBeGreaterThan(0.008);
      for (let t = 0; t < 2.5; t += FRAME) b.update(FRAME, 0, 0.12, 6);
      expect(top().distanceTo(was)).toBe(0);
      expect([b.bent, b.sunk, b.leant]).toEqual([0, 0, 0]);
    });

    it("goes out of the way with its net, and comes back with it", () => {
      const b = make();
      const seen = (): number => (netOf(b).material as ShaderMaterial).uniforms["uFade"]!.value as number;
      expect(seen()).toBe(1);
      b.show(false, 0.1);
      expect(seen()).toBeLessThan(0.6);
      b.show(false, 1);
      expect(b.group.visible).toBe(false);
      b.show(true, 1);
      expect(b.group.visible).toBe(true);
      expect(seen()).toBe(1);
    });
  });
}
