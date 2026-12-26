// How the players take a basket: who cheers, how, and who they do it to.
import { type Bone, MathUtils, Quaternion, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { AthleteModel } from "../../src/render/athlete";
import type { Cast } from "../../src/render/cast";
import { manner, REACTIONS } from "../../src/render/reactions";
import { Kind } from "../../src/sim/finish";
import { BallMode, MatchPhase, Play } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL } from "../match/rules";
import { castOf, loadAthlete } from "./model";

let model: AthleteModel;
beforeAll(async () => {
  model = await loadAthlete();
});

interface Told {
  kind: Play;
  by: number;
  team: number;
  points: number;
}

/** What each of ten players does over the three seconds after a play, by the names of the clips. */
function after(last: Told, more: (c: Court) => void = () => {}): { did: Set<string>[]; cast: Cast; c: Court } {
  const c = Court.live(FIVE_STILL);
  const cast = castOf(model, 5);
  c.s.phase = MatchPhase.Dead;
  c.s.holder = -1;
  c.s.ballMode = BallMode.Dead;
  Object.assign(c.s.last, last, { tick: c.s.tick });
  more(c);
  const did = Array.from({ length: 10 }, () => new Set<string>());
  for (let f = 0; f < 180; f++) {
    c.s.tick += 2;
    cast.update(c.s, 1, 1 / 60, new Vector3(0, 0.12, -10));
    for (let i = 0; i < 10; i++) did[i]?.add(cast.doing(i));
  }
  return { did, cast, c };
}
const cheered = (did: Set<string> | undefined): string[] => [...(did ?? [])].filter((n) => REACTIONS.some((r) => r === n) && manner(n).glad);

describe("the players take a basket", () => {
  it("whoever scores through a foul is cheered for it, and not whoever fouled them", () => {
    // Player 7 has fouled player 2, who scored all the same and has one free throw to come.
    const { did } = after({ kind: Play.Foul, by: 7, team: 0, points: 1 }, (c) => (c.s.ftShooter = 2));
    expect(cheered(did[2])).not.toEqual([]);
    expect(did.slice(0, 5).filter((d) => cheered(d).length > 0).length).toBeGreaterThan(2);
    for (let i = 5; i < 10; i++) expect(cheered(did[i]), `player ${i}`).toEqual([]);
  });

  it("and it is on their faces: a dunk is shouted about, the team smiles, and the others are let down", () => {
    const { cast } = after({ kind: Play.Make, by: 1, team: 0, points: 2 }, (c) => (c.player(1).kind = Kind.Dunk));
    // Three seconds on it is all but over.
    for (let i = 0; i < 10; i++) expect(cast.shows(i).x, `player ${i}`).toBeLessThan(0.6);
    const c = Court.live(FIVE_STILL);
    Object.assign(c.s.last, { kind: Play.Make, by: 1, team: 0, points: 2, tick: c.s.tick });
    c.s.phase = MatchPhase.Dead;
    c.player(1).kind = Kind.Dunk;
    const now = castOf(model, 5);
    for (let f = 0; f < 60; f++) {
      c.s.tick += 2;
      now.update(c.s, 1, 1 / 60, new Vector3(0, 0.12, -10));
    }
    expect(now.shows(1).x).toBeGreaterThan(0.35);
    for (const mate of [0, 2, 3, 4]) expect(now.shows(mate).y, `player ${mate}`).toBeGreaterThan(0.5);
    for (const other of [5, 6, 7, 8, 9]) expect(now.shows(other).z, `player ${other}`).toBeGreaterThan(0.5);
    // What the shirt is drawn with is what the cast has worked out: nothing is copied.
    now.reset();
    now.update(c.s, 1, 1 / 60, new Vector3(0, 0.12, -10));
    expect(now.shows(1).x).toBeLessThan(0.35);
  });

  it("a foul that only stops play is clapped by the side that gets it, at most, and whoever gave it owns up or asks what for", () => {
    const { did } = after({ kind: Play.Foul, by: 7, team: 0, points: 2 }, (c) => (c.s.ftShooter = 2));
    for (let i = 0; i < 10; i++) for (const n of cheered(did[i])) expect([n, i < 5], `player ${i}`).toEqual(["clap", true]);
    expect([...did[7]!].some((n) => n === "own" || n === "what")).toBe(true);
  });

  it("a dunk, a three and an easy two are not taken the same way", () => {
    const by = (points: number, kind: Kind): string[] =>
      cheered(
        after({ kind: Play.Make, by: 1, team: 0, points }, (c) => {
          c.player(1).kind = kind;
        }).did[1],
      );
    const dunk = by(2, Kind.Dunk);
    const three = by(3, Kind.Jumper);
    const two = by(2, Kind.Layup);
    for (const one of [dunk, three, two]) expect(one).toHaveLength(1);
    expect(new Set([dunk[0], three[0], two[0]]).size).toBe(3);
  });

  it("those who clap look at whoever scored", () => {
    const { did, cast, c } = after({ kind: Play.Make, by: 3, team: 0, points: 2 }, () => {});
    void did;
    c.s.last.tick = c.s.tick - 150;
    for (let f = 0; f < 30; f++) cast.update(c.s, 1, 1 / 60, new Vector3(0, 0.12, -10));
    const rest = model.spawn();
    rest.root.updateMatrixWorld(true);
    const q = new Quaternion();
    const face = new Vector3(0, 0, 1).applyQuaternion((rest.root.getObjectByName("head") as Bone).getWorldQuaternion(q).invert());
    let clapping = 0;
    for (let i = 0; i < 5; i++) {
      if (cast.doing(i) !== "clap") continue;
      clapping++;
      const head = cast.athlete(i).root.getObjectByName("head") as Bone;
      const way = face.clone().applyQuaternion(head.getWorldQuaternion(q)).setY(0);
      const p = c.player(3);
      const to = new Vector3(p.x, 0, p.z).sub(new Vector3().setFromMatrixPosition(head.matrixWorld)).setY(0);
      expect(MathUtils.radToDeg(way.angleTo(to)), `player ${i}`).toBeLessThan(75);
    }
    expect(clapping).toBeGreaterThan(0);
  });
});
