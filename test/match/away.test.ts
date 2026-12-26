// A person who drops out of an online match: the computer plays their team from the step the
// server says so, in the simulation itself, so both phones and any replay agree on it.
import { describe, expect, it } from "vitest";
import { hashState } from "../../src/sim/hash";
import { AWAY, commandAway, decodeRecord, encodeRecord, InputRecord, NEUTRAL, packCommand } from "../../src/sim/match/command";
import { Match, replayMatch } from "../../src/sim/match/match";
import type { MatchRules } from "../../src/sim/match/rules";
import { MatchPhase } from "../../src/sim/match/state";
import { Court } from "./harness";
import { FIVE_STILL, STEADY } from "./rules";

/** Five a side with a person on each team and team-mates who play. */
const TWO_PEOPLE: MatchRules = { ...FIVE_STILL, mates: [STEADY, STEADY] };
const GONE = NEUTRAL | AWAY;

function toTheEnd(c: Court): void {
  let steps = 0;
  while (c.s.phase !== MatchPhase.Over && steps++ < 120 * 400) c.step();
}

describe("the away mark", () => {
  it("rides in a command without disturbing the rest of it", () => {
    const c = packCommand(-3, 5, true, 1, 9) | AWAY;
    expect(commandAway(c)).toBe(true);
    expect(commandAway(c & ~AWAY)).toBe(false);
    expect(commandAway(NEUTRAL)).toBe(false);
  });

  it("is kept by the record, through packing and back", () => {
    const r = new InputRecord(2);
    r.set(1, 400, GONE);
    r.set(1, 900, NEUTRAL);
    const back = decodeRecord(encodeRecord(r));
    expect(commandAway(back.read(1, 399))).toBe(false);
    expect(commandAway(back.read(1, 400))).toBe(true);
    expect(commandAway(back.read(1, 899))).toBe(true);
    expect(commandAway(back.read(1, 900))).toBe(false);
  });
});

describe("a person who is away", () => {
  it("is shown in the state, step by step", () => {
    const c = new Court(TWO_PEOPLE, 3);
    c.step(5);
    expect(c.s.away).toEqual([false, false]);
    c.cmd[1] = GONE;
    c.step();
    expect(c.s.away).toEqual([false, true]);
    c.cmd[1] = NEUTRAL;
    c.step();
    expect(c.s.away).toEqual([false, false]);
  });

  it("has the computer play their whole team, where idle thumbs would only stand there", () => {
    const idle = new Court(TWO_PEOPLE, 3);
    toTheEnd(idle);
    // Nobody at the controls of either team: the ball is never shot.
    expect(idle.s.stats[1]!.shots).toBe(0);

    let shots = 0;
    let points = 0;
    let passes = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const away = new Court(TWO_PEOPLE, seed);
      away.cmd[1] = GONE;
      toTheEnd(away);
      shots += away.s.stats[1]!.shots;
      points += away.s.score[1]!;
      passes += away.s.stats[1]!.passes;
    }
    expect(shots).toBeGreaterThan(15);
    expect(points).toBeGreaterThan(15);
    // Few of them: an idle thumb leaves its player standing, and the way past is open.
    expect(passes).toBeGreaterThan(0);
  });

  it("never counts as having the button down", () => {
    const c = Court.live(TWO_PEOPLE, 3);
    c.cmd[1] = packCommand(0, 0, true, 0, 0) | AWAY;
    c.step(3);
    expect(c.s.buttons[1]).toBe(false);
  });

  it("steers again from the step they come back", () => {
    const c = Court.live(TWO_PEOPLE, 4);
    c.cmd[1] = GONE;
    c.step(600);
    c.cmd[1] = packCommand(7, 0, false, 0, 0);
    c.step(40);
    const p = c.player(c.s.control[1]!);
    // Flat out along +x, as the stick says, whatever the computer had in mind.
    expect(p.vx).toBeGreaterThan(3);
    expect(c.s.away[1]).toBe(false);
  });

  it("has lost if still away at the end, whatever the score", () => {
    const c = new Court(TWO_PEOPLE, 5);
    c.cmd[1] = GONE;
    c.s.score[1] = 40;
    toTheEnd(c);
    expect(c.s.score[1]!).toBeGreaterThan(c.s.score[0]!);
    expect(c.s.winner).toBe(0);
  });

  it("can still win by coming back before the end", () => {
    const c = new Court(TWO_PEOPLE, 5);
    c.cmd[1] = GONE;
    c.s.score[1] = 40;
    c.until(() => c.s.half === 2 && c.s.phase === MatchPhase.Live, 120 * 200);
    c.cmd[1] = NEUTRAL;
    toTheEnd(c);
    expect(c.s.winner).toBe(1);
  });

  it("with both away the score decides, and the free throws get taken", () => {
    let throws = 0;
    for (const seed of [1, 2, 3, 4]) {
      const c = new Court(TWO_PEOPLE, seed);
      c.cmd[0] = c.cmd[1] = GONE;
      toTheEnd(c);
      expect(c.s.phase).toBe(MatchPhase.Over);
      const [a, b] = c.s.score as [number, number];
      expect(c.s.winner).toBe(a > b ? 0 : 1);
      throws += c.s.stats[0]!.freeThrows + c.s.stats[1]!.freeThrows;
    }
    expect(throws).toBeGreaterThan(0);
  });
});

describe("a match with someone away in it", () => {
  it("plays again from its record to the same end", () => {
    const m = new Match(11, TWO_PEOPLE);
    const run = (to: number): void => {
      while (m.state.tick < to) m.step();
    };
    m.setCommand(0, packCommand(0, -7, false, 0, 0));
    run(3000);
    m.setCommand(1, GONE);
    run(9000);
    m.setCommand(1, packCommand(2, 2, false, 0, 0));
    run(12000);
    m.setCommand(0, GONE);
    for (let i = 0; i < 120 * 400 && m.state.phase !== MatchPhase.Over; i++) m.step();
    expect(m.state.phase).toBe(MatchPhase.Over);
    const again = replayMatch(11, TWO_PEOPLE, decodeRecord(encodeRecord(m.record)), m.state.tick);
    expect(again.hash).toBe(hashState(m.state));
    expect(again.winner).toBe(1);
  });
});
