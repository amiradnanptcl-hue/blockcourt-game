import { describe, expect, it } from "vitest";
import { Pad } from "../../src/input/pad";
import { commandHeld, commandLag, commandMove, commandMx, commandMz, commandSwipe, MAX_LAG, Move, NEUTRAL } from "../../src/sim/match/command";

describe("the pad", () => {
  it("starts with nothing pressed", () => {
    expect(new Pad().command(0)).toBe(NEUTRAL);
  });

  it("carries the stick, in whole steps, no further than flat out", () => {
    const pad = new Pad();
    pad.setStick(0.42, -1);
    let c = pad.command(5);
    expect(commandMx(c)).toBe(3);
    expect(commandMz(c)).toBe(-7);
    pad.setStick(3, -0.04);
    c = pad.command(6);
    expect(commandMx(c)).toBe(7);
    expect(commandMz(c)).toBe(0);
  });

  it("holds a press back until the step it belongs to", () => {
    const pad = new Pad();
    pad.press(10.2);
    expect(commandHeld(pad.command(9))).toBe(false);
    const c = pad.command(10);
    expect(commandHeld(c)).toBe(true);
    expect(commandLag(c)).toBe(0);
  });

  it("says how late a press is when its step has already gone", () => {
    const pad = new Pad();
    pad.press(6.6);
    const c = pad.command(10);
    expect(commandHeld(c)).toBe(true);
    expect(commandLag(c)).toBe(3);
  });

  it("never claims more lag than the game allows", () => {
    const pad = new Pad();
    pad.press(2);
    expect(commandLag(pad.command(40))).toBe(MAX_LAG);
  });

  it("keeps the lag still until the button changes again, so the record stays short", () => {
    const pad = new Pad();
    pad.press(6.6);
    const first = pad.command(10);
    expect(pad.command(11)).toBe(first);
    expect(pad.command(30)).toBe(first);
  });

  it("gives a press and a release their own steps, and keeps the length of the hold", () => {
    const pad = new Pad();
    pad.press(9);
    pad.release(9.4, 0);
    const down = pad.command(12);
    expect(commandHeld(down)).toBe(true);
    expect(commandLag(down)).toBe(3);
    const up = pad.command(13);
    expect(commandHeld(up)).toBe(false);
    // The press claimed step 9 and so does the release: a hold of no steps at all.
    expect(commandLag(up)).toBe(4);
  });

  it("judges a release as early as it is told to", () => {
    const pad = new Pad();
    pad.press(0);
    expect(commandHeld(pad.command(0))).toBe(true);
    pad.release(50.2, 3);
    expect(commandHeld(pad.command(46))).toBe(true);
    const c = pad.command(47);
    expect(commandHeld(c)).toBe(false);
    expect(commandLag(c)).toBe(0);
  });

  it("says which way a flick went: to the side, down the screen or up it", () => {
    const pad = new Pad();
    pad.swipe(1);
    expect(commandMove(pad.command(1))).toBe(Move.Cross);
    pad.swipe(1, Move.Back);
    const back = pad.command(2);
    expect([commandSwipe(back), commandMove(back)]).toEqual([1, Move.Back]);
    pad.swipe(-1, Move.Spin);
    const spin = pad.command(3);
    expect([commandSwipe(spin), commandMove(spin)]).toEqual([-1, Move.Spin]);
    expect(pad.command(4)).toBe(NEUTRAL);
  });

  it("never sends a flick with a change of the button: the one number holds one of the two", () => {
    const pad = new Pad();
    pad.press(3.4);
    pad.swipe(1, Move.Back);
    const down = pad.command(5);
    expect([commandHeld(down), commandSwipe(down), commandLag(down)]).toEqual([true, 0, 2]);
    const flick = pad.command(6);
    expect([commandHeld(flick), commandSwipe(flick), commandMove(flick)]).toEqual([true, 1, Move.Back]);
    // What is left behind is the button, still down, and nothing else.
    const after = pad.command(7);
    expect([commandHeld(after), commandSwipe(after), commandLag(after)]).toEqual([true, 0, 0]);
  });

  it("sends a swipe for one step only", () => {
    const pad = new Pad();
    pad.swipe(-1);
    expect(commandSwipe(pad.command(4))).toBe(-1);
    expect(commandSwipe(pad.command(5))).toBe(0);
    pad.swipe(1);
    expect(commandSwipe(pad.command(6))).toBe(1);
  });

  it("knows whether the button is down, counting presses still waiting", () => {
    const pad = new Pad();
    expect(pad.down).toBe(false);
    pad.press(8);
    expect(pad.down).toBe(true);
    pad.release(9, 0);
    expect(pad.down).toBe(false);
  });

  it("ignores a second press while down, and a release while up", () => {
    const pad = new Pad();
    pad.release(1, 0);
    pad.press(2);
    pad.press(3);
    expect(commandHeld(pad.command(2))).toBe(true);
    expect(commandHeld(pad.command(3))).toBe(true);
    pad.release(4, 0);
    pad.release(5, 0);
    expect(commandHeld(pad.command(4))).toBe(false);
    expect(commandHeld(pad.command(5))).toBe(false);
  });

  it("lets everything go on a reset", () => {
    const pad = new Pad();
    pad.setStick(1, 1);
    pad.press(0);
    pad.swipe(1);
    pad.command(0);
    pad.reset();
    expect(pad.down).toBe(false);
    expect(pad.command(1)).toBe(NEUTRAL);
  });
});
