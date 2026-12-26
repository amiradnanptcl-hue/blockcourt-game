import { describe, expect, it } from "vitest";
import { GUIDE, MEDIUM } from "../../src/levels/oneOnOne";
import { hashState } from "../../src/sim/hash";
import { decodeRecord, encodeRecord, InputRecord, packCommand } from "../../src/sim/match/command";
import { Match, replayMatch } from "../../src/sim/match/match";
import { MAX_REWIND } from "../../src/sim/match/online";
import type { MatchRules } from "../../src/sim/match/rules";
import { MatchPhase } from "../../src/sim/match/state";
import { Fidget } from "./fidget";

const RULES: MatchRules = { halfSeconds: 90, shotClockSeconds: 12, teamSize: 1, skills: [null, MEDIUM], mates: [MEDIUM, MEDIUM], guide: GUIDE };
const TWO_PEOPLE: MatchRules = { halfSeconds: 90, shotClockSeconds: 12, teamSize: 1, skills: [null, null], mates: [MEDIUM, MEDIUM], guide: GUIDE };

function play(seed: number, rules: MatchRules, steps: number, fidgets: readonly Fidget[]): Match {
  const m = new Match(seed, rules);
  for (let i = 0; i < steps; i++) {
    for (let slot = 0; slot < fidgets.length; slot++) m.setCommand(slot, fidgets[slot]!.at(m.state.tick));
    m.step();
  }
  return m;
}

describe("a match", () => {
  it("gives the same score for the same seed and the same inputs", () => {
    const a = play(42, RULES, 9000, [new Fidget(7)]);
    const b = play(42, RULES, 9000, [new Fidget(7)]);
    expect(b.state.score).toEqual(a.state.score);
    expect(hashState(b.state)).toBe(hashState(a.state));
    // And something did happen in it.
    expect(a.state.stats[0]!.shots + a.state.stats[1]!.shots).toBeGreaterThan(3);
  });

  it("is a different match with other inputs, or another seed", () => {
    const a = hashState(play(42, RULES, 4000, [new Fidget(7)]).state);
    expect(hashState(play(42, RULES, 4000, [new Fidget(8)]).state)).not.toBe(a);
    expect(hashState(play(43, RULES, 4000, [new Fidget(7)]).state)).not.toBe(a);
  });

  it("can be played again from its record alone, to the same end", () => {
    const m = play(5, RULES, 24000, [new Fidget(3)]);
    const again = replayMatch(5, RULES, m.record, m.state.tick);
    expect(again.score).toEqual(m.state.score);
    expect(again.winner).toBe(m.state.winner);
    expect(again.hash).toBe(hashState(m.state));
    expect(m.state.phase).toBe(MatchPhase.Over);
  });

  it("keeps a slot for each person, and the record survives being packed into bytes", () => {
    const m = play(9, TWO_PEOPLE, 6000, [new Fidget(1), new Fidget(2)]);
    expect(m.record.slots).toBe(2);
    expect(m.record.count(0)).toBeGreaterThan(50);
    expect(m.record.count(1)).toBeGreaterThan(50);
    const bytes = encodeRecord(m.record);
    // A few bytes a change, not a few bytes a step.
    expect(bytes.length).toBeLessThan(6000);
    const again = replayMatch(9, TWO_PEOPLE, decodeRecord(bytes), m.state.tick);
    expect(again.hash).toBe(hashState(m.state));
  });

  it("ignores commands for a slot the computer plays", () => {
    const plain = play(4, RULES, 3000, [new Fidget(5)]);
    const meddled = new Match(4, RULES);
    const fidget = new Fidget(5);
    const meddler = new Fidget(6);
    for (let i = 0; i < 3000; i++) {
      meddled.setCommand(0, fidget.at(meddled.state.tick));
      meddled.setCommand(1, meddler.at(meddled.state.tick));
      meddled.step();
    }
    expect(hashState(meddled.state)).toBe(hashState(plain.state));
  });
});

describe("saving and restoring", () => {
  it("save, run as far as a phone may go back, restore, run it again: the same hash, anywhere in a match", () => {
    const m = new Match(21, RULES);
    const fidget = new Fidget(4);
    /** `fresh` steps take new input from the thumbs. Steps run again read what is on record. */
    const run = (steps: number, fresh: boolean): void => {
      for (let i = 0; i < steps; i++) {
        if (fresh) m.setCommand(0, fidget.at(m.state.tick));
        m.step();
      }
    };
    const save = m.snapshot();
    let checks = 0;
    for (let start = 0; start < 23000; start += 37) {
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
    expect(checks).toBeGreaterThan(600);
  });

  it("restoring takes back everything, including what the computer was thinking", () => {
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

  it("a rewind can be given different inputs for the steps it takes back", () => {
    const m = new Match(8, TWO_PEOPLE);
    const save = m.snapshot();
    for (let i = 0; i < 400; i++) m.step();
    m.save(save);
    for (let i = 0; i < MAX_REWIND; i++) m.step();
    const idle = hashState(m.state);
    // The other phone's inputs arrive late: it was running all along.
    m.restore(save);
    m.amend(1, m.state.tick, packCommand(0, 7, false, 0, 0));
    for (let i = 0; i < MAX_REWIND; i++) m.step();
    expect(hashState(m.state)).not.toBe(idle);
    expect(m.state.players[1]!.vz).toBeGreaterThan(1);
  });

  it("going back as far as a phone may is far inside the 3 ms budget on this machine", () => {
    const m = new Match(3, RULES);
    const save = m.snapshot();
    const fidget = new Fidget(9);
    for (let i = 0; i < 3000; i++) {
      m.setCommand(0, fidget.at(m.state.tick));
      m.step();
    }
    m.save(save);
    const rounds = 400;
    // Warm up, then time.
    for (let r = 0; r < 100; r++) {
      m.restore(save);
      for (let i = 0; i < MAX_REWIND; i++) m.step();
    }
    const t0 = performance.now();
    for (let r = 0; r < rounds; r++) {
      m.restore(save);
      for (let i = 0; i < MAX_REWIND; i++) m.step();
    }
    const each = (performance.now() - t0) / rounds;
    console.log(`Restore and re-run ${MAX_REWIND} steps: ${each.toFixed(4)} ms`);
    // Run alone this is about a tenth of a millisecond, and a phone is several times slower than this machine. The bar sits
    // where a real slip would still show when the whole suite runs many files at once.
    expect(each).toBeLessThan(1);
  });
});

describe("the record", () => {
  it("can have a late command slotted in for a step already passed", () => {
    const r = new InputRecord(2);
    const a = packCommand(1, 0, false, 0, 0);
    const b = packCommand(2, 0, false, 0, 0);
    const c = packCommand(3, 0, false, 0, 0);
    r.set(1, 10, a);
    r.set(1, 30, c);
    r.amend(1, 20, b);
    expect([5, 10, 19, 20, 29, 30, 40].map((t) => r.read(1, t))).toEqual([packCommand(0, 0, false, 0, 0), a, a, b, b, c, c]);
    // Amending the same step again replaces it.
    r.amend(1, 20, a);
    expect(r.read(1, 25)).toBe(a);
  });
});
