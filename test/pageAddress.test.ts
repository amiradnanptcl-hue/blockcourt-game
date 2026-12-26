// Where the game goes when it opens itself again with something else asked of it.
import { describe, expect, it } from "vitest";
import { pageAddress } from "../src/pageAddress";

const go = (path: string, asked: string, changes: Record<string, string | null>): string => pageAddress(path, new URLSearchParams(asked), changes);

describe("the page's own address", () => {
  it("changes what it is told to and keeps the rest", () => {
    expect(go("/slam", "court=beach&seed=5", { seed: null, court: "arena" })).toBe("/slam?court=arena");
    expect(go("/slam", "seed=5", { seed: null })).toBe("/slam");
    expect(go("/", "", { cup: "1" })).toBe("/?cup=1");
  });

  it("is never another website's, however many strokes somebody has put into a link", () => {
    for (const path of ["//elsewhere.example/", "///elsewhere.example/", "/\\elsewhere.example/", "/\t/elsewhere.example/"]) {
      for (const asked of ["", "court=beach"]) expect(new URL(go(path, asked, { tour: "1" }), "https://blockcourt.example/").origin, path).toBe("https://blockcourt.example");
      expect(new URL(go(path, "", {}), "https://blockcourt.example/").origin, path).toBe("https://blockcourt.example");
    }
  });
});
