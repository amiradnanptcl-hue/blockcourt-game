// The street round the court is made outside the game, by tools/art/street_set.py from the plan in
// src/render/streetPlan.ts. These tests hold the plan to the simulation, and the file that was made
// to the plan and to the level: if a measurement or the sun is changed in the game and the street is
// not built again, they fail.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Color } from "three";
import { describe, expect, it } from "vitest";
import { streetMatch } from "../src/levels/streetMatch";
import { AVENUE, BENCHES, CAR_WIDE, CARS, CROSS, LAMPS, LANES, LOT, PARKED, RAILWAY, ROAD_Y, SEATS, SHADE, SIDE, SIGNALS, STACK, TABLE, TREES, WALL } from "../src/render/streetPlan";
import { squeeze } from "../src/render/streetGround";
import { HALF_LENGTH, HALF_WIDTH, HOOP_Z } from "../src/sim/match/court";

const MODELS = join(__dirname, "..", "public", "models");
const PICTURES = ["sky", "ground", "shade", "light", "sheet", "cut", "wall", "wire"].map((name) => `street_${name}.webp`);

interface Accessor {
  count: number;
  min?: number[];
  max?: number[];
}
interface StreetFile {
  asset: { extras: { sun: number[]; lamps: [number, number, number, number, string][]; wires: number[][][]; shade: [x: number, z: number, u: number, v: number][] } };
  nodes: { name: string; mesh: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: Accessor[];
}

/** The description at the head of a .glb file. */
function describeGlb(path: string): StreetFile {
  const bytes = readFileSync(path);
  expect(bytes.toString("latin1", 0, 4)).toBe("glTF");
  const length = bytes.readUInt32LE(12);
  expect(bytes.toString("latin1", 16, 20)).toBe("JSON");
  return JSON.parse(bytes.toString("utf8", 20, 20 + length)) as StreetFile;
}

const file = describeGlb(join(MODELS, "street_set.glb"));
const made = file.asset.extras;
const primitive = (name: string) => file.meshes[file.nodes.find((n) => n.name === name)?.mesh ?? -1]?.primitives[0];
const triangles = (name: string): number => (file.accessors[primitive(name)?.indices ?? -1]?.count ?? Number.NaN) / 3;

/** Whether a place is on a road, by the plan. */
function onRoad(x: number, z: number): boolean {
  const across = Math.abs(z) > CROSS.kerb && Math.abs(z) < CROSS.far && Math.abs(x) < CROSS.x;
  const avenue = Math.abs(x) < AVENUE.road && z < -CROSS.kerb && z > AVENUE.end;
  const side = x < SIDE.kerb && x > SIDE.far && Math.abs(z) < CROSS.far;
  return across || avenue || side;
}

describe("the plan of the street", () => {
  it("leaves room to run out of play on every side of the court, inside the cage", () => {
    expect(LOT.x).toBeGreaterThan(HALF_WIDTH + 2);
    expect(LOT.z).toBeGreaterThan(HOOP_Z + 2.5);
    expect(LOT.z).toBeGreaterThan(HALF_LENGTH + 2.5);
    expect(SEATS.x - HALF_WIDTH).toBeGreaterThan(1.8);
    expect(-HALF_WIDTH - BENCHES.x).toBeGreaterThan(1.8);
    expect(-HALF_WIDTH - TABLE.x).toBeGreaterThan(1.8);
  });

  it("has the seats' last row in front of the wall and not in it", () => {
    expect(SEATS.x + SEATS.rows * SEATS.deep).toBeLessThan(WALL.x);
  });

  it("parks cars at a kerb, out of the way of those that drive", () => {
    for (const [x, z, way, kind] of PARKED) {
      expect(Object.values(CARS)).toContain(kind);
      expect(onRoad(x, z), `${x}, ${z}`).toBe(true);
      const along = way % 180 === 90;
      for (const lane of along ? [...Object.values(LANES.north), ...Object.values(LANES.south)] : Object.values(LANES.avenue)) {
        const off = along ? Math.abs(z - lane) : Math.abs(z) > CROSS.far ? Math.abs(x - lane) : 9;
        expect(off, `${x}, ${z} and the lane at ${lane}`).toBeGreaterThan(CAR_WIDE);
      }
    }
  });

  it("stands nothing in a road that would be driven into", () => {
    for (const [x, z] of [...LAMPS, ...TREES]) expect(onRoad(x, z), `${x}, ${z}`).toBe(false);
    for (const one of SIGNALS) expect(onRoad(one.x, one.z), one.name).toBe(false);
    for (const lane of Object.values(LANES.north)) expect(Math.abs(STACK.z - lane)).toBeGreaterThan(CAR_WIDE / 2 + 0.36);
    for (const lanes of [LANES.north, LANES.south, LANES.avenue]) {
      const [a = 0, b = 0] = Object.values(lanes);
      expect(Math.abs(a - b)).toBeGreaterThan(CAR_WIDE);
    }
  });

  it("carries the railway over the south street, clear of whoever drives under it", () => {
    expect(RAILWAY.z0).toBeGreaterThan(CROSS.kerb);
    expect(RAILWAY.z1).toBeLessThan(CROSS.far);
    expect(RAILWAY.under - ROAD_Y).toBeGreaterThan(4.5);
    for (const lane of Object.values(LANES.south)) {
      expect(lane - 1).toBeGreaterThan(RAILWAY.z0 + 0.4);
      expect(lane + 1).toBeLessThan(RAILWAY.z1 - 0.4);
    }
  });

  it("keeps the near half of the picture of light for the court and what is next to it", () => {
    expect(squeeze(0, SHADE.x)).toBe(0.5);
    expect(squeeze(SHADE.x.fine, SHADE.x)).toBeCloseTo(0.5 + SHADE.x.share / 2, 6);
    expect(squeeze(-SHADE.z.far, SHADE.z)).toBe(0);
    expect(squeeze(900, SHADE.z)).toBe(1);
    expect(SHADE.x.fine).toBeGreaterThan(LOT.x);
    expect(SHADE.z.fine).toBeGreaterThan(LOT.z);
  });
});

describe("the street's file", () => {
  it("was lit from where the level's sun stands", () => {
    const [x, y, z] = streetMatch.light.sunFrom;
    const far = Math.hypot(x, y, z);
    [x / far, y / far, z / far].forEach((v, i) => expect(made.sun[i]).toBeCloseTo(v, 3));
  });

  it("laid the light on the ground out as the game reads it", () => {
    expect(made.shade.length).toBeGreaterThan(5);
    for (const [x, z, u, v] of made.shade) {
      expect(squeeze(x, SHADE.x), `x ${x}`).toBeCloseTo(u, 4);
      expect(1 - squeeze(z, SHADE.z), `z ${z}`).toBeCloseTo(v, 4);
    }
  });

  it("holds the whole lot, flat and as high as the court", () => {
    const at = file.accessors[primitive("lot")?.attributes.POSITION ?? -1];
    expect(at?.min?.[0]).toBeCloseTo(-LOT.x, 3);
    expect(at?.max?.[0]).toBeCloseTo(WALL.x, 3);
    expect(at?.min?.[2]).toBeCloseTo(-LOT.z, 3);
    expect(at?.max?.[2]).toBeCloseTo(LOT.z, 3);
    expect(at?.min?.[1]).toBe(0);
    expect(at?.max?.[1]).toBe(0);
  });

  it("has everything the game asks of it", () => {
    for (const name of ["set", "railway", "wall", "cut", "track", "wire", "lot", "ground", "cab", "car", "van", "carriage"]) expect(triangles(name), name).toBeGreaterThan(0);
    expect(made.lamps).toHaveLength(LAMPS.length);
    expect(made.wires.length).toBeGreaterThan(0);
  });

  it("stays inside what a venue may cost", () => {
    const all = file.nodes.reduce((sum, n) => sum + triangles(n.name), 0);
    expect(all).toBeLessThanOrEqual(45_000);
    const names = ["street_set.glb", ...PICTURES];
    for (const name of names) expect(existsSync(join(MODELS, name)), name).toBe(true);
    const bytes = names.reduce((sum, name) => sum + statSync(join(MODELS, name)).size, 0);
    expect(bytes).toBeLessThanOrEqual(4.6 * 1024 * 1024);
  });
});

describe("the street court's light on a player", () => {
  // Light on a side of the body that stands upright, as a three.js Lambert surface gets it:
  // half sky and half ground from the hemisphere, the even bounce, and the sun by its angle.
  const brightness = (hex: string, strength: number): number => {
    const c = new Color(hex);
    return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * strength;
  };
  const l = streetMatch.light;
  const fill =
    0.5 * (brightness(l.hemiSky, l.hemiIntensity) + brightness(l.hemiGround, l.hemiIntensity)) +
    brightness(l.bounce ?? "#000000", l.bounceIntensity ?? 0);
  const [x, y, z] = l.sunFrom;
  const facingTheSun = Math.hypot(x, z) / Math.hypot(x, y, z);
  const lit = fill + brightness(l.sun, l.sunIntensity) * facingTheSun;

  it("leaves the side turned from the sun readable on a phone", () => {
    // Without the bounce this is under a quarter, and dark skin there tone-maps to black.
    expect(fill / lit).toBeGreaterThan(1 / 3);
  });

  it("still lets the sun shape the body", () => {
    expect(fill / lit).toBeLessThan(2 / 3);
  });
});
