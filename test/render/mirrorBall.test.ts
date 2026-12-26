// The ball as the varnish throws it back: as far under the floor as the ball is over it.
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { mirrorBall } from "../../src/render/mirrorCast";
import { BALL_RADIUS } from "../../src/sim/constants";

describe("the ball in the floor", () => {
  it("hangs straight under the ball, upside down", () => {
    const below = mirrorBall();
    below.set(new Vector3(2, 1.5, -3));
    below.mesh.updateMatrixWorld(true);
    const top = new Vector3(0, BALL_RADIUS, 0).applyMatrix4(below.mesh.matrixWorld);
    expect([top.x, top.y, top.z]).toEqual([2, -1.5 - BALL_RADIUS, -3]);
  });

  it("is a light thing to draw, and is drawn with the players it is among", () => {
    const { mesh } = mirrorBall();
    expect((mesh.geometry.index?.count ?? 0) / 3).toBeLessThan(260);
    expect((mesh.material as { transparent: boolean }).transparent).toBe(true);
  });
});
