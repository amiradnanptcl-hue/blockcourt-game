// The computer does the moves too: hardly ever on Easy, often on Hard, and never one that is not open.
import { describe, expect, it } from "vitest";
import { EASY, HARD, ROOKIE } from "../../src/levels/oneOnOne";
import { Match } from "../../src/sim/match/match";
import type { MatchRules, Skill } from "../../src/sim/match/rules";
import { MatchPhase, Play } from "../../src/sim/match/state";
import { Trick } from "../../src/sim/match/tricks";
import { EventType } from "../../src/sim/events";
import { FIVE_WATCH, HANDS_ON } from "./rules";

const NAMES = ["", "back", "spin", "round", "euro", "fade", "lob"] as const;

interface Seen {
  did: number[];
  points: number;
  shakes: number;
}

/** Plays whole matches between two computers of a skill, and counts the moves they do. */
function watch(rules: MatchRules, skill: Skill, seeds: readonly number[]): Seen {
  const seen: Seen = { did: [0, 0, 0, 0, 0, 0, 0], points: 0, shakes: 0 };
  for (const seed of seeds) {
    const m = new Match(seed, { ...rules, skills: [skill, skill], ...(rules.mates ? { mates: [skill, skill] } : {}) });
    let n = 0;
    while (m.state.phase !== MatchPhase.Over && n++ < 60000) {
      m.events.count = 0;
      m.step();
      for (let k = 0; k < m.events.count; k++) {
        const e = m.events.items[k];
        if (e?.type === EventType.Trick) seen.did[e.strength] = (seen.did[e.strength] ?? 0) + 1;
        if (e?.type === EventType.Shake) seen.shakes++;
      }
    }
    expect(m.state.phase).toBe(MatchPhase.Over);
    seen.points += (m.state.score[0] ?? 0) + (m.state.score[1] ?? 0);
  }
  return seen;
}

const all = (s: Seen): number => s.did.reduce((a, b) => a + b, 0);

describe("the computer's moves", () => {
  it("on Hard are seen often in a team match, every kind of them", () => {
    const s = watch(FIVE_WATCH, HARD, [1, 2, 3, 4, 5, 6]);
    expect(all(s) / 6, JSON.stringify(s)).toBeGreaterThan(4);
    expect(all(s) / 6, JSON.stringify(s)).toBeLessThan(24);
    for (const t of [Trick.Back, Trick.Spin, Trick.Euro, Trick.Fade, Trick.Lob]) expect(s.did[t], NAMES[t]).toBeGreaterThan(0);
  });

  it("are seen one on one as well, but for the one that takes two", () => {
    const s = watch(HANDS_ON, HARD, [1, 2, 3, 4, 5]);
    expect(all(s) / 5, JSON.stringify(s)).toBeGreaterThan(2);
    expect(s.did[Trick.Lob]).toBe(0);
  });

  it("are rare on Easy, and somebody new to the game sees none", () => {
    expect(all(watch(FIVE_WATCH, EASY, [1, 2])) / 2).toBeLessThan(4);
    expect(all(watch(FIVE_WATCH, ROOKIE, [1, 2]))).toBe(0);
  });

  it("are only those that are open", () => {
    expect(all(watch({ ...FIVE_WATCH, open: [0, 0] }, HARD, [1, 2]))).toBe(0);
  });

  it("an alley-oop is thrown down more often than not", () => {
    // Somebody who throws one at every other chance, to see enough of them.
    const showman: Skill = { ...HARD, tricks: 6 };
    let thrown = 0;
    let down = 0;
    for (const seed of [1, 2, 3, 4]) {
      const m = new Match(seed, { ...FIVE_WATCH, skills: [showman, showman], mates: [showman, showman] });
      let up = -1;
      let n = 0;
      while (m.state.phase !== MatchPhase.Over && n++ < 60000) {
        m.events.count = 0;
        m.step();
        for (let k = 0; k < m.events.count; k++) {
          const e = m.events.items[k];
          if (e?.type === EventType.Trick && e.strength === Trick.Lob) {
            thrown++;
            up = m.state.tick;
          }
        }
        if (up >= 0 && m.state.last.tick > up && m.state.last.kind === Play.Make) {
          if (m.state.last.tick - up < 260) down++;
          up = -1;
        }
      }
    }
    expect(thrown).toBeGreaterThan(3);
    expect(down / thrown).toBeGreaterThan(0.5);
  });
});
