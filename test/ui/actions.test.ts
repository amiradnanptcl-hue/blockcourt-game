import { describe, expect, it } from "vitest";
import { Main, mainAction, mainReady, Second, secondAction, secondReady, SteadyWord } from "../../src/ui/actions";
import { createEvents } from "../../src/sim/events";
import { packCommand } from "../../src/sim/match/command";
import { attackSign } from "../../src/sim/match/court";
import { kindFor } from "../../src/sim/match/finishing";
import { LOB_MEET } from "../../src/sim/match/tricks";
import { Act, BallMode, MatchPhase } from "../../src/sim/match/state";
import { stepMatch } from "../../src/sim/match/step";
import { BLOCK_TICKS } from "../../src/sim/match/tuning";
import { dunks, finishes } from "../../src/sim/finish";
import { IDEAL_TICK } from "../../src/sim/shot";
import { Court } from "../match/harness";
import { FIVE_STILL, FIVE_WATCH, PRACTICE } from "../match/rules";

/** One against one, both sides played by hand: team 0 is player 0 and team 1 is player 1. */
function oneOnOne(): Court {
  const c = Court.live();
  c.placeFromHoop(0, 5);
  c.place(1, 0, c.player(0).z + 1.2 * Math.sign(c.player(1).z - c.player(0).z || 1));
  c.give(0);
  return c;
}

