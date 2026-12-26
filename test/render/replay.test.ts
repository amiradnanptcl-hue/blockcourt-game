// Instant replays: what is worth one, that it is the same play and not another like it, how it
// runs, and that the match under it neither moves on nor is changed by it.
import { describe, expect, it } from "vitest";
import { Replay, Roll, Tape } from "../../src/render/replay";
import { emit, EventType } from "../../src/sim/events";
import { Kind } from "../../src/sim/finish";
import { hashState } from "../../src/sim/hash";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { Match } from "../../src/sim/match/match";
import { MatchPhase, Play } from "../../src/sim/match/state";
import { Fidget } from "../match/fidget";
import { FIVE, FIVE_WATCH } from "../match/rules";

const FRAME = 1 / 60;

describe("the tape", () => {
  it("plays the last seconds again exactly as they were, from the inputs", () => {
    const m = new Match(5, FIVE);
    const tape = new Tape(m);
    const thumbs = new Fidget(4);
    const was: string[] = [];
    let looked = 0;
    for (let i = 0; i < 4000; i++) {
      m.setCommand(0, thumbs.at(m.state.tick));
      m.step();
      m.events.count = 0;
      tape.keep();
      was[m.state.tick] = hashState(m.state);
      if (i % 700 !== 699) continue;
      const from = m.state.tick - 280;
      expect(tape.mark(from)).toBe(true);
      // It may be a while before there is time to show it.
      for (let k = 0; k < 500; k++) {
        m.setCommand(0, thumbs.at(m.state.tick));
        m.step();
        tape.keep();
        was[m.state.tick] = hashState(m.state);
      }
      tape.rewind(from);
      expect(tape.state.tick).toBe(from);
      for (let k = 0; k < 280; k++) {
        expect(hashState(tape.state)).toBe(was[tape.state.tick]);
        tape.step();
      }
      looked++;
    }
    expect(looked).toBe(5);
  });

  it("leaves the match itself alone", () => {
    const plain = new Match(8, FIVE);
    const taped = new Match(8, FIVE);
    const tape = new Tape(taped);
    const a = new Fidget(2);
    const b = new Fidget(2);
    for (let i = 0; i < 3000; i++) {
      plain.setCommand(0, a.at(plain.state.tick));
      plain.step();
      taped.setCommand(0, b.at(taped.state.tick));
      taped.step();
      tape.keep();
      if (i % 900 !== 899) continue;
      tape.mark(taped.state.tick - 200);
      tape.rewind(taped.state.tick - 200);
      for (let k = 0; k < 150; k++) tape.step();
    }
    expect(hashState(taped.state)).toBe(hashState(plain.state));
  });

  it("says so when it does not go back that far", () => {
    const m = new Match(5, FIVE);
    const tape = new Tape(m);
    for (let i = 0; i < 1500; i++) {
      m.step();
      tape.keep();
    }
    expect(tape.mark(m.state.tick - 280)).toBe(true);
    expect(tape.mark(m.state.tick - 1200)).toBe(false);
  });
});

/** A match that is really being played, in which the test says what has just happened. */
class Told {
  readonly match = new Match(6, FIVE_WATCH);
  readonly replay = new Replay();

  constructor(me = 0) {
    this.replay.follow(this.match, me);
    this.run(400);
    this.s.phase = MatchPhase.Live;
    this.s.clock = 60 * 120;
  }

  get s() {
    return this.match.state;
  }

  /** The match goes on for a while with nothing worth telling. */
  run(steps: number): void {
    const { phase, half, clock, score, winner } = this.s;
    const was = [...score];
    for (let i = 0; i < steps; i++) {
      this.match.step();
      this.match.events.count = 0;
      this.replay.watch();
    }
    Object.assign(this.s, { phase, half, clock, winner });
    was.forEach((n, i) => (this.s.score[i] = n));
  }

  private tell(type: EventType, strength: number, by: number): void {
    this.match.events.count = 0;
    emit(this.match.events, type, 0.2, 3, 10, strength, by);
    this.replay.watch();
    this.match.events.count = 0;
  }

