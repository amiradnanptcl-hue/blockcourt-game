// What the pages say of how somebody is getting on. Sentences, said once, that anybody understands.
import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { finished, type Progress, START } from "../../src/progress/ladder";
import { climbLine, closedLine, homeLine, lessonLine } from "../../src/progress/words";
import { NEW_MOVES } from "../../src/progress/moves";
import { Open } from "../../src/sim/match/rules";

const plays = (level: number, results: string): string => {
  let p: Progress = START;
  let line = "";
  for (const r of results) {
    const after = finished(p, fiveASide, level, r === "W");
    line = climbLine(after, fiveASide, level, r === "W");
    p = after.progress;
  }
  return line;
};

describe("after a match", () => {
  it("says what it has changed about the computer", () => {
    expect(plays(0, "W")).toBe("One step up. The computer gets a little better");
    expect(plays(0, "WWWWW")).toBe("Easy is done. On to Medium");
    expect(plays(2, "WWWWW")).toBe("Hard is done. Nobody plays better");
    expect(plays(0, "WWWWWW")).toBe("You have beaten Easy. Try Medium");
    expect(plays(2, "WWWWWW")).toBe("Still nobody better than you");
  });

  it("after losses says how to get on, or that the computer will hold back", () => {
    expect(plays(0, "L")).toBe("A win takes you one step up");
    expect(plays(1, "LL")).toBe("The computer holds back a little next time");
    expect(plays(1, "LLL")).toBe("The computer holds back a little more next time");
    expect(plays(1, "LLW")).toBe("Next time the computer plays at your step again");
    // On the first step of all there is nothing to hold back: there is the Demo.
    expect(plays(0, "LL")).toBe("The Demo shows you how, one step at a time");
  });
});

describe("before a match", () => {
  const after = (played: number): Progress => ({ ...START, played });

  it("the home screen says which move comes next and when", () => {
    expect(homeLine(after(0), 0)).toBe("Step-Back opens next");
    expect(homeLine(after(3), 2)).toBe("Spin Move in 2 matches");
    expect(homeLine(after(4), 2)).toBe("Spin Move opens next");
  });

  it("the home screen says how far the level has been climbed, once every move is open", () => {
    expect(homeLine(after(12), 0)).toBe("0 of 5 steps won");
    expect(homeLine(after(40), 3)).toBe("3 of 5 steps won");
  });

  // Half the width of a phone is all that the button has, and a ball stands in it.
  it("never takes more than twenty-two letters for it", () => {
    for (let played = 0; played < 14; played++) {
      const line = homeLine(after(played), 5);
      expect(line, String(played)).not.toBe("");
      expect(line.length, line).toBeLessThanOrEqual(22);
    }
  });

  it("a flick for a move that is closed is answered with when it opens", () => {
    expect(closedLine(after(0), Open.StepBack)).toBe("Step-Back opens after this match");
    expect(closedLine(after(0), Open.Spin)).toBe("Spin Move opens in 5 matches");
    expect(closedLine(after(5), Open.Spin)).toBe("");
    for (const { bit } of NEW_MOVES) expect(closedLine(START, bit)).not.toBe("");
  });

  it("says so in the Demo as well, where somebody can do it before it is theirs in a match", () => {
    expect(lessonLine(after(0), "stepback")).toBe("Opens after your next match");
    expect(lessonLine(after(0), "spin")).toBe("Opens in 5 matches");
    expect(lessonLine(after(4), "spin")).toBe("Opens after your next match");
    expect(lessonLine(after(5), "spin")).toBe("");
    expect(lessonLine(after(0), "shoot")).toBe("");
  });
});
