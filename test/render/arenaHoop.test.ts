// The arena's basket is drawn at both ends in every picture, and again for its shadow. What that costs, and that nothing is lost by it.
import { Box3, Layers, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { ArenaHoop } from "../../src/render/arenaHoop";
import { SHADOW_ONLY } from "../../src/render/environment";

const triangles = (m: Mesh): number => (m.geometry.index?.count ?? m.geometry.getAttribute("position").count) / 3;

describe("the arena's basket", () => {
  const hoop = new ArenaHoop({ shot: { value: 24 }, game: { value: 90 }, buzz: { value: 0 } }, { value: null });
  const meshes: Mesh[] = [];
  hoop.group.traverse((o) => {
    if (o instanceof Mesh) meshes.push(o);
  });
  const body = meshes.reduce((a, b) => (triangles(b) > triangles(a) ? b : a));
  const thrown = meshes.filter((m) => m.castShadow);

  it("has a lighter shape for its shadow, as a player has", () => {
    expect(triangles(body)).toBeGreaterThan(5000);
    expect(body.castShadow).toBe(false);
    expect(thrown.length).toBe(2);
    expect(thrown.reduce((n, m) => n + triangles(m), 0)).toBeLessThan(1600);
  });

  it("throws the same shadow with it, and never shows it", () => {
    const unseen = new Layers();
    unseen.set(SHADOW_ONLY);
    const shade = thrown.filter((m) => m.layers.mask === unseen.mask);
    expect(shade.length).toBe(1);
    const real = new Box3().setFromObject(body, true);
    const dark = new Box3().setFromObject(shade[0] as Mesh, true);
    // A dot of the shadow is two centimetres across. These are the soft corners of a pad that leans.
    expect(dark.min.distanceTo(real.min)).toBeLessThan(0.05);
    expect(dark.max.distanceTo(real.max)).toBeLessThan(0.05);
  });
});
