// Which way each player takes what happens. Only the choice is here: how it looks is in cheer.test.ts.
import { describe, expect, it } from "vitest";
import { EYES, manner, REACTIONS, Reactions } from "../../src/render/reactions";
import { SIM_HZ } from "../../src/sim/constants";
import { Kind } from "../../src/sim/finish";
import { BallMode, MatchPhase, type MatchState, Play } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL } from "../match/rules";

interface Told {
  kind: Play;
  by: number;
  team: number;
  points: number;
}
const TWO: Told = { kind: Play.Make, by: 1, team: 0, points: 2 };

/** Ten players standing after a play. The `nth` basket of its side. */
function after(last: Told, nth = 1, more: (s: MatchState) => void = () => {}): MatchState {
  const { s } = Court.live(FIVE_STILL);
  s.phase = MatchPhase.Dead;
  s.holder = -1;
  s.ballMode = BallMode.Dead;
  Object.assign(s.last, last, { tick: s.tick });
  s.stats[last.team]!.makes = nth;
  s.clock = 90 * SIM_HZ;
  more(s);
  return s;
}

/** What player `i` does over the seconds after it, each thing once and in order. */
function does(s: MatchState, i: number, seconds = 3.6, speed = 0): string[] {
  const did: string[] = [];
  const taken = new Reactions();
  const from = s.last.tick;
  for (let t = 0; t < seconds * SIM_HZ; t += 4) {
    s.tick = from + t;
    const now = taken.of(s, i, speed, 0);
    if (now && did[did.length - 1] !== now) did.push(now);
  }
  s.tick = from;
  return did;
}
const everybody = (s: MatchState, seconds?: number): string[][] => Array.from({ length: 10 }, (_, i) => does(s, i, seconds));
const dunk = (s: MatchState): void => void (s.players[1]!.kind = Kind.Dunk);

