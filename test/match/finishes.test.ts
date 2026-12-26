// Finishing at the basket in a match: which way the ball is put up, where the body goes, and
// that a lay-up and a dunk are won by the drive and the timing like any other shot.
import { describe, expect, it } from "vitest";
import { EventType } from "../../src/sim/events";
import { DUNK_OVER, Kind, rise, timing } from "../../src/sim/finish";
import { packCommand } from "../../src/sim/match/command";
import { HOOP_Z } from "../../src/sim/match/court";
import { handFor, kindFor } from "../../src/sim/match/finishing";
import { Act, BallMode, MatchPhase, Play } from "../../src/sim/match/state";
import { feetHeight } from "../../src/sim/match/step";
import { FINISH_SPEED } from "../../src/sim/match/tuning";
import { Grade } from "../../src/sim/shot";
import { Court } from "./harness";
import { FIVE_WATCH, HANDS_ON } from "./rules";

const degrees = (a: number) => (a * Math.PI) / 180;

/** Player 0 with the ball `out` metres from its basket, `angle` round from straight in front, running at it. */
function drive(out: number, angle = 0, speed = 4.3): Court {
  const c = Court.live(HANDS_ON);
  c.place(1, 7, 9);
  const ux = Math.sin(degrees(angle));
  const uz = Math.cos(degrees(angle));
  c.placeFromHoop(0, out * uz, out * ux);
  c.give(0);
  const p = c.player(0);
  p.vx = -ux * speed;
  p.vz = -uz * speed;
  p.fx = -ux;
  p.fz = -uz;
  return c;
}
/** Stands the defender `out` metres in front of the ring player 0 attacks, and `across` to the side. */
const stand = (c: Court, out: number, across: number): void => c.place(1, across, -(HOOP_Z - out));
/** The thumb goes down, and comes up. */
const down = (c: Court): void => {
  c.press(0);
  c.step();
};
const up = (c: Court): void => {
  c.release(0);
  c.step();
};
const fromRing = (c: Court): number => Math.hypot(c.player(0).x, c.player(0).z + HOOP_Z);

/** Presses, lets go at step `t`, and says how it ended. */
function put(c: Court, t: number): { kind: number; scored: boolean; grade: number } {
  down(c);
  const kind = c.player(0).kind;
  c.until(() => c.player(0).t >= t, 200);
  up(c);
  c.until(() => c.saw(EventType.Score) || c.saw(EventType.Miss) || c.s.ballMode === BallMode.Loose, 400);
  return { kind, scored: c.saw(EventType.Score), grade: c.s.last.grade };
}