describe("the main button", () => {
  it("says Shoot to the person with the ball, and Steal to the one guarding a dribbler", () => {
    const c = oneOnOne();
    expect(mainAction(c.s, 0)).toBe(Main.Shoot);
    expect(mainAction(c.s, 1)).toBe(Main.Steal);
    expect(mainReady(c.s, 0)).toBe(true);
    expect(mainReady(c.s, 1)).toBe(true);
  });

  it("says when a shot would be a long one, and when nobody could score from there", () => {
    const c = oneOnOne();
    const from = (out: number) => {
      c.placeFromHoop(0, out);
      return mainAction(c.s, 0);
    };
    expect(from(7.6)).toBe(Main.Shoot);
    expect(from(8.6)).toBe(Main.Long);
    expect(from(10.4)).toBe(Main.Long);
    expect(from(11.2)).toBe(Main.Far);
    expect(from(20)).toBe(Main.Far);
    // It is still a shot for anybody who wants to throw it, and still says so once it has started.
    expect(mainReady(c.s, 0)).toBe(true);
    c.press(0);
    c.step(10);
    expect(c.player(0).act).toBe(Act.Shoot);
    expect(mainAction(c.s, 0)).toBe(Main.Far);
  });

  it("does not flicker between them at the edge of long range", () => {
    const c = oneOnOne();
    const word = new SteadyWord();
    c.placeFromHoop(0, 7.7);
    expect(word.read(c.s, 0)).toBe(Main.Shoot);
    c.placeFromHoop(0, 7.9);
    expect(word.read(c.s, 0)).toBe(Main.Shoot);
    c.s.tick += 12;
    expect(word.read(c.s, 0)).toBe(Main.Long);
  });

  it("says Block once the player with the ball has started to shoot", () => {
    const c = oneOnOne();
    c.press(0);
    c.step(10);
    expect(c.player(0).act).toBe(Act.Shoot);
    expect(mainAction(c.s, 0)).toBe(Main.Shoot);
    expect(mainAction(c.s, 1)).toBe(Main.Block);
  });

  it("still says Block just as the ball leaves the hand, then Jump for the rebound", () => {
    const c = oneOnOne();
    c.shoot(0, IDEAL_TICK);
    expect(c.s.ballMode).toBe(BallMode.Shot);
    expect(c.s.ball.age).toBeLessThanOrEqual(BLOCK_TICKS);
    expect(mainAction(c.s, 1)).toBe(Main.Block);
    // The shooter's own side can only go for the rebound.
    expect(mainAction(c.s, 0)).toBe(Main.Jump);
    c.until(() => c.s.ball.age > BLOCK_TICKS || c.s.ballMode !== BallMode.Shot, 60);
    expect(c.s.ballMode).toBe(BallMode.Shot);
    expect(mainAction(c.s, 1)).toBe(Main.Jump);
    expect(mainReady(c.s, 1)).toBe(true);
  });

  it("says Jump to both sides while the ball is loose", () => {
    const c = oneOnOne();
    c.s.ballMode = BallMode.Loose;
    c.s.holder = -1;
    expect(mainAction(c.s, 0)).toBe(Main.Jump);
    expect(mainAction(c.s, 1)).toBe(Main.Jump);
  });

  it("is not ready before the ball is in play, and says what comes next", () => {
    const c = new Court();
    expect(c.s.phase).not.toBe(MatchPhase.Live);
    expect(mainReady(c.s, 0)).toBe(false);
    expect(mainReady(c.s, 1)).toBe(false);
    c.placeFromHoop(c.s.control[c.s.offence] ?? 0, 5);
    expect(mainAction(c.s, c.s.offence)).toBe(Main.Shoot);
    expect(mainAction(c.s, 1 - c.s.offence)).toBe(Main.Steal);
  });

  it("does not promise a shot between plays that would be too far once the ball is in play", () => {
    const c = oneOnOne();
    for (const phase of [MatchPhase.Reset, MatchPhase.Dead, MatchPhase.Break]) {
      c.s.phase = phase;
      c.placeFromHoop(0, 20);
      expect(mainAction(c.s, 0)).toBe(Main.Far);
      c.placeFromHoop(0, 9);
      expect(mainAction(c.s, 0)).toBe(Main.Long);
      // Right under the ring, but with no ball in hand there is no dunk to speak of yet.
      c.placeFromHoop(0, 1);
      expect(mainAction(c.s, 0)).toBe(Main.Shoot);
    }
  });

  it("says nothing for a side the computer plays", () => {
    const c = Court.live(PRACTICE);
    expect(mainAction(c.s, 1)).toBe(Main.None);
    expect(mainReady(c.s, 1)).toBe(false);
    expect(mainAction(c.s, 0)).not.toBe(Main.None);
  });

  it("is the shooter's alone at a free throw", () => {
    const c = oneOnOne();
    c.s.phase = MatchPhase.FreeThrow;
    c.s.ftShooter = 0;
    expect(mainAction(c.s, 0)).toBe(Main.Shoot);
    expect(mainReady(c.s, 0)).toBe(true);
    expect(mainReady(c.s, 1)).toBe(false);
  });

  it("is dimmed while the person's own player cannot start anything", () => {
    const c = oneOnOne();
    c.shoot(0, IDEAL_TICK);
    // The shooter is still in the air behind the ball.
    expect(c.player(0).act).toBe(Act.Shoot);
    expect(mainReady(c.s, 0)).toBe(false);
    c.until(() => c.player(0).act === Act.Free, 240);
    if (c.s.phase === MatchPhase.Live) expect(mainReady(c.s, 0)).toBe(true);

    const d = oneOnOne();
    d.player(1).act = Act.Stun;
    expect(mainReady(d.s, 1)).toBe(false);
    d.player(1).act = Act.Reach;
    expect(mainReady(d.s, 1)).toBe(false);
    d.player(1).act = Act.Up;
    expect(mainReady(d.s, 1)).toBe(true);
  });

  it("waits while a team-mate's pass is in the air, and says Steal to the other side", () => {
    const c = Court.live(FIVE_STILL);
    const from = c.s.control[0] ?? 0;
    c.give(from);
    c.pass(0);
    c.until(() => c.s.ballMode === BallMode.Pass, 30);
    expect(mainAction(c.s, 0)).toBe(Main.Shoot);
    expect(mainReady(c.s, 0)).toBe(false);
    expect(mainAction(c.s, 1)).toBe(Main.Steal);
    expect(mainReady(c.s, 1)).toBe(true);
  });
});

