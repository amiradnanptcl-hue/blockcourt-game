// The match's players as athletes. The simulation says where everyone is, what they are doing
// and where the ball is. These check that the drawn bodies agree with it.
import { type Bone, type BufferGeometry, Layers, Matrix4, type Mesh, Quaternion, type SkinnedMesh, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { BACKBOARD_FACE_Z, RIM_HEIGHT, RIM_INNER_RADIUS, RIM_TUBE_RADIUS } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { DUNK_DROP, DUNK_GRAB, Kind, rise, timing } from "../../src/sim/finish";
import { HOOP_Z } from "../../src/sim/match/court";
import { CATCH_TICK, PUSH_TICK } from "../../src/sim/match/dribble";
import { Move } from "../../src/sim/match/command";
import { Match } from "../../src/sim/match/match";
import { Act, BallMode, MatchPhase, type MatchState, Play } from "../../src/sim/match/state";
import { leap } from "../../src/sim/match/step";
import { SPIN_TICKS, Trick } from "../../src/sim/match/tricks";
import { DRIBBLE_TICKS, JUMP_CROUCH, JUMP_RISE } from "../../src/sim/match/tuning";
import { IDEAL_TICK, jumpHeight } from "../../src/sim/shot";
import type { Athlete, AthleteModel } from "../../src/render/athlete";
import { arenaMatch } from "../../src/levels/arenaMatch";
import { DEFAULT_CLUBS, TEAMS } from "../../src/levels/teams";
import type { Cast } from "../../src/render/cast";
import { Tape } from "../../src/render/replay";
import { buildSun } from "../../src/render/environment";
import { headOf, Part, partOf } from "../../src/render/look";
import { lineupsOf } from "../../src/render/people";
import type { Look, Shirt } from "../../src/render/shirt";
import { Court } from "../match/harness";
import { FIVE_STILL, FIVE_WATCH, HANDS_ON } from "../match/rules";
import { castOf, loadAthlete } from "./model";

let model: AthleteModel;
/** Which way the head looks, in the head bone's own terms. */
const face = new Vector3();

beforeAll(async () => {
  model = await loadAthlete();
  const rest = model.spawn();
  rest.root.updateMatrixWorld(true);
  const head = rest.root.getObjectByName("head") as Bone;
  face.set(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new Quaternion()).invert());
});

const ballOf = (s: MatchState): Vector3 => new Vector3(s.ball.x, s.ball.y, s.ball.z);

/** Draws the same moment enough times for everything that eases to arrive. */
function settle(cast: Cast, s: MatchState, frames = 90): void {
  for (let i = 0; i < frames; i++) cast.update(s, 1, 1 / 60, ballOf(s));
}

/** Lets a player travel at this speed for so many pictures: feet that are down stand on a floor, and that has to go by under them. */
function travel(cast: Cast, s: MatchState, slot: number, vx: number, vz: number, frames: number, each: () => void = () => {}): void {
  const p = s.players[slot];
  if (!p) throw new Error(`No player ${slot}`);
  for (let i = 0; i < frames; i++) {
    p.x += vx / 60;
    p.z += vz / 60;
    p.px = p.x - vx / 120;
    p.pz = p.z - vz / 120;
    cast.update(s, 1, 1 / 60, ballOf(s));
    each();
  }
}

const at = (a: Athlete, bone: string): Vector3 => new Vector3().setFromMatrixPosition((a.root.getObjectByName(bone) as Bone).matrixWorld);
const lowestToe = (a: Athlete): number => Math.min(at(a, "ball_l").y, at(a, "ball_r").y);
/** Which way a bone's forward points on the floor, as a unit vector. */
function ahead(a: Athlete, bone: string, local: Vector3): Vector3 {
  const v = local.clone().applyQuaternion((a.root.getObjectByName(bone) as Bone).getWorldQuaternion(new Quaternion()));
  v.y = 0;
  return v.normalize();
}
const chest = (a: Athlete): Vector3 => new Vector3(0, 0, 1).applyQuaternion(a.root.quaternion).setY(0).normalize();
const feetApart = (a: Athlete): number => at(a, "foot_l").distanceTo(at(a, "foot_r"));

/**
 * Draws a team-mate off the ball going straight up the court at `speed` for a while, and says
 * how many strides a second it takes and how fast its left foot goes back under it while that
 * foot is down. A foot that is down and not going back as fast as the player goes forward slides.
 */
function onTheMove(speed: number): { pace: number; back: number } {
  const c = Court.live(FIVE_STILL);
  c.give(0);
  const holder = c.player(0);
  const mate = c.player(2);
  c.place(2, holder.x + 6, holder.z);
  mate.fx = 0;
  mate.fz = 1;
  const cast = castOf(model, 5);
  travel(cast, c.s, 2, 0, speed, 60);
  const a = cast.athlete(2);
  const dt = 1 / 60;
  const ahead: number[] = [];
  const high: number[] = [];
  travel(cast, c.s, 2, 0, speed, 600, () => {
    a.root.updateMatrixWorld(true);
    const toe = at(a, "ball_l");
    ahead.push(toe.z - mate.z);
    high.push(toe.y);
  });
  const middle = ahead.reduce((sum, v) => sum + v, 0) / ahead.length;
  const lowest = Math.min(...high);
  // The moments the foot swings forward past the middle of its stride, to a fraction of a frame.
  const passes: number[] = [];
  let gone = 0;
  let down = 0;
  for (let i = 1; i < ahead.length; i++) {
    const before = (ahead[i - 1] as number) - middle;
    const now = (ahead[i] as number) - middle;
    if (before < 0 && now >= 0) passes.push(i - 1 + before / (before - now));
    if ((high[i - 1] as number) < lowest + 0.015 && (high[i] as number) < lowest + 0.015) {
      gone += (ahead[i - 1] as number) - (ahead[i] as number);
      down++;
    }
  }
  const pace = (passes.length - 1) / (((passes[passes.length - 1] as number) - (passes[0] as number)) * dt);
  return { pace, back: gone / (down * dt) };
}
/** Who a player is and which strip they are wearing. */
const look = (a: Athlete): Look => ((a.root.getObjectByName(model.info.lods[1]) as Mesh).material as Shirt).look;
/** Whose heads there are on a body. */
function headsIn(body: BufferGeometry): number[] {
  const looks = body.getAttribute("_look");
  const seen = new Set<number>();
  for (let n = 0; n < body.index!.count; n++) {
    const at = body.index!.getX(n);
    if (partOf(looks.getX(at)) === Part.Head) seen.add(headOf(looks.getW(at)));
  }
  return [...seen];
}

