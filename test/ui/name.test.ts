// The name of the game at the head of the home screen: bright letters over the match that goes on behind them, and the
// ball that is their O. As the game opens they come together out of their own explosion, and the ball lands on top.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { synthesise } from "../../src/audio/synth";
import { CUES, TOPPED, WHOLE } from "../../src/render/nameBurst";
import { NAME_PLAN } from "../../src/render/nameParts";
import { NAME } from "../../src/ui/brand";

const styles = readFileSync(new URL("../../src/ui/match.css", import.meta.url), "utf8");
const [still, moving] = styles.split("@media (prefers-reduced-motion: no-preference)") as [string, string];
/** Every rule for exactly this, wherever it stands, and what is in it. */
const rules = (what: string, within = styles): string => [...within.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, said]) => said!.replace(/\/\*[\s\S]*?\*\//g, "").trim() === what).map(([, , body]) => body!).join("\n");
const frames = (name: string): string => new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`).exec(styles)?.[1] ?? "";
const pictures = [...NAME.matchAll(/<img\b[^>]*>/g)].map(([tag]) => {
  const said = (name: string): string => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? "nothing";
  return { file: said("src").replace(/\?.*$/, ""), alt: said("alt"), size: [Number(said("width")), Number(said("height"))] };
});

/** How many pixels a picture has, and whether anything can be seen through it. A lossy one says so in its first chunk. */
function pixels(file: string): { size: number[]; clear: boolean } {
  const head = readFileSync(new URL(`../../public${file}`, import.meta.url)).subarray(0, 30);
  expect(head.toString("latin1", 12, 16)).toBe("VP8X");
  return { size: [head.readUIntLE(24, 3) + 1, head.readUIntLE(27, 3) + 1], clear: (head[20]! & 16) !== 0 };
}

describe("the name of the game", () => {
  it("is its letters, and a ball that comes to them by itself and lies on top", () => {
    expect(pictures.map((p) => p.file)).toEqual(["/brand/title.webp", "/brand/title_ball.webp"]);
    expect(NAME).toMatch(/^<h1 [^>]*><span><img [^>]*><i><\/i><\/span><b><img [^>]*><\/b><\/h1>$/);
  });

  it("is read out once, and not again for its ball", () => {
    expect(pictures.map((p) => p.alt)).toEqual(["BlockCourt", ""]);
  });

  it("leaves the match to be seen round its letters: nothing stands behind them", () => {
    for (const { file } of pictures) expect(pixels(file).clear, file).toBe(true);
    for (const part of [".marquee", ".menu .marquee", ".wordmark", ".menu .wordmark", ".wordmark span"]) expect(rules(part), part).not.toMatch(/background|filter|box-shadow/);
  });

  it("stands level", () => {
    for (const part of [".wordmark", ".wordmark span", ".wordmark img", ".wordmark b"]) expect(rules(part), part).not.toMatch(/rotate|skew/);
  });

  it("is sharp on the sharpest phones, and says of its pictures what they are, so that nothing moves when they come", () => {
    for (const { file, size } of pictures) expect(size, file).toEqual(pixels(file).size);
    // Three pixels to every one of the page, on a phone 430 wide.
    expect(pictures[0]!.size[0]).toBeGreaterThanOrEqual(3 * 1.0944 * (430 - 36));
  });

  it("has the ball in the middle of its seat on every screen, because the seat is told in parts of the name", () => {
    const { left, right, foot, head, ball } = NAME_PLAN;
    const rule = rules(".wordmark b");
    const [x, y, wide] = ["left", "top", "width"].map((side) => Number(new RegExp(`\\b${side}: ([\\d.]+)%;`).exec(rule)?.[1]) / 100) as [number, number, number];
    expect(left + (right - left) * (x + wide / 2)).toBeCloseTo(ball[0], 0);
    expect(head - (head - foot) * y - ((right - left) * wide) / 2).toBeCloseTo(ball[1], 0);
    expect((right - left) * wide).toBeGreaterThan(ball[2]);
  });

  it("is as wide as the cards under it: only its light reaches out further", () => {
    const { left, right, wide } = NAME_PLAN;
    const rule = rules(".wordmark");
    expect(Number(/width: calc\(([\d.]+) \* var\(--name\)\)/.exec(rule)?.[1])).toBeCloseTo((right - left) / wide, 3);
    expect(Number(/margin: calc\(-([\d.]+) \* var\(--name\)\)/.exec(rule)?.[1])).toBeCloseTo(-left / wide, 3);
  });

  it("has light run over its letters and over nothing else", () => {
    const light = rules(".wordmark i");
    for (const mask of ["-webkit-mask", "mask"]) expect(light).toMatch(new RegExp(`(^|\\s)${mask}: url\\("/brand/title_face\\.webp"\\)`));
    const [wide, high] = pixels("/brand/title_face.webp").size as [number, number];
    expect(wide / high).toBeCloseTo(pictures[0]!.size[0]! / pictures[0]!.size[1]!, 3);
  });

  it("stands still for whoever asked for less motion", () => {
    for (const name of ["come-down", "seat", "knock", "jump", "shine"]) {
      expect(styles).toContain(`@keyframes ${name} {`);
      expect(still).not.toMatch(new RegExp(`animation: ${name}\\b`));
    }
  });
});

describe("the name as the game opens", () => {
  /** Not seen, and painted all the same: a browser paints nothing that is hidden or has no opacity at all. */
  const unseen = (rule: string): void => {
    expect(rule).not.toMatch(/visibility|display/);
    const share = Number(/opacity: ([\d.]+);/.exec(rule)?.[1]);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThanOrEqual(0.01);
  };

  it("is out of sight, letters and ball, for as long as its parts are in the air, but painted already", () => {
    const apart = rules(".menu .wordmark.is-apart > :not(canvas)", moving);
    unseen(apart);
    expect(apart).toContain("animation: none;");
  });

  it("holds nothing up while the page under it comes in: that waits behind the loading screen painted already", () => {
    for (const name of ["slide-in", "rise"]) unseen(frames(name));
  });

  it("lets the ball fall when it is told to, and shows the letters when they are whole", () => {
    // The ball sets out while the letters are still apart, so that rule has to win over the one before.
    const topped = moving.indexOf(".menu .wordmark.is-topped > b {");
    expect(topped).toBeGreaterThan(moving.indexOf(".menu .wordmark.is-apart > :not(canvas) {"));
    expect(rules(".menu .wordmark.is-topped > b", moving)).toMatch(/opacity: 1;\s*animation: seat 1s backwards;/);
    expect(rules(".menu .wordmark.is-whole > span", moving)).toMatch(/animation: knock /);
  });

  it("is heard when it is seen: whole, and then every time the ball comes down", () => {
    const hits = [...frames("seat").matchAll(/(\d+)% \{\s*transform: rotate/g)].map(([, share]) => TOPPED + Number(share) / 100);
    expect(hits).toHaveLength(2);
    const bounces = CUES.filter(([, name]) => name === "floor").map(([time]) => time);
    expect(bounces).toHaveLength(3);
    [...hits, TOPPED + 1].forEach((time, i) => expect(bounces[i]).toBeCloseTo(time, 2));
    expect(CUES.some(([time]) => time === WHOLE)).toBe(true);
    // What draws the parts together swells until they are together, and stops there.
    const [from, name, , rate] = CUES[0]!;
    expect(name).toBe("gather");
    expect(from).toBeGreaterThanOrEqual(0);
    expect(from + synthesise("gather", 8000).length / 8000 / rate).toBeCloseTo(WHOLE, 2);
  });
});
