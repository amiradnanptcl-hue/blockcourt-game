import { describe, expect, it } from "vitest";
import { createQuality, PIXEL_RATIO_CAP, PIXEL_RATIO_MIN, updateQuality } from "../src/render/quality";

function run(q: ReturnType<typeof createQuality>, frameMs: number, seconds: number): number {
  let changes = 0;
  const frames = Math.round((seconds * 1000) / frameMs);
  for (let i = 0; i < frames; i++) if (updateQuality(q, frameMs)) changes++;
  return changes;
}

describe("pixel ratio control", () => {
  it("caps the starting ratio at 1.75", () => {
    expect(createQuality(3).pixelRatio).toBe(PIXEL_RATIO_CAP);
    expect(createQuality(1.5).pixelRatio).toBe(1.5);
    expect(createQuality(0.5).pixelRatio).toBe(PIXEL_RATIO_MIN);
    expect(createQuality(Number.NaN).pixelRatio).toBe(1);
  });

  it("holds steady at 60 frames a second", () => {
    const q = createQuality(3);
    expect(run(q, 1000 / 60, 30)).toBe(0);
    expect(q.pixelRatio).toBe(PIXEL_RATIO_CAP);
  });

  it("steps down when frames stay slow, and stops at the floor", () => {
    const q = createQuality(3);
    run(q, 1000 / 35, 60);
    expect(q.pixelRatio).toBe(PIXEL_RATIO_MIN);
  });

  it("ignores the warm-up and one-off hitches", () => {
    const q = createQuality(3);
    run(q, 40, 2); // slow warm-up
    run(q, 1000 / 60, 3);
    updateQuality(q, 400); // one hitch
    run(q, 1000 / 60, 10);
    expect(q.pixelRatio).toBe(PIXEL_RATIO_CAP);
  });
});
