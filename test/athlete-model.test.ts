// Checks the built athlete files that ship in public/. Rebuild them with `npm run art:athlete`
// and `npm run art:motion`.
import { readFileSync, statSync } from "node:fs";
import { type AnimationClip, Box3, type BufferGeometry, type Group, type KeyframeTrack, Quaternion, type SkinnedMesh, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";
import type { AthleteInfo, ClipInfo } from "../src/render/athlete";
import { bodyOf, headOf, Part, partOf } from "../src/render/look";
import { HEADS } from "../src/render/people";
import { REACTIONS } from "../src/render/reactions";
import { BADGES } from "../src/render/shirt";
import { BALL_RADIUS, RIM_HEIGHT } from "../src/sim/constants";
import { type Carry, carried, DUNK_DROP, DUNK_GRAB, Kind, rise, timing } from "../src/sim/finish";

interface Loaded {
  scene: Group;
  animations: AnimationClip[];
  asset: { extras?: unknown };
}

const file = (name: string): URL => new URL(`../public/models/${name}`, import.meta.url);

const SHOTS = ["jump_shot", "pull_up", "free_throw", "layup", "dunk", "slam"];
/** The ways of finishing at the basket, which are built to the simulation's own numbers. */
const FINISHES = { layup: Kind.Layup, dunk: Kind.Dunk, slam: Kind.Slam } as const;
/** One bounce each: two that repeat, and two that take the ball from the right hand to the left. */
const DRIBBLES = ["dribble_run", "dribble_stand", "cross", "legs"];
/** Held in one hand and then the other, all the way round. */
const ROUND = ["spin"];
/** Waiting: standing, set to defend, and with the ball in both hands. */
const WAITING = ["stand", "guard", "ready"];
const WITHOUT_A_BALL = ["slide", "run", "walk", "jog", "backpedal", "stand", "guard", ...REACTIONS];
/** With the ball in both hands for some of it: held ready, caught, brought down and passed. */
const HOLDING = ["ready", "catch", "rebound", "pass"];

let model: Loaded;
let close: SkinnedMesh;
let far: SkinnedMesh;
/** The lightest: what a shadow and a reflection are made from. */
let least: SkinnedMesh;
let info: AthleteInfo;

const clip = (name: string): ClipInfo => {
  const found = info.clips[name];
  if (!found) throw new Error(`No clip ${name}`);
  return found;
};

const trackOf = (name: string, track: string): KeyframeTrack => {
  const found = model.animations.find((c) => c.name === name)?.tracks.find((t) => t.name === track);
  if (!found) throw new Error(`No ${track} in ${name}`);
  return found;
};

/** How every bone is turned before any clip is played. */
const rest = new Map<string, Quaternion>();

/** Puts the skeleton in the pose of one key of a clip. */
function posed(name: string, key: number): void {
  for (const track of model.animations.find((c) => c.name === name)!.tracks) {
    const bone = model.scene.getObjectByName(track.name.slice(0, track.name.lastIndexOf(".")))!;
    if (track.name.endsWith(".quaternion")) bone.quaternion.fromArray(track.values, key * 4);
    else bone.position.fromArray(track.values, key * 3);
  }
  model.scene.updateMatrixWorld(true);
}

/** Where a clip has the ball at one of its keys, with the skeleton in the pose that goes with it. */
function ballAt(name: string, key: number): Vector3 {
  posed(name, key);
  return new Vector3().setFromMatrixPosition(model.scene.getObjectByName("ball")!.matrixWorld);
}

beforeAll(async () => {
  const bytes = readFileSync(file("athlete3.glb"));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  model = await new Promise<Loaded>((resolve, reject) => new GLTFLoader().parse(buffer, "", (g) => resolve(g as unknown as Loaded), reject));
  info = model.asset.extras as AthleteInfo;
  close = model.scene.getObjectByName(info.lods[0]) as SkinnedMesh;
  far = model.scene.getObjectByName(info.lods[1]) as SkinnedMesh;
  least = model.scene.getObjectByName(info.lods[2]) as SkinnedMesh;
  for (const bone of close.skeleton.bones) rest.set(bone.name, bone.quaternion.clone());
});

describe("the athlete file", () => {
  it("stays inside the phone budget", () => {
    // Ten athletes, a venue and a crowd have to fit in 200,000 triangles. These hold all ten heads
    // at once. What one player draws of them is counted in test/render/look.test.ts.
    expect(close.geometry.index!.count / 3).toBeLessThanOrEqual(51_000);
    expect(far.geometry.index!.count / 3).toBeLessThanOrEqual(12_000);
    expect(least.geometry.index!.count / 3).toBeLessThanOrEqual(3_400);
    expect(close.skeleton.bones.length).toBeLessThanOrEqual(60);
    expect(far.skeleton.bones.length).toBe(close.skeleton.bones.length);
    expect(least.skeleton.bones.length).toBe(close.skeleton.bones.length);
    const bytes = ["athlete3.glb", "athlete.webp", "athlete_kit.webp", "athlete_lie.webp", "athlete_marks.webp"].reduce((sum, name) => sum + statSync(file(name)).size, 0);
    // Before they are packed for the way: that is under half of it, and tools/check-size.mjs weighs the whole of what a phone loads first.
    expect(bytes).toBeLessThanOrEqual(3.25 * 1024 * 1024);
    for (let head = 0; head < HEADS; head++) expect(statSync(file(`head_${head}.webp`)).size + statSync(file(`head_${head}_lie.webp`)).size, `head ${head}`).toBeLessThanOrEqual(110 * 1024);
    // Eight teams on one drawing of a kit: its map, and one sheet of names, crests, numbers and patterns.
    expect(statSync(file("athlete_kit.webp")).size).toBeLessThanOrEqual(64 * 1024);
    expect(statSync(file("athlete_marks.webp")).size).toBeLessThanOrEqual(190 * 1024);
  });

  it("marks which part each of its points belongs to, and how far down an arm or how loose it is", () => {
    for (const mesh of [close, far, least]) {
      const look = mesh.geometry.getAttribute("_look");
      const position = mesh.geometry.getAttribute("position");
      expect(look, mesh.name).toBeDefined();
      let bare = 0;
      let body = 0;
      let out = 0;
      let low = 0;
      let foot = 0;
      for (let i = 0; i < look.count; i++) {
        const part = partOf(look.getX(i));
        if (part !== Part.Head) body++;
        if (position.getY(i) < position.getY(low)) low = i;
        if (position.getX(i) > position.getX(out)) out = i;
        if (part === Part.Skin) {
          bare++;
          // An arm is measured from the shoulder down. A leg is not an arm.
          if (position.getY(i) < 0.75) foot = Math.max(foot, look.getY(i));
        }
      }
      expect(partOf(look.getX(out)), "a fingertip").toBe(Part.Skin);
      expect(look.getY(out), "a fingertip").toBe(1);
      expect(foot, "a leg").toBe(0);
      expect(partOf(look.getX(low)), "a sole").toBe(Part.Shoes);
      expect(bare / body).toBeGreaterThan(0.2);
      expect(bare / body).toBeLessThan(0.75);
    }
  });

  it("sews every head on to the neck: no gap, no crease, and the same bones on both sides of the seam", () => {
    for (const mesh of [close, far, least]) {
      const at = mesh.geometry.getAttribute("position");
      const way = mesh.geometry.getAttribute("normal");
      const bone = mesh.geometry.getAttribute("skinIndex");
      const pull = mesh.geometry.getAttribute("skinWeight");
      const where = (i: number): string => [at.getX(i), at.getY(i), at.getZ(i)].map((v) => Math.round(v * 2e4)).join();
      /** The edges only one triangle has, by the places of their two ends. A seam in the picture is no edge: both sides of it are in one place. */
      const open = (body: BufferGeometry, wanted: (i: number) => boolean): Map<string, number[]> => {
        const seen = new Map<string, number[]>();
        const index = body.index!;
        for (let t = 0; t < index.count; t += 3) {
          const three = [index.getX(t), index.getX(t + 1), index.getX(t + 2)] as const;
          if (!wanted(three[0])) continue;
          for (const [a, b] of [[three[0], three[1]], [three[1], three[2]], [three[2], three[0]]] as const) {
            const key = [where(a), where(b)].sort().join(" ");
            if (seen.has(key)) seen.set(key, []);
            else seen.set(key, [a, b]);
          }
        }
        for (const [key, ends] of seen) if (ends.length === 0) seen.delete(key);
        return seen;
      };
      const looks = mesh.geometry.getAttribute("_look");
      const neck = open(mesh.geometry, (i) => partOf(looks.getX(i)) === Part.Skin);
      const bones = (i: number): Map<number, number> => {
        const held = new Map<number, number>();
        for (const k of ["getX", "getY", "getZ", "getW"] as const) if (pull[k](i) > 0) held.set(bone[k](i), (held.get(bone[k](i)) ?? 0) + pull[k](i));
        return held;
      };
      for (let head = 0; head < HEADS; head++) {
        // The mouth is open to the inside of the head, where nobody looks.
        const rim = open(bodyOf(mesh.geometry, head), (i) => partOf(looks.getX(i)) >= Part.Head);
        for (const [key, ends] of rim) if (ends.every((i) => at.getY(i) > 1.75 && at.getZ(i) > 0.08 && Math.abs(at.getX(i)) < 0.04)) rim.delete(key);
        expect(rim.size, `${mesh.name} head ${head}`).toBeGreaterThan(15);
        for (const [key, ends] of rim) {
          const under = neck.get(key);
          expect(under, `${mesh.name} head ${head}: a hole at ${key}`).toBeDefined();
          for (const i of ends) {
            const j = under!.find((n) => where(n) === where(i))!;
            expect(way.getX(i) * way.getX(j) + way.getY(i) * way.getY(j) + way.getZ(i) * way.getZ(j), "which way it faces").toBeGreaterThan(0.99);
            const [mine, theirs] = [bones(i), bones(j)];
            for (const b of new Set([...mine.keys(), ...theirs.keys()])) expect(Math.abs((mine.get(b) ?? 0) - (theirs.get(b) ?? 0)), `bone ${b}`).toBeLessThan(0.03);
            // And as it swells with the player's build, the seam goes with it.
            expect(Math.abs(looks.getZ(i) - looks.getZ(j))).toBeLessThan(0.02);
          }
        }
      }
    }
  });

  describe("a face that moves", () => {
    /** How far a point goes for the whole of one look, in metres. */
    const goes = (k: number, i: number, out: Vector3): Vector3 => {
      const feel = close.geometry.getAttribute(`_feel_${k}`);
      return out.set(feel.getX(i), feel.getY(i), feel.getZ(i)).multiplyScalar(info.feels[k] as number);
    };
    const [SHOUT, SMILE, SORRY, BLINK] = [0, 1, 2, 3] as const;
    const a = new Vector3();
    const b = new Vector3();

    it("has four looks on the close mesh, and none where nobody could see them", () => {
      expect(info.feels).toHaveLength(4);
      for (let k = 0; k < 4; k++) {
        const feel = close.geometry.getAttribute(`_feel_${k}`);
        expect([feel.itemSize, feel.normalized]).toEqual([4, true]);
        for (const mesh of [far, least]) expect(mesh.geometry.getAttribute(`_feel_${k}`)).toBeUndefined();
      }
    });

    it("moves nothing but the face: the body and the foot of the neck stay where the bones put them", () => {
      const look = close.geometry.getAttribute("_look");
      const at = close.geometry.getAttribute("position");
      for (let i = 0; i < look.count; i++) {
        const part = partOf(look.getX(i));
        if ((part === Part.Head || part === Part.Mouth) && at.getY(i) > 1.68) continue;
        for (let k = 0; k < 4; k++) expect(goes(k, i, a).length(), `point ${i}, look ${k}`).toBe(0);
      }
    });

    it("opens the mouth for a shout and a smile, keeps it shut for the rest, and tears nothing anywhere else", () => {
      const look = close.geometry.getAttribute("_look");
      const at = close.geometry.getAttribute("position");
      for (let head = 0; head < HEADS; head++) {
        const spots = new Map<string, number[]>();
        for (let i = 0; i < look.count; i++) {
          if (partOf(look.getX(i)) !== Part.Head || headOf(look.getW(i)) !== head) continue;
          const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => Math.round(v * 1e5)).join();
          const those = spots.get(key);
          if (those) those.push(i);
          else spots.set(key, [i]);
        }
        const widest = [0, 0, 0, 0];
        let lips = 0;
        for (const those of spots.values()) {
          for (let n = 1; n < those.length; n++) {
            const [i, j] = [those[0] as number, those[n] as number];
            for (let k = 0; k < 4; k++) {
              const apart = goes(k, i, a).distanceTo(goes(k, j, b));
              // Two points in one place that part are the two lips, and those are nowhere but between the corners of a mouth.
              if (apart > 0.0012) {
                expect(Math.abs(at.getX(i)), `head ${head}`).toBeLessThan(0.034);
                expect(at.getZ(i), `head ${head}`).toBeGreaterThan(0.1);
                if (k === SHOUT) lips++;
              }
              widest[k] = Math.max(widest[k] as number, apart);
            }
          }
        }
        expect(lips, `head ${head}`).toBeGreaterThan(10);
        expect(widest[SHOUT], `head ${head}`).toBeGreaterThan(0.02);
        expect(widest[SMILE], `head ${head}`).toBeGreaterThan(0.004);
        expect(widest[SORRY], `head ${head}`).toBeLessThan(0.0012);
        expect(widest[BLINK], `head ${head}`).toBeLessThan(0.0012);
      }
    });

    it("gives everybody teeth, and keeps them behind the lips until the mouth opens", () => {
      const look = close.geometry.getAttribute("_look");
      const at = close.geometry.getAttribute("position");
      for (let head = 0; head < HEADS; head++) {
        let teeth = 0;
        let front = 0;
        let lips = 0;
        for (let i = 0; i < look.count; i++) {
          if (headOf(look.getW(i)) !== head || Math.abs(at.getX(i)) > 0.012) continue;
          const part = partOf(look.getX(i));
          if (part === Part.Mouth) {
            teeth++;
            front = Math.max(front, at.getZ(i));
          } else if (part === Part.Head && Math.abs(at.getY(i) - 1.795) < 0.012) lips = Math.max(lips, at.getZ(i));
        }
        expect(teeth, `head ${head}`).toBeGreaterThan(12);
        expect(front, `head ${head}`).toBeLessThan(lips);
      }
    });
  });

  it("turns every face with the head bone, and gives each man a skin of his own", () => {
    const bone = close.skeleton.bones.findIndex((b) => b.name === "head");
    const at = close.geometry.getAttribute("position");
    const looks = close.geometry.getAttribute("_look");
    const j = close.geometry.getAttribute("skinIndex");
    const w = close.geometry.getAttribute("skinWeight");
    for (let i = 0; i < looks.count; i++) {
      if (partOf(looks.getX(i)) !== Part.Head || at.getY(i) < 1.86) continue;
      let held = 0;
      for (const k of ["getX", "getY", "getZ", "getW"] as const) if (j[k](i) === bone) held += w[k](i);
      expect(held).toBeGreaterThan(0.99);
    }
    expect(info.heads).toHaveLength(HEADS);
    expect(new Set(info.heads.map((h) => h.tone.map((t) => t.toFixed(2)).join())).size).toBe(HEADS);
    for (const { tone } of info.heads) for (const t of tone) expect(t).toBeGreaterThan(0.3);
  });

  it("says where a player's number goes, on the chest and larger on the back", () => {
    const { front, back, cell, widths, gap } = info.number;
    // A cell has room round the digit for the line about it, so it stands taller than the digit does.
    expect(front.tall).toBeGreaterThan(0.1);
    expect(front.tall).toBeLessThan(0.2);
    expect(back.tall).toBeGreaterThan(front.tall * 1.4);
    expect(back.tall).toBeLessThan(0.32);
    for (const side of [front, back]) {
      expect(side.centre).toBeGreaterThan(1.35);
      expect(side.centre).toBeLessThan(1.55);
    }
    // A digit's cell is narrower than it is tall, and every digit fits inside its own.
    expect(cell).toBeGreaterThan(0.5);
    expect(cell).toBeLessThan(1);
    expect(widths).toHaveLength(10);
    for (const width of widths) {
      expect(width).toBeGreaterThan(0.2);
      expect(width).toBeLessThan(cell);
    }
    // A 1 is the narrowest of them.
    expect(widths[1]).toBe(Math.min(...widths));
    expect(gap).toBeGreaterThan(0.02);
    expect(gap).toBeLessThan(0.2);
  });

  it("has whole cloth under every logo the game sews on, well inside its edges", () => {
    const { index } = close.geometry;
    const position = close.geometry.getAttribute("position");
    const normal = close.geometry.getAttribute("normal");
    const look = close.geometry.getAttribute("_look");
    // Whether this part of the kit is there, seen from the front or from behind, at one place on the standing athlete.
    const cloth = (part: number, front: boolean, x: number, y: number): boolean => {
      for (let t = 0; t < index!.count; t += 3) {
        const [a, b, c] = [index!.getX(t), index!.getX(t + 1), index!.getX(t + 2)];
        if (partOf(look.getX(a)) !== part) continue;
        const facing = ((normal.getZ(a) + normal.getZ(b) + normal.getZ(c)) / 3) * (front ? 1 : -1);
        if (facing < 0.35) continue;
        const [ax, ay] = [position.getX(a), position.getY(a)];
        const [bx, by] = [position.getX(b) - ax, position.getY(b) - ay];
        const [cx, cy] = [position.getX(c) - ax, position.getY(c) - ay];
        const whole = bx * cy - cx * by;
        const u = ((x - ax) * cy - cx * (y - ay)) / whole;
        const v = (bx * (y - ay) - (x - ax) * by) / whole;
        if (u >= -1e-3 && v >= -1e-3 && u + v <= 1.001) return true;
      }
      return false;
    };
    const { front, back } = info.number;
    for (const [name, badge] of Object.entries(BADGES)) {
      const reach = badge.wide / 2 + 0.01;
      for (const i of [-1, -0.5, 0, 0.5, 1]) {
        for (const j of [-1, -0.5, 0, 0.5, 1]) expect(cloth(badge.part, badge.front, badge.x + i * reach, badge.y + j * reach), `${name}, ${i} across and ${j} up`).toBe(true);
      }
    }
    // Clear of the name on the chest and of the number on the back.
    expect(BADGES.chest.y - BADGES.chest.wide / 2).toBeGreaterThan(front.centre + front.tall / 2 + 0.088);
    expect(BADGES.back.y - BADGES.back.wide / 2).toBeGreaterThan(back.centre + back.tall / 2);
    // Over the heart: the player's own left.
    expect(BADGES.chest.x).toBeGreaterThan(0.08);
  });

  it("stands on the floor at a basketball player's height", () => {
    for (const mesh of [close, far]) {
      // Measured on the man with the shaved head: the others stand taller by their hair.
      const body = bodyOf(mesh.geometry, 6);
      const box = new Box3();
      const at = new Vector3();
      for (let i = 0; i < body.index!.count; i++) box.expandByPoint(at.fromBufferAttribute(body.getAttribute("position"), body.index!.getX(i)));
      expect(box.min.y).toBeCloseTo(0, 2);
      expect(box.max.y).toBeGreaterThan(1.9);
      expect(box.max.y).toBeLessThan(2.05);
      expect(info.height).toBeCloseTo(box.max.y, 1);
      // Arms hang out from the sides in the bind pose, so it is narrower than it is tall.
      expect(box.max.x - box.min.x).toBeLessThan(1.4);
    }
  });

  it("ties every vertex to bones with weights that add up to one", () => {
    for (const mesh of [close, far, least]) {
      const w = mesh.geometry.getAttribute("skinWeight");
      const j = mesh.geometry.getAttribute("skinIndex");
      for (let i = 0; i < w.count; i++) {
        expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 3);
        expect(j.getX(i)).toBeLessThan(mesh.skeleton.bones.length);
      }
    }
  });

  it("says where a ball sits in each hand, the same on both sides", () => {
    const { l, r } = info.grips;
    expect(l[0]).toBeCloseTo(-r[0], 6);
    expect(l[1]).toBeCloseTo(r[1], 6);
    expect(l[2]).toBeCloseTo(r[2], 6);
    // A hand's width from the wrist pivot, plus the ball's radius.
    expect(Math.hypot(...l)).toBeGreaterThan(0.1);
    expect(Math.hypot(...l)).toBeLessThan(0.3);
  });
});

