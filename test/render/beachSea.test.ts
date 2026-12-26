import { describe, expect, test } from "vitest";
import { seaPatterns } from "../../src/render/beachSea";

const SIZE = 64;
const made = seaPatterns(SIZE).image.data as Uint8Array;
const at = (x: number, y: number, c: number): number => made[(((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)) * 4 + c]!;

/** The mean change from a dot to the next one across and down, over the lines given. */
function change(c: number, lines: readonly number[]): number {
  let sum = 0;
  for (const i of lines) for (let j = 0; j < SIZE; j++) sum += Math.abs(at(i, j, c) - at(i - 1, j, c)) + Math.abs(at(j, i, c) - at(j, i - 1, c));
  return sum / (lines.length * SIZE * 2);
}

describe("the sea's patterns", () => {
  const inside = Array.from({ length: SIZE - 1 }, (_, i) => i + 1);

  test.each([["ripples across", 0], ["ripples along", 1], ["lace", 2], ["clouds", 3]] as const)("%s repeat without a seam", (_, c) => {
    // The step over the edge is no bigger than the steps inside.
    expect(change(c, [0])).toBeLessThan(change(c, inside) * 1.35);
  });

  test("ripples lean as much one way as the other, so the sea stays level", () => {
    for (const c of [0, 1]) {
      let sum = 0;
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) sum += at(x, y, c);
      expect(Math.abs(sum / SIZE ** 2 - 127.5)).toBeLessThan(1.5);
    }
  });

  test("the same every time", () => {
    expect(seaPatterns(SIZE).image.data).toEqual(made);
  });
});
