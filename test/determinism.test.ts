import { describe, expect, it } from "vitest";
import { level1 } from "../src/levels/level1";
import { Game, replay } from "../src/sim/game";
import { hashState } from "../src/sim/hash";
import { Action, decodeInputs, encodeInputs, InputLog } from "../src/sim/input";
import { createRng, nextRange } from "../src/sim/rng";
import { Mode, Phase } from "../src/sim/state";

const rules = level1.rules;

/** Plays a whole run with uneven timing: makes, misses, fakes, early presses and late news. */
function playRun(seed: number, hand: number): Game {
  const g = new Game(seed, rules);
  const r = createRng(hand);
  let releaseAt = -1;
  let pressAt = 30;
  for (let i = 0; i < 120 * 80 && g.state.phase !== Phase.Over; i++) {
    const tick = g.state.tick;
    if (tick === pressAt) {
      g.press(Math.floor(nextRange(r, 0, 3)));
      releaseAt = tick + Math.floor(nextRange(r, 25, 100));
    } else if (tick === releaseAt) {
      g.release(Math.floor(nextRange(r, 0, 6)));
      pressAt = tick + Math.floor(nextRange(r, 20, 260));
    }
    g.step();
  }
  return g;
}

describe("determinism", () => {
  it("a live run and its replay match to the last bit, score included", () => {
    let scored = 0;
    for (let hand = 1; hand <= 12; hand++) {
      const live = playRun(31337 + hand, hand);
      const again = replay(live.state.seed, rules, decodeInputs(encodeInputs(live.log)), live.state.tick);
      expect(again.hash).toBe(hashState(live.state));
      expect(again.score).toBe(live.state.score);
      scored += live.state.score;
    }
    expect(scored).toBeGreaterThan(20); // the comparison means nothing if nobody scores
  });

  it("does not depend on whether anyone is listening to the events", () => {
    const live = playRun(5, 5);
    const g = new Game(5, rules, live.log);
    while (g.state.tick < live.state.tick) {
      g.step();
      g.events.count = 0;
    }
    expect(hashState(g.state)).toBe(hashState(live.state));
  });

  it("a different seed gives a different state", () => {
    const { log, state } = playRun(1, 3);
    expect(replay(2, rules, log, state.tick).hash).not.toBe(replay(1, rules, log, state.tick).hash);
  });

  it("one tick of difference in one release changes the run", () => {
    const shot = (up: number) => {
      const log = new InputLog();
      log.push(10, Action.ShootDown);
      log.push(10 + up, Action.ShootUp);
      return replay(1, rules, log, 400).hash;
    };
    expect(shot(82)).not.toBe(shot(83));
    expect(shot(82)).toBe(shot(82));
  });

  it("matches a recorded run, so any change to the simulation is noticed", () => {
    // If you change the simulation on purpose, update these values in the same commit.
    const g = playRun(9001, 9001);
    expect(g.state.player.mode).not.toBe(Mode.Shoot);
    expect({ score: g.state.score, hash: hashState(g.state) }).toMatchInlineSnapshot(`
      {
        "hash": "5fcfc1c7",
        "score": 22,
      }
    `);
  });
});

describe("input log encoding", () => {
  it("round-trips, including long gaps between inputs", () => {
    const log = new InputLog();
    log.push(0, Action.ShootDown);
    log.push(0, Action.ShootUp);
    log.push(127, Action.ShootDown, 3);
    log.push(128, Action.ShootUp, 15);
    log.push(120 * 60 * 30, Action.ShootDown);
    const back = decodeInputs(encodeInputs(log));
    expect(back.ticks).toEqual(log.ticks);
    expect(back.codes).toEqual(log.codes);
    expect(back.lags).toEqual(log.lags);
  });

  it("refuses inputs that go back in time", () => {
    const log = new InputLog();
    log.push(10, Action.ShootDown);
    expect(() => log.push(9, Action.ShootUp)).toThrow();
  });

  it("refuses a lag too big to be an honest delay", () => {
    expect(() => new InputLog().push(10, Action.ShootUp, 16)).toThrow();
    expect(() => new InputLog().push(10, Action.ShootUp, -1)).toThrow();
  });

  it("refuses a truncated log", () => {
    const bytes = encodeInputs(playRun(1, 1).log);
    expect(() => decodeInputs(bytes.subarray(0, bytes.length - 1))).toThrow();
  });
});