describe("what a press gives", () => {
  it("is a dunk on the run with the way clear, and a lay-up with somebody in it", () => {
    const c = drive(3.2);
    expect(kindFor(c.s, 0)).toBe(Kind.Dunk);
    stand(c, 1.2, 0.3);
    expect(kindFor(c.s, 0)).toBe(Kind.Layup);
    // One who is beaten and trails behind stops nobody.
    stand(c, 4, 0.2);
    expect(kindFor(c.s, 0)).toBe(Kind.Dunk);
  });

  it("is a jump shot from further out, at a walk, or going past the basket and not at it", () => {
    expect(kindFor(drive(5).s, 0)).toBe(Kind.Jumper);
    expect(kindFor(drive(3.2, 0, 1).s, 0)).toBe(Kind.Jumper);
    const c = drive(3.2);
    c.player(0).vx = 4.3;
    c.player(0).vz = 0;
    expect(kindFor(c.s, 0)).toBe(Kind.Jumper);
  });

  it("is a two-handed slam when standing under the basket alone, and a lay-up when guarded there", () => {
    const c = drive(1.1, 10, 0);
    expect(kindFor(c.s, 0)).toBe(Kind.Slam);
    stand(c, 0.4, 0.2);
    expect(kindFor(c.s, 0)).toBe(Kind.Layup);
    expect(kindFor(drive(1.8, 0, 0).s, 0)).toBe(Kind.Layup);
  });

  it("is the shooter's own kind from the press until the feet are down again", () => {
    const c = drive(3.2);
    down(c);
    expect(c.player(0).act).toBe(Act.Shoot);
    expect(c.player(0).kind).toBe(Kind.Dunk);
    // Somebody stepping in now changes nothing about what has begun.
    stand(c, 1.2, 1.6);
    c.step(20);
    expect(c.player(0).kind).toBe(Kind.Dunk);
  });

  /** Runs at the ring, lifts the thumb off the stick, and presses `after` steps later. The game hears of it `lag` steps after that. */
  const letGo = (c: Court, after: number, lag: number): Court => {
    c.stick(0, 0, -7);
    c.step(4);
    c.stick(0, 0, 0);
    c.step(after + lag);
    c.cmd[0] = packCommand(0, 0, true, 0, lag);
    c.step();
    return c;
  };

  it("is what was on offer when the thumb landed, though the run is over by the time the game hears of it", () => {
    // A press with the ball waits 80 ms to see that it is not a flick, and then for the next frame.
    const c = letGo(drive(3.6), 0, 11);
    expect(c.player(0).act).toBe(Act.Shoot);
    expect(c.player(0).kind).toBe(Kind.Dunk);
    expect(c.player(0).t).toBe(12);
    // The other thumb may have come up a moment before.
    expect(letGo(drive(3.6), 6, 11).player(0).kind).toBe(Kind.Dunk);
    const guarded = drive(3.7);
    stand(guarded, 1.2, 0.3);
    expect(letGo(guarded, 0, 11).player(0).kind).toBe(Kind.Layup);
  });

  it("goes in from there as it would have on the run", () => {
    const c = letGo(drive(3.6), 0, 11);
    c.until(() => c.player(0).t >= timing(Kind.Dunk).ideal, 200);
    up(c);
    c.until(() => c.saw(EventType.Score) || c.saw(EventType.Miss) || c.s.ballMode === BallMode.Loose, 400);
    expect(c.saw(EventType.Score)).toBe(true);
    expect(c.s.last.grade).toBe(Grade.Perfect);
  });

  it("is a jump shot again once the run is well over", () => {
    expect(letGo(drive(3.6), 40, 0).player(0).kind).toBe(Kind.Jumper);
    // A new pair of hands has nothing left from the last time they had the ball.
    const c = letGo(drive(3.6), 40, 15);
    expect(c.player(0).kind).toBe(Kind.Jumper);
  });

  it("finishes with the hand away from the middle", () => {
    // Facing the basket at -z, the right hand is towards +x.
    expect(handFor(drive(3, 45).s, 0)).toBe(1);
    expect(handFor(drive(3, -45).s, 0)).toBe(-1);
    const c = drive(3, 45);
    c.player(0).side = -1;
    down(c);
    expect(c.player(0).side).toBe(1);
    // Straight on, whichever hand has it.
    const d = drive(3);
    d.player(0).side = -1;
    expect(handFor(d.s, 0)).toBe(-1);
  });
});

describe("who did it", () => {
  it("is remembered as a dunk is let go with the ball still in the hand, and when it goes in", () => {
    const c = drive(3.2);
    down(c);
    c.until(() => c.player(0).t >= 80, 200);
    up(c);
    expect(c.saw(EventType.Release)).toBe(true);
    expect(c.s.ballMode).toBe(BallMode.Held);
    expect(c.s.last.kind).toBe(Play.Release);
    expect(c.s.last.by).toBe(0);
    c.until(() => c.saw(EventType.Score), 200);
    expect(c.s.last.kind).toBe(Play.Make);
    expect(c.s.last.by).toBe(0);
    // The kind of shot it was is still to be read off the scorer.
    expect(c.player(0).kind).toBe(Kind.Dunk);
  });
});