  /** `fouler` gave a foul on it, which is written down over it before the step is out. */
  score(by: number, kind: Kind, points = 2, fouler = -1): void {
    const p = this.s.players[by];
    if (!p) throw new Error("nobody");
    p.kind = kind;
    this.tell(EventType.Release, 1, by);
    this.run(40);
    p.kind = kind;
    this.s.last.kind = Play.Make;
    this.s.last.by = fouler >= 0 ? fouler : by;
    this.s.last.team = p.team;
    this.s.score[p.team] = (this.s.score[p.team] ?? 0) + points;
    this.tell(EventType.Score, points, by);
  }

  block(by: number): void {
    this.s.last.kind = Play.Block;
    this.s.last.by = by;
    this.s.last.team = this.s.players[by]?.team ?? 0;
    this.tell(EventType.Block, 0, by);
  }

  /** What it would show at the next stop. */
  stop(phase: MatchPhase = MatchPhase.Reset): Roll {
    this.run(100);
    this.s.phase = phase;
    const kind = this.replay.ready() ? this.replay.play.kind : Roll.None;
    this.s.phase = MatchPhase.Live;
    return kind;
  }

  over(winner: number): Roll {
    this.s.winner = winner;
    this.match.events.count = 0;
    emit(this.match.events, EventType.Over, 0, 0, 0, 0);
    this.s.phase = MatchPhase.Over;
    this.replay.watch();
    this.match.events.count = 0;
    this.run(100);
    return this.replay.ready() ? this.replay.play.kind : Roll.None;
  }
}

