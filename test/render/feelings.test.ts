// What is on the players' faces: who shouts, who smiles, who is let down, and that everybody blinks.
import { describe, expect, it } from "vitest";
import { Face, Feel, feeling } from "../../src/render/feelings";
import { Kind } from "../../src/sim/finish";
import { Act, BallMode, MatchPhase, type MatchState, Play } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL } from "../match/rules";

const HZ = 120;
/** A match that has just stopped for this, so many seconds ago. */
function after(told: { kind: Play; by: number; team: number; points: number }, since: number, kind: Kind = Kind.Jumper): MatchState {
  const { s } = Court.live(FIVE_STILL);
  s.phase = MatchPhase.Dead;
  s.holder = -1;
  s.ballMode = BallMode.Dead;
  s.tick = 5000;
  Object.assign(s.last, told, { tick: s.tick - Math.round(since * HZ) });
  s.players[told.by]!.kind = kind;
  return s;
}
const basket = (points: number, since: number, kind: Kind = Kind.Jumper): MatchState => after({ kind: Play.Make, by: 1, team: 0, points }, since, kind);
const all = (s: MatchState, over = 0): Feel[] => s.players.map((_, i) => feeling(s, i, over));

/** What a face shows after this long of feeling one thing. */
function shown(feel: Feel, seconds: number, face = new Face(0)): Face {
  for (let t = 0; t < seconds; t += 1 / 60) face.update(feel, 0, 1 / 60);
  return face;
}

describe("how the players feel", () => {
  it("a dunk or a three is something to shout about for whoever scored it, and a lay-up something to smile about", () => {
    expect(feeling(basket(2, 0.8, Kind.Dunk), 1, 0)).toBe(Feel.Roar);
    expect(feeling(basket(2, 0.8, Kind.Slam), 1, 0)).toBe(Feel.Roar);
    expect(feeling(basket(3, 0.8), 1, 0)).toBe(Feel.Roar);
    expect(feeling(basket(2, 0.8, Kind.Layup), 1, 0)).toBe(Feel.Glad);
  });

  it("the team is glad with them, the other side is let down, and then all of them get on with it", () => {
    const now = all(basket(3, 1));
    for (const mate of [0, 2, 3, 4]) expect(now[mate], `player ${mate}`).toBe(Feel.Glad);
    for (const other of [5, 6, 7, 8, 9]) expect(now[other], `player ${other}`).toBe(Feel.Down);
    for (const feel of all(basket(3, 6))) expect([Feel.Calm, Feel.Run]).toContain(feel);
  });

  it("nobody shows anything before the ball has been through for a moment", () => {
    for (const feel of all(basket(3, 0.05))) expect([Feel.Calm, Feel.Run]).toContain(feel);
  });

  it("whoever scores through a foul roars, and whoever gave a foul away is sorry", () => {
    const scored = after({ kind: Play.Foul, by: 7, team: 0, points: 1 }, 0.8);
    scored.ftShooter = 2;
    expect(feeling(scored, 2, 0)).toBe(Feel.Roar);
    expect(feeling(scored, 7, 0)).toBe(Feel.Down);
    const stopped = after({ kind: Play.Foul, by: 7, team: 0, points: 0 }, 0.8);
    expect(feeling(stopped, 7, 0)).toBe(Feel.Down);
    expect(feeling(stopped, 2, 0)).not.toBe(Feel.Roar);
  });

  it("the winners roar and then are glad to the end of it, and the others are not", () => {
    const { s } = Court.live(FIVE_STILL);
    s.phase = MatchPhase.Over;
    s.winner = 1;
    const first = all(s, 1.2);
    expect(first.slice(5).filter((f) => f === Feel.Roar).length).toBeGreaterThan(2);
    for (const f of first.slice(0, 5)) expect(f).toBe(Feel.Down);
    for (const f of all(s, 9).slice(5)) expect([Feel.Roar, Feel.Glad]).toContain(f);
  });

  it("going up for a dunk or a block is hard work, and it shows", () => {
    const { s } = Court.live(FIVE_STILL);
    const p = s.players[1]!;
    Object.assign(p, { act: Act.Shoot, kind: Kind.Slam, t: 40 });
    expect(feeling(s, 1, 0)).toBe(Feel.Push);
    Object.assign(p, { act: Act.Jump, t: 12 });
    expect(feeling(s, 1, 0)).toBe(Feel.Push);
    Object.assign(p, { act: Act.Shoot, kind: Kind.Jumper, t: 40 });
    expect(feeling(s, 1, 0), "a shot is taken calmly").toBe(Feel.Calm);
  });

  it("whoever runs breathes through the mouth", () => {
    const { s } = Court.live(FIVE_STILL);
    const p = s.players[3]!;
    expect(feeling(s, 3, 0)).toBe(Feel.Calm);
    p.vz = 6;
    expect(feeling(s, 3, 0)).toBe(Feel.Run);
  });
});