describe("the athlete's clips", () => {
  it("are the shots, the dribbles, the ways of holding the ball and those without one", () => {
    const names = model.animations.map((c) => c.name).sort();
    expect(names).toEqual([...SHOTS, ...DRIBBLES, ...ROUND, ...WITHOUT_A_BALL, ...HOLDING].sort());
    expect(Object.keys(info.clips).sort()).toEqual(names);
    for (const animation of model.animations) expect(clip(animation.name).duration).toBeCloseTo(animation.duration, 2);
  });

  it("loop without a jump where the game repeats them", () => {
    const loops = model.animations.filter((c) => clip(c.name).kind === "loop");
    expect(loops.map((c) => c.name).sort()).toEqual(["arms_up", "backpedal", "clap", "dribble_run", "dribble_stand", "fist", "guard", "hips", "jog", "knees", "louder", "ready", "run", "slide", "stand", "walk"]);
    for (const animation of loops) {
      for (const track of animation.tracks) {
        const size = track.getValueSize();
        const last = track.values.length - size;
        if (size === 4) {
          // A turn and its negative are the same turn.
          let dot = 0;
          for (let k = 0; k < 4; k++) dot += track.values[k]! * track.values[last + k]!;
          expect(Math.abs(dot), `${animation.name} ${track.name}`).toBeGreaterThan(0.999);
        } else {
          for (let k = 0; k < size; k++) expect(track.values[last + k], `${animation.name} ${track.name}`).toBeCloseTo(track.values[k]!, 2);
        }
      }
    }
  });

  it("say how far round a spin has got at each key, from none of it to all of it", () => {
    const c = clip("spin");
    const track = trackOf("spin", "pelvis.quaternion");
    expect(c.turn).toHaveLength(track.times.length);
    expect(c.turn![0]).toBe(0);
    expect(c.turn!.at(-1)).toBe(1);
    for (let k = 1; k < c.turn!.length; k++) expect(c.turn![k]!, `key ${k}`).toBeGreaterThanOrEqual(c.turn![k - 1]!);
    // It is played over a whole turn, so most of one has to have been there.
    expect(Math.abs(c.turned!)).toBeGreaterThan(250);
  });

  it("say how fast the floor goes by under a loop", () => {
    expect(clip("run").speed).toBeGreaterThan(3.5);
    expect(clip("dribble_run").speed).toBeGreaterThan(2);
    expect(clip("slide").speed).toBeGreaterThan(2);
    // Backwards, and near enough straight.
    const [across, ahead] = clip("backpedal").velocity!;
    expect(ahead).toBeLessThan(-3);
    expect(Math.abs(across)).toBeLessThan(0.6);
    for (const name of ["dribble_run", "dribble_stand", "run", "slide", "backpedal"]) expect(clip(name).velocity).toHaveLength(2);
  });

  it("say when each foot is planted", () => {
    for (const [name, c] of Object.entries(info.clips)) {
      for (const side of ["l", "r"] as const) {
        const planted = c.feet[side];
        expect(planted.length, `${name} ${side}`).toBeGreaterThanOrEqual(1);
        let before = 0;
        for (const [from, to] of planted) {
          expect(from, `${name} ${side}`).toBeGreaterThanOrEqual(before);
          expect(to).toBeGreaterThanOrEqual(from);
          expect(to).toBeLessThanOrEqual(c.duration + 0.001);
          before = to;
        }
      }
    }
  });

  it("know when a jump shooter leaves the floor, lets go and lands", () => {
    const jump = clip("jump_shot").jump!;
    const release = clip("jump_shot").ball!.release!;
    expect(jump.dip).toBeLessThan(jump.takeoff);
    expect(jump.takeoff).toBeLessThan(release.time);
    expect(release.time).toBeLessThan(jump.land);
    // A real jump shot: in the air for between a third and two thirds of a second.
    expect(jump.land - jump.takeoff).toBeGreaterThan(0.33);
    expect(jump.land - jump.takeoff).toBeLessThan(0.67);
  });

  it("hold the ball until a shot leaves the hand, at head height or above", () => {
    for (const name of SHOTS) {
      const c = clip(name);
      const release = c.ball!.release!;
      expect(release.time, name).toBeGreaterThan(0);
      expect(release.time, name).toBeLessThan(c.duration);
      expect(release.from[1], name).toBeGreaterThan(info.height * 0.9);
      const held = c.ball!.held;
      const [, until, hand] = held[held.length - 1]!;
      expect(until, name).toBeCloseTo(release.time, 3);
      // The other hand may steady it to the last.
      expect([release.hand, "both"], name).toContain(name === "pull_up" ? release.hand : hand);
    }
  });

  it("bounce the ball off the floor and back to a hand in every dribble", () => {
    for (const name of DRIBBLES) {
      const c = clip(name);
      expect(c.ball!.bounces.length, name).toBeGreaterThanOrEqual(1);
      // A loop's bounce may start near the end and finish after it has come round again.
      const after = (from: number, to: number): number => (c.kind === "loop" ? (((to - from) % c.duration) + c.duration) % c.duration : to - from);
      for (const bounce of c.ball!.bounces) {
        expect(after(bounce.release, bounce.floor), name).toBeGreaterThan(0.05);
        expect(after(bounce.release, bounce.floor), name).toBeLessThan(0.4);
        expect(after(bounce.floor, bounce.catch), name).toBeGreaterThan(0.09);
        expect(after(bounce.floor, bounce.catch), name).toBeLessThan(0.5);
        expect(bounce.down, name).toBeGreaterThan(2);
        expect(bounce.up, name).toBeGreaterThan(2);
      }
    }
  });

  it("repeat a dribble from the ball on the floor to the ball on the floor", () => {
    for (const name of ["dribble_run", "dribble_stand"]) {
      const c = clip(name);
      expect(c.ball!.bounces, name).toHaveLength(1);
      expect(c.ball!.bounces[0]!.floor, name).toBe(0);
      for (const key of [0, trackOf(name, "ball.position").times.length - 1]) expect(ballAt(name, key).y, name).toBeLessThan(BALL_RADIUS + 0.07);
      // The right hand has it in between.
      expect(c.ball!.held, name).toHaveLength(1);
      expect(c.ball!.held[0]![2], name).toBe("r");
    }
    for (const name of ["cross", "legs"]) expect(clip(name).ball!.bounces[0], name).toMatchObject({ hand: "r", to_hand: "l" });
  });

  it("finish at the basket on the simulation's own steps, the ball where it says and the body as high", () => {
    // A failure here means src/sim/finish.ts has changed since these were built: run `npm run art:motion`.
    const at: Carry = { f: 0, s: 0, y: 0 };
    const grip = new Vector3();
    const wrist = new Vector3();
    for (const [name, kind] of Object.entries(FINISHES)) {
      const c = clip(name);
      const clock = timing(kind);
      expect(c.jump!.takeoff * 120, name).toBeCloseTo(clock.takeoff, 1);
      expect(c.jump!.land * 120, name).toBeCloseTo(clock.land, 1);
      expect(c.ball!.release!.time * 120, name).toBeCloseTo(clock.ideal, 1);
      for (let t = 0; t <= clock.ideal; t += 4) {
        carried(kind, t, at);
        // x is to the athlete's left, so a ball out to the right hand's side is at a lower x
        const ball = ballAt(name, t / 4);
        expect(ball.distanceTo(wrist.set(-at.s, at.y, at.f)), `${name} step ${t}`).toBeLessThan(0.01);
        // and the hand really has it
        model.scene.getObjectByName("hand_r")!.localToWorld(grip.fromArray(info.grips.r));
        expect(grip.distanceTo(ball), `${name} step ${t}, hand to ball`).toBeLessThan(0.04);
      }
      // The soles are off the floor in between, however the legs are bent.
      posed(name, Math.round((clock.takeoff + clock.land) / 8));
      const toes = ["ball_l", "ball_r"].map((toe) => wrist.setFromMatrixPosition(model.scene.getObjectByName(toe)!.matrixWorld).y);
      expect(Math.min(...toes), name).toBeGreaterThan(rise(kind, Math.round((clock.takeoff + clock.land) / 2)) * 0.6);
    }
  });

  it("put the hand of a dunk over the ring, then hang from it until it lets go", () => {
    const wrist = new Vector3();
    for (const [name, sides] of [["dunk", ["r"]], ["slam", ["l", "r"]]] as const) {
      const clock = timing(FINISHES[name]);
      for (const side of sides) {
        const hand = model.scene.getObjectByName(`hand_${side}`)!;
        posed(name, clock.ideal / 4);
        expect(wrist.setFromMatrixPosition(hand.matrixWorld).y, `${name} ${side}`).toBeGreaterThan(RIM_HEIGHT + 0.08);
        for (let t = DUNK_GRAB; t <= DUNK_DROP; t += 4) {
          posed(name, Math.round(t / 4));
          wrist.setFromMatrixPosition(hand.matrixWorld);
          // Fingers over the iron: the wrist a little under it.
          expect(wrist.y, `${name} ${side} at ${t}`).toBeGreaterThan(RIM_HEIGHT - 0.14);
          expect(wrist.y, `${name} ${side} at ${t}`).toBeLessThan(RIM_HEIGHT);
        }
      }
    }
  });

  it("carry no ball where the player has none", () => {
    for (const name of WITHOUT_A_BALL) expect(clip(name).ball, name).toBeUndefined();
  });

  it("have a walk, a jog and a run, each quicker than the last, for the match to mix by speed", () => {
    const [walk, jog, run] = ["walk", "jog", "run"].map((name) => {
      const c = clip(name);
      expect(c.kind, name).toBe("loop");
      // One lap is one step of each foot, and each foot comes down in it.
      expect(c.feet.l.length, name).toBeGreaterThan(0);
      expect(c.feet.r.length, name).toBeGreaterThan(0);
      return c.speed as number;
    }) as [number, number, number];
    expect(walk).toBeGreaterThan(1.0);
    expect(walk).toBeLessThan(1.6);
    expect(jog).toBeGreaterThan(3.0);
    expect(jog).toBeLessThan(4.2);
    expect(run).toBeGreaterThan(5.0);
    // A walk takes longer over a step than a jog, and a jog than a run.
    expect(clip("walk").duration).toBeGreaterThan(clip("jog").duration);
    expect(clip("jog").duration).toBeGreaterThan(clip("run").duration);
  });

  it("never bend an ankle further than an ankle goes", () => {
    // Some captured takes flip a foot right over for a few frames as it swings through. The
    // motion script mends those, and eases any that go too far. Past 60 degrees from rest is one it missed.
    const now = new Quaternion();
    for (const animation of model.animations) {
      for (const side of ["l", "r"]) {
        const straight = rest.get(`foot_${side}`)!;
        const track = animation.tracks.find((t) => t.name === `foot_${side}.quaternion`);
        expect(track, `${animation.name} foot_${side}`).toBeDefined();
        let most = 0;
        for (let k = 0; k < track!.values.length; k += 4) {
          now.fromArray(track!.values, k);
          most = Math.max(most, straight.angleTo(now));
        }
        expect((most * 180) / Math.PI, `${animation.name} foot_${side}`).toBeLessThan(60);
      }
    }
  });

  it("wait like somebody alive: the body moves and the feet do not", () => {
    const ankle = new Vector3();
    const hips = new Vector3();
    for (const name of WAITING) {
      const c = clip(name);
      expect(c.kind, name).toBe("loop");
      expect(c.duration, name).toBeGreaterThanOrEqual(2);
      const feet = { l: new Box3(), r: new Box3() };
      const middle = new Box3();
      const keys = trackOf(name, "pelvis.quaternion").times.length;
      for (let k = 0; k < keys; k++) {
        posed(name, k);
        for (const side of ["l", "r"] as const) feet[side].expandByPoint(ankle.setFromMatrixPosition(model.scene.getObjectByName(`foot_${side}`)!.matrixWorld));
        middle.expandByPoint(hips.setFromMatrixPosition(model.scene.getObjectByName("pelvis")!.matrixWorld));
      }
      for (const side of ["l", "r"] as const) expect(feet[side].getSize(ankle).length(), `${name} ${side}`).toBeLessThan(0.004);
      expect(middle.getSize(hips).length(), name).toBeGreaterThan(0.01);
      expect(middle.getSize(hips).length(), name).toBeLessThan(0.1);
    }
    // A defender is set low.
    const height = (name: string): number => {
      posed(name, 0);
      return hips.setFromMatrixPosition(model.scene.getObjectByName("pelvis")!.matrixWorld).y;
    };
    expect(height("guard")).toBeLessThan(height("stand") - 0.25);
  });
});