describe("the way to the basket", () => {
  const STARTS: [number, number, number][] = [];
  for (const angle of [-80, -45, -20, 0, 20, 45, 80]) for (const out of [2, 2.6, 3.2, 3.6]) for (const speed of [2, 3.4, 4.3]) STARTS.push([out, angle, speed]);

  it("brings the body to the ring by the moment to let go, at a pace feet can run", () => {
    for (const [out, angle, speed] of STARTS) {
      const c = drive(out, angle, speed);
      const kind = kindFor(c.s, 0);
      expect(kind).not.toBe(Kind.Jumper);
      down(c);
      let was = fromRing(c);
      c.until(() => {
        const p = c.player(0);
        expect(Math.hypot(p.x - p.px, p.z - p.pz) * 120).toBeLessThan(FINISH_SPEED + 0.2);
        // Always nearer, never past it and back.
        expect(fromRing(c)).toBeLessThan(was + 0.01);
        was = fromRing(c);
        return p.t >= timing(kind).ideal;
      }, 200);
      const at = `${out} m, ${angle} degrees, ${speed} m/s, kind ${kind}`;
      if (kind === Kind.Layup) {
        expect(fromRing(c), at).toBeGreaterThan(1.05);
        expect(fromRing(c), at).toBeLessThan(1.4);
      } else expect(fromRing(c), at).toBeLessThan(0.62);
    }
  });

  it("goes round a defender who stands in it, on the side with more room", () => {
    for (const across of [-0.3, -0.1, 0, 0.1, 0.3]) {
      for (const out of [2.8, 3.4]) {
        const c = drive(out, 0, 3.6);
        stand(c, out - 1.3, across);
        c.press(0);
        c.step();
        expect(c.player(0).kind).toBe(Kind.Layup);
        const from = { x: c.player(1).x, z: c.player(1).z };
        c.until(() => c.player(0).t >= timing(Kind.Layup).ideal, 200);
        const at = `${out} m, defender ${across} across`;
        expect(fromRing(c), at).toBeLessThan(1.5);
        // Past without shoving anybody out of the way.
        expect(Math.hypot(c.player(1).x - from.x, c.player(1).z - from.z), at).toBeLessThan(0.12);
        if (across !== 0) expect(Math.sign(c.player(0).x), at).toBe(-Math.sign(across));
      }
    }
  });

  it("goes in from everywhere when it is let go at the right moment", () => {
    for (const [out, angle, speed] of STARTS) {
      const c = drive(out, angle, speed);
      const r = put(c, timing(kindFor(c.s, 0)).ideal);
      expect(r.scored, `${out} m, ${angle} degrees, ${speed} m/s, kind ${r.kind}`).toBe(true);
      expect(r.grade).toBe(Grade.Perfect);
      expect(c.s.score).toEqual([2, 0]);
    }
  });

  it("goes wrong when it is let go at a bad moment, dunks as well", () => {
    for (const [out, angle, speed] of STARTS) {
      for (const off of [-24, 20]) {
        const c = drive(out, angle, speed);
        const kind = kindFor(c.s, 0);
        const r = put(c, timing(kind).ideal + off);
        expect(r.scored, `${out} m, ${angle} degrees, ${speed} m/s, kind ${kind}, off by ${off}`).toBe(false);
      }
    }
  });

  it("slams it from a stand under the basket", () => {
    for (const angle of [-60, 0, 60]) {
      for (const out of [0.6, 1.1, 1.3]) {
        const r = put(drive(out, angle, 0), timing(Kind.Slam).ideal);
        expect(r.kind).toBe(Kind.Slam);
        expect(r.scored, `${out} m at ${angle}`).toBe(true);
      }
    }
  });
});

describe("the body in a finish", () => {
  it("leaves the floor as high as that finish does", () => {
    for (const [out, kind] of [[3.2, Kind.Dunk], [2, Kind.Layup]] as const) {
      const c = drive(out, 0, kind === Kind.Dunk ? 4.3 : 2);
      down(c);
      expect(c.player(0).kind).toBe(kind);
      for (let k = 0; k < 170; k++) {
        c.step();
        const p = c.player(0);
        if (p.act === Act.Shoot) expect(feetHeight(p)).toBeCloseTo(rise(kind, p.t), 9);
      }
    }
  });

  it("comes down past the basket after a lay-up, still facing the way it went", () => {
    const c = drive(3.4, 30, 2.6);
    down(c);
    expect(c.player(0).kind).toBe(Kind.Layup);
    c.until(() => c.player(0).t >= timing(Kind.Layup).ideal);
    const { x, z, fx, fz } = c.player(0);
    up(c);
    c.until(() => c.player(0).act === Act.Free);
    const p = c.player(0);
    const on = (p.x - x) * fx + (p.z - z) * fz;
    expect(on).toBeGreaterThan(0.25);
    expect(on).toBeLessThan(1.2);
    expect(p.fx * fx + p.fz * fz).toBeGreaterThan(0.97);
  });

  it("hangs on the ring after a dunk, and is free again a moment later", () => {
    const c = drive(3.2);
    down(c);
    c.until(() => c.player(0).t >= timing(Kind.Dunk).ideal);
    up(c);
    c.until(() => c.saw(EventType.Grab), 60);
    const { x, z } = c.player(0);
    c.step(18);
    expect(Math.hypot(c.player(0).x - x, c.player(0).z - z)).toBeLessThan(0.1);
    expect(feetHeight(c.player(0))).toBeGreaterThan(0.6);
    c.until(() => c.player(0).act === Act.Free, 90);
  });
});

