// A phone in an online match. It shows its own inputs at once and assumes the other person
// carried on as before. When their real input arrives it goes back to the last step that is
// final and runs forward again. What is final is the same on both phones, to the last bit.
import { beforeAll, describe, expect, it } from "vitest";
import { EventType } from "../../src/sim/events";
import { hashState } from "../../src/sim/hash";
import { carried, NEUTRAL, packCommand } from "../../src/sim/match/command";
import { Match, replayMatch } from "../../src/sim/match/match";
import { AWAY_AFTER_MS, formatRules, GRACE, MAX_REWIND } from "../../src/sim/match/online";
import { BallMode, MatchPhase } from "../../src/sim/match/state";
import { createRng, nextFloat } from "../../src/sim/rng";
import type { Session } from "../../src/net/session";
import { Fidget } from "../match/fidget";
import { Table, type Thumbs } from "./table";

const RULES = formatRules("five")!;
const RIGHT = packCommand(7, 0, false, 0, 0);
const idle: Thumbs = () => NEUTRAL;

function fidget(seed: number): Thumbs {
  const f = new Fidget(seed);
  return (tick) => f.at(tick);
}

/** A person's thumb: still for a while, then on the move for a while, with a new push some twelve times a second. */
function thumb(seed: number): Thumbs {
  const rng = createRng(seed);
  let held = NEUTRAL;
  let moving = false;
  let turn = 0;
  let push = 0;
  return (tick) => {
    if (tick >= turn) {
      moving = !moving;
      turn = tick + 40 + Math.floor(nextFloat(rng) * 120);
    }
    if (moving && tick >= push) {
      push = tick + 6 + Math.floor(nextFloat(rng) * 8);
      held = packCommand(Math.floor(nextFloat(rng) * 15) - 7, Math.floor(nextFloat(rng) * 15) - 7, nextFloat(rng) < 0.1, 0, 0);
    }
    return held;
  };
}

/** The match played again from the server's record alone, as far as this phone has it final. */
function replayed(t: Table, phone: Session): string {
  return replayMatch(t.seed, t.rules, t.relay.record, phone.sure.state.tick).hash;
}

