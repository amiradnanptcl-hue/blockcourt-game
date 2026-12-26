// The sky over the beach, and the haze that everything far away fades into.
import { Texture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hazeOf } from "../../src/render/beachSky";

describe("the haze", () => {
  afterEach(() => void vi.unstubAllGlobals());

  // It is painted from the sky's picture, which may have been turned over for the graphics chip already.
  it.each([true, false])("has its sky the same way up as the sky it is taken from (turned by the chip: %s)", (chip) => {
    const drawn: unknown[] = [];
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ drawImage: (picture: unknown) => drawn.push(picture) }) }) });
    const sky = new Texture({ width: 4, height: 4 });
    sky.flipY = chip;
    expect(hazeOf(sky).flipY).toBe(chip);
    expect(drawn).toEqual([sky.image]);
  });
});