describe("what is worth a replay", () => {
  it("is a dunk or a block by the person's own side", () => {
    for (const kind of [Kind.Dunk, Kind.Slam]) {
      const t = new Told();
      t.score(2, kind);
      expect(t.stop()).toBe(Roll.Ring);
    }
    const t = new Told();
    t.block(3);
    expect(t.stop()).toBe(Roll.Block);
    const other = new Told(1);
    other.score(7, Kind.Dunk);
    expect(other.stop()).toBe(Roll.Ring);
  });

  it("is not the other side's, nor anything ordinary", () => {
    const told: ((t: Told) => void)[] = [
      (t) => t.score(6, Kind.Dunk),
      (t) => t.block(6),
      (t) => t.score(2, Kind.Layup),
      (t) => t.score(2, Kind.Jumper, 3),
      (t) => t.score(2, Kind.Set, 1),
    ];
    for (const tell of told) {
      const t = new Told();
      tell(t);
      expect(t.stop()).toBe(Roll.None);
    }
  });

  it("waits for the play to stop, and is gone if that takes too long", () => {
    const t = new Told();
    t.block(3);
    expect(t.replay.ready()).toBe(false);
    t.run(300);
    expect(t.stop()).toBe(Roll.Block);
    const late = new Told();
    late.block(3);
    late.run(2000);
    expect(late.stop()).toBe(Roll.None);
  });

  it("is kept for half time if the play never stopped for it", () => {
    const t = new Told();
    t.block(3);
    t.run(2000);
    expect(t.stop(MatchPhase.Break)).toBe(Roll.Block);
  });

  it("is not every one of them: a while goes by between two", () => {
    const t = new Told();
    t.score(2, Kind.Dunk);
    expect(t.stop()).toBe(Roll.Ring);
    t.s.phase = MatchPhase.Reset;
    expect(t.replay.roll()).toBe(true);
    t.replay.end();
    t.s.phase = MatchPhase.Live;
    t.run(700);
    t.score(3, Kind.Dunk);
    expect(t.stop()).toBe(Roll.None);
    t.run(3000);
    t.score(3, Kind.Dunk);
    expect(t.stop()).toBe(Roll.Ring);
  });

  it("does not break into the last seconds", () => {
    const t = new Told();
    t.s.half = 2;
    t.s.clock = 5 * 120;
    t.s.score[0] = 20;
    t.score(2, Kind.Dunk);
    expect(t.stop()).toBe(Roll.None);
  });

  it("is a shot that beats the half-time buzzer, whoever took it", () => {
    for (const by of [2, 7]) {
      const t = new Told();
      t.s.clock = 0;
      t.score(by, Kind.Jumper, 3);
      expect(t.stop(MatchPhase.Break)).toBe(Roll.Far);
    }
  });

  it("is of whoever scored it, not of whoever fouled them", () => {
    const t = new Told();
    t.score(2, Kind.Dunk, 2, 7);
    expect(t.stop()).toBe(Roll.Ring);
    expect(t.replay.play.by).toBe(2);
    // The one that wins it, through a foul.
    const u = new Told();
    u.s.half = 2;
    u.s.clock = 4 * 120;
    u.s.score[0] = u.s.score[1] = 12;
    u.score(2, Kind.Jumper, 2, 7);
    expect(u.over(0)).toBe(Roll.Far);
    expect(u.replay.play.by).toBe(2);
  });

  it("is shown at the ring if it was let go right under it, and from further off if not", () => {
    for (const [out, roll] of [
      [0.9, Roll.Ring],
      [1.6, Roll.Ring],
      [3, Roll.Far],
      [7.3, Roll.Far],
    ] as const) {
      for (const by of [2, 7]) {
        const t = new Told();
        t.s.clock = 0;
        const p = t.s.players[by];
        if (!p) throw new Error("nobody");
        t.s.last.by = by;
        p.x = 0.2;
        p.z = attackSign(p.team) * (HOOP_Z - out);
        t.score(by, Kind.Jumper, 2);
        expect(t.stop(MatchPhase.Break), `${out} m`).toBe(roll);
      }
    }
  });

  it("is a long shot if it went the length of the floor, though it was let go right under a ring", () => {
    for (const by of [2, 7]) {
      const t = new Told();
      t.s.clock = 0;
      const p = t.s.players[by];
      if (!p) throw new Error("nobody");
      t.s.last.by = by;
      p.x = 0;
      p.z = -attackSign(p.team) * (HOOP_Z - 1.4);
      t.score(by, Kind.Jumper, 3);
      expect(t.stop(MatchPhase.Break)).toBe(Roll.Far);
    }
  });

  it("is the basket that won it, once it is over and not before", () => {
    for (const [by, winner] of [
      [2, 0],
      [7, 1],
    ] as const) {
      const t = new Told();
      t.s.half = 2;
      t.s.clock = 4 * 120;
      t.s.score[0] = t.s.score[1] = 12;
      t.score(by, Kind.Jumper, 2);
      expect(t.stop()).toBe(Roll.None);
      expect(t.over(winner)).toBe(Roll.Far);
      expect(t.replay.play.by).toBe(by);
    }
  });

  it("is not a basket that was answered, nor one that only added to a lead", () => {
    const answered = new Told();
    answered.s.half = 2;
    answered.s.clock = 6 * 120;
    answered.s.score[0] = answered.s.score[1] = 12;
    answered.score(2, Kind.Jumper, 2);
    answered.score(7, Kind.Jumper, 3);
    expect(answered.over(1)).toBe(Roll.Far);
    expect(answered.replay.play.by).toBe(7);

    const added = new Told();
    added.s.half = 2;
    added.s.clock = 4 * 120;
    added.s.score[0] = 20;
    added.score(2, Kind.Jumper, 2);
    expect(added.over(0)).toBe(Roll.None);
  });
});