describe("the cast of a match", () => {
  it("stands every player on the floor where the match has them", () => {
    const c = Court.live(FIVE_STILL);
    const cast = castOf(model, 5);
    settle(cast, c.s);
    for (let i = 0; i < 10; i++) {
      const p = c.player(i);
      const a = cast.athlete(i);
      expect(a.root.position.x).toBeCloseTo(p.x, 5);
      expect(a.root.position.z).toBeCloseTo(p.z, 5);
      expect(lowestToe(a), `toes of ${i}`).toBeGreaterThan(-0.01);
      expect(lowestToe(a), `toes of ${i}`).toBeLessThan(0.08);
      const top = cast.head(i);
      expect(top.y, `head of ${i}`).toBeGreaterThan(1.55);
      expect(top.y, `head of ${i}`).toBeLessThan(2.2);
      expect(Math.hypot(top.x - p.x, top.z - p.z), `head of ${i}`).toBeLessThan(0.7);
    }
  });

  it("draws at most six of them in detail, the nearest: with all ten the picture is more than a phone is asked to draw", () => {
    const c = Court.live(FIVE_STILL);
    // Everybody under one basket.
    for (let i = 0; i < 10; i++) c.place(i, ((i % 5) - 2) * 1.1, -10.5 + Math.floor(i / 5) * 1.6);
    const cast = castOf(model, 5);
    settle(cast, c.s);
    const drawn = (eye: Vector3): boolean[] => {
      cast.update(c.s, 1, 1 / 60, ballOf(c.s), eye);
      const far = (i: number): number => Math.hypot(eye.x - c.player(i).x, eye.y - 1, eye.z - c.player(i).z);
      return Array.from({ length: 10 }, (_, i) => i)
        .sort((a, b) => far(a) - far(b))
        .map((i) => cast.athlete(i).root.getObjectByName(model.info.lods[0])?.visible === true);
    };
    const all = Array<boolean>(10);
    expect(drawn(new Vector3(3.3, 2.2, -8))).toEqual(all.fill(true).fill(false, 6));
    expect(drawn(new Vector3(-3.3, 2.2, -8))).toEqual(all);
    // From where a match is watched nobody is.
    expect(drawn(new Vector3(0, 7, 4))).toEqual(all.fill(false));
  });

  it("stands a player with the ball over its feet, and a defender waiting up the court wider and lower", () => {
    const c = Court.live(FIVE_STILL);
    const cast = castOf(model, 5);
    settle(cast, c.s);
    const holder = cast.athlete(c.s.holder);
    expect(feetApart(holder)).toBeGreaterThan(0.3);
    expect(feetApart(holder)).toBeLessThan(0.55);
    // Nearly eight metres from the ball: ready, but not down in the stance of a defender on the ball.
    const defender = cast.athlete(c.s.holder < 5 ? 5 : 0);
    expect(feetApart(defender)).toBeGreaterThan(feetApart(holder) + 0.08);
    expect(at(defender, "pelvis").y).toBeLessThan(at(holder, "pelvis").y);
  });

  it("stands everyone upright for a free throw, the shooter too", () => {
    const c = Court.live(FIVE_STILL);
    c.s.phase = MatchPhase.FreeThrow;
    const cast = castOf(model, 5);
    settle(cast, c.s);
    for (let i = 0; i < 10; i++) {
      expect(feetApart(cast.athlete(i)), `feet of ${i}`).toBeLessThan(0.45);
      // The shooter is bouncing the ball while it waits, with a little give in the knees.
      expect(at(cast.athlete(i), "pelvis").y, `hips of ${i}`).toBeGreaterThan(i === c.s.holder ? 0.93 : 1.0);
    }
  });

  it("puts the dribbling hand on the ball at the top of its bounce", () => {
    const c = Court.live(HANDS_ON);
    c.give(0);
    c.step(8);
    c.until(() => c.s.bounce === DRIBBLE_TICKS / 2, 200);
    const cast = castOf(model, 1);
    settle(cast, c.s);
    const hand = c.player(0).side > 0 ? "r" : "l";
    const grip = cast.athlete(0).grip(hand, new Vector3());
    expect(grip.distanceTo(ballOf(c.s))).toBeLessThan(0.05);
  });

  it("keeps the dribbling hand off the floor when the ball is down there", () => {
    const c = Court.live(HANDS_ON);
    c.give(0);
    c.step(8);
    c.until(() => c.s.bounce === 1, 200);
    const cast = castOf(model, 1);
    settle(cast, c.s);
    const hand = c.player(0).side > 0 ? "hand_r" : "hand_l";
    expect(at(cast.athlete(0), hand).y).toBeGreaterThan(0.6);
  });

  it("keeps both hands on the ball through a shot, on the floor and in the air", () => {
    const c = Court.live(HANDS_ON);
    c.placeFromHoop(0, 5);
    c.place(1, 4, 0);
    c.give(0);
    c.press(0);
    for (const tick of [24, 60]) {
      c.until(() => c.player(0).t === tick, 200);
      expect(c.player(0).act).toBe(Act.Shoot);
      const cast = castOf(model, 1);
      settle(cast, c.s);
      const ball = ballOf(c.s);
      const a = cast.athlete(0);
      expect(a.grip("r", new Vector3()).distanceTo(ball), `right hand at ${tick}`).toBeLessThan(0.06);
      expect(a.grip("l", new Vector3()).distanceTo(ball), `left hand at ${tick}`).toBeLessThan(0.06);
    }
  });

  it("lifts a shooter's feet as high as the match has them", () => {
    const c = Court.live(HANDS_ON);
    c.placeFromHoop(0, 5);
    c.place(1, 4, 0);
    c.give(0);
    c.press(0);
    c.until(() => c.player(0).t === IDEAL_TICK, 200);
    const cast = castOf(model, 1);
    settle(cast, c.s);
    const height = jumpHeight(IDEAL_TICK);
    expect(height).toBeGreaterThan(0.3);
    expect(lowestToe(cast.athlete(0))).toBeGreaterThan(height - 0.04);
    expect(lowestToe(cast.athlete(0))).toBeLessThan(height + 0.1);
  });

  it("lifts a jumper's feet as high as the match has them, and its hands above its head", () => {
    const c = Court.live(HANDS_ON);
    c.give(0);
    // A ball that is up for grabs, a stride in front of whoever is jumping.
    c.s.ballMode = BallMode.Loose;
    c.s.holder = -1;
    c.s.ball.x = c.player(1).x;
    c.s.ball.z = c.player(1).z + 0.8 * c.player(1).fz;
    c.s.ball.y = 3;
    const p = c.player(1);
    p.act = Act.Jump;
    p.t = JUMP_CROUCH + JUMP_RISE;
    const cast = castOf(model, 1);
    settle(cast, c.s);
    const a = cast.athlete(1);
    const height = leap(p.t);
    expect(height).toBeGreaterThan(0.3);
    expect(lowestToe(a)).toBeGreaterThan(height - 0.04);
    expect(lowestToe(a)).toBeLessThan(height + 0.1);
    expect(at(a, "hand_l").y).toBeGreaterThan(at(a, "head").y + 0.15);
    expect(at(a, "hand_r").y).toBeGreaterThan(at(a, "head").y + 0.15);
  });

  it("goes up at a ball in somebody's hands with one hand, on the ball's side", () => {
    const c = Court.live(HANDS_ON);
    c.placeFromHoop(0, 5);
    c.give(0);
    const p = c.player(1);
    c.place(1, 0, c.player(0).z - 1.2);
    p.fx = 0;
    p.fz = 1;
    p.act = Act.Jump;
    p.t = JUMP_CROUCH + JUMP_RISE;
    const cast = castOf(model, 1);
    settle(cast, c.s);
    const a = cast.athlete(1);
    // The ball is in the right hand of somebody facing it, so on its left.
    expect(at(a, "hand_l").y).toBeGreaterThan(at(a, "head").y + 0.15);
    expect(at(a, "hand_r").y).toBeLessThan(at(a, "hand_l").y - 0.2);
  });

  it("turns a player with the ball to face the way it is going", () => {
    const c = Court.live(HANDS_ON);
    c.give(0);
    const p = c.player(0);
    // Four metres a second along the court's width.
    p.px = p.x - 4 / 120;
    p.pz = p.z;
    p.fx = 1;
    p.fz = 0;
    const cast = castOf(model, 1);
    settle(cast, c.s);
    expect(chest(cast.athlete(0)).x).toBeGreaterThan(0.97);
  });

  it("has a team-mate without the ball run the way it is going and look at the ball", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const holder = c.player(0);
    const mate = c.player(2);
    c.place(2, holder.x + 6, holder.z);
    // Running hard along the court, with the ball straight out to its side.
    mate.pz = mate.z - 4.5 / 120;
    mate.fx = -1;
    mate.fz = 0;
    const cast = castOf(model, 5);
    settle(cast, c.s);
    const a = cast.athlete(2);
    const toBall = new Vector3(c.s.ball.x - mate.x, 0, c.s.ball.z - mate.z).normalize();
    expect(chest(a).z).toBeGreaterThan(0.95);
    expect(ahead(a, "head", face).dot(toBall)).toBeGreaterThan(chest(a).dot(toBall) + 0.4);
  });

  it("steps at a walk's pace at a walk, a jog's at a jog and a run's at a run", () => {
    // Player 2 is a little under the athlete's full size, and so are its strides.
    const k = 0.985;
    for (const name of ["walk", "jog", "run"]) {
      const clip = model.clip(name);
      const { pace } = onTheMove((clip.speed as number) * k);
      expect(pace * clip.duration, name).toBeGreaterThan(0.94);
      expect(pace * clip.duration, name).toBeLessThan(1.06);
    }
  });

  it("takes fewer, longer strides the faster it goes, and never slides a foot that is down", () => {
    let last = 0;
    for (const speed of [0.7, 1.2, 2.4, 3.5, 4.6, 5.8]) {
      const { pace, back } = onTheMove(speed);
      // Metres a stride.
      expect(speed / pace, `stride at ${speed}`).toBeGreaterThan(last);
      last = speed / pace;
      expect(back / speed, `foot at ${speed}`).toBeGreaterThan(0.98);
      expect(back / speed, `foot at ${speed}`).toBeLessThan(1.02);
    }
  });

  it("sets the defender on the ball low and wide, and one far from the ball more upright", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const holder = c.player(0);
    const side = Math.sign(holder.z || 1);
    c.place(5, holder.x, holder.z - 1.2 * side);
    c.place(6, holder.x > 0 ? holder.x - 8 : holder.x + 8, holder.z - 1.2 * side);
    for (const slot of [5, 6]) {
      const p = c.player(slot);
      p.px = p.x;
      p.pz = p.z;
    }
    const cast = castOf(model, 5);
    settle(cast, c.s);
    const on = cast.athlete(5);
    const off = cast.athlete(6);
    expect(feetApart(on)).toBeGreaterThan(0.58);
    expect(at(on, "pelvis").y).toBeLessThan(0.86);
    expect(at(off, "pelvis").y).toBeGreaterThan(at(on, "pelvis").y + 0.08);
    expect(feetApart(off)).toBeLessThan(feetApart(on) - 0.1);
    // Still ready, not standing about.
    expect(at(off, "pelvis").y).toBeLessThan(1.02);
  });

  it("has a defender slide across with its chest still to the ball", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const holder = c.player(0);
    const guard = c.player(5);
    c.place(5, holder.x, holder.z - 2.5 * Math.sign(holder.z || 1));
    const toBall = new Vector3(holder.x - guard.x, 0, holder.z - guard.z).normalize();
    guard.fx = toBall.x;
    guard.fz = toBall.z;
    // Two and a half metres a second straight across the line to the ball.
    for (const dir of [1, -1]) {
      guard.px = guard.x - (dir * 2.5) / 120;
      guard.pz = guard.z;
      const cast = castOf(model, 5);
      settle(cast, c.s);
      expect(chest(cast.athlete(5)).dot(toBall), `sliding ${dir}`).toBeGreaterThan(0.85);
    }
  });

  it("keeps its feet where they are while it waits, and never quite freezes above them", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const cast = castOf(model, 5);
    settle(cast, c.s, 240);
    for (const i of [0, 3, 5, 9]) {
      const a = cast.athlete(i);
      const feet = ["foot_l", "foot_r", "ball_l", "ball_r"].map((b) => at(a, b));
      const was = ["hand_l", "hand_r", "head"].map((b) => at(a, b));
      let stirred = 0;
      for (let n = 0; n < 60; n++) {
        settle(cast, c.s, 1);
        ["foot_l", "foot_r", "ball_l", "ball_r"].forEach((b, k) => expect(at(a, b).distanceTo(feet[k] as Vector3), `${b} of ${i}`).toBeLessThan(0.012));
        ["hand_l", "hand_r", "head"].forEach((b, k) => {
          const moved = at(a, b).distanceTo(was[k] as Vector3);
          stirred = Math.max(stirred, moved);
          expect(moved, `${b} of ${i}`).toBeLessThan(0.09);
        });
      }
      // The same moment of the match is being drawn, so the dribbler's ball and hands are held where they are.
      if (i !== 0) expect(stirred, `player ${i}`).toBeGreaterThan(0.001);
    }
  });

  it("dresses each side in the kit of its club, and changes it for another between two pictures", () => {
    const cast = castOf(model, 5);
    const materials = [0, 5].map((i) => (cast.athlete(i).root.getObjectByName(model.info.lods[0]) as Mesh).material);
    expect([look(cast.athlete(0)).club, look(cast.athlete(5)).club]).toEqual(DEFAULT_CLUBS);
    expect(look(cast.athlete(0)).kit).toBe(TEAMS[DEFAULT_CLUBS[0]].kits[0]);
    const next = lineupsOf(["ninjas", "frost"], 5, 1);
    cast.dress(next);
    for (let i = 0; i < 10; i++) {
      const side = next[i < 5 ? 0 : 1];
      expect(look(cast.athlete(i))).toEqual({ club: side.club, kit: side.kit, who: side.men[i % 5] });
    }
    // The same shirts, told something else. New ones would have to be got ready while somebody plays.
    [0, 5].forEach((i, n) => expect((cast.athlete(i).root.getObjectByName(model.info.lods[0]) as Mesh).material).toBe(materials[n]));
  });

  it("gives whoever comes on his own head, on every mesh and in the floor", () => {
    const cast = castOf(model, 1);
    const next = lineupsOf(["flamingos", "voltage"], 1, 0);
    cast.dress(next);
    const mirrored = cast.mirror.children.filter((o) => (o as SkinnedMesh).isSkinnedMesh) as SkinnedMesh[];
    next.forEach(({ men: [man] }, i) => {
      const a = cast.athlete(i);
      const shown = [...model.info.lods.map((name) => a.root.getObjectByName(name) as Mesh), mirrored[i] as SkinnedMesh];
      for (const mesh of shown) expect(headsIn(mesh.geometry)).toEqual([man!.head]);
      expect(mirrored[i]!.geometry).toBe(a.coarse.geometry);
    });
  });

  it("gives every player a number of their own in their team, and not everyone one skin tone", () => {
    const cast = castOf(model, 5);
    for (const team of [0, 1]) {
      const five = [0, 1, 2, 3, 4].map((n) => look(cast.athlete(team * 5 + n)).who);
      expect(new Set(five.map((l) => l.number)).size).toBe(5);
      expect(new Set(five.map((l) => model.info.heads[l.head]?.tone.join())).size).toBeGreaterThan(2);
    }
    // The same on both meshes, so a player does not change as the camera comes close.
    for (let i = 0; i < 10; i++) {
      const a = cast.athlete(i);
      const [close, far] = model.info.lods.map((name) => (a.root.getObjectByName(name) as Mesh).material);
      expect(close).toBe(far);
    }
  });

  it("gives each player their own head, on every mesh they are drawn from", () => {
    const cast = castOf(model, 5);
    for (let i = 0; i < 10; i++) {
      const a = cast.athlete(i);
      for (const name of model.info.lods) {
        expect(headsIn((a.root.getObjectByName(name) as Mesh).geometry), `${i} ${name}`).toEqual([look(a).who.head]);
      }
    }
  });

  it("casts every shadow from the lightest mesh, which the camera itself never draws", () => {
    const cast = castOf(model, 5);
    const lens = new Layers();
    for (let i = 0; i < 10; i++) {
      const [close, far, least] = model.info.lods.map((name) => cast.athlete(i).root.getObjectByName(name) as Mesh) as [Mesh, Mesh, Mesh];
      expect([close.castShadow, far.castShadow, least.castShadow]).toEqual([false, false, true]);
      expect(lens.test(least.layers)).toBe(false);
      expect(lens.test(close.layers) && lens.test(far.layers)).toBe(true);
    }
    // And the lamp that casts the shadows is told to look for it.
    const sun = buildSun(arenaMatch.light);
    const [, , least] = model.info.lods.map((name) => cast.athlete(0).root.getObjectByName(name) as Mesh) as [Mesh, Mesh, Mesh];
    expect(sun.shadow.camera.layers.test(least.layers)).toBe(true);
    expect(sun.shadow.camera.layers.test(lens)).toBe(true);
  });

  it("keeps every man where he is when it turns out the person is on the other side", () => {
    const cast = castOf(model, 5);
    cast.dress(lineupsOf(["cobras", "rhinos"], 5, 0));
    const before = [0, 3, 5, 9].map((i) => look(cast.athlete(i)));
    cast.dress(lineupsOf(["cobras", "rhinos"], 5, 1));
    [0, 3, 5, 9].forEach((i, n) => {
      const after = look(cast.athlete(i));
      expect(after.who).toEqual(before[n]?.who);
      // Green and red are too alike for some eyes: the side that is not the person's own has changed.
      expect(after.kit).not.toBe(before[n]?.kit);
    });
  });

  it("draws the close mesh only for players near the camera", () => {
    const c = Court.live(FIVE_STILL);
    const cast = castOf(model, 5);
    const p = c.player(0);
    cast.update(c.s, 1, 1 / 60, ballOf(c.s), new Vector3(p.x, 1.6, p.z + 2));
    const close = (i: number): boolean => (cast.athlete(i).root.getObjectByName(model.info.lods[0]) as Mesh).visible;
    const far = (i: number): boolean => (cast.athlete(i).root.getObjectByName(model.info.lods[1]) as Mesh).visible;
    expect(close(0)).toBe(true);
    expect(far(0)).toBe(false);
    cast.update(c.s, 1, 1 / 60, ballOf(c.s), new Vector3(p.x, 8, p.z + 40));
    expect(close(0)).toBe(false);
    expect(far(0)).toBe(true);
  });

  it("leaves a player's shorts behind as they set off, and lets them hang once they stand", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const cast = castOf(model, 5);
    const mate = c.player(2);
    settle(cast, c.s, 120);
    const [, left, right] = cast.sway(2) as [Vector3, Vector3, Vector3, Vector3];
    expect(left.length()).toBeLessThan(0.004);
    // Off it goes, faster and faster, towards +z.
    let least = 0;
    for (let i = 0; i < 24; i++) {
      const speed = Math.min(5, i * 0.5);
      mate.pz = mate.z;
      mate.z += speed / 60;
      mate.fx = 0;
      mate.fz = 1;
      cast.update(c.s, 1, 1 / 60, ballOf(c.s));
      least = Math.min(least, (left.z + right.z) / 2);
    }
    expect(least).toBeLessThan(-0.012);
    mate.pz = mate.z;
    settle(cast, c.s, 150);
    expect(left.length()).toBeLessThan(0.006);
  });

  it("puts a patch of shade under each shoe, and lifts it with the shoe", () => {
    const c = Court.live(FIVE_STILL);
    const cast = castOf(model, 5);
    settle(cast, c.s);
    const place = new Matrix4();
    for (let i = 0; i < 10; i++) {
      for (const [n, side] of [[0, "l"], [1, "r"]] as const) {
        cast.contacts.mesh.getMatrixAt(i * 2 + n, place);
        const toe = at(cast.athlete(i), `ball_${side}`);
        const p = new Vector3().setFromMatrixPosition(place);
        expect(Math.hypot(p.x - toe.x, p.z - toe.z), `${i} ${side}`).toBeLessThan(0.16);
        expect(cast.contacts.dark(i * 2 + n), `${i} ${side}`).toBeGreaterThan(0.3);
      }
    }
    // In the air there is next to nothing under a jumper.
    const p = c.player(3);
    p.act = Act.Jump;
    p.t = JUMP_CROUCH + JUMP_RISE;
    cast.update(c.s, 1, 1 / 60, ballOf(c.s));
    for (const n of [6, 7]) expect(cast.contacts.dark(n)).toBeLessThan(0.12);
  });

  it("draws nobody who is to be left out, nor their image in the floor, nor the shade under their shoes", () => {
    const c = Court.live(FIVE_STILL);
    const cast = castOf(model, 5);
    const mirrored = cast.mirror.children.filter((o) => (o as SkinnedMesh).isSkinnedMesh);
    const drawn = (): boolean[] => [...Array(10).keys()].map((i) => {
      const all = [cast.athlete(i).root.visible, mirrored[i]?.visible, cast.contacts.dark(i * 2) > 0, cast.contacts.dark(i * 2 + 1) > 0];
      expect(new Set(all).size, `player ${i}: ${all.join()}`).toBe(1);
      return all[0] as boolean;
    });
    settle(cast, c.s);
    expect(drawn()).toEqual(Array(10).fill(true));
    cast.without = (1 << 3) | (1 << 7);
    cast.update(c.s, 1, 1 / 60, ballOf(c.s));
    expect(drawn()).toEqual([true, true, true, false, true, true, true, false, true, true]);
    // And back they are in the next picture that is to have them.
    cast.without = 0;
    cast.update(c.s, 1, 1 / 60, ballOf(c.s));
    expect(drawn()).toEqual(Array(10).fill(true));
  });

  it("keeps the close bodies for those who are drawn", () => {
    const c = Court.live(FIVE_STILL);
    const cast = castOf(model, 5);
    const close = (i: number): boolean => (cast.athlete(i).root.getObjectByName(model.info.lods[0]) as Mesh).visible;
    const eye = new Vector3();
    const near = (): number[] => {
      cast.update(c.s, 1, 1 / 60, ballOf(c.s), eye);
      return [...Array(10).keys()].filter(close);
    };
    const p = c.player(4);
    eye.set(p.x + 0.4, 1.5, p.z);
    settle(cast, c.s);
    const before = near();
    expect(before).toContain(4);
    cast.without = 1 << 4;
    const after = near();
    expect(after).not.toContain(4);
    expect(after.length).toBeGreaterThanOrEqual(Math.min(before.length, 9));
  });

  it("is not thrown by a ball that nobody holds", () => {
    const c = Court.live(FIVE_STILL);
    c.s.ballMode = BallMode.Loose;
    c.s.holder = -1;
    const cast = castOf(model, 5);
    settle(cast, c.s, 10);
    for (let i = 0; i < 10; i++) expect(Number.isFinite(at(cast.athlete(i), "hand_r").x)).toBe(true);
  });
});

