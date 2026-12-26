// The scorer close by: after which baskets the camera goes to whoever scored, and that it is back in
// good time, whatever happens.
import { describe, expect, it } from "vitest";
import { Star } from "../../src/render/star";
import { Kind } from "../../src/sim/finish";
import { Act, MatchPhase, type MatchState, Play } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL } from "../match/rules";

/** A match that has just begun to walk back after a basket by player `by`. */
function scored(by: number, points: number, kind: Kind, more: Partial<MatchState> = {}): MatchState {
  const { s } = Court.live(FIVE_STILL);
  Object.assign(s, { phase: MatchPhase.Reset, phaseT: 310, tick: 9000, half: 1, clock: 5000 }, more);
  Object.assign(s.last, { kind: Play.Make, by, team: by < 5 ? 0 : 1, points, tick: s.tick - 96 });
  s.players[by]!.kind = kind;
  return s;
}
/** Goes on until the ball is in play again, and says at which steps the picture was the scorer's. */
function run(star: Star, s: MatchState, me = 0, may = true): boolean[] {
  const on: boolean[] = [];
  while (s.phaseT > 0) {
    star.update(s, me, may);
    on.push(star.who >= 0);
    s.tick++;
    s.phaseT--;
  }
  s.phase = MatchPhase.Live;
  star.update(s, me, may);
  on.push(star.who >= 0);
  return on;
}
const shows = (s: MatchState, me = 0, may = true): boolean => run(new Star(), s, me, may).includes(true);
const count = (on: readonly boolean[]): number => on.filter(Boolean).length;

describe("the scorer close by", () => {
  it("is for a dunk, a three and the basket that sets the team on fire, and not for every lay-up", () => {
    expect(shows(scored(1, 2, Kind.Dunk))).toBe(true);
    expect(shows(scored(1, 2, Kind.Slam))).toBe(true);
    expect(shows(scored(3, 3, Kind.Jumper))).toBe(true);
    expect(shows(scored(1, 2, Kind.Layup))).toBe(false);
    expect(shows(scored(1, 1, Kind.Jumper))).toBe(false);
    const hot = scored(1, 2, Kind.Layup);
    hot.run[0] = 3;
    expect(shows(hot)).toBe(true);
    // Not for somebody who has yet to hear of being on fire.
    const cold = scored(1, 2, Kind.Layup);
    cold.run[0] = 3;
    cold.open[0] = 0;
    expect(shows(cold)).toBe(false);
  });

  it("is of whoever scored, on the person's own team, whichever that is", () => {
    const star = new Star();
    const s = scored(3, 3, Kind.Jumper);
    star.update(s, 0, true);
    expect(star.who).toBe(3);
    expect(shows(scored(7, 3, Kind.Jumper))).toBe(false);
    expect(shows(scored(7, 3, Kind.Jumper), 1)).toBe(true);
  });

  it("begins at once, lasts about a second and a half, and is gone well before the ball is in play", () => {
    const on = run(new Star(), scored(1, 3, Kind.Jumper));
    expect(on[0]).toBe(true);
    expect(count(on)).toBeGreaterThan(150);
    expect(count(on)).toBeLessThan(200);
    // In one piece, and then three quarters of a second to find one's feet.
    expect(on.lastIndexOf(true)).toBe(count(on) - 1);
    expect(on.length - count(on)).toBeGreaterThan(90);
  });

  it("is shorter when there is less time, and does not begin when there is next to none", () => {
    const short = run(new Star(), scored(1, 3, Kind.Jumper, { phaseT: 220 }));
    expect(count(short)).toBeGreaterThan(80);
    expect(short.length - count(short)).toBeGreaterThan(90);
    expect(shows(scored(1, 3, Kind.Jumper, { phaseT: 160 }))).toBe(false);
  });

  it("waits until a dunker is down from the ring", () => {
    const s = scored(1, 2, Kind.Dunk);
    s.players[1]!.act = Act.Shoot;
    const star = new Star();
    star.update(s, 0, true);
    expect(star.who).toBe(-1);
    s.players[1]!.act = Act.Free;
    star.update(s, 0, true);
    expect(star.who).toBe(1);
  });

  it("leaves the end of a match, a replay and anybody who would rather play alone", () => {
    expect(shows(scored(1, 3, Kind.Jumper, { half: 2, clock: 9 * 120 }))).toBe(false);
    expect(shows(scored(1, 3, Kind.Jumper, { half: 3 }))).toBe(false);
    expect(shows(scored(1, 3, Kind.Jumper), 0, false)).toBe(false);
  });

  it("is over at a touch, once it has been seen: a thumb still busy with the play does not end it", () => {
    const length = (touch: number): number => {
      const star = new Star();
      const s = scored(1, 3, Kind.Jumper);
      let steps = 0;
      for (star.update(s, 0, true); star.who >= 0; star.update(s, 0, true)) {
        if (steps++ === touch) star.skip();
        s.tick++;
        s.phaseT--;
      }
      return steps;
    };
    const all = length(9999);
    expect(length(10)).toBe(all);
    expect(length(60)).toBeLessThan(63);
  });

  it("does not come back for the same basket, nor for one soon after", () => {
    const star = new Star();
    const s = scored(1, 3, Kind.Jumper);
    run(star, s);
    // Everybody is walking back once more, and there has been no other basket.
    s.phase = MatchPhase.Reset;
    s.phaseT = 310;
    expect(run(star, s)).not.toContain(true);
    const soon = scored(2, 3, Kind.Jumper, { tick: 9000 + 6 * 120 });
    expect(run(star, soon)).not.toContain(true);
    const later = scored(2, 3, Kind.Jumper, { tick: 9000 + 20 * 120 });
    expect(run(star, later)).toContain(true);
  });

  it("is put off while there is no good view of them, and comes if there is one soon", () => {
    const star = new Star();
    const s = scored(1, 3, Kind.Jumper);
    const at: number[] = [];
    for (let i = 0; i < 300 && s.phaseT > 0; i++) {
      star.update(s, 0, true);
      // For the first three times it is asked there is somebody in the way wherever the camera stands.
      if (star.who >= 0 && at.length < 3) {
        at.push(i);
        star.wait();
      }
      if (star.who >= 0) break;
      s.tick++;
      s.phaseT--;
    }
    expect(at).toHaveLength(3);
    // Not at every step: it takes some working out.
    expect((at[1] ?? 0) - (at[0] ?? 0)).toBeGreaterThan(7);
    expect(star.who).toBe(1);
    expect(s.phaseT).toBeGreaterThan(200);
    const never = new Star();
    const t = scored(1, 3, Kind.Jumper);
    let last = 0;
    for (; t.phaseT > 0; t.tick++, t.phaseT--) {
      never.update(t, 0, true);
      if (never.who >= 0) {
        last = t.phaseT;
        never.wait();
      }
    }
    expect(last).toBeGreaterThan(180);
  });

  it("does not begin the second half with the last basket of the first", () => {
    const s = scored(1, 3, Kind.Jumper, { half: 2, clock: 90 * 120 });
    s.last.tick = s.tick - 500;
    expect(shows(s)).toBe(false);
  });

  it("knows nothing of the last match, nor of a time that is yet to come", () => {
    const star = new Star();
    run(star, scored(1, 3, Kind.Jumper, { tick: 20000 }));
    expect(run(star, scored(1, 3, Kind.Jumper, { tick: 3000 }))).toContain(true);
  });
});
