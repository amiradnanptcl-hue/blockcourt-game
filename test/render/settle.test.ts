// How the parts of ten bodies are put in their places, once a picture and no more. Three can do it
// alone, and goes over every finger of everyone each time it is asked. That was the dearest thing
// in a picture on a slow phone, so what it may cost is held to here, and that nothing is left behind.
import { Euler, Matrix4, type Mesh, MeshDepthMaterial, Object3D, Scene, type SkinnedMesh, Vector3 } from "three";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { demoRules } from "../../src/levels/fiveASide";
import type { AthleteModel } from "../../src/render/athlete";
import type { Cast } from "../../src/render/cast";
import { settle, settleAll } from "../../src/render/settle";
import { Match } from "../../src/sim/match/match";
import { castOf, loadAthlete } from "./model";

let model: AthleteModel;
beforeAll(async () => {
  model = await loadAthlete();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Where a part is, worked out from nothing but how it and all it hangs on are placed and turned. */
function placed(o: Object3D): Matrix4 {
  const own = new Matrix4().compose(o.position, o.quaternion, o.scale);
  return o.parent ? placed(o.parent).multiply(own) : own;
}
function furthest(a: Matrix4, b: Matrix4): number {
  return Math.max(...a.elements.map((v, i) => Math.abs(v - (b.elements[i] as number))));
}

/** A match between two computer teams, drawn at 60 pictures a second. */
function playing(seed = 23): { cast: Cast; scene: Scene; go(pictures: number, each?: () => void): void } {
  const m = new Match(seed, demoRules());
  const cast = castOf(model, 5);
  const scene = new Scene();
  scene.add(cast.group);
  const ball = new Vector3();
  const eye = new Vector3(0, 6, 12);
  return {
    cast,
    scene,
    go(pictures, each) {
      for (let i = 0; i < pictures; i++) {
        m.step();
        m.step();
        cast.update(m.state, 1, 1 / 60, ball.set(m.state.ball.x, m.state.ball.y, m.state.ball.z), eye);
        each?.();
      }
    },
  };
}

describe("where the parts of a body are", () => {
  it("is right for every bone, finger and mesh as soon as everyone is posed", () => {
    const { cast, go } = playing();
    let seen = 0;
    let picture = 0;
    go(900, () => {
      if (picture++ % 45) return;
      for (let i = 0; i < 10; i++) {
        cast.athlete(i).root.traverse((o) => {
          expect(furthest(o.matrixWorld, placed(o)), `${o.name} of player ${i}, picture ${picture}`).toBeLessThan(1e-5);
          const skin = o as SkinnedMesh;
          if (!skin.isSkinnedMesh) return;
          expect(furthest(skin.bindMatrixInverse, placed(o).invert()), `${o.name} of player ${i}, undone`).toBeLessThan(1e-5);
          seen++;
        });
      }
    });
    expect(seen).toBe(20 * 10 * 3);
  });

  it("costs a picture a few dozen steps, not thousands", () => {
    const { scene, cast, go } = playing();
    go(120);
    const walked = vi.spyOn(Object3D.prototype, "updateMatrixWorld");
    const angles = vi.spyOn(Euler.prototype, "setFromQuaternion");
    // Everyone is posed, and then the picture is drawn.
    go(1, () => scene.updateMatrixWorld());
    expect(walked.mock.calls.length).toBeLessThan(50);
    expect(angles.mock.calls.length).toBeLessThan(50);
    // Looking for what there is to draw, the drawing does not go through the bones either.
    let met = 0;
    cast.group.traverseVisible(() => void met++);
    expect(met).toBeLessThan(50);
  });

  it("can still be asked of three, for whoever moves a body by hand", () => {
    const { cast, go } = playing();
    go(30);
    const { root, head } = cast.athlete(3);
    root.position.x += 2;
    root.updateMatrixWorld(true);
    expect(furthest(head.matrixWorld, placed(head))).toBeLessThan(1e-5);
  });

  it("leaves the fingers for later unless they are asked for", () => {
    const athlete = model.spawn();
    athlete.root.updateMatrixWorld(true);
    const { lower, end } = athlete.arms.l;
    const finger = athlete.fingers.l;
    const was = finger.matrixWorld.clone();
    lower.rotateX(0.5);
    settle(lower);
    expect(furthest(end.matrixWorld, placed(end))).toBeLessThan(1e-5);
    expect(furthest(finger.matrixWorld, was)).toBe(0);
    settleAll(end);
    expect(furthest(finger.matrixWorld, placed(finger))).toBeLessThan(1e-5);
  });

  it("is left to three for a body it has not been told about", () => {
    const top = new Object3D();
    const end = new Object3D();
    end.position.y = 1;
    top.add(end);
    top.rotateZ(1);
    settle(top);
    expect(furthest(end.matrixWorld, placed(end))).toBeLessThan(1e-9);
  });
});

it("nobody is measured point by point the first time they are drawn", () => {
  const { cast } = playing();
  let seen = 0;
  for (const all of [cast.group, cast.mirror]) {
    all.traverse((o) => {
      const skin = o as SkinnedMesh;
      if (!skin.isSkinnedMesh) return;
      // Three only wants to know how far away it is, and works that out from every point and its bones if nobody says.
      expect(skin.boundingSphere, `${skin.name}`).not.toBeNull();
      expect(skin.boundingSphere?.center.y).toBeCloseTo(1, 0);
      seen++;
    });
  }
  expect(seen).toBe(40);
});

it("the shadows of all ten are made with one surface of their own, so none has to be looked up twice a picture", () => {
  const { cast } = playing();
  const surfaces = new Set<unknown>();
  for (let i = 0; i < 10; i++) surfaces.add((cast.athlete(i).coarse as Mesh).customDepthMaterial);
  expect(surfaces.size).toBe(1);
  expect([...surfaces][0]).toBeInstanceOf(MeshDepthMaterial);
});
