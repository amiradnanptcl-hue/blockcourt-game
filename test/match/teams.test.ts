// Two teams. Who is on the floor, whom a person steers, and how the ball gets from one
// team-mate to another.
import { describe, expect, it } from "vitest";
import { EventType } from "../../src/sim/events";
import { commandPass, commandSwipe, packCommand, PASS } from "../../src/sim/match/command";
import { HALF_WIDTH } from "../../src/sim/match/court";
import { ALL_OPEN, type MatchRules, Open } from "../../src/sim/match/rules";
import { Act, BallMode, createMatch, matchupOf, MatchPhase, roleOf, teamOf, Play } from "../../src/sim/match/state";
import { pickReceiver } from "../../src/sim/match/read";
import { SPOT_INSET } from "../../src/sim/match/tuning";
import { IDEAL_TICK } from "../../src/sim/shot";
import { Court } from "./harness";
import { FIVE, FIVE_STILL, HANDS_ON, STEADY } from "./rules";

const FIVE_HANDS: MatchRules = { ...FIVE_STILL, mates: [STEADY, STEADY] };

/**
 * Five a side with the ball in play and everyone put well apart. Team 0 is players 0 to 4 and
 * attacks up the court, towards -z. Team 1 is players 5 to 9, left at the far end out of the way.
 */
function floor(rules: MatchRules = FIVE_STILL): Court {
  const c = Court.live(rules);
  c.place(0, 0, -2);
  c.place(1, -5, -4);
  c.place(2, 5, -4);
  c.place(3, -3, -8);
  c.place(4, 3, -8);
  c.place(5, 0, 6);
  c.place(6, -6, 6);
  c.place(7, 6, 6);
  c.place(8, -3, 9);
  c.place(9, 3, 9);
  c.give(0);
  // One step, so the ball is in the hands it was given to.
  c.step();
  c.seen.length = 0;
  return c;
}

describe("the second button", () => {
  it("travels in the command, apart from a crossover", () => {
    const c = packCommand(3, -2, false, PASS, 0);
    expect(commandPass(c)).toBe(true);
    expect(commandSwipe(c)).toBe(0);
    expect(commandPass(packCommand(3, -2, false, 1, 0))).toBe(false);
    expect(commandPass(packCommand(0, 0, true, 0, 4))).toBe(false);
  });
});

