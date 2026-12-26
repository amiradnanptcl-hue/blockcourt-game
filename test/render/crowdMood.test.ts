// How the crowd takes what happens: who is on their feet, who is clapping, how loud it is.
import { describe, expect, it } from "vitest";
import { AWAY, CrowdMood, HOME } from "../../src/render/crowdMood";
import { EventType } from "../../src/sim/events";
import { Kind, timing } from "../../src/sim/finish";
import { SIM_HZ } from "../../src/sim/constants";
import { attackSign } from "../../src/sim/match/court";
import { BallMode, MatchPhase } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { HANDS_ON } from "../match/rules";

const FRAME = 1 / 60;
const quiet = { live: true, attacking: HOME, late: false, over: false, hoping: -1, line: -1, end: 0 };

function run(m: CrowdMood, seconds: number, now = quiet): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) m.update(FRAME, now);
}

describe("the crowd", () => {
  it("sits down to watch, with a few always on their feet", () => {
    const m = new CrowdMood();
    run(m, 5);
    expect(m.up[HOME]).toBeGreaterThan(0);
    expect(m.up[HOME]).toBeLessThan(0.08);
    expect(m.clap[HOME]).toBeLessThan(0.15);
    expect(m.noise).toBeLessThan(0.35);
  });

  it("jumps up for its own basket at once, sits again in a few seconds, and louder for a three", () => {
    const two = new CrowdMood();
    const three = new CrowdMood();
    for (const m of [two, three]) run(m, 1);
    two.scored(HOME, 2);
    three.scored(HOME, 3);
    run(two, 0.4);
    run(three, 0.4);
    expect(two.up[HOME]).toBeGreaterThan(0.4);
    expect(three.up[HOME]).toBeGreaterThan(two.up[HOME] + 0.2);
    expect(three.noise).toBeGreaterThan(two.noise);
    run(two, 5);
    run(three, 6);
    expect(two.up[HOME]).toBeLessThan(0.08);
    expect(three.up[HOME]).toBeLessThan(0.08);
  });

  it("leaves the other side's basket to the other side's fans, and goes quiet", () => {
    const m = new CrowdMood();
    run(m, 2);
    const before = m.noise;
    m.scored(AWAY, 2);
    run(m, 0.5);
    expect(m.up[AWAY]).toBeGreaterThan(0.4);
    expect(m.up[HOME]).toBeLessThan(0.08);
    // The home crowd is most of the noise.
    expect(m.noise).toBeLessThan(before + 0.15);
  });

  it("claps together on the beat while the other side attacks, and only then", () => {
    const m = new CrowdMood();
    run(m, 3);
    expect(m.together).toBeLessThan(0.05);
    run(m, 4, { ...quiet, attacking: AWAY });
    expect(m.together).toBeGreaterThan(0.9);
    expect(m.clap[HOME]).toBeGreaterThan(0.4);
    const beat = m.beat;
    m.update(FRAME, { ...quiet, attacking: AWAY });
    expect(m.beat).not.toBe(beat);
    expect(m.beat).toBeGreaterThanOrEqual(0);
    expect(m.beat).toBeLessThan(1);
    run(m, 3);
    expect(m.together).toBeLessThan(0.05);
  });

  it("is on its feet for the last seconds", () => {
    const m = new CrowdMood();
    run(m, 2, { ...quiet, late: true });
    expect(m.up[HOME]).toBeGreaterThan(0.6);
    expect(m.up[AWAY]).toBeGreaterThan(0.6);
    expect(m.noise).toBeGreaterThan(0.55);
  });

  it("stays up when its side has won, and the losers sit", () => {
    const m = new CrowdMood();
    run(m, 1);
    m.won(HOME);
    run(m, 6, { ...quiet, live: false, over: true });
    expect(m.up[HOME]).toBeGreaterThan(0.8);
    expect(m.up[AWAY]).toBeLessThan(0.1);
  });

  it("is glad for its own basket, and only on edge in the last seconds", () => {
    const m = new CrowdMood();
    run(m, 1);
    m.scored(HOME, 2);
    run(m, 0.4);
    expect(m.joy[HOME]).toBeGreaterThan(0.9);
    const nervous = new CrowdMood();
    run(nervous, 2, { ...quiet, late: true });
    expect(nervous.up[HOME]).toBeGreaterThan(0.6);
    expect(nervous.joy[HOME]).toBeLessThan(0.3);
    expect(nervous.nerves).toBeGreaterThan(0.9);
    nervous.scored(HOME, 3);
    run(nervous, 0.4, { ...quiet, late: true });
    expect(nervous.joy[HOME]).toBeGreaterThan(0.8);
  });

  it("puts its hands on its head when the other side scores, more of them the worse it is, and gets over it", () => {
    const calm = new CrowdMood();
    run(calm, 3);
    expect(calm.dismay).toEqual([0, 0]);
    const two = new CrowdMood();
    const three = new CrowdMood();
    for (const m of [two, three]) run(m, 1);
    two.scored(AWAY, 2);
    three.scored(AWAY, 3);
    run(two, 0.7);
    run(three, 0.7);
    expect(two.dismay[HOME]).toBeGreaterThan(0.02);
    expect(three.dismay[HOME]).toBeGreaterThan(two.dismay[HOME] * 2);
    expect(three.dismay[HOME]).toBeLessThan(0.5);
    expect(three.dismay[AWAY]).toBe(0);
    run(three, 6);
    expect(three.dismay[HOME]).toBe(0);
  });

  it("is in despair for a while when its side has lost", () => {
    const m = new CrowdMood();
    run(m, 1);
    m.won(AWAY);
    run(m, 1.5, { ...quiet, live: false, over: true });
    expect(m.dismay[HOME]).toBeGreaterThan(0.25);
    expect(m.dismay[AWAY]).toBe(0);
    run(m, 30, { ...quiet, live: false, over: true });
    expect(m.dismay[HOME]).toBeLessThan(0.1);
  });

  it("never leaves the range from nought to one, however much happens at once", () => {
    const m = new CrowdMood();
    for (let i = 0; i < 400; i++) {
      if (i % 7 === 0) m.scored(i % 2 === 0 ? HOME : AWAY, 3);
      if (i % 5 === 0) m.dunked(HOME);
      m.update(FRAME, { ...quiet, attacking: AWAY, late: true });
      for (const v of [...m.up, ...m.clap, ...m.joy, ...m.dismay, ...m.gripe, ...m.how.flatMap((h) => [h.fists, h.over, h.awe, h.fists + h.over + h.awe]), m.tease, m.nerves, m.together, m.beat, m.noise]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("the crowd takes each thing in its own way", () => {
  /** What the home side looks like a moment after something, from a hall that was sitting. */
  function after(what: (m: CrowdMood) => void, seconds = 0.45, now = quiet): CrowdMood {
    const m = new CrowdMood();
    run(m, 1);
    what(m);
    run(m, seconds, now);
    return m;
  }
  const main = (m: CrowdMood): string => {
    const { fists, over, awe } = m.how[HOME];
    const shares: [string, number][] = [["fists", fists], ["over", over], ["awe", awe], ["clap", 1 - fists - over - awe]];
    return shares.sort((a, b) => b[1] - a[1])[0]![0];
  };

  it("claps for a two, has its fists up for a three, and holds its head for a dunk and for a defender left on the floor", () => {
    expect(main(after((m) => m.scored(HOME, 2)))).toBe("clap");
    expect(main(after((m) => m.scored(HOME, 3)))).toBe("fists");
    expect(main(after((m) => m.dunked(HOME)))).toBe("awe");
    expect(main(after((m) => m.shaken(HOME)))).toBe("awe");
    expect(main(after((m) => m.blocked(HOME)))).toBe("fists");
    expect(main(after((m) => m.stole(HOME)))).toBe("over");
  });

  it("jumps for a three and a dunk, hardly for a two, and not at all for a trick, which it only gasps at", () => {
    const [two, three, dunk, shake] = [after((m) => m.scored(HOME, 2)), after((m) => m.scored(HOME, 3)), after((m) => m.dunked(HOME)), after((m) => m.shaken(HOME))].map((m) => m.how[HOME].jump) as [number, number, number, number];
    expect(two).toBeLessThan(0.06);
    expect(three).toBeGreaterThan(0.12);
    expect(dunk).toBeGreaterThan(three);
    expect(shake).toBe(0);
  });

  it("gets over its disbelief at a dunk in a second or two, and then has its fists up", () => {
    const m = after((c) => c.dunked(HOME), 0.4);
    const early = m.how[HOME].awe;
    run(m, 1.6);
    expect(m.up[HOME]).toBeGreaterThan(0.8);
    expect(m.how[HOME].awe).toBeLessThan(early / 3);
    expect(main(m)).toBe("fists");
  });

  it("does not do the same thing for two baskets running", () => {
    const m = new CrowdMood();
    const looks: string[] = [];
    for (let i = 0; i < 4; i++) {
      m.scored(HOME, 2);
      m.scored(AWAY, 2);
      run(m, 0.45);
      const { fists, over } = m.how[HOME];
      looks.push(`${fists.toFixed(2)} ${over.toFixed(2)}`);
      run(m, 6);
    }
    for (let i = 1; i < looks.length; i++) expect(looks[i]).not.toBe(looks[i - 1]);
  });

  it("gets up more and more for baskets in a row, and starts again when the other side scores", () => {
    const m = new CrowdMood();
    const ups: number[] = [];
    const score = (side: number): number => {
      m.scored(side, 2);
      run(m, 0.45);
      const up = m.up[HOME];
      run(m, 6);
      return up;
    };
    for (let i = 0; i < 4; i++) ups.push(score(HOME));
    expect(ups[1]).toBeGreaterThan(ups[0]!);
    expect(ups[3]).toBeGreaterThan(ups[0]! + 0.15);
    score(AWAY);
    expect(score(HOME)).toBeCloseTo(ups[0]!, 1);
  });

  it("spreads from the basket for a dunk, and comes from everywhere at once for the rest", () => {
    const c = Court.live(HANDS_ON);
    const m = new CrowdMood();
    c.player(0).kind = Kind.Dunk;
    c.s.last.team = 0;
    m.saw({ type: EventType.Score, x: 0, y: 3, z: -12.6, strength: 2, by: 0 }, c.s, 0);
    expect(m.from).toMatchObject({ x: 0, z: -12.6, since: 0 });
    expect(m.from.slow).toBeGreaterThan(0.01);
    expect(m.was[HOME]).toBeLessThan(0.1);
    run(m, 0.5);
    expect(m.from.since).toBeCloseTo(0.5, 1);
    m.scored(HOME, 3);
    expect(m.from.slow).toBe(0);
    expect(m.was[HOME]).toBeGreaterThan(0.8);
  });

  it("comes half out of its seats while a three of its own is in the air, on edge, and not for the other side's", () => {
    const m = new CrowdMood();
    run(m, 1);
    run(m, 0.7, { ...quiet, hoping: HOME });
    expect(m.up[HOME]).toBeGreaterThan(0.25);
    expect(m.up[HOME]).toBeLessThan(0.6);
    expect(m.joy[HOME]).toBeLessThan(0.3);
    expect(m.up[AWAY]).toBeLessThan(0.08);
    m.missed(HOME, 3);
    run(m, 0.4);
    expect(m.dismay[HOME]).toBeGreaterThan(0.1);
    run(m, 4);
    expect(m.up[HOME]).toBeLessThan(0.08);
    expect(m.dismay[HOME]).toBeLessThan(0.02);
  });

  it("throws out its hands at a foul given against its side, and the other side claps", () => {
    const m = after((c) => c.fouled(HOME));
    expect(m.gripe[HOME]).toBeGreaterThan(0.3);
    expect(m.gripe[AWAY]).toBe(0);
    expect(m.clap[AWAY]).toBeGreaterThan(m.clap[HOME] + 0.2);
    run(m, 5);
    expect(m.gripe[HOME]).toBe(0);
  });

  it("goes quiet for its own free throws, and those behind the basket wave their arms at the other side's", () => {
    const line = { ...quiet, live: false };
    const calm = after(() => {}, 2, line);
    const own = after(() => {}, 2, { ...line, line: HOME, end: -1 });
    const theirs = after(() => {}, 2, { ...line, line: AWAY, end: 1 });
    expect(own.noise).toBeLessThan(calm.noise);
    expect(own.clap[HOME]).toBeLessThan(0.02);
    expect(own.tease).toBe(0);
    expect(theirs.tease).toBeGreaterThan(0.8);
    expect(theirs.end).toBe(1);
    expect(theirs.noise).toBeGreaterThan(calm.noise + 0.1);
    run(theirs, 1.5);
    expect(theirs.tease).toBe(0);
  });

  it("sends a wave round a full house when its side has scored seven in a row, once, and never in the last seconds", () => {
    const seven = (m: CrowdMood): void => {
      m.scored(HOME, 2);
      m.scored(HOME, 3);
      m.scored(HOME, 2);
    };
    const m = new CrowdMood(true);
    seven(m);
    expect(m.wave).toBeLessThan(0);
    let most = -1;
    let turns = 0;
    for (let i = 0; i < 60 * 14; i++) {
      const before = m.wave;
      m.update(FRAME, quiet);
      if (before < 0 && m.wave >= 0) turns++;
      most = Math.max(most, m.wave);
    }
    expect(turns).toBe(1);
    expect(most).toBeGreaterThan(2 * Math.PI);
    expect(m.wave).toBeLessThan(0);
    m.scored(HOME, 2);
    run(m, 5);
    expect(m.wave).toBeLessThan(0);
    const few = new CrowdMood();
    seven(few);
    run(few, 4);
    expect(few.wave).toBeLessThan(0);
    const late = new CrowdMood(true);
    seven(late);
    run(late, 4, { ...quiet, late: true });
    expect(late.wave).toBeLessThan(0);
  });

  it("knows all of this from the match itself", () => {
    const c = Court.live(HANDS_ON);
    const see = (type: number, by: number, strength = 1, home = 0): CrowdMood => {
      const m = new CrowdMood();
      m.saw({ type, x: 0, y: 1, z: 3, strength, by }, c.s, home);
      run(m, 0.4);
      return m;
    };
    expect(main(see(EventType.Shake, 0))).toBe("awe");
    expect(see(EventType.Shake, 0, 1, 1).up[HOME]).toBeLessThan(0.1);
    expect(see(EventType.Foul, 0).gripe[HOME]).toBeGreaterThan(0.3);
    expect(see(EventType.Foul, 1).gripe[HOME]).toBe(0);
    c.s.last.points = 3;
    expect(see(EventType.Miss, 0).dismay[HOME]).toBeGreaterThan(0.1);
    expect(see(EventType.Miss, 1).dismay[HOME]).toBe(0);

    c.s.ballMode = BallMode.Shot;
    c.s.offence = 0;
    const rising = new CrowdMood();
    for (let i = 0; i < 40; i++) rising.follow(c.s, FRAME, 0);
    expect(rising.up[HOME]).toBeGreaterThan(0.2);
    c.s.phase = MatchPhase.FreeThrow;
    c.s.ftShooter = 1;
    const line = new CrowdMood();
    for (let i = 0; i < 60; i++) line.follow(c.s, FRAME, 0);
    expect(line.tease).toBeGreaterThan(0.5);
    expect(line.end).toBe(attackSign(1));
  });
});

describe("the crowd at a dunk", () => {
  /** Player 0 runs in and dunks, letting go at step `t`. Says how it ended and how much of the hall got up. */
  function dunk(t: number): { through: boolean; hung: boolean; up: number } {
    const c = Court.live(HANDS_ON);
    c.place(1, 7, 9);
    c.placeFromHoop(0, 3.2);
    c.give(0);
    c.player(0).vz = -4.3;
    const m = new CrowdMood();
    run(m, 1);
    let up = 0;
    c.press(0);
    for (let i = 0; i < 260 && c.s.ballMode !== BallMode.Loose; i++) {
      if (c.player(0).t >= t) c.release(0);
      c.step();
      for (let k = 0; k < c.ev.count; k++) m.saw(c.ev.items[k]!, c.s, 0);
      m.update(1 / 120, quiet);
      up = Math.max(up, m.up[HOME]);
    }
    expect(c.player(0).kind).toBe(Kind.Dunk);
    return { through: c.saw(EventType.Score), hung: c.saw(EventType.Grab), up };
  }

  it("is on its feet for one that goes down", () => {
    const { through, up } = dunk(timing(Kind.Dunk).ideal);
    expect(through).toBe(true);
    expect(up).toBeGreaterThan(0.75);
  });

  it("is on its feet for one that goes down through a foul, though the foul is told in the same step", () => {
    const c = Court.live(HANDS_ON);
    const m = new CrowdMood();
    c.player(0).kind = Kind.Dunk;
    c.s.last.team = 0;
    c.s.last.by = 1;
    m.saw({ type: EventType.Score, x: 0, y: 3, z: 0, strength: 2, by: 0 }, c.s, 0);
    run(m, 0.6);
    expect(m.up[HOME]).toBeGreaterThan(0.75);
  });

  it("stays in its seats for one that comes out, though he hangs from the ring all the same", () => {
    const { through, hung, up } = dunk(timing(Kind.Dunk).ideal - 22);
    expect(through).toBe(false);
    expect(hung).toBe(true);
    expect(up).toBeLessThan(0.1);
  });
});

describe("the crowd in a replay", () => {
  it("is back in its seats as it begins, and gets up again when it happens", () => {
    const m = new CrowdMood();
    m.dunked(HOME);
    run(m, 1);
    expect(m.up[HOME]).toBeGreaterThan(0.6);
    m.dismay[AWAY] = 0.3;
    m.settle();
    expect(m.dismay).toEqual([0, 0]);
    run(m, 0.5);
    expect(m.up[HOME]).toBeLessThan(0.05);
    m.dunked(HOME);
    run(m, 0.4);
    expect(m.up[HOME]).toBeGreaterThan(0.6);
  });

  it("does not go quiet all of a sudden", () => {
    const m = new CrowdMood();
    m.dunked(HOME);
    run(m, 1);
    const loud = m.noise;
    m.settle();
    m.update(FRAME, quiet);
    expect(m.noise).toBeGreaterThan(loud - 0.05);
  });

  it("takes a few pictures all the time, and very many of a dunk", () => {
    const m = new CrowdMood();
    run(m, 5);
    const idle = m.flash;
    expect(idle).toBeGreaterThan(0);
    expect(idle).toBeLessThan(0.03);
    m.dunked(HOME);
    run(m, 0.3);
    expect(m.flash).toBeGreaterThan(8 * idle);
    run(m, 6);
    expect(m.flash).toBeCloseTo(idle, 3);
  });

  it("takes more of them when the ball is dead, and most of all when its side has won", () => {
    const m = new CrowdMood();
    run(m, 5);
    const idle = m.flash;
    run(m, 3, { ...quiet, live: false });
    const between = m.flash;
    expect(between).toBeGreaterThan(1.5 * idle);
    m.won(HOME);
    run(m, 1, { ...quiet, live: false, over: true });
    expect(m.flash).toBeGreaterThan(4 * between);
  });

  it("stays on its feet if the match is won", () => {
    const m = new CrowdMood();
    m.won(HOME);
    run(m, 1, { ...quiet, live: false, over: true });
    m.settle();
    run(m, 0.2, { ...quiet, live: false, over: true });
    expect(m.up[HOME]).toBeGreaterThan(0.9);
  });
});

describe("the crowd, following a match", () => {
  function watch(set: (c: Court) => void, seconds: number, home: number, m = new CrowdMood()): CrowdMood {
    const c = new Court(HANDS_ON, 5);
    c.s.phase = MatchPhase.Live;
    c.s.clock = 60 * SIM_HZ;
    c.s.offence = 0;
    set(c);
    for (let i = 0; i < seconds * 60; i++) m.follow(c.s, FRAME, home);
    return m;
  }

  it("claps as one while the side it is not for has the ball, whichever side that is", () => {
    expect(watch((c) => (c.s.offence = 1), 4, 0).together).toBeGreaterThan(0.5);
    expect(watch((c) => (c.s.offence = 1), 4, 1).together).toBeLessThan(0.05);
    expect(watch((c) => (c.s.offence = 0), 4, 1).together).toBeGreaterThan(0.5);
  });

  it("is on its feet for the last seconds of a half", () => {
    expect(watch((c) => (c.s.clock = 8 * SIM_HZ), 2, 0).up[HOME]).toBeGreaterThan(0.6);
    expect(watch((c) => (c.s.clock = 20 * SIM_HZ), 2, 0).up[HOME]).toBeLessThan(0.1);
  });

  it("cheers whoever has won when it is over, nobody when it is level, and sits down for the next match", () => {
    const ended = (a: number, b: number) => (c: Court) => {
      c.s.phase = MatchPhase.Over;
      c.s.score[0] = a;
      c.s.score[1] = b;
    };
    const m = watch(ended(12, 9), 1, 0);
    expect(m.up[HOME]).toBeGreaterThan(0.8);
    expect(m.up[AWAY]).toBeLessThan(0.1);
    expect(watch(ended(12, 9), 1, 1).up[AWAY]).toBeGreaterThan(0.8);
    expect(watch(ended(9, 9), 1, 0).up[HOME]).toBeLessThan(0.1);
    expect(watch(() => {}, 3, 0, m).up[HOME]).toBeLessThan(0.1);
  });
});