describe("the main button near the basket", () => {
  /** The person has the ball `out` metres from the basket, going at it this fast, with nobody in the way. */
  function driving(out: number, speed: number): Court {
    const c = oneOnOne();
    c.place(1, 6, 0);
    c.placeFromHoop(0, out);
    c.give(0);
    c.player(0).vz = attackSign(0) * speed;
    return c;
  }

  it("says Dunk when a press at this speed would be one", () => {
    const c = driving(3.2, 4);
    expect(dunks(kindFor(c.s, 0))).toBe(true);
    expect(mainAction(c.s, 0)).toBe(Main.Dunk);
    // To the one guarding, nothing has started yet.
    expect(mainAction(c.s, 1)).toBe(Main.Steal);
  });

  it("says Lay-up when there is a way to the basket but not the speed for more", () => {
    const c = driving(3.2, 2);
    expect(mainAction(c.s, 0)).toBe(Main.Layup);
  });

  it("says Shoot from further out, or standing", () => {
    expect(mainAction(driving(6, 4).s, 0)).toBe(Main.Shoot);
    expect(mainAction(driving(3.2, 0).s, 0)).toBe(Main.Shoot);
  });

  it("keeps saying what was started until the ball has gone", () => {
    const c = driving(3.2, 4);
    c.press(0);
    c.step(4);
    expect(c.player(0).act).toBe(Act.Shoot);
    for (let i = 0; i < 60; i++) {
      c.step();
      if (c.s.ballMode !== BallMode.Held) break;
      expect(mainAction(c.s, 0)).toBe(Main.Dunk);
    }
    expect(mainAction(c.s, 1)).toBe(Main.Block);
  });

  it("says Shoot at the free throw line", () => {
    const c = driving(3.2, 0);
    c.s.phase = MatchPhase.FreeThrow;
    c.s.ftShooter = 0;
    expect(mainAction(c.s, 0)).toBe(Main.Shoot);
  });

  it("says Shoot while a team-mate has the ball, however near the basket they are", () => {
    const c = Court.live(FIVE_STILL);
    c.placeFromHoop(1, 1);
    c.give(1);
    c.s.control[0] = 0;
    expect(finishes(kindFor(c.s, 1))).toBe(true);
    expect(mainAction(c.s, 0)).toBe(Main.Shoot);
  });

  it("never promises more than a press then gives", () => {
    // Runs at the basket and pulls up, with frames of two steps and of four, and presses told of late.
    const worth = (word: Main): number => (word === Main.Dunk ? 2 : word === Main.Layup ? 1 : 0);
    const seen = new Set<Main>();
    for (const every of [2, 4]) {
      for (const lag of [0, 5, 11, 15]) {
        for (let stop = 20; stop < 60; stop += 5) {
          const c = driving(4.6, 4.3);
          c.stick(0, 0, 7 * attackSign(0));
          const word = new SteadyWord();
          const said: Main[] = [];
          for (let i = 0; i < 130; i++) {
            if (i === stop) c.stick(0, 0, 0);
            const was = said.at(-1) ?? Main.Shoot;
            said.push(i % every === 0 ? word.read(c.s, 0) : was);
            seen.add(said[i]!);
            const landed = said[i - lag];
            if (landed !== undefined) {
              const p = structuredClone(c.s);
              stepMatch(p, c.rules, [packCommand(0, 0, true, 0, lag), c.cmd[1]!], createEvents());
              const { kind } = p.players[0]!;
              expect(dunks(kind) ? 2 : finishes(kind) ? 1 : 0, `${stop} ${i} ${lag}`).toBeGreaterThanOrEqual(worth(landed));
            }
            c.step();
          }
        }
      }
    }
    expect(seen).toContain(Main.Dunk);
    expect(seen).toContain(Main.Layup);
  });

  it("shows a new word only once it has been the answer for a moment", () => {
    const c = driving(3.2, 2);
    const word = new SteadyWord();
    expect(word.read(c.s, 0)).toBe(Main.Layup);
    c.player(0).vz = attackSign(0) * 4;
    expect(mainAction(c.s, 0)).toBe(Main.Dunk);
    expect(word.read(c.s, 0)).toBe(Main.Layup);
    c.s.tick += 6;
    expect(word.read(c.s, 0)).toBe(Main.Layup);
    // It goes back before anyone could have read the other.
    c.player(0).vz = attackSign(0) * 2;
    c.s.tick += 1;
    expect(word.read(c.s, 0)).toBe(Main.Layup);
    c.player(0).vz = attackSign(0) * 4;
    c.s.tick += 1;
    expect(word.read(c.s, 0)).toBe(Main.Layup);
    c.s.tick += 12;
    expect(word.read(c.s, 0)).toBe(Main.Dunk);
  });

  it("does not wait to say what has really started, or that the ball has changed hands", () => {
    const c = driving(3.2, 2);
    const word = new SteadyWord();
    word.read(c.s, 0);
    c.player(0).vz = attackSign(0) * 4;
    c.press(0);
    c.step();
    expect(c.player(0).act).toBe(Act.Shoot);
    expect(word.read(c.s, 0)).toBe(Main.Dunk);
    c.give(1);
    expect(word.read(c.s, 0)).toBe(Main.Steal);
  });

  it("changes its mind seldom enough to be read", () => {
    // The computer's drives, read as if a person were on each: how often would the word change?
    const c = new Court(FIVE_WATCH, 5);
    let steady = new SteadyWord();
    let word = -1;
    let holder = -1;
    let since = 0;
    let short = 0;
    let changes = 0;
    for (let i = 0; i < 20_000 && c.s.phase !== MatchPhase.Over; i++) {
      c.step();
      const live = c.s.phase === MatchPhase.Live && c.s.ballMode === BallMode.Held;
      if (!live || c.s.holder !== holder) {
        holder = live ? c.s.holder : -1;
        word = -1;
        // Whoever has the ball next is somebody else, and is told afresh.
        steady = new SteadyWord();
        continue;
      }
      const p = c.player(holder);
      if (p.act !== Act.Free) continue;
      c.s.control[p.team] = holder;
      const now = steady.read(c.s, p.team);
      c.s.control[p.team] = -1;
      since++;
      if (now === word) continue;
      if (word >= 0) {
        changes++;
        if (since < 12) short++;
      }
      word = now;
      since = 0;
    }
    expect(changes).toBeGreaterThan(5);
    // A word up for less than a tenth of a second is a flicker.
    expect(short).toBe(0);
  });
});

