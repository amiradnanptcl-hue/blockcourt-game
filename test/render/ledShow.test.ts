// What the screens round the court show, and when. Drawing them is somewhere else.
import { describe, expect, it } from "vitest";
import { LedShow, Strip } from "../../src/render/ledShow";

const run = (show: LedShow, seconds: number, late = false): number[] => {
  const seen: number[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    show.update(1 / 60, late);
    if (seen[seen.length - 1] !== show.next) seen.push(show.next);
  }
  return seen;
};

describe("the screens round the court", () => {
  it("open on the brand and come back to it between everything else", () => {
    const show = new LedShow();
    expect(show.now).toBe(Strip.Brand);
    const seen = run(show, 60);
    expect(seen.length).toBeGreaterThan(4);
    for (let i = 1; i < seen.length; i++) expect(seen[i - 1] === Strip.Brand || seen[i] === Strip.Brand).toBe(true);
    expect(seen).toContain(Strip.Noise);
    expect(seen).toContain(Strip.Defence);
  });

  it("flash the scoring team's colours at once, brighter, then go back", () => {
    const show = new LedShow();
    run(show, 3);
    const calm = show.glow;
    show.scored(Strip.Ours, false);
    show.update(1 / 60, false);
    expect(show.next).toBe(Strip.Ours);
    expect(show.glow).toBeGreaterThan(calm * 1.3);
    run(show, 6);
    expect(show.now).toBe(Strip.Brand);
    expect(show.glow).toBeCloseTo(calm, 1);
  });

  it("say so when it was a three", () => {
    const show = new LedShow();
    show.scored(Strip.Theirs, true);
    expect(run(show, 5).slice(0, 2)).toEqual([Strip.Theirs, Strip.TheirThree]);
    show.scored(Strip.Ours, true);
    expect(run(show, 5).slice(0, 2)).toEqual([Strip.Ours, Strip.OurThree]);
  });

  it("turn red for the last seconds, whatever was on", () => {
    const show = new LedShow();
    run(show, 4);
    expect(run(show, 2, true).pop()).toBe(Strip.Late);
    run(show, 3, false);
    expect(show.next).not.toBe(Strip.Late);
  });

  it("go over to the winners once it is won: their colours and the brand by turns, and no more calls", () => {
    for (const colours of [Strip.Ours, Strip.Theirs]) {
      const show = new LedShow();
      run(show, 9);
      show.won(colours);
      const seen = run(show, 40);
      expect(seen[0]).toBe(colours);
      expect(seen.length).toBeGreaterThan(4);
      expect(new Set(seen)).toEqual(new Set([colours, Strip.Brand]));
      // And the next match starts from the beginning.
      show.reset();
      expect(show.now).toBe(Strip.Brand);
      expect(run(show, 30)).toContain(Strip.Noise);
    }
  });

  it("always finish one change before starting the next", () => {
    const show = new LedShow();
    show.scored(Strip.Ours, true);
    for (let t = 0; t < 40; t += 1 / 60) {
      const was = show.wipe;
      show.update(1 / 60, false);
      expect(show.wipe).toBeGreaterThanOrEqual(0);
      expect(show.wipe).toBeLessThanOrEqual(1);
      if (show.wipe < was) expect(show.now).toBe(show.next);
    }
  });
});
