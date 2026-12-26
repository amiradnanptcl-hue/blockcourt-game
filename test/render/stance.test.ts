// How a defender is set: low in the legs, chest up, and not all of them leaning the same way.
import { type Bone, MathUtils, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import type { Athlete, AthleteModel } from "../../src/render/athlete";
import { BallPath } from "../../src/render/ballPath";
import { AWAY } from "../../src/sim/match/command";
import { Match } from "../../src/sim/match/match";
import { Act, MatchPhase } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL } from "../match/rules";
import { castOf, loadAthlete } from "./model";

let model: AthleteModel;
beforeAll(async () => {
  model = await loadAthlete();
});

const at = (a: Athlete, bone: string): Vector3 => new Vector3().setFromMatrixPosition((a.root.getObjectByName(bone) as Bone).matrixWorld);
/** How far the trunk leans over from upright, in degrees. */
const over = (a: Athlete): number => MathUtils.radToDeg(at(a, "neck_01").sub(at(a, "pelvis")).angleTo(new Vector3(0, 1, 0)));
/** How far the trunk leans to its own left, in degrees, for somebody who faces `turn`. */
function aside(a: Athlete, turn: number): number {
  const t = at(a, "neck_01").sub(at(a, "pelvis"));
  return MathUtils.radToDeg(Math.atan2(t.x * Math.cos(turn) - t.z * Math.sin(turn), t.y));
}

describe("a defender's stance", () => {
  it("has the chest up, standing and on the move, all through a match", () => {
    const rules = (fiveASide[1] as (typeof fiveASide)[number]).rules;
    const seen: number[] = [];
    for (const seed of [11, 35]) {
      const m = new Match(seed, rules);
      m.setCommand(0, AWAY);
      const cast = castOf(model, 5);
      const path = new BallPath();
      while (m.state.tick < 4200) {
        m.step();
        m.step();
        m.events.count = 0;
        cast.update(m.state, 1, 1 / 60, path.update(m.state, 1, 1 / 60));
        if (m.state.phase !== MatchPhase.Live) continue;
        for (let i = 0; i < 10; i++) {
          const p = m.state.players[i];
          if (p && p.team !== m.state.offence && p.act === Act.Free && cast.doing(i) === "") seen.push(over(cast.athlete(i)));
        }
      }
    }
    seen.sort((a, b) => a - b);
    expect(seen.length).toBeGreaterThan(5000);
    expect(seen[Math.floor(seen.length * 0.99)]).toBeLessThan(45);
    expect(seen.at(-1)).toBeLessThan(50);
  });

  it("does not break into a run for a moment as it backs off", () => {
    const c = Court.live(FIVE_STILL);
    c.placeFromHoop(0, 8);
    const h = c.player(0);
    c.place(5, h.x, h.z - 1.6);
    c.give(0);
    const cast = castOf(model, 5);
    const legs = (cast as unknown as { bodies: { layers: { clip: string; weight: number }[] }[] }).bodies[5]?.layers ?? [];
    const running = (): number => legs.filter((l) => ["walk", "jog", "run"].includes(l.clip)).reduce((sum, l) => sum + l.weight, 0);
    const film = (frames: number): number => {
      let most = 0;
      for (let i = 0; i < frames; i++) {
        c.step(2);
        cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z));
        most = Math.max(most, running());
      }
      return most;
    };
    film(40);
    // Straight back towards the basket, facing the ball. Further off than this it does turn and run.
    c.stick(1, 0, -7);
    expect(film(24)).toBeLessThan(0.05);
    expect(film(40)).toBeGreaterThan(0.9);
  });

  it("is low on the ball, and more upright away from it", () => {
    const c = Court.live(FIVE_STILL);
    c.placeFromHoop(0, 7);
    const h = c.player(0);
    c.place(5, h.x, h.z - 1.4);
    c.give(0);
    const cast = castOf(model, 5);
    for (let i = 0; i < 60; i++) {
      c.step(2);
      cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z));
    }
    const near = cast.athlete(5);
    const far = cast.athlete(6);
    expect(over(near)).toBeGreaterThan(28);
    expect(over(far)).toBeLessThan(over(near) - 6);
    expect(at(near, "pelvis").y / near.root.scale.y).toBeLessThan(at(far, "pelvis").y / far.root.scale.y - 0.05);
  });

  it("does not lean the same way for everybody", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const cast = castOf(model, 5);
    for (let i = 0; i < 60; i++) {
      c.step(2);
      cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z));
    }
    const ways = [5, 6, 7, 8, 9].map((i) => {
      const p = c.player(i);
      return aside(cast.athlete(i), Math.atan2(p.fx, p.fz));
    });
    const middle = (Math.min(...ways) + Math.max(...ways)) / 2;
    expect(Math.max(...ways) - Math.min(...ways)).toBeGreaterThan(6);
    expect(ways.filter((v) => v > middle).length).toBeGreaterThan(1);
    expect(ways.filter((v) => v < middle).length).toBeGreaterThan(1);
  });
});
