// The real athlete file, loaded in a test without a browser. It has no pictures inside it, so
// nothing here needs one.
import { readFileSync } from "node:fs";
import { type AnimationClip, type Group, MeshLambertMaterial, type Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DEFAULT_CLUBS } from "../../src/levels/teams";
import { AthleteModel } from "../../src/render/athlete";
import type { Prints } from "../../src/render/shirt";
import { Cast } from "../../src/render/cast";
import { lineupsOf } from "../../src/render/people";

interface Parsed {
  scene: Group;
  animations: AnimationClip[];
  asset: { extras?: unknown };
}

/** `prints` and `faces` are for a test that asks what becomes of the pictures: blank ones will do. */
export async function loadAthlete(prints?: Prints, faces?: Map<number, { map: Texture; lie: Texture }>): Promise<AthleteModel> {
  const bytes = readFileSync(new URL("../../public/models/athlete3.glb", import.meta.url));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const gltf = await new Promise<Parsed>((resolve, reject) => new GLTFLoader().parse(buffer, "", (g) => resolve(g as unknown as Parsed), reject));
  return AthleteModel.from(gltf, new MeshLambertMaterial(), prints, faces);
}

/** The two teams that play when nobody has chosen, on court, seen from the first one's side. */
export function castOf(model: AthleteModel, size: number): Cast {
  return new Cast(model, lineupsOf(DEFAULT_CLUBS, size, 0));
}