/** Plays a match on two steps a frame, as a screen does, drawing every frame. `each` is told of each one. */
function film(c: Court, cast: Cast, frames: number, each: (frame: number) => void = () => {}): void {
  for (let n = 0; n < frames; n++) {
    c.step(2);
    cast.update(c.s, 1, 1 / 60, ballOf(c.s));
    each(n);
  }
}
/** How far the ball is from where this hand would hold it. */
const fromHand = (cast: Cast, slot: number, hand: "l" | "r", ball: Vector3): number => cast.athlete(slot).grip(hand, new Vector3()).distanceTo(ball);

describe("the ball in the hands of a cast", () => {
  /** Player 0 with the ball and nobody near, `out` metres in front of its basket. */
  function alone(out: number, across = 0): Court {
    const c = Court.live(HANDS_ON);
    c.place(1, 6, 10);
    c.placeFromHoop(0, out, across);
    c.give(0);
    return c;
  }

  it("runs on its legs and dribbles above them: the hand meets the ball and pushes it down again", () => {
    const c = alone(17);
    c.stick(0, 0, -7);
    const cast = castOf(model, 1);
    film(c, cast, 45);
    let held = 0;
    let left = 0;
    let apart = 0;
    const a = cast.athlete(0);
    film(c, cast, 90, () => {
      const hand = c.player(0).side > 0 ? "r" : "l";
      if (c.s.bounce >= CATCH_TICK + 4 && c.s.bounce <= PUSH_TICK) {
        held++;
        expect(fromHand(cast, 0, hand, ballOf(c.s)), `bounce ${c.s.bounce}`).toBeLessThan(0.07);
      }
      if (c.s.bounce > PUSH_TICK + 14) {
        left++;
        // The hand waits for it up there, and does not follow it to the floor.
        expect(at(a, `hand_${hand}`).y, `bounce ${c.s.bounce}`).toBeGreaterThan(0.6);
      }
      apart = Math.max(apart, Math.abs(at(a, "ball_l").z - at(a, "ball_r").z));
    });
    expect(held).toBeGreaterThan(15);
    expect(left).toBeGreaterThan(4);
    // Striding out underneath, not shuffling.
    expect(apart).toBeGreaterThan(0.8);
  });

  it("changes hands when the match does", () => {
    for (const run of [0, -7]) {
      const c = alone(14);
      c.stick(0, 0, run);
      const cast = castOf(model, 1);
      film(c, cast, 50);
      const from = c.player(0).side > 0 ? "r" : "l";
      const to = from === "r" ? "l" : "r";
      // The camera is behind the shooter, so a swipe to the left is towards its left hand.
      c.swipe(0, from === "r" ? -1 : 1);
      expect(c.player(0).cross).toBeGreaterThan(0);
      c.until(() => c.player(0).cross === 0, 80);
      cast.update(c.s, 1, 1 / 60, ballOf(c.s));
      film(c, cast, 8);
      expect(fromHand(cast, 0, to, ballOf(c.s)), `run ${run}`).toBeLessThan(0.08);
      expect(fromHand(cast, 0, from, ballOf(c.s)), `run ${run}`).toBeGreaterThan(0.3);
    }
  });

  it("takes a lay-up up in one hand, on the side the match says, with its feet as high as the match has them", () => {
    for (const across of [1.6, -1.6]) {
      const c = alone(2.6, across);
      const p = c.player(0);
      // At a jog: any faster with nobody in the way and it would be a dunk.
      p.vx = -across * 0.75;
      p.vz = -1.9;
      c.stick(0, across > 0 ? -2 : 2, -3);
      const cast = castOf(model, 1);
      film(c, cast, 4);
      c.press(0);
      c.step(2);
      expect(p.kind).toBe(Kind.Layup);
      const hand = p.side > 0 ? "r" : "l";
      // From the court's right the right hand is the outside one.
      expect(hand).toBe(across > 0 ? "r" : "l");
      film(c, cast, 20);
      const { takeoff, ideal } = timing(Kind.Layup);
      while (p.t < ideal - 1) {
        film(c, cast, 1);
        expect(fromHand(cast, 0, hand, ballOf(c.s)), `step ${p.t} from ${across}`).toBeLessThan(0.09);
        if (p.t > takeoff + 8) expect(lowestToe(cast.athlete(0)), `step ${p.t}`).toBeGreaterThan(rise(Kind.Layup, p.t) - 0.12);
      }
      expect(at(cast.athlete(0), `hand_${hand}`).y).toBeGreaterThan(at(cast.athlete(0), "head").y + 0.25);
    }
  });

  it("gets the ball over the ring for a dunk, however tall the player is", () => {
    for (const slot of [0, 4]) {
      const c = Court.live(FIVE_STILL);
      for (let k = 5; k < 10; k++) c.place(k, -6 + 3 * (k - 5), 10);
      for (let k = 0; k < 5; k++) c.place(k, -6 + 3 * k, 4);
      c.placeFromHoop(slot, 3.2);
      c.give(slot);
      const p = c.player(slot);
      p.vz = -4.2;
      const cast = castOf(model, 5);
      film(c, cast, 2);
      c.press(0);
      c.step(2);
      expect(p.kind).toBe(Kind.Dunk);
      const hand = p.side > 0 ? "r" : "l";
      film(c, cast, 26);
      while (p.t < 86) {
        film(c, cast, 1);
        expect(fromHand(cast, slot, hand, ballOf(c.s)), `step ${p.t} of ${slot}`).toBeLessThan(0.1);
      }
      expect(at(cast.athlete(slot), `hand_${hand}`).y).toBeGreaterThan(3.05);
    }
  });

  it("hangs on the front of the ring between the grab and the drop, wherever it is dragged to", () => {
    // As the ring is fixed, and bent and pulled out of its place with the whole stand.
    for (const [slot, bent, sunk, leant] of [[0, 0, 0, 0], [4, 0, 0, 0], [0, 0.1, 0.03, 0.03]] as const) {
      for (const from of [3.2, 1.0]) {
        const c = Court.live(FIVE_STILL);
        for (let k = 5; k < 10; k++) c.place(k, -6 + 3 * (k - 5), 10);
        for (let k = 0; k < 5; k++) c.place(k, -6 + 3 * k, 4);
        c.placeFromHoop(slot, from);
        c.give(slot);
        const p = c.player(slot);
        p.vz = from > 2 ? -4.2 : 0;
        const cast = castOf(model, 5);
        cast.iron[0].set(bent, sunk, leant);
        film(c, cast, 2);
        c.press(0);
        c.step(2);
        expect(p.kind).toBe(from > 2 ? Kind.Dunk : Kind.Slam);
        while (p.t < timing(Kind.Dunk).ideal) film(c, cast, 1);
        c.release(0);
        while (p.t < DUNK_GRAB + 2) film(c, cast, 1);
        const hands = p.kind === Kind.Slam ? (["r", "l"] as const) : p.side > 0 ? (["r"] as const) : (["l"] as const);
        for (; p.t < DUNK_DROP - 2; film(c, cast, 1)) {
          for (const h of hands) {
            // The fingers are over the ring: how far the middle of them is from its nearest point.
            const f = at(cast.athlete(slot), `middle_02_${h}`);
            const z = f.z + HOOP_Z - leant;
            const out = Math.hypot(f.x, z);
            const gap = Math.hypot(out - RIM_INNER_RADIUS - RIM_TUBE_RADIUS, f.y - RIM_HEIGHT + sunk + bent * (z - BACKBOARD_FACE_Z));
            expect(gap, `${h} of ${slot} at step ${p.t}, a ${p.kind === Kind.Slam ? "slam" : "dunk"}`).toBeLessThan(0.07);
          }
        }
      }
    }
  });

  it("keeps its feet on the floor for a free throw", () => {
    const c = alone(5.8);
    c.press(0);
    c.step(2);
    c.player(0).kind = Kind.Set;
    const cast = castOf(model, 1);
    film(c, cast, 30, () => expect(lowestToe(cast.athlete(0)), `step ${c.player(0).t}`).toBeLessThan(0.07));
    expect(fromHand(cast, 0, "r", ballOf(c.s))).toBeLessThan(0.08);
  });

  it("puts both hands out for a pass and has them on the ball as it comes", () => {
    const c = Court.live(FIVE_STILL);
    for (let k = 5; k < 10; k++) c.place(k, -6 + 3 * (k - 5), 11);
    c.place(0, -3, 0);
    c.place(1, 4, 0);
    for (const k of [2, 3, 4]) c.place(k, -6 + 3 * k, 8);
    c.give(0);
    const cast = castOf(model, 5);
    film(c, cast, 40);
    c.stick(0, 7, 0);
    c.pass(0);
    c.stick(0, 0, 0);
    for (let n = 0; n < 30 && c.s.throwT > 0; n++) film(c, cast, 1);
    expect(c.s.passTo).toBe(1);
    film(c, cast, 4);
    // The passer has followed it out with both hands, in front of the chest.
    const from = cast.athlete(0);
    for (const h of ["hand_l", "hand_r"]) {
      expect(at(from, h).y, h).toBeGreaterThan(1.0);
      expect(at(from, h).sub(at(from, "head")).setY(0).length(), h).toBeGreaterThan(0.3);
    }
    for (let n = 0; n < 60 && c.s.holder !== 1; n++) film(c, cast, 1);
    // Caught with both arms out, and brought in with both hands.
    for (const h of ["l", "r"] as const) expect(fromHand(cast, 1, h, ballOf(c.s)), `${h} as it is caught`).toBeLessThan(0.3);
    film(c, cast, 3);
    for (const h of ["l", "r"] as const) expect(fromHand(cast, 1, h, ballOf(c.s)), `${h} once it has it`).toBeLessThan(0.1);
  });

  it("leaves a ball that is being thrown to somebody in the air until it gets there", () => {
    const c = new Court(FIVE_STILL, 3);
    const cast = castOf(model, 5);
    let seen = 0;
    for (let n = 0; n < 600 && c.s.phase !== MatchPhase.Live; n++) {
      film(c, cast, 1);
      if (c.s.ballMode !== BallMode.Held || c.s.catchT < 40) continue;
      seen++;
      const a = cast.athlete(c.s.holder);
      for (const h of ["hand_l", "hand_r"]) expect(at(a, h).distanceTo(ballOf(c.s)), h).toBeGreaterThan(0.5);
    }
    // The opening toss is a short one. If there was none to see, start one.
    if (seen === 0) {
      const s = c.s;
      s.phase = MatchPhase.Reset;
      s.catchT = s.catchN = 60;
      s.ball.x = s.ball.px = c.player(s.holder).x + 5;
      s.ball.y = s.ball.py = 1.5;
      settle(cast, s, 40);
      const a = cast.athlete(s.holder);
      for (const h of ["hand_l", "hand_r"]) expect(at(a, h).distanceTo(ballOf(s)), h).toBeGreaterThan(2);
      // Turned to nobody's dribble: both hands are up in front, not one down at the side.
      expect(Math.abs(at(a, "hand_l").y - at(a, "hand_r").y)).toBeLessThan(0.3);
    }
  });
});

