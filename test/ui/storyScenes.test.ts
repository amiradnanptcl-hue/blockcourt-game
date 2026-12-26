// The seven pictures of the guide, each drawn as the page draws it, on a stand-in for the page that keeps a
// list of what is moved, when, and what is heard.
import { existsSync } from "node:fs";
import { afterAll, describe, expect, it, vi } from "vitest";
import { SCENES } from "../../src/season/story";
import { dayOf, SEASON_ONE } from "../../src/season/calendar";
import { begun } from "../../src/season/season";
import { SHOT } from "../../src/ui/storyShot";
import { DRAWN } from "../../src/ui/storyScenes";
import type { StorySound, StoryView } from "../../src/ui/storyParts";
import type { Cues } from "../../src/ui/cues";

/** Anything in the picture: it takes whatever is done to it, and what is written into it is kept. */
interface Stub {
  readonly name: string;
  textContent: string;
  readonly children: Stub[];
  readonly style: Record<string, string>;
  readonly firstElementChild: Stub;
  append(...els: Stub[]): void;
  querySelector(which: string): Stub;
}
const stub = (name: string): Stub => {
  const kids: Stub[] = [];
  const self: Stub = {
    name,
    textContent: "",
    children: kids,
    style: {},
    get firstElementChild() {
      if (kids.length === 0) kids.push(stub(`${name}>1`), stub(`${name}>2`));
      return kids[0] as Stub;
    },
    append: (...els) => void kids.push(...els),
    querySelector: (which) => stub(`${name} ${which}`),
  };
  // Two things stand in a prize: its picture and its word.
  if (name === "coin" || name === "bolt") kids.push(stub(`${name}>1`), stub(`${name}>2`));
  return self;
};

interface Drawn {
  html: string;
  written: string;
  moved: { name: string; at: number; lasts: number; frames: Keyframe[] }[];
  says: { at: number; act: () => void }[];
  heard: string[];
}

function draw(id: keyof typeof DRAWN, view: StoryView): Drawn {
  const out: Drawn = { html: "", written: "", moved: [], says: [], heard: [] };
  const parts = new Map<string, Stub[]>();
  const made: Stub[] = [];
  vi.stubGlobal("document", { createElement: () => (made.push(stub("new")), made.at(-1)) });
  const named = (name: string): Stub[] => {
    let all = parts.get(name);
    if (!all) parts.set(name, (all = [...out.html.matchAll(new RegExp(`data-p="${name}"`, "g"))].map((_, k) => stub(k === 0 ? name : `${name} ${k + 1}`))));
    return all;
  };
  const cues = {
    stage: {
      set innerHTML(html: string) {
        out.html = html;
      },
      querySelectorAll: () => [],
    },
    part(name: string) {
      const [one, more] = named(name);
      if (!one) throw new Error(`nothing is called ${name} in ${id}`);
      if (more && name !== "coin") throw new Error(`more than one is called ${name} in ${id}`);
      return one;
    },
    parts: named,
    move(el: Stub | string, frames: Keyframe[], at: number, lasts: number) {
      const who = typeof el === "string" ? this.part(el) : el;
      expect(who, `${id} moves something that is not there at ${at}`).toBeDefined();
      out.moved.push({ name: who.name, at, lasts, frames });
    },
    sway(el: Stub | string, _frames: Keyframe[], _lasts: number, at = 0) {
      if (typeof el === "string") this.part(el);
      expect(at).toBeGreaterThanOrEqual(0);
    },
    say: (at: number, act: () => void) => void out.says.push({ at, act }),
  };
  DRAWN[id](cues as unknown as Cues, view, (sound: StorySound) => void out.heard.push(sound));
  for (const { act } of out.says) act();
  out.written = made.map((one) => one.textContent).join(" ");
  return out;
}

/** Seen on this day of the first season, counted from 0. */
const view = (told: boolean, day = 5): StoryView => ({
  season: begun(dayOf(SEASON_ONE) + day),
  own: "dragons",
  told,
  rows: told ? [1, 2, 3, 4, 5].map((k) => ({ kind: k === 1 ? "force" : "atos", what: `Line ${k}`, amount: "1" }) as unknown as StoryView["rows"][number]) : [],
});

afterAll(() => vi.unstubAllGlobals());