describe("two phones in one match", () => {
  it("have the same match, to the last bit, wherever it is final", () => {
    const t = new Table(11, RULES, [fidget(1), fidget(2)]);
    t.run(12_000);
    const [a, b] = t.phones as [Session, Session];
    expect(a.sure.state.tick).toBeGreaterThan(12 * 120 - 40);
    expect(b.sure.state.tick).toBeGreaterThan(12 * 120 - 40);
    // What each phone holds is what the server's record gives when played again.
    expect(hashState(a.sure.state)).toBe(replayed(t, a));
    expect(hashState(b.sure.state)).toBe(replayed(t, b));
    // And the server saw them agree, second by second.
    expect(t.relay.agreed).toBeGreaterThan(9);
    expect(t.relay.voided).toBe(false);
    expect(a.broken || b.broken).toBe(false);
  });

  it("tell of each step once, as it is first shown, however often it is run again", () => {
    const t = new Table(7, RULES, [fidget(3), fidget(4)]);
    for (const line of t.lines) line.up = line.down = 60;
    t.run(4000);
    // The other person's inputs arrive late on this line, so steps are being run again.
    expect(Math.max(...t.lead)).toBeGreaterThan(4);
    for (const slot of [0, 1]) {
      const steps = t.stepped[slot]!;
      const phone = t.phones[slot]!;
      expect(steps.length).toBe(phone.state.tick);
      for (let i = 0; i < steps.length; i++) expect(steps[i]).toBe(i + 1);
    }
  });

  it("show a person their own input at once, before the server has heard of it", () => {
    const t = new Table(5, RULES, [(tick) => (tick >= 600 ? RIGHT : NEUTRAL), idle]);
    for (const line of t.lines) line.up = line.down = 50;
    t.run(5050);
    const [a, b] = t.phones as [Session, Session];
    const mine = (phone: Session) => phone.state.players[phone.state.control[0]!]!;
    expect(a.state.tick).toBeGreaterThan(602);
    expect(a.state.tick).toBeLessThan(608);
    expect(mine(a).vx).toBeGreaterThan(0.5);
    // It is not final yet, and the other phone cannot know.
    expect(a.sure.state.tick).toBeLessThan(600);
    expect(mine(b).vx).toBe(0);
    // A moment later it is final everywhere.
    t.run(400);
    expect(mine(b).vx).toBeGreaterThan(2);
    expect(t.relay.record.read(0, 600)).toBe(RIGHT);
    expect(t.relay.record.read(0, 599)).toBe(NEUTRAL);
  });

  it("count what a person does at the step where they saw it, on a line of 230 ms there and back as on a short one", () => {
    // Counted later, everybody who turns is seen to turn, and then pulled back to where they were.
    for (const [way, more] of [[20, 10], [75, 15], [105, 15]] as const) {
      const given: number[][] = [[], []];
      const noted = (slot: number, thumbs: Thumbs): Thumbs => {
        let last = NEUTRAL;
        return (tick) => {
          const c = thumbs(tick);
          if (c !== last) given[slot]!.push(tick);
          last = carried(c);
          return c;
        };
      };
      const t = new Table(7, RULES, [noted(0, thumb(3)), noted(1, thumb(4))]);
      const rng = createRng(way);
      const wander = (): void => {
        for (const line of t.lines) {
          line.up = way + more * nextFloat(rng);
          line.down = way + more * nextFloat(rng);
        }
      };
      t.run(10_000, wander);
      for (const slot of [0, 1]) {
        const counted = t.relay.record.entries(slot).ticks.filter((tick) => tick > 60);
        expect(counted.length).toBeGreaterThan(30);
        expect(counted, `${way} ms each way`).toEqual(given[slot]!.filter((tick) => tick > 60 && tick <= counted.at(-1)!));
      }
    }
  });

  it("go back no further than the limit, however poor the line", () => {
    const t = new Table(3, RULES, [fidget(5), fidget(6)]);
    for (const line of t.lines) line.up = line.down = 210;
    t.run(8000);
    for (const slot of [0, 1]) {
      expect(t.lead[slot]).toBeLessThanOrEqual(MAX_REWIND);
      // They do run ahead of what is final: that is the whole point.
      expect(t.lead[slot]).toBeGreaterThan(8);
    }
    expect(t.relay.voided).toBe(false);
    expect(hashState(t.phones[0]!.sure.state)).toBe(replayed(t, t.phones[0]!));
  });

  it("stay with the clock on an ordinary line", () => {
    const t = new Table(3, RULES, [fidget(5), fidget(6)]);
    t.run(6000);
    // Never more than a drawn frame or two behind, and never waiting on the other person.
    expect(t.behind[0]).toBeLessThanOrEqual(3);
    expect(t.behind[1]).toBeLessThanOrEqual(3);
  });

  it("stay with the clock for as long as the line allows, and then as near to it as it does, on slow screens and quick ones", () => {
    for (const frame of [16, 8]) {
      // Most behind, in steps, by how long the way is each way in milliseconds.
      for (const [way, most] of [[5, 1], [25, 1], [50, 1], [75, 1], [105, 1], [120, 1], [150, 5], [210, 12]] as const) {
        const t = new Table(7, RULES, [thumb(3), thumb(4)]);
        t.frame = frame;
        for (const line of t.lines) line.up = line.down = way;
        t.run(1500);
        t.behind[0] = t.behind[1] = 0;
        t.run(2500);
        expect(Math.max(...t.behind), `${way} ms each way, a frame every ${frame}`).toBeLessThanOrEqual(most);
      }
    }
  });

  it("show a picture that moves on evenly, on a long line and an uneven one", () => {
    // The way there and back in milliseconds, how much more it may take each way by chance, and in how many frames of ten
    // seconds the picture may be out of its stride by more than a quarter.
    for (const [way, more, most] of [[40, 0, 0], [80, 60, 6], [120, 60, 12], [150, 0, 2], [180, 0, 2], [180, 80, 20], [240, 80, 20]] as const) {
      const t = new Table(7, RULES, [thumb(3), thumb(4)]);
      const rng = createRng(way + more);
      const wander = (): void => {
        for (const line of t.lines) {
          line.up = way / 2 + (more / 2) * nextFloat(rng);
          line.down = way / 2 + (more / 2) * nextFloat(rng);
        }
      };
      t.run(3000, wander);
      t.uneven[0] = 0;
      t.run(10_000, wander);
      expect(t.uneven[0], `${way} ms there and back, up to ${more} more`).toBeLessThanOrEqual(most);
    }
  });

  it("take few messages: each is work for the server, has its price where it runs, and wakes the radio of a phone", () => {
    for (const frame of [16, 8]) {
      for (const [way, down] of [[10, 45], [45, 60], [105, 170]] as const) {
        const t = new Table(7, RULES, [thumb(3), thumb(4)]);
        t.frame = frame;
        for (const line of t.lines) line.up = line.down = way;
        t.run(2000);
        const from = [t.sent, t.heard] as const;
        t.run(5000);
        const heard = (t.heard - from[1]) / 5;
        const at = `${way} ms each way, a frame every ${frame} ms`;
        // From both phones in one second of play, and to both of them. What a phone is told costs the server nothing.
        expect(heard, at).toBeLessThan(40);
        expect((t.sent - from[0]) / 5 - heard, at).toBeLessThan(down);
      }
    }
  });

  it("showed the truth whenever nothing was in doubt", () => {
    const t = new Table(8, RULES, [(tick) => (tick < 700 ? fidget(3)(tick) : NEUTRAL), (tick) => (tick < 700 ? fidget(4)(tick) : NEUTRAL)]);
    // Thumbs are still from step 700, so by step 900 every guess a phone made was right.
    t.run(8000);
    const a = t.phones[0]!;
    const at = a.state.tick;
    const showed = hashState(a.state);
    expect(at).toBeGreaterThan(a.sure.state.tick);
    t.run(1000);
    expect(replayMatch(t.seed, t.rules, t.relay.record, at).hash).toBe(showed);
  });

  it("give each step's sounds once, and only for steps not shown before", () => {
    const t = new Table(21, RULES, [fidget(7), fidget(8)]);
    for (const line of t.lines) line.up = line.down = 70;
    t.run(15_000);
    for (const slot of [0, 1]) {
      const log = t.shown[slot]!;
      expect(log.length).toBeGreaterThan(20);
      for (let i = 1; i < log.length; i++) expect(log[i]![0]).toBeGreaterThanOrEqual(log[i - 1]![0]);
    }
  });

  it("announce what is final once each, in order, and the same on both phones", () => {
    const t = new Table(21, RULES, [fidget(7), fidget(8)]);
    for (const line of t.lines) line.up = line.down = 70;
    t.run(15_000);
    const upTo = Math.min(t.phones[0]!.sure.state.tick, t.phones[1]!.sure.state.tick);
    const a = t.sure[0]!.filter(([tick]) => tick <= upTo);
    const b = t.sure[1]!.filter(([tick]) => tick <= upTo);
    expect(a.length).toBeGreaterThan(20);
    expect(a).toEqual(b);
    for (let i = 1; i < a.length; i++) expect(a[i]![0]).toBeGreaterThanOrEqual(a[i - 1]![0]);
    // They are the events of the match itself, played straight through.
    const m = new Match(t.seed, t.rules, t.relay.record);
    const straight: [number, number][] = [];
    while (m.state.tick < upTo) {
      m.step();
      for (let k = 0; k < m.events.count; k++) straight.push([m.state.tick, m.events.items[k]!.type]);
      m.events.count = 0;
    }
    expect(a).toEqual(straight);
  });
});

