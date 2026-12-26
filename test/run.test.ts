import { describe, expect, it } from "vitest";
import { level1 } from "../src/levels/level1";
import { EventType } from "../src/sim/events";
import { Game } from "../src/sim/game";
import { Action } from "../src/sim/input";
import { Grade, IDEAL_TICK, TAKEOFF_TICK } from "../src/sim/shot";
import { Mode, Phase } from "../src/sim/state";

const rules = level1.rules;
const newGame = () => new Game(1, rules);

function steps(g: Game, n: number): void {
  for (let i = 0; i < n; i++) g.step();
}

function until(g: Game, what: (g: Game) => boolean, limit = 1200): void {
  for (let i = 0; i < limit; i++) {
    if (what(g)) return;
    g.step();
  }
  throw new Error("never happened");
}

const ready = (g: Game) => g.state.player.mode === Mode.Ready;

/** Waits for the ball, then shoots with a release `error` ticks from ideal. */
function shoot(g: Game, error = 0): void {
  until(g, ready);
  g.press();
  steps(g, IDEAL_TICK + error);
  g.release();
  g.step();
}

const settled = (g: Game) => g.state.player.mode !== Mode.Shoot && g.state.player.mode !== Mode.Follow;

describe("starting", () => {
  it("does not start the clock until the first shot", () => {
    const g = newGame();
    steps(g, 500);
    expect(g.state.phase).toBe(Phase.Warmup);
    expect(g.state.timeLeft).toBe(rules.seconds * 120);
    g.press();
    steps(g, 10);
    expect(g.state.phase).toBe(Phase.Live);
    expect(g.state.timeLeft).toBe(rules.seconds * 120 - 10);
  });
});

describe("a shot", () => {
  it("released at the top of the jump is perfect and goes in", () => {
    const g = newGame();
    shoot(g, 0);
    expect(g.state.last.grade).toBe(Grade.Perfect);
    until(g, settled);
    expect(g.state).toMatchObject({ score: 2, shots: 1, makes: 1, perfects: 1, streak: 1 });
    expect(g.state.last.made).toBe(true);
  });

  it("released far too early misses, says so, and ends the streak", () => {
    const g = newGame();
    shoot(g, 0);
    shoot(g, -28);
    expect(g.state.last.grade).toBe(Grade.Early);
    expect(g.state.last.error).toBe(-28);
    until(g, settled);
    expect(g.state).toMatchObject({ score: 2, shots: 2, makes: 1, streak: 0, bestStreak: 1 });
    expect(g.state.last.made).toBe(false);
  });

  it("held too long lets go by itself, late", () => {
    const g = newGame();
    until(g, ready);
    g.press();
    steps(g, 130);
    expect(g.state.shots).toBe(1);
    expect(g.state.last.grade).toBe(Grade.Late);
  });

  it("let go before the feet leave the ground is a fake, not a wasted shot", () => {
    const g = newGame();
    until(g, ready);
    g.press();
    steps(g, TAKEOFF_TICK - 5);
    g.release();
    g.step();
    expect(g.state.shots).toBe(0);
    expect(g.state.player.mode).toBe(Mode.Ready);
    const { items, count } = g.events;
    expect(items.slice(0, count).some((e) => e.type === EventType.Fake)).toBe(true);
  });

  it("is judged by when the finger lifted, not by when the game heard about it", () => {
    const g = newGame();
    until(g, ready);
    g.press();
    steps(g, IDEAL_TICK + 6);
    g.release(6); // heard 6 ticks late
    g.step();
    expect(g.state.last.error).toBe(0);
    expect(g.state.last.grade).toBe(Grade.Perfect);
  });

  it("remembers a press made while the last ball is still in the air", () => {
    const g = newGame();
    shoot(g, 0);
    steps(g, 20);
    g.press();
    until(g, (x) => x.state.player.mode === Mode.Shoot);
    expect(g.state.player.t).toBeLessThan(3);
  });

  it("does nothing if that early press was let go again", () => {
    const g = newGame();
    shoot(g, 0);
    steps(g, 20);
    g.press();
    steps(g, 10);
    g.release();
    until(g, ready);
    steps(g, 30);
    expect(g.state.player.mode).toBe(Mode.Ready);
  });
});

describe("when an action lands", () => {
  it("between frames, it waits for its own tick", () => {
    const g = newGame();
    g.act(Action.ShootDown, 7);
    steps(g, 7);
    expect(g.state.player.mode).toBe(Mode.Ready);
    g.step();
    expect(g.state.player.mode).toBe(Mode.Shoot);
    expect(g.state.player.t).toBe(1);
  });

  it("in the past, it carries its lag, up to a limit", () => {
    const g = newGame();
    steps(g, 100);
    g.act(Action.ShootDown, 96);
    expect([g.log.ticks[0], g.log.lags[0]]).toEqual([100, 4]);
    g.act(Action.ShootUp, 20);
    expect([g.log.ticks[1], g.log.lags[1]]).toEqual([100, 15]);
  });

  it("never before an action already logged", () => {
    const g = newGame();
    g.act(Action.ShootDown, 9);
    g.act(Action.ShootUp, 5);
    expect([g.log.ticks[1], g.log.lags[1]]).toEqual([9, 4]);
  });
});

describe("a 60-second run", () => {
  function playPerfect(): { g: Game; spots: Set<number>; threes: number } {
    const g = newGame();
    const spots = new Set<number>();
    let threes = 0;
    while (g.state.phase !== Phase.Over) {
      if (ready(g) && (g.state.phase === Phase.Warmup || g.state.timeLeft > 0)) {
        const before = g.state.score;
        spots.add(g.state.player.spot);
        shoot(g, 0);
        until(g, settled);
        if (g.state.score - before === 3) threes++;
      } else g.step();
    }
    return { g, spots, threes };
  }

  it("visits all five spots, and pays three points beyond the arc", () => {
    const { g, spots, threes } = playPerfect();
    expect(rules.spots).toHaveLength(5);
    expect([...spots]).toEqual([0, 1, 2, 3, 4]);
    expect(threes).toBeGreaterThan(4);
    expect(g.state.makes).toBe(g.state.shots);
    expect(g.state.bestStreak).toBe(g.state.shots);
  });

  it("counts a ball already in the air at the buzzer", () => {
    const g = newGame();
    shoot(g, 0);
    until(g, settled);
    until(g, (x) => x.state.timeLeft === 60, 9000);
    expect(ready(g)).toBe(true);
    const before = g.state.score;
    g.press();
    steps(g, IDEAL_TICK);
    expect(g.state.timeLeft).toBe(0);
    g.release();
    until(g, (x) => x.state.phase === Phase.Over);
    expect(g.state.score).toBeGreaterThan(before);
  });

  it("allows no new shot after the buzzer, and then never changes", () => {
    const g = newGame();
    shoot(g, 0);
    until(g, (x) => x.state.phase === Phase.Over, 9000);
    const { score, shots } = g.state;
    g.press();
    steps(g, IDEAL_TICK);
    g.release();
    steps(g, 200);
    expect(g.state).toMatchObject({ score, shots, phase: Phase.Over });
  });
});
