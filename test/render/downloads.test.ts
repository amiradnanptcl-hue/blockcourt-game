// What the loading bar goes by has to be what is really fetched, or it stops short or never fills.
import { readdirSync, statSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { headFiles } from "../../src/render/athlete";
import { BEACH_FILES } from "../../src/render/beach";
import { counter, due, inTurn, type More } from "../../src/render/downloads";
import { STREET_FILES } from "../../src/render/street";

const MODELS = new URL("../../public/models/", import.meta.url);
const size = (file: string): number => statSync(new URL(file, MODELS)).size;
const sum = (files: string[]): number => files.reduce((all, file) => all + size(file), 0);

describe("the bytes the loading screen waits for", () => {
  it("are those of the players' files", () => {
    expect(due("athlete")).toBe(sum(["athlete3.glb", "athlete.webp", "athlete_kit.webp", "athlete_lie.webp", "athlete_marks.webp"]));
  });

  it("count the pictures of the heads that are fetched, and no others", () => {
    expect(due(...headFiles([0, 5]))).toBe(sum(["head_0.webp", "head_0_lie.webp", "head_5.webp", "head_5_lie.webp"]));
    expect(due(...headFiles([1]))).toBe(sum(["head_1.webp", "head_1_lie.webp"]));
  });

  it("are those of the arena's pictures", () => {
    expect(due("arena_")).toBe(sum(["arena_wood.webp", "arena_marks.webp", "arena_led.webp", "arena_crowd.webp"]));
  });

  it("are those of the street, which takes the words, the logo and the people who watch from the arena's", () => {
    const pictures = ["sky", "ground", "shade", "light", "sheet", "cut", "wall", "wire", "walkers"].map((name) => `street_${name}.webp`);
    expect(due(...STREET_FILES)).toBe(sum([...pictures, "street_set.glb", "arena_marks.webp", "arena_crowd.webp"]));
  });

  it("are those of the beach, which takes the words, the logo and the people from the arena's", () => {
    const pictures = ["sky", "sand", "shade", "light", "sheet", "planks", "palm", "far", "walkers"].map((name) => `beach_${name}.webp`);
    expect(due(...BEACH_FILES)).toBe(sum([...pictures, "beach_set.glb", "beach_palms.glb", "arena_marks.webp", "arena_crowd.webp"]));
  });

  it("add up", () => {
    expect(due("athlete", "head_", "arena_", "street_", "beach_", "cup_")).toBe(sum(readdirSync(MODELS)));
  });
});

describe("a file that had to be fetched again", () => {
  it("does not fill the bar twice, nor take it back", () => {
    const told: number[] = [];
    const come = counter((bytes) => told.push(bytes));
    for (const loaded of [100, 400, 700]) come(loaded);
    // The line went, and it begins again from nothing.
    for (const loaded of [50, 300, 700, 900, 1000]) come(loaded);
    expect(told.every((bytes) => bytes > 0)).toBe(true);
    expect(told.reduce((a, b) => a + b, 0)).toBe(1000);
  });
});

// All that a line can carry goes to what the opening waits for longest. Asked for all at once, everything comes last.
describe("the files that come in turn", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** Three groups of files. Each is told by the test what has come of it. */
  function three(sizes = [2_000_000, 1_000_000, 400_000]) {
    const asked: number[] = [];
    const told: number[] = [];
    const come: More[] = [];
    const end: { done: (what: string) => void; fail: (why: Error) => void }[] = [];
    const group = (i: number) => ({
      bytes: sizes[i]!,
      ask: (more: More) => {
        asked.push(i);
        come[i] = more;
        return new Promise<string>((done, fail) => (end[i] = { done, fail }));
      },
    });
    const coming = inTurn((bytes) => told.push(bytes), group(0), group(1), group(2));
    return { asked, told, come, end, coming };
  }
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("are asked for from the first moment, before the page goes on to anything else", () => {
    expect(three().asked).toEqual([0]);
  });

  it("follow one another closely: the next are asked for while the last of those before are still on their way", async () => {
    const { asked, come } = three();
    come[0]!(1_500_000);
    await settle();
    expect(asked).toEqual([0]);
    come[0]!(300_000);
    await settle();
    expect(asked).toEqual([0, 1]);
    // What is still to come of the first tells nobody to go twice.
    come[0]!(200_000);
    await settle();
    expect(asked).toEqual([0, 1]);
    come[1]!(900_000);
    await settle();
    expect(asked).toEqual([0, 1, 2]);
  });

  it("are all told to the loading screen, and handed over as they were asked for", async () => {
    const { told, come, end, coming } = three();
    come[0]!(2_000_000);
    end[0]!.done("men");
    await settle();
    come[1]!(1_000_000);
    end[1]!.done("place");
    await settle();
    end[2]!.done("music");
    expect(await Promise.all(coming)).toEqual(["men", "place", "music"]);
    expect(told).toEqual([2_000_000, 1_000_000]);
  });

  it("do not wait for those that failed", async () => {
    const { asked, end, coming } = three();
    const failed = expect(coming[0]).rejects.toThrow("no line");
    end[0]!.fail(new Error("no line"));
    await failed;
    await settle();
    expect(asked).toEqual([0, 1]);
  });

  it("do not wait for ever for those that have stopped coming", async () => {
    const { asked, come } = three();
    await vi.advanceTimersByTimeAsync(2000);
    come[0]!(100_000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(asked).toEqual([0]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(asked).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(asked).toEqual([0, 1, 2]);
  });
});
