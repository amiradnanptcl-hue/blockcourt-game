import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COURT_NAMES } from "../../src/levels/courts";
import { oneOnOne } from "../../src/levels/oneOnOne";
import { Grade } from "../../src/sim/shot";
import { Part } from "../../src/tour/steps";
import { CALLS, CLOCK, COUNTS, COURT_LABELS, EVERY_LETTER, LABELS, PARTS, RELEASES, streak, TABLE } from "../../src/ui/labels";
import { asTheRuleSays } from "./rule";

describe("what is called out in big letters", () => {
  it("follows the same rule as the buttons", () => {
    for (const word of [...Object.values(CALLS), ...Object.values(CLOCK)]) expect(word).toBe(asTheRuleSays(word));
    expect(CALLS.freeThrow).toBe("Free Throw");
    expect(CALLS.offRim).toBe("Off the Rim");
  });

  it("counts baskets in a row by it too", () => {
    expect(streak(3)).toBe("3 in a Row");
    expect(streak(12)).toBe(asTheRuleSays(streak(12)));
    // No words of its own where the count is drawn.
    expect(readFileSync(new URL("../../src/ui/hud.ts", import.meta.url), "utf8")).not.toMatch(/in a row/i);
  });
});

describe("the letters that are made ready before a match", () => {
  it("are all that anything in it is said with", () => {
    const said = [...Object.values(CALLS), ...Object.values(CLOCK), ...Object.values(RELEASES), ...Object.values(LABELS)];
    // The lines under a call and the hints are written where they are used.
    for (const file of ["calls.ts", "matchHud.ts"]) {
      const text = readFileSync(new URL(`../../src/ui/${file}`, import.meta.url), "utf8").replace(/\/\/.*|\/\*[^]*?\*\//g, "");
      for (const [, line] of text.matchAll(/["`]([A-Z][^"`<>\\]*? [^"`<>\\]*)["`]/g)) said.push((line ?? "").replace(/\$\{[^}]*\}/g, "0"));
    }
    expect(said).toContain("Basket counts. You shoot one");
    for (const words of said) for (const letter of words) expect(EVERY_LETTER.includes(letter), `${letter} in ${words}`).toBe(true);
  });
});

describe("what is said of a release", () => {
  it("has a word for every way of letting go, by the same rule", () => {
    for (const grade of Object.values(Grade)) {
      if (grade !== Grade.None) expect(RELEASES[grade]).toBe(asTheRuleSays(RELEASES[grade]));
    }
    expect(RELEASES[Grade.Far]).toBe("Too Far");
    // The button said the same before it was pressed.
    expect(RELEASES[Grade.Far]).toBe(LABELS.far);
  });
});

describe("the keys at the foot of the home screen", () => {
  it("have one short word each, as five of them share the width of a phone", () => {
    const keys = [LABELS.tour, LABELS.practice, LABELS.sound, LABELS.music, LABELS.credits];
    for (const key of keys) expect(key).toMatch(/^[A-Z][a-z]{3,7}$/);
    // The Demo is the first of them: that is where anybody new begins.
    const page = readFileSync(new URL("../../src/ui/matchHud.ts", import.meta.url), "utf8");
    const row = page.slice(page.indexOf('<div class="dock">'), page.indexOf("</div>", page.indexOf('<div class="dock">')));
    expect([...row.matchAll(/LABELS\.(\w+)\}<\/span>|\$\{(SWITCHES)\}/g)].map((m) => m[1] ?? m[2])).toEqual(["tour", "practice", "SWITCHES", "credits"]);
  });
});

describe("what is counted on the page at the end", () => {
  it("follows the same rule as the buttons", () => {
    for (const label of Object.values(COUNTS)) expect(label).toBe(asTheRuleSays(label));
    expect(COUNTS.made).toBe("Shots Made");
    expect(COUNTS.freeThrows).toBe(`${CALLS.freeThrow}s`);
  });

  it("is said in the same words after a match and after the drill", () => {
    const match = readFileSync(new URL("../../src/ui/matchHud.ts", import.meta.url), "utf8");
    const rows = [...match.matchAll(/^(?:const PASSES: Row =)? *\[([^,]+), \(t\) =>/gm)].map((m) => m[1]);
    expect(rows).toHaveLength(8);
    for (const row of rows) expect(row).toMatch(/^COUNTS\.\w+$/);
    const drill = readFileSync(new URL("../../src/ui/hud.ts", import.meta.url), "utf8");
    const terms = [...drill.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((m) => m[1]);
    expect(terms).toHaveLength(4);
    for (const term of terms) expect(term).toMatch(/^\$\{COUNTS\.\w+\}$/);
    expect(drill).not.toMatch(/best score/i);
  });
});

describe("what the buttons say", () => {
  it("gives the kinds of match the capitals they were asked for", () => {
    expect(LABELS.five).toBe("Five a Side");
    expect(LABELS.one).toBe("One on One");
  });

  it("follows one rule on every button in the game", () => {
    const all = [...Object.values(LABELS), ...PARTS, ...TABLE, ...oneOnOne.map((l) => l.name)];
    for (const label of all) expect(label).toBe(asTheRuleSays(label));
  });

  it("names every court there is to play on by it", () => {
    expect(Object.keys(COURT_LABELS).sort()).toEqual([...COURT_NAMES].sort());
    for (const name of COURT_NAMES) expect(COURT_LABELS[name]).toBe(asTheRuleSays(COURT_LABELS[name]));
  });

  it("says of somebody who is playing already that they are, where the button to ask them would be", () => {
    expect(LABELS.busy).toBe("In a Match");
    expect(readFileSync(new URL("../../src/ui/matchHud.ts", import.meta.url), "utf8")).toContain("busy.textContent = LABELS.busy");
  });

  it("has a name for every part of the Demo", () => {
    expect(PARTS).toHaveLength(Object.keys(Part).length);
  });

  it("names the part of the match the same way over the play and on the board in the hall", () => {
    for (const file of ["ui/matchHud.ts", "render/arena.ts"]) {
      const source = readFileSync(new URL(`../../src/${file}`, import.meta.url), "utf8");
      expect(source).toContain("CLOCK.first");
      expect(source).not.toMatch(/"(1st|2nd|Half) /);
    }
  });

  it("has no button with words of its own", () => {
    for (const file of ["matchHud.ts", "hud.ts", "tourHud.ts", "newsPage.ts", "cupPages.ts", "teamsPage.ts", "ballPage.ts", "seasonPage.ts", "weekPage.ts", "awardPage.ts", "storyPage.ts"]) {
      const source = readFileSync(new URL(`../../src/ui/${file}`, import.meta.url), "utf8");
      const buttons = [...source.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g), ...source.matchAll(/<(?:a|span) class="(?:back|action)[^>]*>([\s\S]*?)<\/(?:a|span)>/g)];
      expect(buttons.length, file).toBeGreaterThan(0);
      for (const [whole, inside] of buttons) {
        // A page that is one big button has sentences in it, and a button of its own drawn on it.
        if (/class="screen/.test(whole)) continue;
        const words = (inside ?? "").replace(/\$\{[^}]*\}/g, "").replace(/<[^>]*>/g, "").trim();
        expect(words, whole).toBe("");
      }
    }
  });
});