describe("two teams of five", () => {
  const s = createMatch(1, FIVE);

  it("puts ten players on the floor, five to a team", () => {
    expect(s.size).toBe(5);
    expect(s.players.length).toBe(10);
    expect(s.players.map((p) => p.team)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
    expect(teamOf(s, 4)).toBe(0);
    expect(teamOf(s, 5)).toBe(1);
  });

  it("gives every player a role, and the opponent in the same role to guard", () => {
    expect(s.players.map((p) => p.role)).toEqual([0, 1, 2, 3, 4, 0, 1, 2, 3, 4]);
    expect(roleOf(s, 7)).toBe(2);
    expect(matchupOf(s, 2)).toBe(7);
    expect(matchupOf(s, 7)).toBe(2);
  });

  it("is still one against one when the rules say so", () => {
    expect(createMatch(1, HANDS_ON).players.length).toBe(2);
  });

  it("refuses a team size it cannot field", () => {
    expect(() => createMatch(1, { ...FIVE, teamSize: 0 })).toThrow();
    expect(() => createMatch(1, { ...FIVE, teamSize: 6 })).toThrow();
  });

  it("starts with the point player holding the ball and its team-mates ahead of it", () => {
    expect(s.holder).toBe(0);
    expect(s.offence).toBe(0);
    // Team 0 attacks towards -z, so ahead is a smaller z.
    for (let i = 1; i < 5; i++) expect(s.players[i]!.markZ).toBeLessThan(s.players[0]!.markZ);
  });

  it("starts every defender between its own player and the basket it defends", () => {
    // Team 1 defends the basket at -z.
    for (let i = 5; i < 10; i++) expect(s.players[i]!.markZ).toBeLessThan(s.players[matchupOf(s, i)]!.markZ);
  });

  it("gives no two players the same place to stand", () => {
    for (let a = 0; a < 10; a++) {
      for (let b = a + 1; b < 10; b++) {
        const p = s.players[a]!;
        const q = s.players[b]!;
        expect(Math.hypot(p.markX - q.markX, p.markZ - q.markZ)).toBeGreaterThan(0.9);
      }
    }
  });
});

describe("who a person steers", () => {
  it("is the player with the ball, and on the other team that player's defender", () => {
    const s = createMatch(1, FIVE_STILL);
    expect(s.control).toEqual([0, 5]);
  });

  it("is nobody on a team the computer plays", () => {
    const s = createMatch(1, FIVE);
    expect(s.computer).toEqual([false, true]);
    expect(s.control).toEqual([0, -1]);
  });

  it("moves only that player with the stick", () => {
    const c = floor();
    c.stick(0, 7, 0);
    c.step(60);
    expect(c.player(0).x).toBeGreaterThan(1);
    for (let i = 1; i < 5; i++) expect(Math.hypot(c.player(i).vx, c.player(i).vz)).toBe(0);
    expect(c.player(1).x).toBe(-5);
  });

  it("leaves the team-mates to get up the court on their own", () => {
    const c = Court.live(FIVE);
    const before = [1, 2, 3, 4].map((i) => c.player(i).z);
    c.step(240);
    [1, 2, 3, 4].forEach((i, k) => expect(c.player(i).z).toBeLessThan(before[k]! - 2));
  });
});

describe("a pass", () => {
  it("goes to the team-mate the stick points at", () => {
    const c = floor();
    expect(pickReceiver(c.s, 0, 7, 0)).toBe(2);
    expect(pickReceiver(c.s, 0, -7, 0)).toBe(1);
    expect(pickReceiver(c.s, 0, -3, -7)).toBe(3);
    c.stick(0, 7, 0);
    c.throw(0);
    expect(c.s.ballMode).toBe(BallMode.Pass);
    expect(c.s.passTo).toBe(2);
    expect(c.s.holder).toBe(-1);
    expect(c.saw(EventType.Pass)).toBe(true);
  });

  it("with the stick at rest goes to the best-placed team-mate: open, with nobody in the way", () => {
    const c = floor();
    c.s.open[0] = ALL_OPEN & ~Open.AlleyOop;
    // Three of the four have a defender on them or in the way. The fourth is free.
    c.place(6, -4.4, -3.8);
    c.place(7, 2.5, -3);
    c.place(8, -2.6, -7.2);
    expect(pickReceiver(c.s, 0, 0, 0)).toBe(4);
    c.throw(0);
    expect(c.s.passTo).toBe(4);
  });

  it("is caught, and the person then steers the catcher", () => {
    const c = floor();
    c.stick(0, 7, 0);
    c.throw(0);
    c.stick(0, 0, 0);
    c.until(() => c.s.ballMode !== BallMode.Pass, 200);
    expect(c.s.ballMode).toBe(BallMode.Held);
    expect(c.s.holder).toBe(2);
    expect(c.s.offence).toBe(0);
    expect(c.s.control).toEqual([2, 7]);
    expect(c.s.stats[0]!.passes).toBe(1);
    expect(c.saw(EventType.Catch)).toBe(true);
  });

  it("leaves the shot clock running, and does not hand it back", () => {
    const c = floor();
    const before = c.s.shotClock;
    c.stick(0, 7, 0);
    const from = c.s.tick;
    c.throw(0);
    c.until(() => c.s.ballMode === BallMode.Held, 200);
    expect(c.s.holder).toBe(2);
    expect(c.s.shotClock).toBe(before - (c.s.tick - from));
  });

  it("is taken by a defender who stands in its way", () => {
    const c = floor();
    c.place(6, 2.5, -3);
    c.stick(0, 7, 0);
    c.throw(0);
    c.until(() => c.s.ballMode !== BallMode.Pass, 200);
    expect(c.s.holder).toBe(6);
    expect(c.s.offence).toBe(1);
    expect(c.s.control).toEqual([1, 6]);
    expect(c.s.stats[1]!.steals).toBe(1);
    // A fresh shot clock, less the step it was taken in.
    expect(c.s.shotClock).toBe(FIVE_STILL.shotClockSeconds * 120 - 1);
    expect(c.saw(EventType.Steal)).toBe(true);
  });

  it("runs loose when the catcher is in no state to take it", () => {
    const c = floor();
    c.player(2).act = Act.Stun;
    c.player(2).stun = 400;
    c.stick(0, 7, 0);
    c.throw(0);
    c.until(() => c.s.ballMode !== BallMode.Pass, 300);
    expect(c.s.ballMode).toBe(BallMode.Loose);
    expect(c.s.holder).toBe(-1);
  });

  it("is thrown ahead of a team-mate on the run, who comes to meet it", () => {
    const c = floor(FIVE_HANDS);
    c.player(2).vz = -4;
    const from = c.player(2).z;
    c.stick(0, 7, 0);
    c.throw(0);
    expect(c.s.passZ).toBeLessThan(from - 0.5);
    c.until(() => c.s.ballMode !== BallMode.Pass, 200);
    expect(c.s.holder).toBe(2);
  });

  it("can be thrown out of a shot before the feet leave the floor", () => {
    const c = floor();
    c.press(0);
    c.step(10);
    expect(c.player(0).act).toBe(Act.Shoot);
    c.stick(0, 7, 0);
    c.throw(0);
    expect(c.s.ballMode).toBe(BallMode.Pass);
    expect(c.player(0).act).toBe(Act.Free);
  });

  it("is not there to make in one against one", () => {
    const c = Court.live(HANDS_ON);
    c.give(0);
    c.throw(0);
    expect(c.s.ballMode).toBe(BallMode.Held);
    expect(c.s.holder).toBe(0);
  });

  it("a thumb still down from before does nothing with the new player until it is pressed again", () => {
    const c = floor();
    // The defending person has hands up on the ball handler when the pass goes.
    c.place(5, 0, -3.4);
    c.press(1);
    c.step(30);
    expect(c.player(5).act).toBe(Act.Up);
    c.stick(0, 7, 0);
    c.throw(0);
    c.until(() => c.s.ballMode === BallMode.Held, 200);
    expect(c.s.control[1]).toBe(7);
    c.seen.length = 0;
    c.release(1);
    c.step(3);
    expect(c.player(7).act).toBe(Act.Free);
    expect(c.player(5).act).toBe(Act.Free);
    expect(c.saw(EventType.Leap)).toBe(false);
    expect(c.saw(EventType.Reach)).toBe(false);
  });
});

describe("what just happened", () => {
  it("a pump fake by a team-mate further down the list is still put down to the team", () => {
    const c = floor();
    c.stick(0, 7, 0);
    c.throw(0);
    c.stick(0, 0, 0);
    c.until(() => c.s.ballMode === BallMode.Held, 200);
    expect(c.s.holder).toBe(2);
    c.press(0);
    c.step(12);
    c.release(0);
    c.step(2);
    expect(c.s.last.kind).toBe(Play.Fake);
    expect(c.s.last.team).toBe(0);
  });
});

describe("changing player in defence", () => {
  it("the second button gives the defender nearest the ball", () => {
    const c = floor();
    c.place(8, 0.5, -1);
    expect(c.s.control[1]).toBe(5);
    c.pass(1);
    expect(c.s.control[1]).toBe(8);
    expect(c.s.ballMode).toBe(BallMode.Held);
  });

  it("pressed again, it gives the next nearest", () => {
    const c = floor();
    c.place(8, 0.5, -1);
    c.place(9, 1, 1);
    c.pass(1);
    c.step(5);
    c.pass(1);
    expect(c.s.control[1]).toBe(9);
  });

  it("the stick then moves the new player and not the old one", () => {
    const c = floor();
    c.place(8, 0.5, -1);
    c.pass(1);
    c.stick(1, -7, 0);
    c.step(60);
    expect(c.player(8).x).toBeLessThan(-0.5);
    expect(c.player(5).x).toBe(0);
  });
});

describe("after a stop, with teams", () => {
  it("the team scored on brings the ball in with its point player, and everyone lines up", () => {
    const c = floor();
    c.placeFromHoop(0, 4);
    c.give(0);
    c.shoot(0, IDEAL_TICK);
    c.until(() => c.s.phase === MatchPhase.Dead, 600);
    expect(c.s.score).toEqual([2, 0]);
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(c.s.holder).toBe(5);
    expect(c.s.offence).toBe(1);
    expect(c.s.control).toEqual([0, 5]);
    // Team 1 attacks towards +z: its team-mates are ahead of the ball, every defender goal-side.
    for (let i = 6; i < 10; i++) expect(c.player(i).z).toBeGreaterThan(c.player(5).z);
    for (let i = 0; i < 5; i++) expect(c.player(i).z).toBeGreaterThan(c.player(matchupOf(c.s, i)).z);
  });

  it("a ball out of play goes to the other team's nearest player, at that spot", () => {
    const c = floor();
    c.place(9, 5, -3);
    const s = c.s;
    s.ballMode = BallMode.Loose;
    s.holder = -1;
    s.lastTouch = 2;
    s.ball.x = s.ball.px = HALF_WIDTH + 0.6;
    s.ball.y = s.ball.py = 0.12;
    s.ball.z = s.ball.pz = -3;
    s.ball.vx = s.ball.vy = s.ball.vz = 0;
    c.step();
    expect(s.phase).toBe(MatchPhase.Dead);
    c.until(() => s.phase === MatchPhase.Live, 900);
    expect(s.holder).toBe(9);
    expect(s.offence).toBe(1);
    expect(c.player(9).x).toBeCloseTo(HALF_WIDTH - SPOT_INSET, 1);
    expect(c.player(9).z).toBeCloseTo(-3, 1);
    expect(s.control).toEqual([4, 9]);
  });
});