describe("the pictures of the guide", () => {
  it("are seven, and no two scenes share one", () => {
    expect(new Set(Object.values(DRAWN)).size).toBe(SCENES.length);
  });

  it("have come to rest before the next one comes, and are not over long before", () => {
    for (const { id, lasts } of SCENES) {
      const { moved, says } = draw(id, view(true));
      const ends = Math.max(...moved.map((m) => m.at + m.lasts));
      expect(ends, id).toBeLessThanOrEqual(lasts - 0.4);
      expect(ends, `${id} stands still`).toBeGreaterThan(lasts - 4.2);
      for (const m of moved) {
        expect(m.at, `${id} ${m.name}`).toBeGreaterThanOrEqual(0);
        expect(m.lasts, `${id} ${m.name}`).toBeGreaterThan(0);
      }
      for (const { at } of says) {
        expect(at, id).toBeGreaterThan(0);
        expect(at, id).toBeLessThan(lasts);
      }
    }
  });

  it("have frames the browser takes: each one's place in time lies after the one before it", () => {
    for (const { id } of SCENES) {
      for (const { frames, name } of draw(id, view(true)).moved) {
        let last = 0;
        for (const { offset } of frames) {
          if (offset === undefined || offset === null) continue;
          expect(offset, `${id} ${name}`).toBeGreaterThanOrEqual(last);
          expect(offset, `${id} ${name}`).toBeLessThanOrEqual(1);
          last = offset;
        }
        for (const { transform = "" } of frames) expect(String(transform), `${id} ${name}`).not.toMatch(/NaN|undefined/);
      }
    }
  });

  it("can be drawn on any day of this season and the next", () => {
    for (let day = 0; day < 112; day++) {
      for (const { id } of SCENES) {
        const { html, written } = draw(id, view(true, day));
        expect(html + written, `${id} on day ${day}`).not.toMatch(/undefined|NaN|null/);
      }
    }
  });

  it("are heard", () => {
    for (const { id } of SCENES) expect(draw(id, view(true)).heard.length, id).toBeGreaterThan(1);
  });

  it("say nothing of ATOS, of force or of what is paid while that is not to be spoken of", () => {
    for (const { id } of SCENES) {
      if (id === "app") continue;
      const { html, written } = draw(id, view(false));
      const words = `${html.replace(/<[^>]*>/g, " ")} ${written}`;
      expect(words, id).not.toMatch(/ATOS|Atoshi|\bForce\b|Paid/i);
    }
  });

  it("mark every amount as not paid yet where one is told", () => {
    for (const id of ["goals", "days", "app"] as const) expect(draw(id, view(true)).html, id).toContain("Not Paid Yet");
  });

  it("mark them as going to a test balance in the test", () => {
    for (const id of ["goals", "days", "app"] as const) {
      const { html } = draw(id, { ...view(true), test: true });
      expect(html, id).toContain("Test Balance");
      expect(html, id).not.toContain("Not Paid Yet");
    }
  });
});

describe("the shot in the first of them", () => {
  it("is one the game let in: taken, let go in the gold, and in the net", () => {
    const { runs, holds, gone, scored, meter } = SHOT;
    const times = [...runs, holds, gone, scored];
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(meter.perfect).toBeLessThan(meter.good);
    expect(meter.ideal + meter.perfect).toBeLessThan(1);
  });

  it("has a place for every picture of him, and the ball goes from his hands to the net", () => {
    const { man, net, track, flight } = SHOT;
    expect(track.length).toBeLessThanOrEqual(man.across * man.down);
    expect(track.length).toBeGreaterThan(man.across * (man.down - 1));
    for (const steps of [track, flight]) for (let k = 1; k < steps.length; k++) expect(steps[k]![0]).toBeGreaterThan(steps[k - 1]![0]);
    const [, x, y] = flight.at(-1)!;
    expect(x).toBeGreaterThan(net.at[0]);
    expect(x).toBeLessThan(net.at[0] + net.size[0]);
    expect(y).toBeGreaterThan(net.at[1]);
    expect(y).toBeLessThan(net.at[1] + net.size[1]);
  });

  it("has its pictures", () => {
    for (const name of ["arena", "man", "net"]) expect(existsSync(new URL(`../../public/brand/story_${name}.webp`, import.meta.url))).toBe(true);
  });
});
