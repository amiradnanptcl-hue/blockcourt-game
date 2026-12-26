// Whose side a thing on the page belongs to is said in that team's colours: the plates on the
// scoreboard, the calls, the figures at the end. The game's own gold, pink and blue are for its buttons.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bannersFor } from "../../src/levels/matchUp";
import { DEFAULT_CLUBS, TEAMS } from "../../src/levels/teams";
import { lightsOf } from "../../src/ui/lights";

const css = ["style.css", "ui/match.css", "ui/tour.css"].map((name) => readFileSync(`src/${name}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");
const rules = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({ who: (m[1] ?? "").trim(), what: m[2] ?? "" }));

describe("the page in the colours of the two teams", () => {
  it("is told every shade of both, the person's own first", () => {
    const set = new Map(lightsOf(...bannersFor(["cobras", "ninjas"], 1)));
    const { light, rim, top, foot, edge } = TEAMS.ninjas.glow[0];
    expect([...set].filter(([name]) => name.startsWith("--mine"))).toEqual([
      ["--mine", light],
      ["--mine-rim", rim],
      ["--mine-top", top],
      ["--mine-foot", foot],
      ["--mine-edge", edge],
    ]);
    expect(set.get("--theirs")).toBe(TEAMS.cobras.glow[0].light);
    expect(set.get("--theirs-edge")).toBe(TEAMS.cobras.glow[0].edge);
    expect(set.size).toBe(10);
  });

  it("starts out in the colours of the two who play when nobody has chosen", () => {
    const root = rules.find((r) => r.who.endsWith(":root"))?.what ?? "";
    for (const [name, value] of lightsOf(...bannersFor(DEFAULT_CLUBS, 0))) expect(root).toContain(`${name}: ${value};`);
  });

  it("asks for no shade that nobody sets", () => {
    const set = new Set(lightsOf(...bannersFor(DEFAULT_CLUBS, 0)).map(([name]) => name));
    const asked = new Set([...css.matchAll(/var\((--(?:mine|theirs)[a-z-]*)/g)].map((m) => m[1] as string));
    expect(asked.size).toBeGreaterThan(6);
    for (const name of asked) expect(set).toContain(name);
  });

  it("has nothing left of a side in the game's own colours", () => {
    const sided = rules.filter((r) => /\.side\b|is-mine|is-theirs|is-better|\.stats i|is-lost|data-side="(0|1|mine|theirs)"/.test(r.who));
    expect(sided.length).toBeGreaterThan(12);
    for (const { who, what } of sided) expect(what, who).not.toMatch(/--(gold|gold-2|cold|cold-2|cold-edge|hot-edge|pink|rim)\b/);
  });
});
