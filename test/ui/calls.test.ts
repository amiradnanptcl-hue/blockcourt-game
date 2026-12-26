import { describe, expect, it } from "vitest";
import { Kind } from "../../src/sim/finish";
import { EventType, type SimEvent } from "../../src/sim/events";
import { BallMode, MatchPhase, Stop } from "../../src/sim/match/state";
import { FREE_FOULS } from "../../src/sim/match/tuning";
import { Trick } from "../../src/sim/match/tricks";
import { HOT_STREAK, IDEAL_TICK } from "../../src/sim/shot";
import { type Call, Caller, itsMoment, Side } from "../../src/ui/calls";
import { Court } from "../match/harness";
import { FIVE_STILL, FIVE_WATCH, HANDS_ON } from "../match/rules";

const event = (type: number, strength = 0, by = -1): SimEvent => ({ type, x: 0, y: 0, z: 0, strength, by });

/** A court with the ball in play and somebody to say what happens on it. */
function told(me = 0): { c: Court; caller: Caller; say: (type: number, strength?: number) => Call | null } {
  const c = Court.live(FIVE_STILL);
  const caller = new Caller();
  caller.sides(me, "Computer");
  return { c, caller, say: (type, strength = 0) => caller.call(event(type, strength, c.s.last.by), c.s) };
}

/** `by` has just scored with a shot of this kind. */
function scored(c: Court, by: number, kind: number): void {
  c.player(by).kind = kind as Kind;
  c.s.last.by = by;
  c.s.last.team = c.player(by).team;
}

