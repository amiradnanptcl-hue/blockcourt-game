import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Guards the one rule that carries everything (docs/architecture.md): src/sim must stay deterministic and free of
// rendering and browser code, so the server can run it unchanged.
const SIM_DIR = join(import.meta.dirname, "..", "src", "sim");

const BANNED: [RegExp, string][] = [
  [/Math\.random\s*\(/, "Math.random: use the seeded generator in GameState"],
  [/Date\.now\s*\(/, "Date.now: the simulation counts ticks, not wall time"],
  [/new\s+Date\s*\(/, "new Date: the simulation counts ticks, not wall time"],
  [/performance\.now\s*\(/, "performance.now: the simulation counts ticks, not wall time"],
  [/Math\.(sin|cos|tan|asin|acos|atan|atan2|pow|exp|expm1|log|log2|log10|log1p|cbrt|hypot|sinh|cosh|tanh)\s*\(/,
    "engine-dependent Math function: use the fixed versions in src/sim/math.ts"],
  [/from\s+["']three/, "Three.js import"],
  [/\b(window|document|navigator|localStorage|requestAnimationFrame)\b/, "browser API"],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules") return [];
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("the match server", () => {
  const SERVER_DIR = join(import.meta.dirname, "..", "server");

  it("shares the simulation with the game and nothing else", () => {
    const sources = files(SERVER_DIR);
    expect(sources.length).toBeGreaterThan(2);
    for (const file of sources) {
      const code = readFileSync(file, "utf8");
      for (const [, from] of code.matchAll(/from\s+["']([^"']+)["']/g)) {
        if (from === undefined || !from.startsWith(".")) continue;
        const inSrc = from.includes("/src/");
        expect(!inSrc || from.includes("/src/sim/"), `${file} imports ${from}`).toBe(true);
      }
    }
  });
});

describe("src/sim purity", () => {
  const sources = files(SIM_DIR);

  it("has files to check", () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  it("needs nothing from outside itself, neither a file nor a package", () => {
    const outside = sources.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:from|import)\s+["']([^"']+)["']/g)]
        .map(([, from]) => from ?? "")
        .filter((from) => !from.startsWith(".") || !resolve(dirname(file), from).startsWith(SIM_DIR))
        .map((from) => `${file.slice(SIM_DIR.length + 1)} imports ${from}`),
    );
    expect(outside).toEqual([]);
  });

  for (const file of sources) {
    it(`${file.slice(SIM_DIR.length + 1)} uses no banned calls`, () => {
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      const found = BANNED.filter(([re]) => re.test(code)).map(([, why]) => why);
      expect(found).toEqual([]);
    });
  }
});
