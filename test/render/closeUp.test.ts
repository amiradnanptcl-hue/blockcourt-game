// The pictures of a winner and of a scorer, with the real bodies in them. The others stand and cheer all round, or walk
// back up the court, and now and then one of them right beside the lens: whatever they do, they are not to fill the side
// of the picture.
import { type Object3D, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BallPath } from "../../src/render/ballPath";
import type { Cast } from "../../src/render/cast";
import { Director, Take } from "../../src/render/director";
import { MatchCamera } from "../../src/render/matchCamera";
import { MatchPhase, type MatchState, Play } from "../../src/sim/match/state";
import type { Clear } from "../../src/ui/clear";
import { Court } from "../match/harness";
import { FIVE_WATCH } from "../match/rules";
import { castOf, loadAthlete } from "./model";

const model = await loadAthlete();
const FRAME = 1 / 60;
const PHONE = 390 / 844;
const ALL: Clear = { left: 0, top: 0, right: 1, bottom: 1 };

/** What each page leaves clear for the winner, and what else of the picture can be seen round it. */
const PAGES: readonly { name: string; aspect: number; clear: Clear; seen?: Clear }[] = [
  { name: "on a phone, with stars on the page", aspect: PHONE, clear: { left: 0, top: 0, right: 1, bottom: 0.18 } },
  { name: "on a phone, after a match online", aspect: PHONE, clear: { left: 0, top: 0.12, right: 1, bottom: 0.33 } },
  { name: "on a wide screen", aspect: 16 / 9, clear: { left: 0, top: 0, right: 0.32, bottom: 1 }, seen: ALL },
];

/** While a match is played the score is along the top, and the lowest part says what has been scored. */
const PLAY: Clear = { left: 0, top: 0.15, right: 1, bottom: 1 };
const SCORERS: readonly (typeof PAGES)[number][] = [
  { name: "on a phone", aspect: PHONE, clear: PLAY, seen: { ...PLAY, bottom: 0.76 } },
  { name: "on a wide screen", aspect: 16 / 9, clear: PLAY, seen: { ...PLAY, bottom: 0.76 } },
];

/** A body from bone to bone, and how thick it is there to either side, in metres. */
const PARTS: [from: string, to: string, thick: number][] = [["spine_01", "spine_03", 0.17], ["spine_03", "neck_01", 0.17], ["neck_01", "head", 0.09], ["head", "head", 0.13]];
for (const side of ["l", "r"]) {
  PARTS.push([`upperarm_${side}`, `lowerarm_${side}`, 0.065], [`lowerarm_${side}`, `hand_${side}`, 0.05], [`hand_${side}`, `middle_02_${side}`, 0.05], [`thigh_${side}`, `calf_${side}`, 0.1]);
}

const a = new Vector3();
const b = new Vector3();

/** One page over the end of a match. */
class View {
  readonly lens: PerspectiveCamera;
  readonly director: Director;
  private readonly rig: MatchCamera;
  private readonly seen: Clear;
  /** Which hundredths of the width of the picture somebody is in front of. */
  private readonly width = new Uint8Array(100);

  constructor(readonly page: (typeof PAGES)[number]) {
    this.lens = new PerspectiveCamera(58, page.aspect, 0.1, 200);
    this.rig = new MatchCamera(this.lens, 0, false);
    this.rig.resize(page.aspect);
    this.director = new Director(this.lens, true, false);
    this.director.show(Take.Play);
    this.seen = page.seen ?? page.clear;
  }

  frame(s: MatchState): void {
    this.rig.update(s, 1, FRAME);
    this.director.update(s, 1, FRAME);
    this.lens.updateMatrixWorld();
  }

  results(): void {
    this.director.show(Take.Winners);
    Object.assign(this.director.clear, this.page.clear);
  }

  /** How much of the width of the picture is behind a body, as a share of it, as far as that is nearer to the lens than so many metres. */
  filled(parts: readonly (readonly [Object3D, Object3D, number])[], nearer: number): number {
    const e = this.lens.projectionMatrix.elements;
    const [wide, high, right, up] = [e[0] as number, e[5] as number, e[8] as number, e[9] as number];
    this.width.fill(0);
    for (const [from, to, thick] of parts) {
      a.setFromMatrixPosition(from.matrixWorld).applyMatrix4(this.lens.matrixWorldInverse);
      b.setFromMatrixPosition(to.matrixWorld).applyMatrix4(this.lens.matrixWorldInverse);
      const steps = Math.max(1, Math.ceil(a.distanceTo(b) / 0.05));
      for (let k = 0; k <= steps; k++) {
        const deep = -(a.z + ((b.z - a.z) * k) / steps);
        if (deep < 0.1 || deep > nearer) continue;
        const x = ((wide * (a.x + ((b.x - a.x) * k) / steps)) / deep - right) / 2 + 0.5;
        const y = 0.5 - ((high * (a.y + ((b.y - a.y) * k) / steps)) / deep - up) / 2;
        const tall = (high * thick) / deep / 2;
        if (y + tall < this.seen.top || y - tall > this.seen.bottom) continue;
        const half = (wide * thick) / deep / 2;
        for (let n = Math.max(0, Math.floor((x - half) * 100)); n < Math.min(100, (x + half) * 100); n++) this.width[n] = 1;
      }
    }
    return this.width.reduce((sum, one) => sum + one, 0) / 100;
  }
}