describe("a phone that drops out", () => {
  it("does not hold the other one up, and the computer takes over after three seconds", () => {
    const t = new Table(4, RULES, [fidget(1), fidget(2)]);
    t.run(2000);
    // Phone 1 goes into a tunnel.
    t.lines[1]!.cut = true;
    t.awake[1] = false;
    t.behind[0] = 0;
    const a = t.phones[0]!;
    t.run(AWAY_AFTER_MS - 200);
    expect(a.sure.state.away).toEqual([false, false]);
    t.run(600);
    expect(a.sure.state.away).toEqual([false, true]);
    t.run(2000);
    // The one still playing never waited: it stayed with the clock throughout.
    expect(t.behind[0]).toBeLessThanOrEqual(GRACE);
    expect(a.sure.state.tick).toBeGreaterThan(t.target - 30);
    expect(hashState(a.sure.state)).toBe(replayed(t, a));
  });

  it("can come back: the phone catches up from the record and its person steers again", () => {
    const t = new Table(4, RULES, [fidget(1), fidget(2)]);
    t.run(2000);
    t.lines[1]!.cut = true;
    t.awake[1] = false;
    t.run(6000);
    expect(t.phones[0]!.sure.state.away[1]).toBe(true);
    const agreed = t.relay.agreed;
    // Out of the tunnel, on a new connection, with nothing of the match in hand.
    t.thumbs[1] = () => RIGHT;
    t.rejoin(1);
    t.run(3000);
    const [a, b] = t.phones as [Session, Session];
    expect(b.sure.state.tick).toBeGreaterThan(t.target - 30);
    expect(b.state.tick).toBeGreaterThan(t.target - 4);
    expect(a.sure.state.away).toEqual([false, false]);
    expect(b.sure.state.away).toEqual([false, false]);
    expect(t.relay.record.read(1, t.relay.sealed)).toBe(RIGHT);
    expect(hashState(a.sure.state)).toBe(replayed(t, a));
    expect(hashState(b.sure.state)).toBe(replayed(t, b));
    // Catching up, it reported every second it had missed, and they all matched.
    expect(t.relay.agreed).toBeGreaterThan(agreed + 6);
    expect(t.relay.voided).toBe(false);
  });

  it("is carried through a stall: what it did meanwhile is not acted out late", () => {
    const t = new Table(6, RULES, [fidget(1), fidget(2)]);
    t.run(3000);
    // Two seconds of nothing either way, then everything at once.
    t.lines[1]!.hold = t.now + 2000;
    t.run(6000);
    const [a, b] = t.phones as [Session, Session];
    expect(a.sure.state.away).toEqual([false, false]);
    expect(b.state.tick).toBeGreaterThan(t.target - 4);
    expect(hashState(a.sure.state)).toBe(replayed(t, a));
    expect(hashState(b.sure.state)).toBe(replayed(t, b));
    expect(t.relay.voided).toBe(false);
    expect(a.broken || b.broken).toBe(false);
  });
});