describe("a replay", () => {
  const rolling = (tell: (t: Told) => void): Told => {
    const t = new Told();
    tell(t);
    t.run(100);
    // A shot that beats the buzzer is shown at half time, and anything else as the ball is brought back.
    t.s.phase = t.s.clock === 0 ? MatchPhase.Break : MatchPhase.Reset;
    expect(t.replay.roll()).toBe(true);
    return t;
  };

  for (const [name, tell] of [
    ["a dunk", (t: Told) => t.score(2, Kind.Dunk)],
    ["a block", (t: Told) => t.block(3)],
    [
      "a long shot at the buzzer",
      (t: Told) => {
        t.s.clock = 0;
        t.score(2, Kind.Jumper, 3);
      },
    ],
  ] as const) {
    it(`of ${name} changes the picture only while it is covered, and is over in a few seconds`, () => {
      const t = rolling(tell);
      const { replay } = t;
      const { at, kind } = replay.play;
      let time = 0;
      let cuts = 0;
      let first = -1;
      let last = -1;
      let slowest = 9;
      let slowAt = 0;
      let cover = replay.cover;
      const began = t.s.tick;
      while (replay.on && time < 20) {
        replay.update(FRAME, () => {});
        time += FRAME;
        if (replay.cut) {
          cuts++;
          expect(replay.cover).toBeCloseTo(1, 5);
          expect(replay.showing).toBe(cuts === 1);
        } else {
          // It never comes back the way it went, or jumps. A new one starts from nothing.
          expect(replay.cover - cover === 0 || replay.cover > cover || replay.cover < 0.2).toBe(true);
        }
        cover = replay.cover;
        if (!replay.showing) continue;
        if (first < 0) first = replay.state.tick;
        last = replay.state.tick;
        expect(replay.alpha).toBeGreaterThanOrEqual(0);
        expect(replay.alpha).toBeLessThanOrEqual(1);
        if (replay.rate < slowest) {
          slowest = replay.rate;
          slowAt = replay.state.tick;
        }
      }
      expect(cuts).toBe(2);
      expect(t.s.tick).toBe(began);
      expect(first).toBeLessThan(at - 80);
      expect(last).toBeGreaterThan(at + 40);
      expect(slowest).toBeLessThan(0.4);
      if (kind !== Roll.Far) expect(Math.abs(slowAt - at)).toBeLessThan(45);
      expect(time).toBeGreaterThan(3);
      expect(time).toBeLessThan(6.5);
    });
  }

  it("says that it is on its way until it is on show, and never again as it leaves", () => {
    const { replay } = rolling((x) => x.score(2, Kind.Dunk));
    expect(replay.coming).toBe(true);
    const said: boolean[] = [];
    while (replay.on) {
      replay.update(FRAME, () => {});
      if (said[said.length - 1] !== replay.coming) said.push(replay.coming);
    }
    expect(said).toEqual([true, false]);
  });

  it("is skipped by a tap, and still leaves by the wipe", () => {
    const t = rolling((x) => x.score(2, Kind.Dunk));
    const { replay } = t;
    for (let i = 0; i < 60; i++) replay.update(FRAME, () => {});
    expect(replay.showing).toBe(true);
    expect(replay.cover).toBe(0);
    replay.skip();
    let left = 0;
    let cuts = 0;
    while (replay.on && left < 5) {
      replay.update(FRAME, () => {});
      left += FRAME;
      if (replay.cut) cuts++;
    }
    expect(cuts).toBe(1);
    expect(left).toBeLessThan(1.2);
    expect(replay.cover).toBe(0);
  });

  it("is not skipped by the thumb that was still busy when it began", () => {
    const t = rolling((x) => x.score(2, Kind.Dunk));
    const { replay } = t;
    let time = 0;
    while (replay.on && time < 20) {
      replay.update(FRAME, () => {});
      time += FRAME;
      if (time < 0.5) replay.skip();
    }
    expect(time).toBeGreaterThan(3);
  });

  it("can be dropped on the spot", () => {
    const t = rolling((x) => x.score(2, Kind.Dunk));
    for (let i = 0; i < 60; i++) t.replay.update(FRAME, () => {});
    t.replay.end();
    expect(t.replay.on).toBe(false);
    expect(t.replay.showing).toBe(false);
    expect(t.replay.cover).toBe(0);
    // And that one is not shown again.
    expect(t.replay.ready()).toBe(false);
  });

  it("passes on what is seen to happen, once each", () => {
    const t = rolling((x) => x.block(3));
    let steps = 0;
    let lastTick = -1;
    while (t.replay.on) {
      t.replay.update(FRAME, (e, s) => {
        expect(s.tick).toBeGreaterThanOrEqual(lastTick);
        lastTick = s.tick;
        if (e.type > 0) steps++;
      });
    }
    expect(steps).toBeGreaterThan(0);
  });
});
