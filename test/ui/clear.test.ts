// What a page leaves of the picture, which is where the director puts what there is to see.
import { describe, expect, it } from "vitest";
import { clearOf } from "../../src/ui/clear";

const out = { left: 9, top: 9, right: 9, bottom: 9 };

describe("what a page leaves clear", () => {
  it("is the strip between the name at the top and the panel at the foot of a phone", () => {
    clearOf(390, 844, 300, { left: 0, top: 508 }, out);
    expect(out).toEqual({ left: 0, top: 300 / 844, right: 1, bottom: 508 / 844 });
  });

  it("may be as low as a window under the name, where men fill it", () => {
    clearOf(390, 664, 189, { left: 0, top: 263 }, out, false, 0.1);
    expect(out).toEqual({ left: 0, top: 189 / 664, right: 1, bottom: 263 / 664 });
    clearOf(390, 664, 189, { left: 0, top: 200 }, out, false, 0.1);
    expect(out.bottom - out.top).toBeCloseTo(0.1, 6);
  });

  it("is beside the panel on a wide screen, where there is next to nothing above it", () => {
    clearOf(1280, 720, 340, { left: 410, top: 380 }, out);
    expect(out).toEqual({ left: 0, top: 0, right: 410 / 1280, bottom: 1 });
  });

  it("is either side of a page that has somebody to show on both, as soon as there is room for them there", () => {
    for (const [wide, tall, left] of [[1280, 720, 425], [1024, 768, 297], [1920, 1080, 745]] as const) {
      clearOf(wide, tall, 65, { left, top: 0.5 * tall }, out, true);
      expect(out).toEqual({ left: 0, top: 0, right: left / wide, bottom: 1 });
    }
    // On a tablet that is held upright they stand above it, as they do on a phone.
    clearOf(820, 1180, 100, { left: 195, top: 640 }, out, true);
    expect(out).toEqual({ left: 0, top: 100 / 1180, right: 1, bottom: 640 / 1180 });
  });

  it("is all of it below the scoreboard when there is no page", () => {
    clearOf(390, 844, 98, null, out);
    expect(out).toEqual({ left: 0, top: 98 / 844, right: 1, bottom: 1 });
  });

  it("is never nothing, however tall the page", () => {
    clearOf(320, 480, 98, { left: 0, top: 90 }, out);
    expect(out.bottom - out.top).toBeGreaterThan(0.15);
    expect(out.top).toBeGreaterThanOrEqual(0);
    clearOf(0, 0, 0, null, out);
    expect(out).toEqual({ left: 0, top: 0, right: 1, bottom: 1 });
  });
});
