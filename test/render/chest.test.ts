// How a chest turns as something begins, over five matches. It takes a while, so it has a file to itself and runs beside the others.
import { type Bone, MathUtils, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import type { Athlete } from "../../src/render/athlete";
import { BallPath } from "../../src/render/ballPath";
import { AWAY } from "../../src/sim/match/command";
import { Match } from "../../src/sim/match/match";
import { Act } from "../../src/sim/match/state";
import { castOf, loadAthlete } from "./model";

const { radToDeg } = MathUtils;
const model = await loadAthlete();
const at = (a: Athlete, bone: string): Vector3 => new Vector3().setFromMatrixPosition((a.root.getObjectByName(bone) as Bone).matrixWorld);
/** From one angle to another the short way, in degrees. */
const turned = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180;

describe("a chest", () => {
  it("does not jump round in one picture as a lay-up, a shot or a pass begins", () => {
    const jumps: string[] = [];
    let seen = 0;
    for (const seed of [35, 12, 7, 19, 3]) {
      const m = new Match(seed, (fiveASide[1] as (typeof fiveASide)[number]).rules);
      m.setCommand(0, AWAY);
      const cast = castOf(model, 5);
      const path = new BallPath();
      const was = new Array<number>(10).fill(0);
      const rate = new Array<number>(10).fill(0);
      const act = new Array<number>(10).fill(0);
      const since = new Array<number>(10).fill(99);
      for (let f = 0; f < 60 * 25; f++) {
        m.step();
        m.step();
        m.events.count = 0;
        cast.update(m.state, 1, 1 / 60, path.update(m.state, 1, 1 / 60));
        for (let i = 0; i < 10; i++) {
          const a = cast.athlete(i);
          const across = at(a, "upperarm_l").sub(at(a, "upperarm_r"));
          const now = radToDeg(Math.atan2(-across.z, across.x));
          const v = turned(was[i] as number, now);
          const p = m.state.players[i] as { act: number };
          if (p.act !== act[i]) since[i] = 0;
          act[i] = p.act;
          if (f > 30 && (since[i] as number) < 4 && p.act === Act.Shoot) {
            seen++;
            if (Math.abs(v - (rate[i] as number)) > 9) jumps.push(`${seed}@${m.state.tick} player ${i}: ${(rate[i] as number).toFixed(0)} then ${v.toFixed(0)}`);
          }
          (since[i] as number)++;
          was[i] = now;
          rate[i] = v;
        }
      }
    }
    expect(seen).toBeGreaterThan(50);
    expect(jumps).toEqual([]);
  });
});
