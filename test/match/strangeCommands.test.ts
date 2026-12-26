// An online match takes whatever sixteen bits a phone sends as what its person's thumbs are doing. A changed phone can send
// ones that no thumb makes: the stick past its end, a flick that stands for no move, all at once and at every step. None of
// that may break the match, for that would break it on the other phone as well, nor get anybody anything.
import { describe, expect, it } from "vitest";
import { SIM_HZ } from "../../src/sim/constants";
import { hashState } from "../../src/sim/hash";
import { AWAY, NEUTRAL, packCommand, STICK_MAX, withStick } from "../../src/sim/match/command";
import { HALF_LENGTH, HALF_WIDTH } from "../../src/sim/match/court";
import { Match } from "../../src/sim/match/match";
import { formatRules } from "../../src/sim/match/online";
import { MatchPhase, type MatchState } from "../../src/sim/match/state";

const RULES = formatRules("five")!;

/** Numbers of a kind that is the same each time. */
function rolls(seed: number): () => number {
  let s = seed;
  return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8;
}

/** Every number there is in the state, wherever it is. */
function numbers(value: unknown, at = "state"): [string, number][] {
  if (typeof value === "number") return [[at, value]];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, v]) => numbers(v, `${at}.${key}`));
}

function sound(s: MatchState): void {
  for (const [at, n] of numbers(s)) if (!Number.isFinite(n)) throw new Error(`${at} is ${n} at step ${s.tick}`);
  for (const p of s.players) {
    expect(Math.abs(p.x)).toBeLessThan(HALF_WIDTH + 3);
    expect(Math.abs(p.z)).toBeLessThan(HALF_LENGTH + 3);
  }
}

describe("commands that no thumb makes", () => {
  const kinds: [string, (roll: () => number) => number][] = [
    ["anything at all, at every step", (roll) => roll() & 0x7fff],
    ["the stick past its end, with everything held", (roll) => (roll() & 0x7f00) | 0xff | (1 << 8)],
    ["flicks that stand for no move, all the time", (roll) => withStick(packCommand(0, 0, false, roll() % 2 === 0 ? 1 : -1, 3 + (roll() % 13)), (roll() % 15) - STICK_MAX, 8)],
  ];
  it.each(kinds)("do not break a match: %s", (_, make) => {
    for (const seed of [3, 71]) {
      const [once, again] = [0, 1].map(() => {
        const roll = rolls(seed);
        const m = new Match(seed, RULES);
        for (let t = 0; t < 90 * SIM_HZ; t++) {
          m.stepWith([make(roll) & ~AWAY, make(roll) & ~AWAY]);
          m.events.count = 0;
          if (t % 40 === 0) sound(m.state);
        }
        return hashState(m.state);
      });
      // Both phones work out the same.
      expect(again).toBe(once);
    }
  });

  it("do not make anybody quicker: a stick past its end is one that is all the way over", () => {
    /** The furthest that whoever is steered gets in a second, with the stick held like this. */
    const furthest = (stick: number): number => {
      let most = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const m = new Match(seed, RULES);
        while (m.state.phase !== MatchPhase.Live) m.stepWith([NEUTRAL, NEUTRAL]);
        let run = 0;
        for (let t = 0; t < 4 * SIM_HZ; t++) {
          const i = m.state.control[1] ?? 0;
          const p = m.state.players[i]!;
          const [x, z] = [p.x, p.z];
          m.stepWith([NEUTRAL, withStick(NEUTRAL, stick, stick)]);
          if (m.state.control[1] === i) run = Math.max(run, Math.hypot(p.x - x, p.z - z) * SIM_HZ);
        }
        most = Math.max(most, run);
      }
      return most;
    };
    expect(furthest(8)).toBeLessThan(furthest(STICK_MAX) * 1.02);
  });
});