type Bodies = readonly (readonly [Object3D, Object3D, number])[][];
const bodiesOf = (cast: Cast, s: MatchState): Bodies =>
  s.players.map((_, i) => PARTS.map(([from, to, thick]) => [cast.athlete(i).root.getObjectByName(from) as Object3D, cast.athlete(i).root.getObjectByName(to) as Object3D, thick] as const));

/** How much of the width of a picture of player `who` is behind the one of the others who takes the most of it, of all who are drawn and nearer to the lens than six tenths of the way. */
function across(view: View, s: MatchState, bodies: Bodies, who: number): number {
  const p = s.players[who];
  if (!p) return 1;
  const far = Math.hypot(view.lens.position.x - p.x, view.lens.position.z - p.z);
  return Math.max(...bodies.map((parts, i) => (i === who || (view.director.out >> i) & 1 ? 0 : view.filled(parts, far * 0.6))));
}

/** Plays a match as far as a close-up that begins at about picture `from`. Every basket is worth one here. `look` has every picture of it on each page. */
function scoring(seed: number, from: number, look: (view: View, s: MatchState, bodies: Bodies) => void): void {
  const court = new Court(FIVE_WATCH, seed);
  const { s } = court;
  const views = SCORERS.map((page) => new View(page));
  const cast: Cast = castOf(model, 5);
  const path = new BallPath();
  const bodies = bodiesOf(cast, s);
  for (const { director } of views) {
    Object.assign(director.clear, PLAY);
    director.closeUps = true;
  }
  for (let i = 0; i < from + 160; i++) {
    if (s.last.kind === Play.Make && s.last.points === 2) s.last.points = 3;
    court.step(2);
    for (const view of views) {
      view.frame(s);
      view.director.me = s.last.team;
    }
    if (i < from - 120) continue;
    cast.update(s, 1, FRAME, path.update(s, 1, FRAME));
    for (const view of views) if (view.director.starring) look(view, s, bodies);
  }
}

/** Plays a match to its end, as in the director's own tests, and then 26 seconds of the page after it. `look` has every picture of each page. */
function ending(seed: number, look: (view: View, s: MatchState, bodies: Bodies, frame: number) => void): void {
  const court = new Court(FIVE_WATCH, seed);
  const { s } = court;
  const views = PAGES.map((page) => new View(page));
  const cast: Cast = castOf(model, 5);
  const path = new BallPath();
  let posed = false;
  const frame = (): void => {
    court.step(2);
    for (const view of views) view.frame(s);
    if (posed) cast.update(s, 1, FRAME, path.update(s, 1, FRAME));
  };
  for (let i = 0; i < 900 + (seed % 60) * 77; i++) frame();
  s.half = 2;
  s.clock = Math.min(s.clock, 1);
  s.score[seed % 2] = 99;
  posed = true;
  for (let i = 0; i < 3000 && s.phase !== MatchPhase.Over; i++) frame();
  for (let i = 0; i < 78; i++) frame();
  for (const view of views) view.results();
  const bodies = bodiesOf(cast, s);
  for (let i = 0; i < 26 * 60; i++) {
    frame();
    for (const view of views) look(view, s, bodies, i);
  }
}

describe("the picture of a winner", () => {
  // Endings in which somebody cheers right beside the lens, or below it with both arms up, or stands between it and the
  // winner a little to the side, or comes nearer as it goes to and fro.
  it.each([11, 40, 54, 78, 89, 112, 113])("has nobody's arm, head or back across the side of it, match %i", (seed) => {
    const most = PAGES.map(() => 0);
    ending(seed, (view, s, bodies, frame) => {
      if (frame % 6 !== 0) return;
      const n = PAGES.indexOf(view.page);
      most[n] = Math.max(most[n] ?? 0, across(view, s, bodies, view.director.hero));
    });
    PAGES.forEach(({ name }, n) => expect(most[n], name).toBeLessThan(0.2));
  });
});

describe("the picture of whoever has just scored", () => {
  // Close-ups in which somebody walks right past the lens on the way back up the court, or stands beside it as it begins.
  it.each([
    [6, 686],
    [10, 1701],
    [12, 1825],
    [13, 1739],
    [17, 2863],
  ])("has nobody walk across it right before the lens, match %i", (seed, from) => {
    const most = SCORERS.map(() => 0);
    const pictures = SCORERS.map(() => 0);
    scoring(seed, from, (view, s, bodies) => {
      const n = SCORERS.indexOf(view.page);
      pictures[n] = (pictures[n] ?? 0) + 1;
      most[n] = Math.max(most[n] ?? 0, across(view, s, bodies, view.director.star.who));
    });
    SCORERS.forEach(({ name }, n) => {
      expect(pictures[n], name).toBeGreaterThan(60);
      expect(most[n], name).toBeLessThan(0.2);
    });
  });
});
