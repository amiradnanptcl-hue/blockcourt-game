// What the Demo says, held to what can be read at a glance on a phone by somebody who has never seen the game.
import { describe, expect, it } from "vitest";
import { Does, wordsFor, type Words } from "../../src/tour/script";
import { Part, STEPS, TIPS } from "../../src/tour/steps";
import { DOES } from "../../src/ui/labels";
import { asTheRuleSays } from "../ui/rule";

type Said = [where: string, words: Words];
/** What a move is made of, what is said once it is done, why it did not come off, and what is only told. */
const ROWS: Said[] = STEPS.flatMap((step) => step.rows.map((row): Said => [step.id, row.say]));
const PRAISE: Said[] = STEPS.flatMap((step) => (step.praise === undefined ? [] : [[step.id, step.praise]]));
const WHY: Said[] = Object.entries(TIPS);
const CARDS: Said[] = STEPS.flatMap((step) => (step.show ?? []).flatMap((beat): Said[] => (beat.say === undefined ? [] : [[step.id, beat.say]])));
const TAGS: Said[] = STEPS.flatMap((step) => (step.tags ?? []).map(([, words]): Said => [step.id, words]));
const SIGNS: Said[] = STEPS.flatMap((step) => (step.sign === undefined ? [] : [[step.id, step.sign]]));
const SENTENCES = [...PRAISE, ...WHY, ...CARDS];

const lines = (words: Words): readonly string[] => (typeof words === "string" ? [words] : words);

/** Words that mean nothing to somebody with a keyboard, and to somebody without one. */
const THUMBS = /\b(thumbs?|flick|drag|slide)\b/i;
const KEYS = /\b(Space|Shift|keys?|Q|E|W)\b/;
/** Told to press something, by what is written on it. */
const PRESSED = /\b(hold|tap|holding)\b (it|the button|shoot|pass|dunk|steal|block|jump|switch|lay-up)\b/i;

describe("what the Demo says", () => {
  it("names its lessons by the rule for buttons, and what it says on the band and on the court too", () => {
    for (const step of STEPS) expect(step.title).toBe(asTheRuleSays(step.title));
    expect(new Set(STEPS.map((step) => step.title)).size).toBe(STEPS.length);
    for (const [where, words] of [...TAGS, ...SIGNS]) for (const line of lines(words)) expect(line, where).toBe(asTheRuleSays(line));
  });

  it("goes through the parts of the game one after another", () => {
    const parts = STEPS.map((step) => step.part);
    expect([...parts].sort((a, b) => a - b)).toEqual(parts);
    expect(new Set(parts).size).toBe(Object.keys(Part).length);
  });

  it("says what a move is made of in a few words each, and in no more things than somebody can keep in mind", () => {
    for (const step of STEPS) {
      if (!step.next) expect(step.rows, step.id).toHaveLength(0);
      else {
        expect(step.rows.length, step.id).toBeGreaterThanOrEqual(1);
        expect(step.rows.length, step.id).toBeLessThanOrEqual(4);
        // All of them stand on one line of a phone.
        const letters = step.rows.reduce((sum, row) => sum + wordsFor(row.say, true).length + 5, 0);
        expect(letters, step.id).toBeLessThanOrEqual(41);
      }
    }
    for (const [where, words] of ROWS) {
      for (const line of lines(words)) {
        expect(line.length, `${where}: ${line}`).toBeLessThanOrEqual(20);
        expect(line.split(" ").length, `${where}: ${line}`).toBeLessThanOrEqual(5);
        // Each of them has a number, and is written as a button is.
        expect(line, where).toBe(asTheRuleSays(line));
      }
    }
  });

  it("has something for every thumb to do among them, by the time that it does it", () => {
    for (const step of STEPS) for (const row of step.rows) expect(row.does.length > 0 || step.row !== undefined || step.run !== undefined, `${step.id}: ${String(row.say)}`).toBe(true);
  });

  it("is brief about everything else as well", () => {
    for (const [where, words] of PRAISE) for (const line of lines(words)) expect(line.length, `${where}: ${line}`).toBeLessThanOrEqual(26);
    for (const [where, words] of WHY) for (const line of lines(words)) expect(line.length, `${where}: ${line}`).toBeLessThanOrEqual(46);
    for (const [where, words] of CARDS) for (const line of lines(words)) expect(line.length, `${where}: ${line}`).toBeLessThanOrEqual(62);
    for (const [where, words] of TAGS) for (const line of lines(words)) expect(line.length, `${where}: ${line}`).toBeLessThanOrEqual(12);
  });

  it("is written in sentences with no stop at the end", () => {
    for (const [where, words] of SENTENCES) {
      for (const line of lines(words)) {
        expect(line, where).toMatch(/^[A-Z]/);
        expect(line, where).not.toMatch(/[.!]$/);
        expect(line, where).not.toMatch(/[\u2013\u2014]/);
      }
    }
  });

  it("has a word for everything a thumb does, by the rule for buttons", () => {
    for (const [name, does] of Object.entries(Does)) {
      for (const word of lines(DOES[does])) {
        expect(word, name).toBe(asTheRuleSays(word));
        expect(word.length, name).toBeLessThanOrEqual(6);
      }
      if (typeof DOES[does] !== "string") expect(wordsFor(DOES[does], false), name).not.toMatch(THUMBS);
      else expect(DOES[does], name).not.toMatch(THUMBS);
    }
  });

  it("talks of thumbs to somebody with a phone and of keys to somebody with a keyboard", () => {
    for (const [where, words] of [...SENTENCES, ...ROWS]) {
      if (typeof words === "string") {
        expect(words, where).not.toMatch(THUMBS);
        expect(words, where).not.toMatch(KEYS);
        // Whatever is pressed has another name on each.
        expect(words, where).not.toMatch(PRESSED);
      } else {
        expect(words[0], where).not.toMatch(KEYS);
        expect(words[1], where).not.toMatch(THUMBS);
        expect(words[1], where).not.toMatch(PRESSED);
      }
      expect(wordsFor(words, true)).toBe(typeof words === "string" ? words : words[0]);
      expect(wordsFor(words, false)).toBe(typeof words === "string" ? words : words[1]);
    }
  });

  it("tells nobody by the colour of a shirt, for any of the eight teams may be playing", () => {
    for (const [where, words] of SENTENCES) {
      for (const line of lines(words)) expect(line, where).not.toMatch(/\b(in|the) (white|black|grey|blue|navy|teal|orange|red|pink|purple|violet|yellow|green)\b/i);
    }
  });

  it("never tells anybody that they failed", () => {
    for (const [where, words] of [...SENTENCES, ...ROWS]) for (const line of lines(words)) expect(line, where).not.toMatch(/\b(wrong|fail|failed|bad|sorry|oops)\b/i);
  });
});