describe("a cast without the ball", () => {
  it("backs off with its chest to the ball, and its feet going the right way", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const holder = c.player(0);
    const guard = c.player(5);
    c.place(5, holder.x, holder.z - 2.5);
    guard.fx = 0;
    guard.fz = 1;
    const cast = castOf(model, 5);
    travel(cast, c.s, 5, 0, -3.2, 90);
    const a = cast.athlete(5);
    expect(chest(a).z).toBeGreaterThan(0.95);
    // A foot that is down goes forward under a body that is going back.
    let down = 0;
    let gone = 0;
    const lows: { y: number; z: number }[] = [];
    travel(cast, c.s, 5, 0, -3.2, 120, () => {
      const toe = at(a, "ball_l");
      lows.push({ y: toe.y, z: toe.z - guard.z });
    });
    const least = Math.min(...lows.map((l) => l.y));
    for (let n = 1; n < lows.length; n++) {
      if (lows[n - 1]!.y < least + 0.015 && lows[n]!.y < least + 0.015) {
        down++;
        gone += lows[n]!.z - lows[n - 1]!.z;
      }
    }
    expect((gone / down) * 60).toBeGreaterThan(3.2 * 0.75);
    expect((gone / down) * 60).toBeLessThan(3.2 * 1.25);
  });

  it("leans into a start, and stands up straight again once it is going", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    c.s.phase = MatchPhase.Reset;
    const cast = castOf(model, 5);
    const mate = c.player(2);
    mate.fx = 0;
    mate.fz = 1;
    settle(cast, c.s, 60);
    const tip = (): number => new Vector3(0, 1, 0).applyQuaternion(cast.athlete(2).root.quaternion).z;
    expect(Math.abs(tip())).toBeLessThan(0.01);
    let most = 0;
    for (let n = 0; n < 90; n++) {
      const speed = Math.min(4.5, n * 0.4);
      mate.pz = mate.z;
      mate.z += speed / 120;
      cast.update(c.s, 1, 1 / 60, ballOf(c.s));
      most = Math.max(most, tip());
    }
    expect(most).toBeGreaterThan(0.08);
    expect(most).toBeLessThan(0.2);
    expect(Math.abs(tip())).toBeLessThan(0.02);
  });

  it("cheers a basket: the scorer with a fist, some of the others with their hands up too, and nobody on the other side", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const cast = castOf(model, 5);
    settle(cast, c.s, 60);
    const s = c.s;
    s.phase = MatchPhase.Dead;
    s.ballMode = BallMode.Dead;
    s.holder = -1;
    s.last.kind = Play.Make;
    s.last.team = 0;
    s.last.by = 0;
    s.last.tick = s.tick;
    const high = new Array<number>(10).fill(0);
    for (let n = 0; n < 100; n++) {
      s.tick += 2;
      cast.update(s, 1, 1 / 60, ballOf(s));
      // The defenders take a moment to put their hands down.
      if (n > 40) for (let i = 0; i < 10; i++) high[i] = Math.max(high[i] as number, at(cast.athlete(i), "hand_r").y, at(cast.athlete(i), "hand_l").y);
    }
    expect(high[0]).toBeGreaterThan(1.3);
    expect(high.slice(1, 5).filter((y) => y > 1.3).length).toBeGreaterThan(1);
    // The others have a hand on the chest at most: that one was mine.
    for (let i = 5; i < 10; i++) expect(high[i], `player ${i}`).toBeLessThan(1.5);
  });
});

