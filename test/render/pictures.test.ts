// The game's pictures: unpacked beside the page's own work where the browser can, the right way up, and never in memory twice.
import { resolveObjectURL } from "node:buffer";
import type { Texture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

/** A browser that unpacks pictures by itself. It notes what it was asked for, and which pictures it still holds. */
function browser({ turns = true, clear = true, able = true } = {}) {
  const asked: { file: string; turned: boolean }[] = [];
  const held = new Set<object>();
  const fetched: string[] = [];
  let broken = 0;
  vi.stubGlobal("fetch", async (at: string) => {
    fetched.push(at.split("?")[0]!);
    if (broken-- > 0) throw new TypeError("Failed to fetch");
    // What is in a file here is its name.
    return new Response(at.split("?")[0]);
  });
  const unpack = async (blob: Blob, how: ImageBitmapOptions = {}) => {
    const [first, turned] = [blob.type !== "image/webp", how.imageOrientation === "flipY"];
    // A browser reads those of the wishes that it knows, and no others.
    if (clear) void how.premultiplyAlpha;
    if (first) asked.push({ file: await blob.text(), turned });
    const made = { width: 4, height: 4, turned: turned && turns, close: () => void held.delete(made) };
    if (first) held.add(made);
    return made;
  };
  vi.stubGlobal("createImageBitmap", able ? unpack : undefined);
  // The two dots a browser is tried with: red over blue as they come, and blue over red once they are turned.
  let shown = { turned: false };
  const [red, blue] = [[255, 0, 0, 255], [0, 0, 255, 255]];
  const g = { drawImage: (one: typeof shown) => (shown = one), getImageData: () => ({ data: shown.turned ? [...blue, ...red] : [...red, ...blue] }) };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => g }) });
  return { asked, held, fetched, cut: (times: number) => (broken = times) };
}

/** What three.js does once a picture is on the graphics chip. */
const sent = (map: Texture): void => map.onUpdate?.(map);

/** The page's own code, as a visit finds it. */
const visit = () => {
  vi.resetModules();
  return import("../../src/render/downloads");
};

describe("the game's pictures", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("are unpacked beside the page's own work, upside down for the graphics chip, and counted once they are here", async () => {
    const { asked } = browser();
    const { picture } = await visit();
    const told: number[] = [];
    const map = await picture("arena_wood.webp", (bytes) => told.push(bytes));
    expect(asked).toEqual([{ file: "/models/arena_wood.webp", turned: true }]);
    // It has been turned already: the chip is not to turn it again.
    expect(map.flipY).toBe(false);
    expect(map.version).toBeGreaterThan(0);
    expect(told).toHaveLength(1);
    expect(told[0]).toBeGreaterThan(0);
  });

  it("are left the way they are where the shape was drawn for that", async () => {
    const { asked } = browser();
    const { picture, uncounted } = await visit();
    const map = await picture("athlete.webp", uncounted, false);
    expect(asked).toEqual([{ file: "/models/athlete.webp", turned: false }]);
    expect(map.flipY).toBe(false);
  });

  it("are on their way before the page goes on to anything else", async () => {
    const { fetched } = browser();
    const { picture, uncounted } = await visit();
    const coming = [picture("arena_wood.webp", uncounted), picture("arena_led.webp", uncounted)];
    expect(fetched).toEqual(["/models/arena_wood.webp", "/models/arena_led.webp"]);
    await Promise.all(coming);
  });

  // Unpacked, those of the arena and of the players are sixty-five megabytes, and the chip has a copy of its own.
  it("give their memory back as soon as the chip has them", async () => {
    const { held } = browser();
    const { picture, uncounted } = await visit();
    const [one, two] = await Promise.all(["arena_wood.webp", "arena_led.webp"].map((file) => picture(file, uncounted)));
    expect(held.size).toBe(2);
    sent(one!);
    expect(held.size).toBe(1);
    sent(two!);
    expect(held.size).toBe(0);
  });

  it("are unpacked again, the same way up, when the chip has lost them, and nothing is fetched for it", async () => {
    const { asked, held, fetched } = browser();
    const { picture, uncounted, unpackAgain } = await visit();
    const wood = await picture("arena_wood.webp", uncounted);
    const shirt = await picture("athlete.webp", uncounted, false);
    const waiting = await picture("arena_led.webp", uncounted);
    sent(wood);
    sent(shirt);
    const [was, versions] = [asked.length, [wood.version, shirt.version]];
    await unpackAgain();
    // The one that never got to the chip is still as it came.
    expect(asked.slice(was)).toEqual([
      { file: "/models/arena_wood.webp", turned: true },
      { file: "/models/athlete.webp", turned: false },
    ]);
    expect(held).toEqual(new Set([wood.image, shirt.image, waiting.image]));
    // The chip is given them afresh.
    expect(wood.version).toBeGreaterThan(versions[0]!);
    expect(shirt.version).toBeGreaterThan(versions[1]!);
    // And once more: a phone may lose them twice.
    for (const map of [wood, shirt, waiting]) sent(map);
    expect(held.size).toBe(0);
    await unpackAgain();
    expect(held.size).toBe(3);
    expect(fetched).toHaveLength(3);
  });

  it("are asked for again when the line has dropped", async () => {
    const { cut, fetched } = browser();
    const { picture, uncounted } = await visit();
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    cut(2);
    const coming = picture("arena_wood.webp", uncounted);
    await vi.advanceTimersByTimeAsync(5000);
    expect((await coming).image).toBeTruthy();
    expect(fetched).toHaveLength(3);
  });

  // They are unpacked by the page itself there, when the chip is given them.
  it.each([
    ["leaves them the way up they were", { turns: false }],
    ["does not know what to do with clear edges", { clear: false }],
    ["cannot do it", { able: false }],
  ])("come as ordinary pictures of a page in a browser that %s", async (_, kind) => {
    const { asked, fetched } = browser(kind);
    const { picture, uncounted, unpackAgain } = await visit();
    const three = await import("three");
    const loaded: { at: string; file: string }[] = [];
    vi.spyOn(three.TextureLoader.prototype, "loadAsync").mockImplementation(async (at) => {
      loaded.push({ at, file: await resolveObjectURL(at)!.text() });
      return new three.Texture() as never;
    });
    const wood = await picture("arena_wood.webp", uncounted);
    const shirt = await picture("athlete.webp", uncounted, false);
    expect(loaded.map(({ file }) => file)).toEqual(["/models/arena_wood.webp", "/models/athlete.webp"]);
    // Fetched once like all the others, and nothing is kept for them.
    expect(fetched).toHaveLength(2);
    for (const { at } of loaded) expect(resolveObjectURL(at)).toBeUndefined();
    // The chip turns those that are to be turned.
    expect([wood.flipY, shirt.flipY]).toEqual([true, false]);
    // They stay as they are, so there is nothing to do when the chip has lost them.
    const version = wood.version;
    await unpackAgain();
    expect(wood.version).toBe(version);
    expect(asked).toEqual([]);
  });
});
