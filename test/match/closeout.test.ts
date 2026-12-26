// How a computer player goes out to somebody who shoots: not before it has seen the shot, and the
// weaker it is the further off it stays. A beginner had a hand in the face on every shot they took.
import { describe, expect, it } from "vitest";
import { TEAM_HARD, TEAM_ROOKIE } from "../../src/levels/fiveASide";
import { HOOP_Z } from "../../src/sim/match/court";
import type { Skill } from "../../src/sim/match/rules";
import { contestOn } from "../../src/sim/match/step";
import { Court } from "./harness";
import { HANDS_ON } from "./rules";

/** How much a computer that guards at its own distance bothers a jump shot, as it is let go, over many shots. */
function bother(skill: Skill): number {
  let sum = 0;
  const N = 30;
  for (let seed = 1; seed <= N; seed++) {
    const c = Court.live({ ...HANDS_ON, skills: [null, skill], mates: [skill, skill] }, seed);
    const me = c.player(0);
    const foe = c.player(1);
    c.give(0);
    me.x = 0;
    me.z = -HOOP_Z + 5;
    foe.x = 0;
    foe.z = me.z - skill.guardGap;
    foe.vx = foe.vz = 0;
    c.step(40 + (seed % 9));
    c.press(0);
    c.step(72);
    sum += contestOn(c.s, 0) / N;
  }
  return sum;
}

describe("going out to a shooter", () => {
  it("a beginner's computer is a long way short of a hand in the face, and a hard one is not", () => {
    const soft = bother(TEAM_ROOKIE);
    const hard = bother(TEAM_HARD);
    expect(soft).toBeLessThan(0.45);
    expect(hard).toBeGreaterThan(0.75);
  });
});