describe("a blocked shot", () => {
  /** How far the nearer hand of whoever blocks it is from the ball at the moment itself, and an instant later how far down the ball's side of the body it has swung, for every block in a few whole matches. */
  function blocks(seeds: readonly number[]): { gap: number; after: number; swung: number }[] {
    const out: { gap: number; after: number; swung: number }[] = [];
    for (const seed of seeds) {
      const m = new Match(seed, FIVE_WATCH);
      const tape = new Tape(m);
      const cast = castOf(model, 5);
      while (m.state.phase !== MatchPhase.Over) {
        m.step();
        tape.keep();
        const hit = m.events.items.slice(0, m.events.count).some((e) => e.type === EventType.Block);
        m.events.count = 0;
        if (!hit) continue;
        const when = m.state.tick;
        const by = m.state.last.by;
        for (let i = 0; i < 24; i++) m.step();
        m.events.count = 0;
        // The same half second again, drawn this time.
        if (!tape.mark(when - 60)) continue;
        tape.rewind(when - 60);
        cast.reset();
        const draw = (to: number): void => {
          while (tape.state.tick < to) {
            tape.step();
            if ((to - tape.state.tick) % 2 === 0) cast.update(tape.state, 1, 1 / 60, ballOf(tape.state));
          }
        };
        draw(when);
        const hand = fromHand(cast, by, "l", ballOf(tape.state)) < fromHand(cast, by, "r", ballOf(tape.state)) ? "l" : "r";
        const gap = fromHand(cast, by, hand, ballOf(tape.state));
        const high = at(cast.athlete(by), `hand_${hand}`).y;
        draw(when + 20);
        out.push({ gap, after: fromHand(cast, by, hand, ballOf(tape.state)), swung: high - at(cast.athlete(by), `hand_${hand}`).y });
      }
    }
    return out;
  }

  it("is met by a hand, and the hand swings on down instead of going after the ball", () => {
    const all = blocks([3, 8, 13, 21]);
    expect(all.length).toBeGreaterThan(10);
    const gaps = all.map((b) => b.gap).sort((a, b) => a - b);
    const told = gaps.map((g) => g.toFixed(2)).join(" ");
    expect(gaps[Math.floor(gaps.length / 2)], told).toBeLessThan(0.1);
    // A few are at the very end of an arm, or a little past it.
    expect(gaps.filter((g) => g < 0.25).length / gaps.length, told).toBeGreaterThan(0.8);
    const swung = all.filter((b) => b.gap < 0.25).map((b) => b.swung).sort((a, b) => a - b);
    expect(swung[Math.floor(swung.length / 2)], swung.map((g) => g.toFixed(2)).join(" ")).toBeGreaterThan(0.12);
  });
});

