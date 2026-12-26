// The hard rules, with ten players on the floor: the same seed and inputs give the same
// match, a match can be played again from its record, and what a phone has run ahead can be taken back.
import { describe, expect, it } from "vitest";
import { GUIDE, MEDIUM } from "../../src/levels/oneOnOne";
import { hashState } from "../../src/sim/hash";
import { decodeRecord, encodeRecord, packCommand, PASS } from "../../src/sim/match/command";
import { Match, replayMatch } from "../../src/sim/match/match";
import { MAX_REWIND } from "../../src/sim/match/online";
import type { MatchRules } from "../../src/sim/match/rules";
import { MatchPhase } from "../../src/sim/match/state";
import { createRng, nextFloat, type RngState } from "../../src/sim/rng";

const CLOCKS = { halfSeconds: 90, shotClockSeconds: 12, guide: GUIDE };
const RULES: MatchRules = { ...CLOCKS, teamSize: 5, skills: [null, MEDIUM], mates: [MEDIUM, MEDIUM] };
const TWO_PEOPLE: MatchRules = { ...CLOCKS, teamSize: 5, skills: [null, null], mates: [MEDIUM, MEDIUM] };

/** Thumbs with no plan that use everything: the stick, the button, crossovers and the second button. */
class Fidget {
  private readonly rng: RngState;
  private mx = 0;
  private mz = 0;
  private held = false;
  private lag = 0;
  private next = 0;

  constructor(seed: number) {
    this.rng = createRng(seed);
  }

  at(tick: number): number {
    let swipe = 0;
    if (tick >= this.next) {
      const r = nextFloat(this.rng);
      if (r < 0.4) {
        this.mx = Math.floor(nextFloat(this.rng) * 15) - 7;
        this.mz = Math.floor(nextFloat(this.rng) * 15) - 7;
      } else if (r < 0.65) {
        this.held = !this.held;
        this.lag = Math.floor(nextFloat(this.rng) * 3);
      } else if (r < 0.85) swipe = PASS;
      else swipe = r < 0.92 ? -1 : 1;
      this.next = tick + 2 + Math.floor(nextFloat(this.rng) * (this.held ? 80 : 50));
    }
    return packCommand(this.mx, this.mz, this.held, swipe, this.lag);
  }
}

function play(seed: number, rules: MatchRules, steps: number, fidgets: readonly Fidget[]): Match {
  const m = new Match(seed, rules);
  for (let i = 0; i < steps; i++) {
    for (let slot = 0; slot < fidgets.length; slot++) m.setCommand(slot, fidgets[slot]!.at(m.state.tick));
    m.step();
  }
  return m;
}

describe("a five-a-side match", () => {
  it("gives the same score for the same seed and the same inputs", () => {
    const a = play(42, RULES, 9000, [new Fidget(7)]);
    const b = play(42, RULES, 9000, [new Fidget(7)]);
    expect(b.state.score).toEqual(a.state.score);
    expect(hashState(b.state)).toBe(hashState(a.state));
    // And the thumbs did pass the ball about.
    expect(a.state.stats[0]!.passes).toBeGreaterThan(3);
  });

  it("is a different match with other inputs, or another seed", () => {
    const a = hashState(play(42, RULES, 4000, [new Fidget(7)]).state);
    expect(hashState(play(42, RULES, 4000, [new Fidget(8)]).state)).not.toBe(a);
    expect(hashState(play(43, RULES, 4000, [new Fidget(7)]).state)).not.toBe(a);
  });

  it("can be played again from its record alone, to the same end", () => {
    const m = play(5, RULES, 36000, [new Fidget(3)]);
    const again = replayMatch(5, RULES, m.record, m.state.tick);
    expect(again.score).toEqual(m.state.score);
    expect(again.winner).toBe(m.state.winner);
    expect(again.hash).toBe(hashState(m.state));
    expect(m.state.phase).toBe(MatchPhase.Over);
  });

  it("keeps one slot for each person, however many players a team has", () => {
    const m = play(9, TWO_PEOPLE, 6000, [new Fidget(1), new Fidget(2)]);
    expect(m.record.slots).toBe(2);
    const bytes = encodeRecord(m.record);
    expect(bytes.length).toBeLessThan(6000);
    const again = replayMatch(9, TWO_PEOPLE, decodeRecord(bytes), m.state.tick);
    expect(again.hash).toBe(hashState(m.state));
  });
});

describe("saving and restoring ten players", () => {
  it("save, run as far as a phone may go back, restore, run it again: the same hash, anywhere in a match", () => {
    const m = new Match(21, TWO_PEOPLE);
    const fidgets = [new Fidget(4), new Fidget(5)];
    const run = (steps: number, fresh: boolean): void => {
      for (let i = 0; i < steps; i++) {
        if (fresh) for (let slot = 0; slot < 2; slot++) m.setCommand(slot, fidgets[slot]!.at(m.state.tick));
        m.step();
      }
    };
    const save = m.snapshot();
    let checks = 0;
    for (let start = 0; start < 23000; start += 53) {
      run(start - m.state.tick, true);
      m.save(save);
      const before = hashState(m.state);
      run(MAX_REWIND, true);
      const first = hashState(m.state);
      m.restore(save);
      expect(m.state.tick).toBe(start);
      expect(hashState(m.state)).toBe(before);
      run(MAX_REWIND, false);
      expect(hashState(m.state)).toBe(first);
      checks++;
    }
    expect(checks).toBeGreaterThan(400);
  });

  it("restoring takes back everything, including what all eight computer players were thinking", () => {
    const m = new Match(8, RULES);
    const save = m.snapshot();
    for (let i = 0; i < 2000; i++) m.step();
    m.save(save);
    const kept = structuredClone(m.state);
    for (let i = 0; i < 600; i++) m.step();
    expect(m.state).not.toEqual(kept);
    m.restore(save);
    expect(m.state).toEqual(kept);
  });

  it("going back as far as a phone may stays inside the budget on this machine", () => {
    const m = new Match(3, RULES);
    const save = m.snapshot();
    const fidget = new Fidget(9);
    const times: number[] = [];
    // Timed at many points of a match, since a set attack costs more thinking than a walk to marks.
    for (let stop = 0; stop < 40; stop++) {
      for (let i = 0; i < 500; i++) {
        m.setCommand(0, fidget.at(m.state.tick));
        m.step();
      }
      m.save(save);
      for (let r = 0; r < 30; r++) {
        m.restore(save);
        for (let i = 0; i < MAX_REWIND; i++) m.step();
      }
      // The best of three, so that another test file taking the processor for a moment does not count.
      let best = Infinity;
      for (let batch = 0; batch < 3; batch++) {
        const t0 = performance.now();
        for (let r = 0; r < 20; r++) {
          m.restore(save);
          for (let i = 0; i < MAX_REWIND; i++) m.step();
        }
        best = Math.min(best, (performance.now() - t0) / 20);
      }
      times.push(best);
      m.restore(save);
    }
    times.sort((a, b) => a - b);
    const typical = times[times.length >> 1] ?? 0;
    const worst = times[times.length - 1] ?? 0;
    console.log(`Restore and re-run ${MAX_REWIND} steps, five a side: typical ${typical.toFixed(4)} ms, worst ${worst.toFixed(4)} ms`);
    // Run alone this is about 0.35 ms. The whole suite runs many files at once, which slows
    // each one several times over, so the bar sits where a real slip would still show. The
    // budget on a phone is 3 ms.
    expect(typical).toBeLessThan(1.5);
  });
});
