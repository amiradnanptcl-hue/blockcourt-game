// Each player's own body, cut from the one athlete file: the same points, but only the head that is theirs.
import type { BufferGeometry, SkinnedMesh } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { AthleteModel } from "../../src/render/athlete";
import { bodyOf, headOf, Part, partOf } from "../../src/render/look";
import { HEADS } from "../../src/render/people";
import { loadAthlete } from "./model";

let model: AthleteModel;
let meshes: BufferGeometry[];

beforeAll(async () => {
  model = await loadAthlete();
  meshes = model.info.lods.map((name) => (model.scene.getObjectByName(name) as SkinnedMesh).geometry);
});

/** What a body draws, from the corners of its triangles: which heads, and which parts besides. */
function drawn(body: BufferGeometry): { heads: number[]; parts: number[] } {
  const look = body.getAttribute("_look");
  const heads = new Set<number>();
  const parts = new Set<number>();
  const index = body.index!;
  for (let i = 0; i < index.count; i++) {
    const at = index.getX(i);
    const part = partOf(look.getX(at));
    if (part === Part.Head || part === Part.Mouth) heads.add(headOf(look.getW(at)));
    if (part !== Part.Head) parts.add(part);
  }
  const sorted = (s: Set<number>): number[] => [...s].sort((a, b) => a - b);
  return { heads: sorted(heads), parts: sorted(parts) };
}

describe("a player's own body", () => {
  it("has every one of its points marked as a part the game knows", () => {
    const known = new Set<number>(Object.values(Part));
    for (const mesh of meshes) {
      const look = mesh.getAttribute("_look");
      for (let i = 0; i < look.count; i++) expect(known.has(partOf(look.getX(i)))).toBe(true);
    }
  });

  it("comes from a file that holds ten heads, on every mesh", () => {
    for (const mesh of meshes) expect(drawn(mesh).heads).toEqual(Array.from({ length: HEADS }, (_, n) => n));
  });

  it("shows the head that is theirs and nobody else's, on the body that is everybody's", () => {
    for (const mesh of meshes) {
      const all = drawn(mesh);
      for (let head = 0; head < HEADS; head++) {
        const own = drawn(bodyOf(mesh, head));
        expect(own.heads).toEqual([head]);
        expect(own.parts).toEqual(all.parts);
      }
    }
  });

  it("shares its points with everyone else's, so ten heads cost one download and one copy", () => {
    for (const mesh of meshes) {
      const body = bodyOf(mesh, 2);
      for (const name of Object.keys(mesh.attributes)) expect(body.getAttribute(name)).toBe(mesh.getAttribute(name));
      expect(body.index).not.toBe(mesh.index);
    }
  });

  it("stays inside the phone's budget with any head on", () => {
    const most = meshes.map((mesh) => Math.max(...Array.from({ length: HEADS }, (_, head) => bodyOf(mesh, head).index!.count / 3)));
    // The close one has a face that moves and a mouth to open. For no more than six at once: see MOST_NEAR in cast.ts.
    expect(most[0]).toBeLessThanOrEqual(15_400);
    expect(most[1]).toBeLessThanOrEqual(5_400);
    expect(most[2]).toBeLessThanOrEqual(1_500);
  });
});