describe("a shot let go while the line has a bad moment", () => {
  /** The match as the server has it, played again: how each release was judged, and where the ball was when it came down. */
  function shots(t: Table): number[][] {
    const m = new Match(t.seed, t.rules, t.relay.record);
    const all: number[][] = [];
    let due = -1;
    while (m.state.tick < t.phones[0]!.sure.state.tick) {
      m.step();
      const { ball, tick } = m.state;
      for (let k = 0; k < m.events.count; k++) {
        const e = m.events.items[k]!;
        if (e.type !== EventType.Release) continue;
        all.push([e.strength]);
        due = PRESS + 170;
      }
      m.events.count = 0;
      if (tick === due) all.at(-1)!.push(ball.x, ball.y, ball.z);
    }
    return all;
  }
  /** The step at which the thumb comes down, after a run to six metres from the basket. */
  const PRESS = 800;

  it("is the shot that was taken: as good, and to the same place", () => {
    const grades: number[] = [];
    for (const hold of [60, 68, 73, 78, 83]) {
      const shoot: Thumbs = (tick) => (tick >= 330 && tick < PRESS - 20 ? packCommand(1, -7, false, 0, 0) : packCommand(0, 0, tick >= PRESS && tick < PRESS + hold, 0, 0));
      const [good, bad] = [0, 110].map((stall) => {
        const t = new Table(5, RULES, [shoot, idle]);
        t.run((PRESS + hold - 3) / 0.12);
        if (stall > 0) t.lines[0]!.hold = t.now + stall;
        t.run(2000);
        return shots(t);
      });
      expect(good).toHaveLength(1);
      expect(good![0]).toHaveLength(4);
      expect(bad).toHaveLength(1);
      const [first, second] = [good![0]!, bad![0]!];
      expect(second[0]).toBe(first[0]);
      // To the centimetre: whoever guards it was a step or two further on when the ball left.
      expect(Math.hypot(second[1]! - first[1]!, second[2]! - first[2]!, second[3]! - first[3]!), `held for ${hold}`).toBeLessThan(0.05);
      grades.push(first[0]!);
    }
    // Early, good, perfect, good and late.
    expect(grades).toEqual([3, 2, 1, 2, 4]);
  });
});

describe("two phones that disagree", () => {
  it("make the match void", () => {
    // Phone 1 was started on another seed, as a phone with different code or a cheat would differ.
    const t = new Table(11, RULES, [fidget(1), fidget(2)], [11, 12]);
    t.run(3000);
    expect(t.relay.voided).toBe(true);
  });
});

