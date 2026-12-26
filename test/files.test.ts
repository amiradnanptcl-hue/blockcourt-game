// A phone keeps the game's files for a year and never asks for them again. That is only right if the
// address of a file changes when the file does.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { address, insist } from "../src/files";
import { marked, marksOf } from "../tools/marks.mjs";

const PUBLIC = new URL("../public/", import.meta.url);
const FOLDERS = ["audio", "brand", "fonts", "models"];
const hash = (file: string): string => createHash("sha256").update(readFileSync(new URL(file, PUBLIC))).digest("hex").slice(0, 8);
const files = FOLDERS.flatMap((folder) => readdirSync(new URL(`${folder}/`, PUBLIC)).map((name) => `${folder}/${name}`));

const sources = (dir: URL): URL[] =>
  readdirSync(dir).flatMap((name) => {
    const at = new URL(name, dir);
    return statSync(at).isDirectory() ? sources(new URL(`${name}/`, dir)) : /\.(ts|css)$/.test(name) ? [at] : [];
  });

describe("the addresses of the game's files", () => {
  it("carry a mark of what is in the file", () => {
    expect(files.length).toBeGreaterThan(60);
    for (const file of files) expect(address(file)).toBe(`/${file}?v=${hash(file)}`);
  });

  it("change when the file does", () => {
    const marks = marksOf(PUBLIC);
    expect(new Set(Object.values(marks)).size).toBe(Object.keys(marks).length);
  });

  it("carry it in the page and its styles too, so that nothing is fetched under two names", () => {
    const marks = marksOf(PUBLIC);
    const page = marked(readFileSync(new URL("../index.html", import.meta.url), "utf8"), marks);
    const styles = marked(readFileSync(new URL("../src/ui/match.css", import.meta.url), "utf8"), marks);
    const named = [...`${page}${styles}`.matchAll(/["(]\/((?:audio|brand|fonts|models)\/[\w.-]+)(\?v=[0-9a-f]{8})?/g)];
    expect(named.length).toBeGreaterThan(8);
    for (const [, file = "", mark] of named) expect(`${file}${mark}`).toBe(`${file}?v=${hash(file)}`);
  });

  it("are made in one place", () => {
    const own = sources(new URL("../src/", import.meta.url)).filter((at) => at.pathname.endsWith(".ts") && !at.pathname.endsWith("/src/files.ts"));
    const loose = own.filter((at) => readFileSync(at, "utf8").includes("import.meta.env.BASE_URL"));
    expect(loose.map((at) => at.pathname.split("/src/")[1])).toEqual([]);
  });

  it("may be kept for a year when they carry a mark, and only then", () => {
    interface Rule {
      source: string;
      has?: { type: string; key: string }[];
      headers: { key: string; value: string }[];
    }
    const { headers } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as { headers: Rule[] };
    const kept = headers.filter((rule) => rule.headers.some((h) => h.key === "Cache-Control" && h.value === "public, max-age=31536000, immutable"));
    for (const folder of FOLDERS) {
      const rules = kept.filter((rule) => new RegExp(`^${rule.source}$`).test(`/${folder}/some.file`));
      expect(rules.length, folder).toBe(1);
      expect(rules[0]?.has, folder).toEqual([{ type: "query", key: "v" }]);
    }
  });
});

describe("a file that does not come", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** A line that fails so many times and then works, and when it was asked. */
  const line = (fails: number) => {
    const asked: number[] = [];
    const began = Date.now();
    return {
      asked,
      ask: async () => {
        asked.push(Date.now() - began);
        if (asked.length <= fails) throw new Error(`try ${asked.length}`);
        return "here";
      },
    };
  };

  it("is asked for again, and nobody is any the wiser", async () => {
    const l = line(2);
    const got = insist(l.ask);
    await vi.runAllTimersAsync();
    expect(await got).toBe("here");
    // Not at once, as whatever was wrong is still wrong then. And later still the second time.
    const [first = 0, second = 0, third = 0] = l.asked;
    expect(first).toBe(0);
    expect(second).toBeGreaterThanOrEqual(400);
    expect(third - second).toBeGreaterThan(second);
    expect(third).toBeLessThan(4000);
  });

  it("is done without after three tries, and the last reason is given", async () => {
    const l = line(9);
    const got = insist(l.ask).catch((err: Error) => err.message);
    await vi.runAllTimersAsync();
    expect(await got).toBe("try 3");
    expect(l.asked).toHaveLength(3);
  });
});