describe("what the match calls out", () => {
  it("gives the points of a basket on the side of whoever scored it", () => {
    const { c, say } = told();
    scored(c, 2, Kind.Jumper);
    expect(say(EventType.Score, 2)).toEqual({ side: Side.Mine, points: 2, word: "", note: "", long: false, big: false });
    scored(c, 7, Kind.Jumper);
    expect(say(EventType.Score, 2)).toEqual({ side: Side.Theirs, points: 2, word: "", note: "", long: false, big: false });
  });

  it("takes the person's own side from the team they play for", () => {
    const { c, say } = told(1);
    scored(c, 7, Kind.Jumper);
    expect(say(EventType.Score, 2)?.side).toBe(Side.Mine);
    scored(c, 2, Kind.Jumper);
    expect(say(EventType.Score, 2)?.side).toBe(Side.Theirs);
  });

  it("names a dunk, a lay-up and a three", () => {
    const { c, say } = told();
    scored(c, 0, Kind.Dunk);
    expect(say(EventType.Score, 2)?.word).toBe("Dunk");
    scored(c, 0, Kind.Slam);
    expect(say(EventType.Score, 2)?.word).toBe("Dunk");
    scored(c, 0, Kind.Layup);
    expect(say(EventType.Score, 2)?.word).toBe("Lay-up");
    scored(c, 0, Kind.Jumper);
    expect(say(EventType.Score, 3)?.word).toBe("Three");
  });

  it("names the move a basket came from, and leaves out one that was over long before", () => {
    const { c, caller } = told();
    const by = 0;
    const made = (trick: number, kind: number, points = 2, later = 60): Call | null => {
      caller.reset();
      caller.call(event(EventType.Trick, trick, by), c.s);
      c.s.tick += later;
      scored(c, by, kind);
      return caller.call(event(EventType.Score, points, by), c.s);
    };
    expect(made(Trick.Lob, Kind.Dunk)?.word).toBe("Alley-Oop");
    expect(made(Trick.Round, Kind.Slam)?.word).toBe("360 Dunk");
    expect(made(Trick.Euro, Kind.Layup)?.word).toBe("Euro Step");
    expect(made(Trick.Fade, Kind.Jumper)?.word).toBe("Fadeaway");
    expect(made(Trick.Back, Kind.Jumper)?.word).toBe("Step-Back");
    expect(made(Trick.Fade, Kind.Jumper, 3)).toMatchObject({ word: "Three", note: "On a fadeaway" });
    expect(made(Trick.Back, Kind.Jumper, 3)).toMatchObject({ word: "Three", note: "Off a step-back" });
    expect(made(Trick.Spin, Kind.Layup)).toMatchObject({ word: "Lay-up", note: "Off a spin" });
    expect(made(Trick.Spin, Kind.Layup, 2, 900)).toMatchObject({ word: "Lay-up", note: "" });
  });

  it("does not give a basket the name of somebody else's move", () => {
    const { c, caller } = told();
    caller.call(event(EventType.Trick, Trick.Back, 2), c.s);
    scored(c, 0, Kind.Jumper);
    expect(caller.call(event(EventType.Score, 2, 0), c.s)?.word).toBe("");
  });

  it("says once that a team is on fire: at its third basket in a row, if it has that open", () => {
    const { c, say } = told();
    scored(c, 0, Kind.Dunk);
    c.s.run[0] = HOT_STREAK;
    expect(say(EventType.Score, 2)).toEqual({ side: Side.Mine, points: 2, word: "On Fire", note: "Three baskets in a row", long: true, big: true });
    c.s.run[0] = HOT_STREAK + 1;
    expect(say(EventType.Score, 2)?.word).toBe("Dunk");
    c.s.run[0] = HOT_STREAK;
    c.s.open[0] = 0;
    expect(say(EventType.Score, 2)?.word).toBe("Dunk");
  });

  it("says who a move has sent the wrong way", () => {
    const { c, caller } = told();
    expect(caller.call(event(EventType.Shake, 7, 2), c.s)).toEqual({ side: Side.Mine, points: 0, word: "Ankle Breaker", note: "", long: false, big: false });
    expect(caller.call(event(EventType.Shake, 2, 7), c.s)?.side).toBe(Side.Theirs);
  });

  it("names it for whoever scored, when they were fouled as they did", () => {
    const { c, caller } = told();
    scored(c, 0, Kind.Dunk);
    // The foul is written down before the step is out.
    c.s.last.by = 7;
    expect(caller.call(event(EventType.Score, 2, 0), c.s)?.word).toBe("Dunk");
    c.player(0).kind = Kind.Jumper;
    c.player(7).kind = Kind.Dunk;
    expect(caller.call(event(EventType.Score, 2, 0), c.s)?.word).toBe("");
  });

  it("does not call a free throw by the way it was shot", () => {
    const { c, say } = told();
    scored(c, 0, Kind.Set);
    expect(say(EventType.Score, 1)).toEqual({ side: Side.Mine, points: 1, word: "", note: "", long: false, big: false });
  });

  it("says so when a basket beat the buzzer, but not a free throw", () => {
    const { c, say } = told();
    c.s.clock = 0;
    scored(c, 0, Kind.Jumper);
    expect(say(EventType.Score, 3)).toMatchObject({ points: 3, word: "Three", note: "On the buzzer", long: true });
    expect(say(EventType.Score, 1)?.note).toBe("");
  });

  it("makes the most of a big one, if it is the person's own side that scored it", () => {
    const { c, say } = told();
    const big = (by: number, kind: number, points: number): boolean | undefined => {
      scored(c, by, kind);
      return say(EventType.Score, points)?.big;
    };
    expect(big(2, Kind.Jumper, 3)).toBe(true);
    expect(big(2, Kind.Dunk, 2)).toBe(true);
    expect(big(2, Kind.Slam, 2)).toBe(true);
    expect(big(2, Kind.Jumper, 2)).toBe(false);
    expect(big(2, Kind.Layup, 2)).toBe(false);
    expect(big(2, Kind.Set, 1)).toBe(false);
    expect(big(7, Kind.Dunk, 2)).toBe(false);
    expect(big(7, Kind.Jumper, 3)).toBe(false);
    c.s.clock = 0;
    expect(big(2, Kind.Jumper, 2)).toBe(true);
    expect(big(7, Kind.Jumper, 2)).toBe(false);
    // A band across the picture has to say something, even for a basket that has no name.
    scored(c, 2, Kind.Jumper);
    expect(say(EventType.Score, 2)).toMatchObject({ word: "It Counts", note: "On the buzzer" });
  });

  it("keeps count of what each has scored, for when the camera goes to see them", () => {
    const { c, caller } = told();
    const by = (slot: number, points: number, kind: number = Kind.Jumper): void => {
      scored(c, slot, kind);
      caller.call(event(EventType.Score, points, slot), c.s);
    };
    by(2, 3);
    expect(caller.credit).toEqual({ slot: 2, points: 3, baskets: 1, note: "" });
    by(7, 2);
    by(2, 1, Kind.Set);
    by(2, 2, Kind.Dunk);
    // A free throw is points, and no basket.
    expect(caller.credit).toEqual({ slot: 2, points: 6, baskets: 2, note: "" });
    c.s.run[0] = HOT_STREAK;
    by(3, 3);
    expect(caller.credit).toEqual({ slot: 3, points: 3, baskets: 1, note: "Three baskets in a row" });
    caller.reset();
    c.s.run[0] = 1;
    by(2, 2);
    expect(caller.credit).toEqual({ slot: 2, points: 2, baskets: 1, note: "" });
  });

  it("gives a basket its moment before the next thing is said: the whistle for the foul on it, or that the half is over", () => {
    const { c, say } = told();
    const lasts = (type: number, strength?: number): number => {
      const call = say(type, strength);
      return call ? itsMoment(call) : -1;
    };
    c.s.clock = 0;
    scored(c, 2, Kind.Jumper);
    expect(lasts(EventType.Score, 3)).toBeGreaterThan(1300);
    scored(c, 7, Kind.Jumper);
    expect(lasts(EventType.Score, 2)).toBeGreaterThan(700);
    // Nothing else is worth waiting for.
    expect(lasts(EventType.Score, 1)).toBe(0);
    expect(lasts(EventType.Steal)).toBe(0);
    c.s.phase = MatchPhase.Break;
    expect(lasts(EventType.Buzzer)).toBe(0);
  });

  it("does not say so once there is no clock to beat", () => {
    const { c, say } = told();
    c.s.clock = 0;
    c.s.half = 3;
    scored(c, 0, Kind.Jumper);
    expect(say(EventType.Score, 2)?.note).toBe("");
  });

  it("calls a steal and a block on the side that made them", () => {
    const { c, say } = told();
    c.s.last.team = 0;
    expect(say(EventType.Steal)).toMatchObject({ side: Side.Mine, word: "Steal" });
    expect(say(EventType.Block)).toMatchObject({ side: Side.Mine, word: "Block" });
    c.s.last.team = 1;
    expect(say(EventType.Steal)).toMatchObject({ side: Side.Theirs, word: "Steal" });
    expect(say(EventType.Block)).toMatchObject({ side: Side.Theirs, word: "Block" });
  });

  it("puts a whistle on the side that gets the ball, and says whose it is", () => {
    const { c, say } = told();
    c.s.offence = 0;
    expect(say(EventType.Whistle, Stop.Out)).toMatchObject({ side: Side.Mine, word: "Out", note: "Your ball" });
    c.s.offence = 1;
    expect(say(EventType.Whistle, Stop.Out)).toMatchObject({ side: Side.Theirs, word: "Out", note: "Computer's ball" });
    expect(say(EventType.Whistle, Stop.ShotClock)).toMatchObject({ side: Side.Theirs, word: "Shot Clock", note: "Computer's ball" });
  });

  it("puts a foul on the side that was fouled, with what it is owed", () => {
    const { c, say } = told();
    c.s.last.team = 0;
    c.s.fouls[1] = 1;
    expect(say(EventType.Foul, 0)).toEqual({ side: Side.Mine, points: 0, word: "Foul", note: "Your ball", long: true, big: false });
    expect(say(EventType.Foul, 2)?.note).toBe("You shoot two");
    expect(say(EventType.Foul, 3)?.note).toBe("You shoot three");
    expect(say(EventType.Foul, 1)?.note).toBe("Basket counts. You shoot one");
    c.s.last.team = 1;
    c.s.fouls[0] = 1;
    expect(say(EventType.Foul, 0)).toMatchObject({ side: Side.Theirs, note: "Computer's ball" });
    expect(say(EventType.Foul, 2)?.note).toBe("Computer shoots two");
    expect(say(EventType.Foul, 1)?.note).toBe("Basket counts. Computer shoots one");
  });

  it("warns that the next foul costs shots once the free ones are used up", () => {
    const { c, say } = told();
    c.s.last.team = 0;
    c.s.fouls[1] = FREE_FOULS;
    expect(say(EventType.Foul, 0)?.note).toBe("Your ball. Next foul is two shots");
  });

  it("whistles a foul on a shot once, though it is called again when the shot has come down", () => {
    const { c, caller, say } = told();
    // Player 6 has fouled player 0 in the act.
    c.s.foulBy = 6;
    expect(say(EventType.Foul, -1)).toEqual({ side: Side.Mine, points: 0, word: "Foul", note: "On the shot", long: true, big: false });
    expect(caller.again).toBe(false);
    c.s.last.team = 0;
    expect(say(EventType.Foul, 2)?.note).toBe("You shoot two");
    expect(caller.again).toBe(true);
    // The next foul is a new one.
    expect(say(EventType.Foul, 0)).not.toBeNull();
    expect(caller.again).toBe(false);
  });

  it("forgets a foul that was waiting when a new match starts", () => {
    const { c, caller, say } = told();
    c.s.foulBy = 6;
    say(EventType.Foul, -1);
    caller.reset();
    c.s.last.team = 0;
    say(EventType.Foul, 0);
    expect(caller.again).toBe(false);
  });

  it("counts the free throws out, and says nothing when an ordinary restart is ready", () => {
    const { c, say } = told();
    expect(say(EventType.BallReady)).toBeNull();
    c.s.phase = MatchPhase.FreeThrow;
    c.s.offence = 1;
    c.s.ftOf = 2;
    c.s.ftLeft = 2;
    expect(say(EventType.BallReady)).toMatchObject({ side: Side.Theirs, word: "Free Throw", note: "1 of 2" });
    c.s.ftLeft = 1;
    expect(say(EventType.BallReady)?.note).toBe("2 of 2");
    c.s.ftOf = 1;
    expect(say(EventType.BallReady)?.note).toBe("");
  });

  it("puts what belongs to nobody in the middle", () => {
    const { c, say } = told();
    c.s.phase = MatchPhase.Break;
    expect(say(EventType.Buzzer, 1)).toMatchObject({ side: Side.Both, word: "Half Time" });
    c.s.phase = MatchPhase.Reset;
    c.s.half = 3;
    expect(say(EventType.Buzzer, 3)).toMatchObject({ side: Side.Both, word: "Level", note: "Next basket wins" });
  });

  it("says nothing of a bounce, a pass or a rebound", () => {
    const { say } = told();
    for (const type of [EventType.Floor, EventType.Pass, EventType.Pickup, EventType.Rim, EventType.Dribble]) expect(say(type)).toBeNull();
  });

  it("calls a real three from out on the court", () => {
    const c = Court.live(HANDS_ON);
    c.placeFromHoop(0, 7);
    c.place(1, 6, c.player(0).z);
    c.give(0);
    const caller = new Caller();
    caller.sides(0, "Computer");
    const calls: Call[] = [];
    c.press(0);
    c.step(IDEAL_TICK);
    c.release(0);
    for (let i = 0; i < 400 && calls.length === 0; i++) {
      c.step();
      for (let k = 0; k < c.ev.count; k++) {
        const e = c.ev.items[k];
        const call = e ? caller.call(e, c.s) : null;
        if (call) calls.push(call);
      }
    }
    expect(calls[0]).toEqual({ side: Side.Mine, points: 3, word: "Three", note: "", long: false, big: true });
  });

  it("keeps up with a whole match: every basket's points go to the side that got them", () => {
    const c = new Court(FIVE_WATCH, 11);
    const caller = new Caller();
    caller.sides(0, "Computer");
    const sum = [0, 0];
    let others = 0;
    for (let i = 0; i < 40_000 && c.s.phase !== MatchPhase.Over; i++) {
      c.step();
      for (let k = 0; k < c.ev.count; k++) {
        const e = c.ev.items[k];
        const call = e ? caller.call(e, c.s) : null;
        if (!call) continue;
        if (call.points > 0) sum[call.side] = (sum[call.side] ?? 0) + call.points;
        else others++;
        expect(call.word + String(call.points)).not.toBe("0");
      }
    }
    expect(c.s.phase).toBe(MatchPhase.Over);
    expect(sum).toEqual([...c.s.score]);
    expect(others).toBeGreaterThan(0);
    expect(c.s.ballMode).not.toBe(BallMode.Held);
  });
});