describe("a face", () => {
  it("comes to what is felt in a moment, and never jumps", () => {
    const face = new Face(0);
    let last = 0;
    for (let f = 0; f < 30; f++) {
      face.update(Feel.Roar, 0, 1 / 60);
      expect(Math.abs(face.shows.x - last)).toBeLessThan(0.25);
      last = face.shows.x;
    }
    expect(face.shows.x).toBeGreaterThan(0.45);
  });

  it("shows a shout, a smile and a let-down for what they are, and nothing much when calm", () => {
    const roar = shown(Feel.Roar, 0.7).shows;
    expect(roar.x).toBeGreaterThan(0.4);
    expect(roar.y).toBeGreaterThan(0.2);
    expect(roar.z).toBeLessThan(0.02);
    const glad = shown(Feel.Glad, 0.7).shows;
    expect(glad.y).toBeGreaterThan(0.6);
    expect(glad.x).toBeLessThan(0.3);
    const down = shown(Feel.Down, 0.7).shows;
    expect(down.z).toBeGreaterThan(0.6);
    expect(down.y).toBeLessThan(0.02);
    const calm = shown(Feel.Calm, 0.7).shows;
    for (const much of [calm.x, calm.y, calm.z]) expect(much).toBeLessThan(0.08);
  });

  it("never asks a mouth or an eye for more than it can do, whatever comes after whatever", () => {
    const face = new Face(3);
    const feels = Object.values(Feel);
    for (let f = 0; f < 60 * 60; f++) {
      face.update(feels[Math.floor(f / 23) % feels.length] as Feel, 6 * Math.abs(Math.sin(f)), 1 / 60);
      const { x, y, z, w } = face.shows;
      for (const much of [x, y, z, w]) {
        expect(much).toBeGreaterThanOrEqual(0);
        expect(much).toBeLessThanOrEqual(1);
      }
      expect(x + y).toBeLessThanOrEqual(1.5);
      // A shout narrows the eyes already, and so does a smile. A lid that comes all the way down on top of that would go past the eye.
      expect(w + 0.5 * x + 0.35 * y).toBeLessThanOrEqual(1.06);
    }
  });

  it("moves the mouth as they shout", () => {
    const face = shown(Feel.Roar, 0.6);
    const seen: number[] = [];
    for (let f = 0; f < 90; f++) {
      face.update(Feel.Roar, 0, 1 / 60);
      seen.push(face.shows.x);
    }
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.12);
  });

  it("blinks every few seconds, for no longer than a blink, and not everybody at once", () => {
    const times = (who: number): number[] => {
      const face = new Face(who);
      const out: number[] = [];
      let shut = false;
      let since = 0;
      for (let f = 0; f < 60 * 30; f++) {
        face.update(Feel.Calm, 0, 1 / 60);
        const now = face.shows.w > 0.5;
        if (now && !shut) out.push(f / 60);
        since = now ? since + 1 : 0;
        expect(since).toBeLessThan(14);
        shut = now;
      }
      return out;
    };
    const ten = Array.from({ length: 10 }, (_, who) => times(who));
    for (const [who, one] of ten.entries()) {
      expect(one.length, `player ${who}`).toBeGreaterThan(4);
      expect(one.length, `player ${who}`).toBeLessThan(18);
    }
    expect(new Set(ten.map((one) => one[0]!.toFixed(1))).size).toBeGreaterThan(6);
  });

  it("is calm again when the next match begins", () => {
    const face = shown(Feel.Roar, 1);
    face.reset();
    expect(face.shows.x + face.shows.y + face.shows.z).toBe(0);
  });
});