describe("a whole match over a poor line", () => {
  // One with enough baskets in it to agree on, that is not still level at the end: then the next basket decides, whenever that is.
  const t = new Table(97, RULES, [fidget(31), fidget(32)]);

  beforeAll(() => {
    // Latency that wanders between 25 and 95 ms each way, with a spike now and then.
    let roll = 12345;
    const next = (): number => {
      roll = (Math.imul(roll, 1103515245) + 12345) >>> 0;
      return roll / 4294967296;
    };
    let ms = 0;
    while (ms < 260_000 && !(t.phones[0]!.over && t.phones[1]!.over)) {
      for (const line of t.lines) {
        line.up = 25 + 70 * next();
        line.down = 25 + 70 * next();
        if (next() < 0.02) line.hold = t.now + 150 + 500 * next();
      }
      t.run(250);
      ms += 250;
    }
  }, 60_000);

  it("ends with the same result on both phones, and the server's record gives it again", () => {
    const overs: number[] = [];
    const [a, b] = t.phones as [Session, Session];
    expect(a.over && b.over).toBe(true);
    for (const phone of [a, b]) {
      expect(phone.sure.state.phase).toBe(MatchPhase.Over);
      overs.push(phone.overTick);
    }
    expect(overs[0]).toBe(overs[1]);
    expect(a.sure.state.score).toEqual(b.sure.state.score);
    expect(a.sure.state.winner).toBe(b.sure.state.winner);
    const again = replayMatch(t.seed, t.rules, t.relay.record, overs[0]!);
    expect(again.score).toEqual(a.sure.state.score);
    expect(again.winner).toBe(a.sure.state.winner);
    expect(again.hash).toBe(a.overHash);
    expect(b.overHash).toBe(a.overHash);
    expect(t.relay.voided).toBe(false);
    expect(t.relay.agreed).toBeGreaterThan(150);
    // Two people with no plan do not score much against ten who guard. There has to be something to agree on, though.
    expect(a.sure.state.score[0]! + a.sure.state.score[1]!).toBeGreaterThan(3);
    // The final whistle was announced once on each phone.
    for (const slot of [0, 1]) expect(t.sure[slot]!.filter(([, type]) => type === EventType.Over)).toHaveLength(1);
    console.log(`A whole match: ${a.sure.state.score.join(" to ")}, most steps taken back ${t.lead.join(" and ")}, hashes agreed ${t.relay.agreed}`);
  });

  it("runs on behind the result, though the server has nothing more to say: the ball comes to rest, and nobody runs on the spot", () => {
    const [a, b] = t.phones as [Session, Session];
    for (const line of t.lines) line.cut = true;
    const spoke = [...t.spoke];
    t.run(6000);
    // Nor have they any more to say to it: whoever goes on talking outside a match is hung up on.
    expect(t.spoke).toEqual(spoke);
    for (const [slot, phone] of [a, b].entries()) {
      const s = phone.state;
      expect(t.target - s.tick, "steps behind the clock").toBeLessThan(4);
      for (const p of s.players) expect(Math.hypot(p.vx, p.vz), "a player's speed").toBeLessThan(0.01);
      expect(s.ballMode).not.toBe(BallMode.Shot);
      expect(s.ball.y, "the ball's height").toBeLessThan(1);
      // They are drawn where they are: nobody is held back any more.
      expect(t.games[slot]!.picture).toBe(s);
    }
    // The same on both, though they no longer hear of one another, and the result stands.
    const at = Math.max(a.state.tick, b.state.tick);
    for (const phone of [a, b]) {
      while (phone.shown.state.tick < at) phone.shown.stepWith([NEUTRAL, NEUTRAL]);
      expect(phone.state.score).toEqual(a.sure.state.score);
    }
    expect(b.state.players.map((p) => [p.x, p.z])).toEqual(a.state.players.map((p) => [p.x, p.z]));
    expect([b.state.ball.x, b.state.ball.y, b.state.ball.z]).toEqual([a.state.ball.x, a.state.ball.y, a.state.ball.z]);
  });

  it("is at its end for somebody who only comes back ten minutes later, and their phone does not hang over it", () => {
    const [a] = t.phones as [Session, Session];
    t.now += 600_000;
    t.rejoin(1);
    const b = t.phones[1]!;
    let most = 0;
    let was = 0;
    t.run(1500, () => {
      most = Math.max(most, b.state.tick - was);
      was = b.state.tick;
    });
    expect(b.over).toBe(true);
    expect(b.catching).toBe(false);
    expect([b.overTick, b.overHash]).toEqual([a.overTick, a.overHash]);
    // Some 72,000 steps have gone by since. Of those it runs what there was to see, and no more than that in one go.
    expect(b.state.tick - b.overTick).toBeLessThan(1500);
    expect(most).toBeLessThan(2 * 1500);
    for (const p of b.state.players) expect(Math.hypot(p.vx, p.vz)).toBeLessThan(0.01);
  });
});
