// The people who watch, as they are handed to the graphics chip.
import type { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import { Color, SRGBColorSpace } from "three";
import { describe, expect, it } from "vitest";
import { bannersFor } from "../../src/levels/matchUp";
import { ArenaCrowd } from "../../src/render/arenaCrowd";
import { CrowdMood, HOME } from "../../src/render/crowdMood";
import { type Fan, Side, Worn } from "../../src/render/crowdSeats";

const fan = (side: Side, shirt: Fan["shirt"]): Fan => ({ x: 0, y: 0, z: 0, facing: 0, person: 0, side, shirt, light: 1, turn: 0.5, size: 1 });
const crowd = new ArenaCrowd([[fan(Side.Home, "#336699"), fan(Side.Home, Worn.Pale), fan(Side.Away, Worn.Main), fan(Side.Away, Worn.Dark)]]);
const mesh = crowd.group.children[0] as Mesh<InstancedBufferGeometry, ShaderMaterial>;
const worn = (): string[] => (mesh.material.uniforms.uFans!.value as Vector3[]).map((v) => `#${new Color().setRGB(v.x, v.y, v.z, SRGBColorSpace).getHexString()}`);

describe("the crowd's shirts", () => {
  it("are a colour of their own, or a place among the shades of the side they are for", () => {
    const shirts = mesh.geometry.getAttribute("aShirt");
    expect([shirts.getX(0), shirts.getY(0), shirts.getZ(0)].map((v) => Math.round(v * 255))).toEqual([0x33, 0x66, 0x99]);
    // Below nought: the first five are the person's own side, the next five the other.
    expect([1, 2, 3].map((i) => shirts.getX(i))).toEqual([-(1 + Worn.Pale), -(6 + Worn.Main), -(6 + Worn.Dark)]);
  });

  it("change with the teams, without a new crowd or a new program", () => {
    const { material, geometry } = mesh;
    const shades = material.uniforms.uFans!.value;
    const [mine, theirs] = bannersFor(["rhinos", "voltage"], 0);
    crowd.dress(mine.fans, theirs.fans);
    expect(worn()).toEqual([...mine.fans, ...theirs.fans]);
    const other = bannersFor(["frost", "cobras"], 1);
    crowd.dress(other[0].fans, other[1].fans);
    expect(worn()).toEqual([...other[0].fans, ...other[1].fans]);
    expect(mesh.material).toBe(material);
    expect(mesh.geometry).toBe(geometry);
    expect(material.uniforms.uFans!.value).toBe(shades);
    expect(material.version).toBe(0);
    expect((geometry.getAttribute("aShirt") as InstancedBufferAttribute).version).toBe(0);
  });

  it("say of those who never sit down that they do not", () => {
    const [seat, feet] = new ArenaCrowd([[fan(Side.Away, "#336699"), { ...fan(Side.Away, "#336699"), stands: true }]]).group.children.map((m) => (m as Mesh<InstancedBufferGeometry>).geometry.getAttribute("aWho")).flatMap((who) => [who.getY(0), who.getY(1)]);
    expect(seat).toBe(Side.Away);
    expect(feet).toBe(Side.Away + 8);
    expect(mesh.material.vertexShader).toContain("side > 8.0 - 0.5");
  });

  it("put the benches in the first shade of their own side", () => {
    expect(mesh.material.vertexShader).toContain("uFans[ side < 0.5 ? 0 : 5 ]");
  });
});

describe("what the crowd's mood tells the graphics chip", () => {
  const u = mesh.material.uniforms;
  const now = { live: true, attacking: 0, late: false, over: false, hoping: -1, line: -1, end: 0 };

  it("is how each side is glad, from where it came, and who waves", () => {
    const mood = new CrowdMood(true);
    mood.dunked(HOME, 2, 1, -12.6);
    for (let i = 0; i < 30; i++) mood.update(1 / 60, now);
    crowd.update(mood, 1 / 60, 0);
    const [mine, theirs] = u.uHow!.value as [Vector4, Vector4];
    expect(mine.toArray()).toEqual([mood.how[HOME].fists, mood.how[HOME].over, mood.how[HOME].awe, mood.how[HOME].jump]);
    expect(theirs.w).toBe(mood.how[1].jump);
    const from = (u.uFrom!.value as Vector4).toArray();
    expect(from.slice(0, 2)).toEqual([1, -12.6]);
    expect(from[2]).toBeCloseTo(0.5, 2);
    expect(from[3]).toBeGreaterThan(0);
    expect((u.uWas!.value as Vector2).x).toBeLessThan(0.1);

    mood.fouled(HOME);
    for (let i = 0; i < 300; i++) mood.update(1 / 60, { ...now, live: false, line: 1, end: 1 });
    crowd.update(mood, 1 / 60, 0);
    expect((u.uTease!.value as Vector2).toArray()).toEqual([1, 1]);
    expect(u.uWave!.value).toBe(-1);
    expect((u.uGripe!.value as Vector2).x).toBe(mood.gripe[0]);
  });

  it("has a use for each of them in the program", () => {
    const { vertexShader } = mesh.material;
    for (const name of ["uHow", "uFrom", "uWas", "uTease", "uWave", "uGripe"]) expect(vertexShader.split(name).length, name).toBeGreaterThan(2);
  });
});