describe("the moves that open, on a body", () => {
  function alone(out: number, across = 0): Court {
    const c = Court.live(HANDS_ON);
    c.place(1, 6, 10);
    c.placeFromHoop(0, out, across);
    c.give(0);
    return c;
  }
  /** Which way the hips point, in radians. */
  const yaw = (cast: Cast): number => {
    const v = ahead(cast.athlete(0), "pelvis", hips);
    return Math.atan2(v.x, v.z);
  };
  const hips = new Vector3();
  beforeAll(() => {
    const rest = model.spawn();
    rest.root.updateMatrixWorld(true);
    hips.set(0, 0, 1).applyQuaternion((rest.root.getObjectByName("pelvis") as Bone).getWorldQuaternion(new Quaternion()).invert());
  });
  const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  /** Plays it on and adds up how far round the hips go, in whole turns. To its right is less than none. */
  function turns(c: Court, cast: Cast, frames: number, each: (frame: number) => void = () => {}): number {
    let last = yaw(cast);
    let sum = 0;
    film(c, cast, frames, (n) => {
      const now = yaw(cast);
      sum += Math.atan2(Math.sin(now - last), Math.cos(now - last));
      last = now;
      each(n);
    });
    return sum / (2 * Math.PI);
  }

  it("a spin goes all the way round, the way the match turns, with the ball in a hand from beginning to end", () => {
    const c = alone(12);
    c.stick(0, 0, -7);
    const cast = castOf(model, 1);
    film(c, cast, 50);
    const p = c.player(0);
    const from = p.side > 0 ? "r" : "l";
    const to = from === "r" ? "l" : "r";
    c.move(0, Move.Spin);
    expect(p.trick).toBe(Trick.Spin);
    let furthest = 0;
    let worst = 0;
    const round = turns(c, cast, SPIN_TICKS / 2 + 14, () => {
      if (p.trick !== Trick.Spin) return;
      furthest = Math.max(furthest, apart(yaw(cast), Math.atan2(p.fx, p.fz)));
      if (p.trickT > 14) worst = Math.max(worst, Math.min(fromHand(cast, 0, from, ballOf(c.s)), fromHand(cast, 0, to, ballOf(c.s))));
    });
    // With the ball in the right hand the back is turned to the right.
    expect(round).toBeGreaterThan(from === "r" ? -1.15 : 0.85);
    expect(round).toBeLessThan(from === "r" ? -0.85 : 1.15);
    expect(furthest).toBeLessThan(0.75);
    expect(worst).toBeLessThan(0.1);
  });

  it("a dunk with a turn in it turns once in the air, and comes to the ring facing it", () => {
    const c = alone(3.4, 0.4);
    const p = c.player(0);
    p.vz = -4.2;
    c.stick(0, 0, -7);
    const cast = castOf(model, 1);
    film(c, cast, 2);
    c.press(0);
    film(c, cast, 10);
    expect(p.kind).toBe(Kind.Dunk);
    c.swipe(0, 1);
    const hand = p.side > 0 ? "r" : "l";
    let worst = 0;
    const round = turns(c, cast, 34, () => {
      if (p.t > 30 && p.t < 86) worst = Math.max(worst, fromHand(cast, 0, hand, ballOf(c.s)));
    });
    expect(p.trick).toBe(Trick.Round);
    expect(Math.abs(round)).toBeGreaterThan(0.85);
    expect(Math.abs(round)).toBeLessThan(1.15);
    expect(Math.sign(round)).toBe(-p.trickDir);
    expect(worst).toBeLessThan(0.16);
    expect(apart(yaw(cast), Math.atan2(-p.x, -HOOP_Z - p.z))).toBeLessThan(0.7);
  });

  it("a step-back is a hop, with the chest to the ring all the way", () => {
    const c = alone(6);
    c.stick(0, 0, -5);
    const cast = castOf(model, 1);
    film(c, cast, 24);
    c.stick(0, 0, 0);
    c.move(0, Move.Back);
    const p = c.player(0);
    const was = p.z;
    let up = 0;
    let off = 0;
    film(c, cast, 16, (n) => {
      up = Math.max(up, lowestToe(cast.athlete(0)));
      if (n > 5) off = Math.max(off, apart(yaw(cast), Math.atan2(-p.x, -HOOP_Z - p.z)));
    });
    expect(p.z).toBeGreaterThan(was + 0.8);
    expect(up).toBeGreaterThan(0.09);
    expect(up).toBeLessThan(0.3);
    expect(off).toBeLessThan(0.6);
    film(c, cast, 12);
    expect(lowestToe(cast.athlete(0))).toBeLessThan(0.08);
  });

  it("a fadeaway leans away from the ring as the ball goes, and its hands still have the ball", () => {
    const c = alone(5);
    const cast = castOf(model, 1);
    film(c, cast, 30);
    const p = c.player(0);
    c.press(0);
    c.stick(0, 0, 7);
    let worst = 0;
    film(c, cast, Math.round(IDEAL_TICK / 2) - 1, () => {
      if (p.t > 26) worst = Math.max(worst, fromHand(cast, 0, p.side > 0 ? "r" : "l", ballOf(c.s)));
    });
    expect(p.trick).toBe(Trick.Fade);
    const a = cast.athlete(0);
    // The ring is towards -z: the head is further from it than the feet are.
    const over = at(a, "head").z - (at(a, "ball_l").z + at(a, "ball_r").z) / 2;
    expect(over).toBeGreaterThan(0.14);
    expect(worst).toBeLessThan(0.1);
  });

  it("a euro step goes over to the side it steps to", () => {
    const lean = (dir: number): number => {
      const c = alone(3, 0.1);
      const p = c.player(0);
      p.vz = -2.2;
      c.stick(0, 0, -3);
      const cast = castOf(model, 1);
      film(c, cast, 4);
      c.press(0);
      film(c, cast, 4);
      expect(p.kind).toBe(Kind.Layup);
      if (dir !== 0) c.swipe(0, dir);
      film(c, cast, 8);
      const a = cast.athlete(0);
      return at(a, "head").x - p.x;
    };
    const none = lean(0);
    // The camera looks up the court, so to its right is towards +x.
    expect(lean(1) - none).toBeGreaterThan(0.08);
    expect(lean(-1) - none).toBeLessThan(-0.08);
  });
});
