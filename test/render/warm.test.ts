// Before a place is first shown, everything in it is sent to the graphics chip. A picture that is forgotten
// here is sent in the middle of the first moment it is seen, and that moment stalls.
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, type Texture, Texture as Picture, type WebGLRenderer } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CLUBS } from "../../src/levels/teams";
import { headsOf } from "../../src/render/people";
import { settled, warm } from "../../src/render/warm";
import { castOf, loadAthlete } from "./model";

/** A renderer that only notes what it is given. */
function chip() {
  const sent = new Set<Texture>();
  let compiled = 0;
  const renderer = { compile: () => void compiled++, initTexture: (t: Texture) => void sent.add(t), info: { programs: [] } } as unknown as WebGLRenderer;
  return { renderer, sent, compiled: () => compiled };
}

describe("before a place is first shown", () => {
  it("every picture on it is sent, and those of the place itself", () => {
    const map = new Picture();
    const own = new Picture();
    const scene = new Group();
    scene.add(new Mesh(undefined, new MeshBasicMaterial({ map })), new Mesh(undefined, [new MeshBasicMaterial(), new MeshBasicMaterial({ map })]));
    const { renderer, sent, compiled } = chip();
    warm(renderer, scene, new PerspectiveCamera(), [own]);
    expect(sent).toEqual(new Set([map, own]));
    expect(compiled()).toBe(1);
  });

  it("so is everything on the ten men: the piping, the marks and each face", async () => {
    const prints = { dye: new Picture(), marks: new Picture() };
    const faces = new Map(Array.from({ length: 10 }, (_, head) => [head, { map: new Picture(), lie: new Picture() }] as const));
    const cast = castOf(await loadAthlete(prints, faces), 5);
    const { renderer, sent } = chip();
    warm(renderer, cast.group, new PerspectiveCamera());
    expect(sent).toContain(prints.dye);
    expect(sent).toContain(prints.marks);
    const on = headsOf(DEFAULT_CLUBS, 5);
    expect(new Set(on).size).toBe(10);
    for (const head of on) {
      expect(sent, `the face of ${head}`).toContain(faces.get(head)?.map);
      expect(sent, `how the face of ${head} lies`).toContain(faces.get(head)?.lie);
    }
  });
});

// The chip makes its programs beside the page's own work. To ask one of them for anything before it is made is to stand still until it is.
describe("the programs a place is drawn with", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** A renderer whose programs are made when the test says so. It notes which have been asked what goes into them. */
  function works(count: number) {
    const met: number[] = [];
    const made = new Set<number>();
    const program = (i: number) => ({ isReady: () => made.has(i), getUniforms: () => void met.push(i), getAttributes: () => ({}) });
    const programs = Array.from({ length: count }, (_, i) => program(i));
    let lost = false;
    const renderer = { info: { programs }, getContext: () => ({ isContextLost: () => lost }) } as unknown as WebGLRenderer;
    let done = false;
    const wait = () => void settled(renderer).then(() => (done = true));
    return { met, made, wait, renderer, more: () => void programs.push(program(programs.length)), lose: () => (lost = true), done: () => done };
  }

  it("are asked for nothing until the last of them is made", async () => {
    const { met, made, wait, done } = works(3);
    wait();
    made.add(0).add(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect([met, done()]).toEqual([[], false]);
    made.add(1);
    await vi.advanceTimersByTimeAsync(50);
    expect([met, done()]).toEqual([[0, 1, 2], true]);
  });

  it("are waited for even if they were asked for meanwhile", async () => {
    const { made, wait, more, done } = works(1);
    wait();
    more();
    made.add(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(done()).toBe(false);
    made.add(1);
    await vi.advanceTimersByTimeAsync(50);
    expect(done()).toBe(true);
  });

  it("are not waited for once the chip has lost them all", async () => {
    const { met, wait, lose, done } = works(2);
    wait();
    lose();
    await vi.advanceTimersByTimeAsync(50);
    expect([met, done()]).toEqual([[], true]);
  });

  it("hold nobody up for ever", async () => {
    const { wait, done } = works(1);
    wait();
    await vi.advanceTimersByTimeAsync(5000);
    expect(done()).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(done()).toBe(true);
  });
});
