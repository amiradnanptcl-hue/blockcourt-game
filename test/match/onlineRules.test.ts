// Two phones in an online match each work out the same game, so they have to have the same rules. A phone may have had the
// page open since yesterday, and the other one loaded it just now. PROTOCOL is what tells them apart: the match server
// asks a phone with another one to reload. So once a number has been published, any change to what a match does has to raise
// it, however small. Whoever changes the simulation is reminded here, and whoever thinks that it makes no difference is
// shown whether that is so.
import { describe, expect, it } from "vitest";
import { EventType } from "../../src/sim/events";
import { hashState } from "../../src/sim/hash";
import { AWAY, Move, NEUTRAL, packCommand, PASS } from "../../src/sim/match/command";
import { Match } from "../../src/sim/match/match";
import { formatRules, HASH_EVERY, PROTOCOL } from "../../src/sim/match/online";
import { MatchPhase } from "../../src/sim/match/state";
import { Trick } from "../../src/sim/match/tricks";
import { createRng, nextFloat, type RngState } from "../../src/sim/rng";
import { written } from "./written";

const MATCHES = 12;
/** For each PROTOCOL how the simulation was written, comments and layout aside, and what these matches come to by it. */
const RULES: Record<number, { written: string; played: string }> = {
  // What each side has put on goes with the start of a match. The matches themselves come out as they did for 9.
  10: {
    written: "fad41636493b7127",
    played: "bec364c7 7f517a0b 33e712a7 5ebb1c8a 97a4ff26 958433bc a5bd092b 292b0ee2 2da4aa24 28c37e23 5cf34140 aeaa3687",
  },
};

/** The levels, the goals and the season are about matches against the computer. An online one knows nothing of them: test/tables/edition.test.ts watches over those. */
const ONLINE = (file: string): boolean => !/^(levels|goals|season)\//.test(file);

/** Somebody who does everything there is to do, in no sensible order, and is away for a good part of it: then the computer plays for them, and it knows how. */
class Everything {
  private readonly rng: RngState;
  private stick: [number, number] = [0, 0];
  private held = false;
  private next = 0;
  private back = 0;

  constructor(seed: number) {
    this.rng = createRng(seed);
  }

  private some(n: number): number {
    return Math.floor(nextFloat(this.rng) * n);
  }

  at(tick: number): number {
    if (tick < this.back) return NEUTRAL | AWAY;
    let flick = 0;
    let lag = 0;
    if (tick >= this.next) {
      this.next = tick + 4 + this.some(this.held ? 90 : 40);
      const what = this.some(100);
      if (what < 40) this.stick = [this.some(15) - 7, this.some(15) - 7];
      else if (what < 68) {
        this.held = !this.held;
        lag = this.some(4);
      } else if (what < 84) {
        flick = this.some(2) * 2 - 1;
        lag = [Move.Cross, Move.Back, Move.Spin][this.some(3)] ?? Move.Cross;
      } else if (what < 97) flick = PASS;
      else {
        this.held = false;
        this.back = tick + 600 + this.some(1800);
      }
    }
    return packCommand(this.stick[0], this.stick[1], this.held, flick, lag);
  }
}

/** Plays a match, and gives a number for all of it: the state each second, and what was heard and seen on the way. `saw` is told each event and its strength. */
function play(seed: number, saw: (type: number, strength: number) => void): string {
  const rules = formatRules("five");
  if (!rules) throw new Error("There is no such match any more");
  const m = new Match(seed, rules);
  const people = [new Everything(2 * seed), new Everything(2 * seed + 1)];
  let sum = 0x811c9dc5;
  const add = (text: string): void => {
    for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 0x01000193) >>> 0;
  };
  while (m.state.phase !== MatchPhase.Over && m.state.tick < 120 * 600) {
    people.forEach((p, slot) => m.setCommand(slot, p.at(m.state.tick)));
    m.events.count = 0;
    m.step();
    for (let i = 0; i < m.events.count; i++) {
      const e = m.events.items[i];
      if (e) saw(e.type, e.strength);
    }
    if (m.state.tick % HASH_EVERY === 0) add(hashState(m.state));
  }
  add(hashState(m.state));
  return sum.toString(16).padStart(8, "0");
}

describe("the rules of an online match", () => {
  it("are written as they were for this PROTOCOL", () => {
    const now = written(ONLINE);
    if (now === RULES[PROTOCOL]?.written) return;
    expect.fail(
      `src/sim is not as it was for PROTOCOL ${PROTOCOL}. If a match can come out any other way by it, and ${PROTOCOL} has been published, raise PROTOCOL in src/sim/match/online.ts, and then publish the match server and the game together. For the number that it has then, put in RULES: written: "${now}"`,
    );
  });

  it("make the same of the same matches as they did for this PROTOCOL", () => {
    const events = new Set<number>();
    const tricks = new Set<number>();
    const played = Array.from({ length: MATCHES }, (_, i) =>
      play(i + 1, (type, strength) => {
        events.add(type);
        if (type === EventType.Trick) tricks.add(strength);
      }),
    ).join(" ");
    // These matches are only worth something if they get to everything that there is in one.
    expect(Object.entries(EventType).filter(([, type]) => !events.has(type)).map(([name]) => name)).toEqual([]);
    expect(Object.entries(Trick).filter(([, t]) => t !== Trick.None && !tricks.has(t)).map(([name]) => name)).toEqual([]);
    if (played === RULES[PROTOCOL]?.played) return;
    expect.fail(`A match does not come out as it did for PROTOCOL ${PROTOCOL}. If that has been published it has to be raised: see above. For the number that it has then, put in RULES: played: "${played}"`);
  });
});
