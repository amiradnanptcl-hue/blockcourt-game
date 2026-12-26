// The guide to the season, that is watched: what it says and for how long.
import { describe, expect, it } from "vitest";
import { VERIFYING } from "../../src/season/rewards";
import { SCENES, scenesFor } from "../../src/season/story";
import { EVERY_LETTER } from "../../src/ui/labels";
import { asTheRuleSays } from "../ui/rule";

describe("the guide", () => {
  it("is over in less than a minute", () => {
    const seconds = SCENES.reduce((sum, scene) => sum + scene.lasts, 0);
    expect(seconds).toBeLessThan(60);
    for (const { lasts } of SCENES) {
      expect(lasts).toBeGreaterThanOrEqual(5);
      expect(lasts).toBeLessThanOrEqual(9);
    }
  });

  it("begins with how the game is played, and ends with what it brings", () => {
    expect(SCENES[0]!.id).toBe("play");
    expect(SCENES.at(-1)!.id).toBe("app");
  });

  it("says one thing at a time, in few words that are there long enough to be read", () => {
    for (const { title, line, lasts, id } of SCENES) {
      expect(title).toBe(asTheRuleSays(title));
      expect(title.length, id).toBeLessThanOrEqual(20);
      expect(line.length, id).toBeLessThanOrEqual(96);
      // Somebody reads four words a second and wants to look at the picture as well.
      expect(lasts, id).toBeGreaterThan(line.split(" ").length / 4 + 1);
      for (const letter of `${title}${line}`) expect(EVERY_LETTER.includes(letter), `${letter} in ${id}`).toBe(true);
    }
  });

  it("stands still at a moment of its own for somebody who wants no motion", () => {
    for (const { still, lasts, id } of SCENES) expect(still ?? lasts, id).toBeLessThanOrEqual(lasts);
  });

  it("names the amounts that were decided, and says that none is paid yet", () => {
    const goals = SCENES.find((s) => s.id === "goals")!;
    const days = SCENES.find((s) => s.id === "days")!;
    expect(goals.worth).toBe(VERIFYING.goals);
    expect(days.worth).toBe(VERIFYING.days);
    expect(SCENES.at(-1)!.line).toContain("Nothing is paid yet");
  });

  it("leaves out every amount and the last scene while rewards are not to be spoken of", () => {
    const quiet = scenesFor("hidden");
    expect(quiet.map((s) => s.id)).not.toContain("app");
    expect(quiet.every((s) => s.worth === 0)).toBe(true);
    for (const { line, title } of quiet) expect(`${title} ${line}`).not.toMatch(/ATOS|Atoshi|force/i);
    expect(scenesFor("planned")).toEqual(SCENES);
  });

  it("says in the test that it all goes to a test balance, and not that nothing is paid", () => {
    const scenes = scenesFor("test");
    expect(scenes.map((s) => s.id)).toEqual(SCENES.map((s) => s.id));
    expect(scenes.slice(0, -1)).toEqual(SCENES.slice(0, -1));
    const { line, lasts } = scenes.at(-1)!;
    expect(line).toContain("test balance");
    expect(line).not.toMatch(/paid/i);
    expect(line.length).toBeLessThanOrEqual(96);
    expect(lasts).toBeGreaterThan(line.split(" ").length / 4 + 1);
  });
});