describe("a player's reactions", () => {
  it("do not come round again until the others have been seen: whoever scores does something else each time", () => {
    for (const [what, last, more] of [
      ["a two", TWO, undefined],
      ["a three", { ...TWO, points: 3 }, undefined],
      ["a dunk", TWO, dunk],
    ] as const) {
      const did = [1, 2, 3, 4, 5, 6].map((nth) => does(after(last, nth, more), 1)[0]);
      expect(did.every(Boolean), what).toBe(true);
      for (let k = 1; k < did.length; k++) expect(did[k], `${what}, basket ${k + 1}`).not.toBe(did[k - 1]);
      expect(new Set(did).size, what).toBeGreaterThan(2);
    }
  });

  it("have each side's own way in them: after every big one and every three, and after every other two", () => {
    const own = (last: Told, nth: number, more?: (s: MatchState) => void, team = 0): string | undefined => {
      const taken = new Reactions();
      taken.joys = team === 0 ? ["salute", ""] : ["", "salute"];
      const s = after(last, nth, more);
      s.tick += 0.6 * SIM_HZ;
      return taken.of(s, 1, 0, 0);
    };
    for (let nth = 1; nth < 7; nth++) {
      expect(own(TWO, nth, dunk)).toBe("salute");
      expect(own({ ...TWO, points: 3 }, nth)).toBe("salute");
      expect(own(TWO, nth) === "salute", `two number ${nth}`).toBe(nth % 2 === 1);
      expect(own(TWO, nth, dunk, 1), "the other side has not put it on").not.toBe("salute");
    }
  });

  it("say what sort of basket it was", () => {
    const seen = (last: Told, more?: (s: MatchState) => void): Set<string> => new Set([1, 2, 3, 4, 5, 6].map((nth) => does(after(last, nth, more), 1)[0]!));
    const two = seen(TWO);
    const three = seen({ ...TWO, points: 3 });
    const big = seen(TWO, dunk);
    expect(three.has("three")).toBe(true);
    expect(big.has("flex")).toBe(true);
    for (const only of ["three"]) expect(two.has(only) || big.has(only)).toBe(false);
    for (const only of ["flex", "victory"]) expect(two.has(only) || three.has(only)).toBe(false);
  });

  it("are not one and the same for a whole team: five mates do at least three different things, and so do the five who are beaten by a dunk", () => {
    for (let nth = 1; nth < 7; nth++) {
      const all = everybody(after(TWO, nth, dunk));
      const mates = new Set([0, 1, 2, 3, 4].flatMap((i) => all[i]![0] ?? "nothing"));
      const beaten = new Set([5, 6, 7, 8, 9].flatMap((i) => all[i]![0] ?? "nothing"));
      expect(mates.size, `basket ${nth}`).toBeGreaterThan(2);
      expect(beaten.size, `basket ${nth}`).toBeGreaterThan(2);
    }
  });

  it("are glad on one side and sorry on the other, and never the other way round", () => {
    for (const more of [undefined, dunk]) {
      for (let nth = 1; nth < 7; nth++) {
        const all = everybody(after(TWO, nth, more));
        for (let i = 0; i < 10; i++) for (const did of all[i]!) expect(manner(did).glad, `player ${i} does ${did}`).toBe(i < 5);
      }
    }
  });

  it("put the blame where it belongs: whoever was nearest to the scorer says it was theirs", () => {
    const s = after(TWO, 1, (c) => {
      c.players.forEach((p, i) => Object.assign(p, { x: i, z: 6 }));
      Object.assign(c.players[1]!, { x: 0, z: -9 });
      Object.assign(c.players[8]!, { x: 0.6, z: -9.5 });
    });
    expect(does(s, 8)[0]).toBe("mine");
    for (const i of [5, 6, 7, 9]) expect(does(s, i)).not.toContain("mine");
  });

  it("make more of a dunk than of an easy two, on both sides", () => {
    let easy = 0;
    let hard = 0;
    for (let nth = 1; nth < 7; nth++) {
      easy += everybody(after(TWO, nth)).slice(5).flat().length;
      hard += everybody(after(TWO, nth, dunk)).slice(5).flat().length;
    }
    expect(hard).toBeGreaterThan(easy * 1.3);
  });

  it("have whoever is called for a foul ask what for, and whoever got it clap", () => {
    const foul: Told = { kind: Play.Foul, by: 7, team: 0, points: 2 };
    const asks = new Set<string>();
    for (let tick = 0; tick < 5; tick++) {
      const s = after(foul, 1, (c) => {
        c.ftShooter = 2;
        c.stats[1]!.fouls = tick;
      });
      asks.add(does(s, 7)[0]!);
      for (let i = 0; i < 5; i++) for (const did of does(s, i)) expect(manner(did).glad, `player ${i} does ${did}`).toBe(true);
    }
    for (const did of asks) expect(["own", "what"]).toContain(did);
    expect(asks.size).toBe(2);
  });

  it("are for whoever scored through a foul, and not for who gave it", () => {
    const s = after({ kind: Play.Foul, by: 7, team: 0, points: 1 }, 1, (c) => (c.ftShooter = 2));
    expect(manner(does(s, 2)[0]!).glad).toBe(true);
    expect(["flex", "victory", "pound"]).toContain(does(s, 2)[0]);
    for (let i = 5; i < 10; i++) for (const did of does(s, i)) expect(manner(did).glad).toBe(false);
  });

  it("are tired ones while they wait: one or two of ten, and not always the same", () => {
    const seen = new Set<string>();
    for (let k = 0; k < 24; k++) {
      const s = after({ kind: Play.Out, by: -1, team: 0, points: 0 }, 1, (c) => (c.tick += k * 131));
      s.last.tick = s.tick;
      const all = everybody(s, 6);
      const busy = all.filter((d) => d.length > 0).length;
      expect(busy).toBeLessThan(7);
      for (const did of all.flat()) seen.add(did);
    }
    for (const did of ["hips", "wipe", "knees"]) expect(seen, did).toContain(did);
  });

  it("go on for as long as the winners feel like it, each in turn, and leave the others with nothing to say", () => {
    const s = after(TWO);
    s.phase = MatchPhase.Over;
    s.winner = 0;
    const taken = new Reactions();
    const winners = new Set<string>();
    const losers = new Set<string>();
    for (let over = 0; over < 14; over += 0.1) {
      for (let i = 0; i < 10; i++) {
        const did = taken.of(s, i, 0, over);
        if (did) (i < 5 ? winners : losers).add(did);
      }
    }
    expect(winners.size).toBeGreaterThan(4);
    expect(losers.size).toBeGreaterThan(2);
    for (const did of winners) expect(manner(did).glad).toBe(true);
    for (const did of losers) expect(manner(did).glad).toBe(false);
  });

  it("stop when the ball is live again, and nobody does any of it on the run that needs the legs", () => {
    const s = after(TWO, 1, dunk);
    s.phase = MatchPhase.Live;
    expect(everybody(s).flat()).toEqual([]);
    const running = after(TWO, 1, dunk);
    for (let i = 0; i < 10; i++) for (const did of does(running, i, 3.6, 3)) expect(manner(did).whole, `player ${i} does ${did}`).toBe(false);
  });

  it("leave whoever is about to be thrown the ball alone, and nobody wipes a brow on the walk back to their places", () => {
    for (let k = 0; k < 24; k++) {
      const s = after({ kind: Play.Out, by: -1, team: 0, points: 0 }, 1, (c) => (c.tick += k * 131));
      s.last.tick = s.tick;
      s.phase = MatchPhase.Reset;
      expect(everybody(s, 6).flat()).toEqual([]);
    }
    const s = after(TWO, 1, dunk);
    s.phase = MatchPhase.Reset;
    s.holder = 7;
    expect(does(s, 7)).toEqual([]);
    expect(does(s, 1)).not.toEqual([]);
  });

  it("are the same on two phones: they come from the match and from nothing else", () => {
    const a = everybody(after(TWO, 3, dunk));
    const b = everybody(after(TWO, 3, dunk));
    expect(a).toEqual(b);
  });

  it("each know what the hands and the eyes do in them", () => {
    for (const name of REACTIONS) {
      const how = manner(name);
      expect(how.hands).toHaveLength(2);
      expect(Object.values(EYES)).toContain(how.eyes);
    }
  });
});
