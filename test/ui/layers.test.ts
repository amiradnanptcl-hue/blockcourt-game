// What lies on top of what. Somebody who asks for a match waits for the answer, so the question has to be
// seen on every page there is, the ones that cover the whole screen included.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = new URL("../../src/ui/", import.meta.url);
const css = readdirSync(styles)
  .filter((file) => file.endsWith(".css"))
  .map((file) => readFileSync(new URL(file, styles), "utf8"))
  .join("\n")
  .replace(/\/\*[\s\S]*?\*\//g, "");

/** How high a page lies: the z-index of the rule that is for its class alone, or 0 without one. */
function height(name: string): number {
  const rules = [...css.matchAll(new RegExp(`(?:^|\\})\\s*\\.${name}\\s*\\{([^}]*)\\}`, "g"))].map((rule) => rule[1] ?? "");
  const said = rules.flatMap((rule) => /z-index:\s*(-?\d+)/.exec(rule)?.[1] ?? []);
  return Number(said.at(-1) ?? 0);
}

describe("the question of another player", () => {
  it("lies over the pages that cover the whole screen", () => {
    expect(height("ask")).toBeGreaterThan(0);
    for (const page of ["story", "news", "prize", "credits", "season", "cup"]) expect(height("ask"), page).toBeGreaterThan(height(page));
  });

  it("is not the only thing over the guide: so are the news and the line that says the graphics have stopped", () => {
    const line = /\.notice\s*\{([^}]*)\}/.exec(readFileSync(new URL("../../src/style.css", import.meta.url), "utf8"))?.[1] ?? "";
    expect(height("story")).toBeGreaterThan(0);
    expect(height("news")).toBeGreaterThan(height("story"));
    expect(Number(/z-index:\s*(\d+)/.exec(line)?.[1])).toBeGreaterThan(height("story"));
  });
});