describe("the second button", () => {
  /** The person's own player with the ball out on the court, and a team-mate with a clear way to the ring. */
  function apart(): Court {
    const c = Court.live(FIVE_STILL);
    const at = attackSign(0);
    for (let i = 5; i < 10; i++) c.place(i, 6.5, -at * (4 + i * 0.3));
    c.placeFromHoop(0, 7);
    for (let i = 1; i < 4; i++) c.place(i, -5 + i, -at * 3);
    c.placeFromHoop(4, 3);
    c.s.control[0] = 0;
    c.give(0);
    return c;
  }

  it("is Pass with the ball, Switch without it, and nothing one on one or for the computer", () => {
    const c = apart();
    c.s.open[0] = 0;
    expect(secondAction(c.s, 0, 0, 0)).toBe(Second.Pass);
    expect(secondReady(c.s, 0)).toBe(true);
    expect(secondAction(c.s, 1, 0, 0)).toBe(Second.Switch);
    expect(secondReady(c.s, 1)).toBe(true);
    expect(secondAction(oneOnOne().s, 0, 0, 0)).toBe(Second.None);
    c.s.control[1] = -1;
    expect(secondAction(c.s, 1, 0, 0)).toBe(Second.None);
  });

  it("says what comes next between plays, and waits", () => {
    const c = apart();
    c.s.phase = MatchPhase.Dead;
    c.s.offence = 1;
    expect(secondAction(c.s, 0, 0, 0)).toBe(Second.Switch);
    expect(secondAction(c.s, 1, 0, 0)).toBe(Second.Pass);
    expect(secondReady(c.s, 0)).toBe(false);
  });

  it("is an alley-oop while a tap would throw one, and the main button is then what throws it down", () => {
    const c = apart();
    expect(secondAction(c.s, 0, 0, 0)).toBe(Second.Lob);
    // A stick pushed well away from there means somebody else.
    expect(secondAction(c.s, 0, 0, -7 * attackSign(0))).toBe(Second.Pass);
    c.pass(0);
    c.until(() => c.s.ballMode === BallMode.Pass, 60);
    expect(c.s.lob).toBe(true);
    expect(mainAction(c.s, 0)).toBe(Main.Dunk);
    // It can be seen coming before a tap counts.
    expect(mainReady(c.s, 0)).toBe(false);
    c.until(() => c.player(4).act === Act.Shoot, 120);
    expect(mainAction(c.s, 0)).toBe(Main.Dunk);
    expect(mainReady(c.s, 0)).toBe(true);
    c.until(() => c.s.ballMode === BallMode.Held, LOB_MEET + 4);
    expect(mainAction(c.s, 0)).toBe(Main.Dunk);
    expect(mainReady(c.s, 0)).toBe(true);
  });
});