describe("a dunk let go before it is over the ring", () => {
  it("is judged at once, stays in the hand, and goes down when it gets there", () => {
    const c = drive(3.2);
    down(c);
    const early = timing(Kind.Dunk).ideal - 8;
    c.until(() => c.player(0).t >= early);
    up(c);
    expect(c.saw(EventType.Release)).toBe(true);
    expect(c.s.last.kind).toBe(Play.Release);
    expect(c.s.last.error).toBe(-8);
    expect(c.s.stats[0]!.shots).toBe(1);
    expect(c.s.ballMode).toBe(BallMode.Held);
    c.until(() => c.s.ballMode !== BallMode.Held, 60);
    expect(c.player(0).t).toBeGreaterThanOrEqual(DUNK_OVER);
    expect(c.s.ballMode).toBe(BallMode.Shot);
    // Counted once, however long it took to leave.
    expect(c.s.stats[0]!.shots).toBe(1);
  });

  it("is on its way as far as the clocks are concerned, and is allowed to finish", () => {
    for (const which of ["clock", "shotClock"] as const) {
      const c = drive(3.2);
      down(c);
      c.until(() => c.player(0).t >= timing(Kind.Dunk).ideal - 8);
      up(c);
      expect(c.s.ballMode).toBe(BallMode.Held);
      c.s[which] = 1;
      c.until(() => c.saw(EventType.Score) || c.saw(EventType.Miss), 60);
      expect(c.s.score[0], which).toBe(2);
    }
  });
});

describe("stopping a finish", () => {
  it("a defender who gets up in time knocks it away while it is still in the hand", () => {
    const c = drive(3.2, 0, 3.4);
    stand(c, 1.5, 0.5);
    down(c);
    expect(c.player(0).kind).toBe(Kind.Layup);
    c.until(() => c.player(0).t >= 50);
    // Steps across too late to be gone round, and is already in the air.
    stand(c, 1.1, 0);
    const q = c.player(1);
    q.act = Act.Jump;
    q.t = 20;
    c.until(() => c.saw(EventType.Block), 60);
    expect(c.s.ballMode).toBe(BallMode.Loose);
    expect(c.s.stats[1]!.blocks).toBe(1);
    // It was a shot, and the one who took it has a miss to show for it.
    expect(c.s.stats[0]!.shots).toBe(1);
    expect(c.s.stats[0]!.makes).toBe(0);
    expect(c.s.holder).toBe(-1);
  });

  it("a dunk is out of everybody's reach once it is over the ring", () => {
    const c = drive(3.2);
    down(c);
    c.until(() => c.player(0).t >= 78);
    stand(c, 0.9, 0.6);
    const q = c.player(1);
    q.act = Act.Jump;
    q.t = 38;
    c.until(() => c.player(0).t >= timing(Kind.Dunk).ideal);
    up(c);
    c.until(() => c.saw(EventType.Score), 60);
    expect(c.saw(EventType.Block)).toBe(false);
  });

  it("a defender who jumps into it gives away the basket and one, or two from the line", () => {
    for (const good of [true, false]) {
      const c = drive(3.4, 30, 2.6);
      down(c);
      const kind = c.player(0).kind;
      c.until(() => c.player(0).t >= 56);
      const p = c.player(0);
      // From the side, running in with it: it reaches nothing but the body.
      c.place(1, p.x + 0.9, p.z);
      const q = c.player(1);
      q.act = Act.Jump;
      q.t = 1;
      q.vx = -3;
      q.vz = p.vz;
      c.until(() => c.player(0).t >= timing(kind).ideal + (good ? 0 : 20));
      up(c);
      c.until(() => c.s.phase === MatchPhase.Dead, 300);
      expect(c.s.stats[1]!.fouls, `good ${good}`).toBe(1);
      expect(c.s.score[0]).toBe(good ? 2 : 0);
      expect(c.s.ftLeft).toBe(good ? 1 : 2);
      expect(c.s.ftShooter).toBe(0);
    }
  });
});

describe("the computer at the basket", () => {
  it("lays the ball up and dunks it, and makes a fair share", () => {
    const tried = [0, 0, 0, 0, 0];
    const made = [0, 0, 0, 0, 0];
    for (let seed = 1; seed <= 6; seed++) {
      const c = new Court(FIVE_WATCH, seed);
      let kind = 0;
      while (c.s.phase !== MatchPhase.Over && c.s.tick < 48000) {
        c.step();
        if (c.saw(EventType.Release) && c.s.last.kind === Play.Release) {
          const by = c.s.players[c.s.ballMode === BallMode.Held ? c.s.holder : c.s.shooter];
          kind = by ? by.kind : 0;
          tried[kind]!++;
        }
        if (c.saw(EventType.Score)) made[kind]!++;
        c.seen.length = 0;
      }
    }
    expect(tried[Kind.Jumper]!).toBeGreaterThan(12);
    expect(tried[Kind.Layup]!).toBeGreaterThan(10);
    expect(tried[Kind.Dunk]! + tried[Kind.Slam]!).toBeGreaterThan(6);
    expect(made[Kind.Layup]! / tried[Kind.Layup]!).toBeGreaterThan(0.4);
    expect((made[Kind.Dunk]! + made[Kind.Slam]!) / (tried[Kind.Dunk]! + tried[Kind.Slam]!)).toBeGreaterThan(0.6);
  });
});
