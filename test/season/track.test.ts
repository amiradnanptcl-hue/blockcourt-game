// The season's track: what opens on it, and after how many points.
import { describe, expect, it } from "vitest";
import { KINDS, nextStop, opened, TRACKS, trackOf } from "../../src/season/track";
import { asTheRuleSays } from "../ui/rule";

describe("the track of a season", () => {
  it("opens the first look within two or three matches, and always asks for more than the last time", () => {
    for (const track of TRACKS) {
      expect(track[0]!.at).toBeLessThanOrEqual(20);
      let step = 0;
      for (let i = 1; i < track.length; i++) {
        const more = track[i]!.at - track[i - 1]!.at;
        expect(more).toBeGreaterThan(step);
        step = more;
      }
    }
  });

  it("has every kind of look on it, and never the same kind twice running", () => {
    for (const track of TRACKS) {
      expect(new Set(track.map((s) => s.kind))).toEqual(new Set(KINDS));
      for (let i = 1; i < track.length; i++) expect(track[i]!.kind).not.toBe(track[i - 1]!.kind);
    }
  });

  it("calls every look by a name of its own, by the rule of the buttons", () => {
    const all = TRACKS.flat();
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.name)).size).toBe(all.length);
    for (const { name } of all) {
      expect(name).toBe(asTheRuleSays(name));
      expect(name.length).toBeLessThanOrEqual(10);
    }
  });

  it("can be walked to its end by somebody who plays five days a week, and not in the first fortnight", () => {
    const end = trackOf(1).at(-1)!.at;
    // Three matches a day, six in ten of them won on Easy or Medium, the day's goals mostly done, and the week's five days.
    const week = 5 * (3 * (0.6 * 15 + 0.4 * 5) + 25) + 50;
    expect(end / week).toBeGreaterThan(4);
    expect(end / week).toBeLessThan(8);
  });

  it("says what has opened between two sums, and what is next", () => {
    const [first, second] = trackOf(1);
    expect(opened(1, 0, first!.at - 1)).toEqual([]);
    expect(opened(1, 0, first!.at)).toEqual([first]);
    expect(opened(1, first!.at, first!.at)).toEqual([]);
    expect(opened(1, 0, second!.at)).toEqual([first, second]);
    expect(nextStop(1, 0)).toBe(first);
    expect(nextStop(1, first!.at)).toBe(second);
    expect(nextStop(1, trackOf(1).at(-1)!.at)).toBeNull();
  });

  it("goes on with the last one there is until another is made", () => {
    expect(trackOf(TRACKS.length + 3)).toBe(TRACKS.at(-1));
    expect(trackOf(0)).toBe(TRACKS[0]);
  });
});
