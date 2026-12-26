// The pictures between play: behind the menu, as a match opens, at half time and once it is won.
// The director may put the camera anywhere the hall has room for it, but never through a seat, never
// where the action is behind a page, and never with a jump that is not a cut.
import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CUBE, standTop } from "../../src/render/arenaPlan";
import { BallShow, HANGS, SEEN_FROM } from "../../src/render/ballShow";
import { Director, Take } from "../../src/render/director";
import { FaceOff, settingFor } from "../../src/render/faceOff";
import { MatchCamera } from "../../src/render/matchCamera";
import { FACING, Podium } from "../../src/render/podium";
import { type Highlight, Replay, Roll } from "../../src/render/replay";
import { BALL_RADIUS, RIM_HEIGHT } from "../../src/sim/constants";
import { EventType, type SimEvent } from "../../src/sim/events";
import { finishes, Kind } from "../../src/sim/finish";
import { HOOP_Z } from "../../src/sim/match/court";
import { Match } from "../../src/sim/match/match";
import { MatchPhase, type MatchState, Play } from "../../src/sim/match/state";
import { BREAK_TICKS, START_TICKS } from "../../src/sim/match/tuning";
import type { Clear } from "../../src/ui/clear";
import { CUP_HIGH } from "../../src/render/trophy";
import { Court } from "../match/harness";
import { FIVE_WATCH } from "../match/rules";

const PHONE = 390 / 844;
const FRAME = 1 / 60;
/** What the menu and the results leave clear on a phone, and what the menu leaves on a wide screen. Under the name of the game it is only a window. */
const MENU: Clear = { left: 0, top: 0.278, right: 1, bottom: 0.418 };
const RESULTS: Clear = { left: 0, top: 0.12, right: 1, bottom: 0.33 };
/** The same with the stars of a match against the computer on the page: there is only a strip of the picture left above them. */
const STARS: Clear = { left: 0, top: 0, right: 1, bottom: 0.18 };
const WIDE_MENU: Clear = { left: 0, top: 0, right: 0.32, bottom: 1 };

const at = new Vector3();

class Stage {
  readonly lens: PerspectiveCamera;
  readonly rig: MatchCamera;
  readonly director: Director;
  readonly court: Court;

  constructor(indoors = true, calm = false, aspect = PHONE, seed = 3) {
    this.lens = new PerspectiveCamera(58, aspect, 0.1, 200);
    this.rig = new MatchCamera(this.lens, 0, calm);
    this.rig.resize(aspect);
    this.director = new Director(this.lens, indoors, calm);
    this.court = new Court(FIVE_WATCH, seed);
  }

  get s(): MatchState {
    return this.court.s;
  }

  /** One frame: two steps of the match, unless it is held, and then the picture. */
  frame(run = true): void {
    for (let i = 0; run && i < 2; i++) this.court.step();
    this.rig.update(this.s, 1, FRAME);
    this.director.update(this.s, 1, FRAME);
  }

  /** Where a place on the court is in the picture, as shares from the top left. */
  seen(x: number, y: number, z: number): { x: number; y: number } {
    this.lens.updateMatrixWorld();
    at.set(x, y, z).project(this.lens);
    return { x: at.x / 2 + 0.5, y: 0.5 - at.y / 2 };
  }
}

/** The end of a match that one of the two has won, some time after the first of so many: the results have just come up. */
function ended(seed: number, clear = RESULTS, aspect = PHONE): Stage {
  const set = new Stage(true, false, aspect, seed);
  const { s } = set;
  set.director.show(Take.Play);
  for (let i = 0; i < 900 + seed * 77; i++) set.frame();
  // The clock runs out with them ahead, and the results come 1.3 seconds after that.
  s.half = 2;
  s.clock = Math.min(s.clock, 1);
  s.score[seed % 2] = 99;
  for (let i = 0; i < 3000 && s.phase !== MatchPhase.Over; i++) set.frame();
  for (let i = 0; i < 78; i++) set.frame();
  set.director.show(Take.Winners);
  Object.assign(set.director.clear, clear);
  return set;
}

/** How much of the width of the picture is behind somebody who stands far nearer to the lens than the winner does. */
function walled(set: Stage): number {
  const { s, lens, director } = set;
  const hero = s.players[director.hero];
  if (!hero) return 0;
  lens.updateMatrixWorld();
  const far = Math.hypot(lens.position.x - hero.x, lens.position.z - hero.z);
  let most = 0;
  for (const p of s.players) {
    if (p === hero) continue;
    // Over the heads of a crowd they are under the page.
    if (lens.position.y > 2.5) continue;
    const edge = (side: number): number => {
      at.set(p.x, 1.3, p.z).applyMatrix4(lens.matrixWorldInverse);
      at.x += side * 0.35;
      return at.applyMatrix4(lens.projectionMatrix).x / 2 + 0.5;
    };
    at.set(p.x, 1.3, p.z).applyMatrix4(lens.matrixWorldInverse);
    if (at.z > -0.15 || -at.z > far * 0.6) continue;
    most = Math.max(most, MathUtils.clamp(edge(1), 0, 1) - MathUtils.clamp(edge(-1), 0, 1));
  }
  return most;
}

/** How far round from straight in front of the winner the picture is taken, in radians. */
function aside({ s, lens, director }: Stage): number {
  const hero = s.players[director.hero];
  if (!hero) return Math.PI;
  const x = lens.position.x - hero.x;
  const z = lens.position.z - hero.z;
  return Math.acos(MathUtils.clamp((x * hero.fx + z * hero.fz) / (Math.hypot(x, z) * Math.hypot(hero.fx, hero.fz)), -1, 1));
}

/** Whether somebody stands in the way of a view of player `i`'s face: near the line to it, where that is no higher than a head. Whoever is left `out` of the picture does not. */
function hiding(s: MatchState, eye: Vector3, i: number, out: number): boolean {
  const hero = s.players[i];
  if (!hero) return false;
  const dx = hero.x - eye.x;
  const dz = hero.z - eye.z;
  const long = dx * dx + dz * dz;
  return s.players.some((p, k) => {
    if (k === i || (out >> k) & 1) return false;
    const at = MathUtils.clamp(((p.x - eye.x) * dx + (p.z - eye.z) * dz) / long, 0, 1);
    return Math.hypot(p.x - eye.x - dx * at, p.z - eye.z - dz * at) < 0.3 && eye.y + (1.8 - eye.y) * at < 2;
  });
}

function inside(p: { x: number; y: number }, c: Clear): boolean {
  return p.x > c.left && p.x < c.right && p.y > c.top && p.y < c.bottom;
}

describe("the director", () => {
  it("leaves the picture to the match camera while a match is played", () => {
    const set = new Stage();
    set.director.show(Take.Play);
    const eye = new Vector3();
    const way = new Quaternion();
    for (let i = 0; i < 600; i++) {
      for (let k = 0; k < 2; k++) set.court.step();
      set.rig.update(set.s, 1, FRAME);
      eye.copy(set.lens.position);
      way.copy(set.lens.quaternion);
      const { fov } = set.lens;
      set.director.update(set.s, 1, FRAME);
      expect(set.director.on).toBe(false);
      expect(set.lens.position.equals(eye)).toBe(true);
      expect(set.lens.quaternion.equals(way)).toBe(true);
      expect(set.lens.fov).toBe(fov);
    }
  });

  for (const [name, indoors, aspect, clear] of [
    ["on a phone", true, PHONE, MENU],
    ["on a wide screen", true, 16 / 9, WIDE_MENU],
    ["in the street", false, PHONE, MENU],
  ] as const) {
    describe(`behind the menu, ${name}`, () => {
      const set = new Stage(indoors, false, aspect);
      set.director.show(Take.Menu);
      Object.assign(set.director.clear, clear);
      const cuts: number[] = [];
      const last = new Vector3();
      let balls = 0;
      let held = 0;
      let peopled = 0;
      let lowest = 99;
      let bad = "";
      let jump = 0;
      for (let i = 0; i < 90 * 60; i++) {
        set.frame();
        const eye = set.lens.position;
        if (i === 0 || set.director.cut) cuts.push(i / 60);
        else jump = Math.max(jump, eye.distanceTo(last));
        last.copy(eye);
        lowest = Math.min(lowest, eye.y);
        if (indoors && standTop(eye.x, eye.z) > eye.y - 0.3) bad = `${eye.x}, ${eye.y}, ${eye.z}`;
        if (!indoors && (Math.abs(eye.x) > 11.6 || Math.abs(eye.z) > 16)) bad = `${eye.x}, ${eye.y}, ${eye.z}`;
        const { ball } = set.s;
        if (set.s.phase === MatchPhase.Live) {
          balls++;
          if (inside(set.seen(ball.x, ball.y, ball.z), clear)) held++;
        }
        // From the hair to the waist: the legs may be behind the page.
        const there = set.s.players.filter((p) => inside(set.seen(p.x, 1.95, p.z), clear) && inside(set.seen(p.x, 1, p.z), clear));
        if (there.length >= 3) peopled++;
      }

      it("never goes among the seats, through the fence or down to the floor", () => {
        expect(bad).toBe("");
        expect(lowest).toBeGreaterThan(0.7);
      });

      it("keeps the ball where no page covers it", () => {
        expect(balls).toBeGreaterThan(1000);
        // A shot goes up behind the letters.
        expect(held / balls).toBeGreaterThan(clear === MENU ? 0.8 : 0.85);
      });

      it("shows men, and not an empty floor or half of somebody's head", () => {
        expect(peopled / (90 * 60)).toBeGreaterThan(clear === MENU ? 0.8 : 0.6);
      });

      it("shows several places, each for long enough to take in, and glides within each", () => {
        expect(cuts.length).toBeGreaterThan(7);
        for (let i = 1; i < cuts.length; i++) {
          const long = (cuts[i] ?? 0) - (cuts[i - 1] ?? 0);
          expect(long).toBeGreaterThan(4.5);
          expect(long).toBeLessThan(12.5);
        }
        expect(jump).toBeLessThan(0.3);
      });
    });
  }

  for (const [name, indoors, aspect, clear] of [
    ["on a phone", true, PHONE, MENU],
    ["at the beach", false, PHONE, MENU],
    ["on a wide screen", true, 16 / 9, WIDE_MENU],
  ] as const) {
    it(`behind the menu, ${name}, stays in one place and only turns with the play for somebody who asked for less motion`, () => {
      const set = new Stage(indoors, true, aspect);
      set.director.show(Take.Menu);
      Object.assign(set.director.clear, clear);
      const home = new Vector3();
      let cuts = 0;
      let peopled = 0;
      let turned = 0;
      let zoomed = 0;
      const way = new Quaternion();
      for (let i = 0; i < 60 * 60; i++) {
        const { fov } = set.lens;
        way.copy(set.lens.quaternion);
        set.frame();
        if (set.director.cut) cuts++;
        if (i === 0) home.copy(set.lens.position);
        else {
          turned = Math.max(turned, way.angleTo(set.lens.quaternion) / FRAME);
          zoomed = Math.max(zoomed, Math.abs(set.lens.fov - fov));
        }
        expect(set.lens.position.distanceTo(home)).toBeLessThan(1e-6);
        const there = set.s.players.filter((p) => inside(set.seen(p.x, 1.95, p.z), clear) && inside(set.seen(p.x, 1, p.z), clear));
        if (there.length >= 3) peopled++;
      }
      expect(cuts).toBe(1);
      expect(zoomed).toBeLessThan(1e-6);
      // A head that turns to follow it, and not a whip.
      expect(MathUtils.radToDeg(turned)).toBeLessThan(45);
      expect(peopled / (60 * 60)).toBeGreaterThan(clear === MENU ? 0.75 : 0.5);
    });
  }

  it("opens a match on the board under the roof and comes down to the match camera in one move", () => {
    const set = new Stage();
    set.director.show(Take.Opening);
    set.frame(false);
    // The board over the court is what the first picture is of.
    expect(set.director.holding).toBe(true);
    const board = set.seen(0, (CUBE.low + CUBE.high) / 2, 0);
    expect(board.x).toBeCloseTo(0.5, 1);
    expect(Math.abs(board.y - 0.36)).toBeLessThan(0.1);
    const eye = new Vector3().copy(set.lens.position);
    const way = new Quaternion().copy(set.lens.quaternion);
    let frames = 0;
    let furthest = 0;
    let turned = 0;
    for (; set.director.on && frames < 400; frames++) {
      set.frame(!set.director.holding);
      furthest = Math.max(furthest, eye.distanceTo(set.lens.position));
      turned = Math.max(turned, MathUtils.radToDeg(way.angleTo(set.lens.quaternion)));
      expect(standTop(set.lens.position.x, set.lens.position.z)).toBeLessThan(set.lens.position.y - 0.3);
      eye.copy(set.lens.position);
      way.copy(set.lens.quaternion);
    }
    expect(frames / 60).toBeGreaterThan(2);
    expect(frames / 60).toBeLessThan(3.5);
    expect(furthest).toBeLessThan(0.3);
    expect(turned).toBeLessThan(1.2);
    // It gets there as the teams are set, not after play has begun.
    expect(set.s.phase).toBe(MatchPhase.Reset);
    expect(set.s.tick).toBeGreaterThan(START_TICKS - 40);
    // And it leaves nothing of its own behind.
    set.frame(false);
    const own = new PerspectiveCamera(58, PHONE, 0.1, 200);
    own.copy(set.lens);
    own.clearViewOffset();
    expect(own.projectionMatrix.equals(set.lens.projectionMatrix)).toBe(true);
  });

  // The page puts the name of the match under it, and its goals under that (match.css, goals.css): from 0.48 of the height on a small phone.
  for (const [name, aspect, head] of [
    ["a tall phone", PHONE, 0.09],
    ["a phone in its browser", 390 / 664, 0.11],
    ["a small phone in its browser", 375 / 553, 0.14],
    ["a wide screen", 16 / 9, 0.1],
  ] as const) {
    it(`has the whole board in the upper half of the picture, above what the page says, on ${name}`, () => {
      const set = new Stage(true, false, aspect);
      set.director.clear.top = head;
      const whole = (): void => {
        const front = Math.sign(set.lens.position.z) * CUBE.z;
        for (const x of [-CUBE.x, CUBE.x]) {
          expect(set.seen(x, CUBE.high, front).y).toBeGreaterThan(0);
          expect(set.seen(x, CUBE.low, front).y).toBeCloseTo(0.45, 1);
          expect(set.seen(x, CUBE.low, front).y).toBeLessThan(0.485);
          expect(Math.abs(set.seen(x, CUBE.low, front).x - 0.5)).toBeLessThan(0.48);
        }
      };
      set.director.show(Take.Opening);
      for (let i = 0; i < 50; i++) {
        set.frame(false);
        whole();
      }
      // And so at half time.
      set.director.show(Take.Play);
      set.s.phase = MatchPhase.Break;
      set.s.phaseT = BREAK_TICKS;
      let shown = 0;
      for (let i = 0; i < 180; i++) {
        set.frame(false);
        if (!set.director.on) continue;
        shown++;
        whole();
      }
      expect(shown).toBeGreaterThan(90);
    });
  }

  it("skips the opening for somebody who taps", () => {
    const set = new Stage();
    set.director.show(Take.Opening);
    for (let i = 0; i < 20; i++) set.frame(false);
    set.director.skip();
    expect(set.director.holding).toBe(false);
    set.frame();
    expect(set.director.on).toBe(false);
  });

  it("gives way to a match that has begun without it, as one does on a page that was away", () => {
    const set = new Stage();
    set.director.show(Take.Opening);
    for (let i = 0; i < 20; i++) set.frame(false);
    expect(set.director.on).toBe(true);
    // Nothing was drawn for the next nine seconds, and the match went on.
    while (set.s.phase !== MatchPhase.Live) set.court.step();
    set.frame();
    expect(set.director.on).toBe(false);
    set.frame();
    expect(set.director.on).toBe(false);
  });

  it("holds nothing up, and moves nothing about, for somebody who has asked for less motion", () => {
    const set = new Stage(true, true);
    set.director.show(Take.Opening);
    expect(set.director.holding).toBe(false);
    for (let i = 0; i < 1200; i++) {
      set.frame();
      expect(set.director.on).toBe(false);
    }
  });

  it("looks up at the board at half time, and is back behind the ball for the second half", () => {
    const set = new Stage();
    set.director.show(Take.Play);
    const { s } = set;
    for (let i = 0; i < 400; i++) set.frame();
    s.clock = 1;
    for (let i = 0; i < 600 && s.phase !== MatchPhase.Break; i++) set.frame();
    expect(s.phase).toBe(MatchPhase.Break);
    // A moment to see the last of the half where it happened.
    expect(set.director.on).toBe(false);
    let shown = 0;
    for (let i = 0; i < BREAK_TICKS; i++) {
      if (s.phase !== MatchPhase.Break) break;
      set.frame();
      if (!set.director.on || s.phase !== MatchPhase.Break) continue;
      shown++;
      const board = set.seen(0, (CUBE.low + CUBE.high) / 2, 0);
      expect(Math.abs(board.x - 0.5)).toBeLessThan(0.2);
      expect(Math.abs(board.y - 0.5)).toBeLessThan(0.25);
    }
    expect(shown / 60).toBeGreaterThan(1.8);
    const last = new Vector3().copy(set.lens.position);
    let furthest = 0;
    for (let i = 0; i < 300 && s.phase !== MatchPhase.Live; i++) {
      set.frame();
      furthest = Math.max(furthest, last.distanceTo(set.lens.position));
      last.copy(set.lens.position);
    }
    expect(furthest).toBeLessThan(0.4);
    expect(set.director.on).toBe(false);
  });

  it("goes from a replay at half time to the board in one cut", () => {
    const set = new Stage();
    set.director.show(Take.Play);
    const { s } = set;
    for (let i = 0; i < 300; i++) set.frame();
    s.phase = MatchPhase.Break;
    s.phaseT = BREAK_TICKS;
    set.director.expecting = true;
    for (let i = 0; i < 90; i++) set.frame(false);
    // It waits for the replay where it is.
    expect(set.director.on).toBe(false);
    const p = s.players[2];
    set.director.expecting = false;
    set.director.roll({ kind: Roll.Ring, at: s.tick + 60, let: s.tick + 20, by: 2, x: 0, y: 3, z: -HOOP_Z, fromX: p?.x ?? 0, fromZ: p?.z ?? 0 }, 0);
    set.director.scout(s);
    for (let i = 0; i < 60; i++) set.frame(false);
    expect(set.lens.position.y).toBeLessThan(4);
    set.director.show(Take.Play);
    set.frame(false);
    expect(set.lens.position.y).toBeGreaterThan(10);
    expect(set.director.cut).toBe(true);
    set.frame(false);
    expect(set.director.cut).toBe(false);
  });

  it("puts whoever won it, from the front, in the part the results leave clear", () => {
    // In some of these they are in a crowd as it ends, and there is no way to them but over the heads.
    for (let seed = 1; seed < 18; seed++) {
      const set = ended(seed);
      const { s } = set;
      expect(s.winner).toBe(seed % 2);
      let hidden = 0;
      for (let i = 0; i < 240; i++) {
        set.frame();
        const hero = s.players[set.director.hero];
        expect(hero?.team).toBe(s.winner);
        if (!hero) continue;
        const head = set.seen(hero.x, 1.75, hero.z);
        expect(inside(head, RESULTS)).toBe(true);
        // From in front, or well round to one side when that is the only clear view, even while they turn to watch the ball roll by, and near enough to know the face.
        const dx = set.lens.position.x - hero.x;
        const dz = set.lens.position.z - hero.z;
        const far = Math.hypot(dx, dz);
        expect((dx * hero.fx + dz * hero.fz) / far).toBeGreaterThan(i < 5 ? 0.5 : 0.1);
        expect(far).toBeLessThan(5);
        // Nobody stands in between, or not for long.
        if (hiding(s, set.lens.position, set.director.hero, set.director.out)) hidden++;
        else hidden = 0;
        expect(hidden).toBeLessThan(i < 5 ? 1 : 40);
      }
    }
  });

  // It goes slowly to and fro in front of them for as long as the results are up. Somebody who had been standing beside it all along
  // came into the picture like that, an arm from top to bottom of it. These are matches in which one did, for seconds.
  it.each([
    ["on a phone", RESULTS, PHONE, [1, 6, 8, 10, 15, 20, 25, 33]],
    ["on a phone, with stars on the page", STARS, PHONE, [1, 6, 8, 10, 15, 20, 25, 33, 39, 44, 45, 55]],
    ["on a wide screen", WIDE_MENU, 16 / 9, [6, 8, 10, 15, 17, 20, 22, 24, 25, 27]],
  ])("keeps clear of everybody else for as long as the results are up, %s", (_, clear, aspect, seeds) => {
    let walls = 0;
    let frames = 0;
    let cuts = 0;
    for (const seed of seeds) {
      const set = ended(seed, clear, aspect);
      const { s, director } = set;
      let on = 0;
      for (let i = 0; i < 26 * 60; i++) {
        set.frame();
        frames++;
        if (i > 0 && director.cut) cuts++;
        on = walled(set) > 0.02 ? on + 1 : 0;
        if (on > 0) walls++;
        // Whoever walks by is there for a moment. Then it is looked at from somewhere else.
        expect(on, `match ${seed}, ${(i / 60).toFixed(1)} seconds in, ${s.players.length} players`).toBeLessThan(45);
      }
    }
    expect(walls / frames).toBeLessThan(0.01);
    // It does not jump about for that.
    expect(cuts / seeds.length).toBeLessThan(1);
  });

  it("settles on a cut who stands too near the lens to be drawn, and nobody goes anywhere from then on", () => {
    let left = 0;
    for (const seed of [1, 11, 20, 40, 54]) {
      const set = ended(seed, STARS);
      const { s, director } = set;
      expect(director.out).toBe(0);
      let was = 0;
      let stood = "";
      for (let i = 0; i < 20 * 60; i++) {
        set.frame();
        const places = s.players.map(({ x, z }) => `${x.toFixed(2)},${z.toFixed(2)}`).join(" ");
        if (!director.cut) expect([director.out, places], `match ${seed}, ${(i / 60).toFixed(1)} seconds in`).toEqual([was, stood]);
        was = director.out;
        stood = places;
        expect((was >> director.hero) & 1).toBe(0);
      }
      for (let i = 0; i < s.players.length; i++) left += (was >> i) & 1;
    }
    expect(left).toBeGreaterThan(5);
  });

  it("has everybody back in the next picture", () => {
    for (const take of [Take.Play, Take.Teams, Take.Crown]) {
      const set = ended(54, STARS);
      set.frame();
      expect(set.director.out).not.toBe(0);
      set.director.show(take);
      set.frame();
      expect(set.director.out, `take ${take}`).toBe(0);
    }
  });

  it("rather comes nearer to a winner than goes so far round that their face is not seen", () => {
    let faces = 0;
    let frames = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const set = ended(seed, STARS);
      for (let i = 0; i < 240; i++) {
        set.frame();
        frames++;
        if (aside(set) < 0.8) faces++;
      }
    }
    expect(faces / frames).toBeGreaterThan(0.9);
  });

  describe("after a big basket", () => {
    /** Plays matches in which every basket is a big one, and calls `see` for every picture that is the scorer's. */
    const watch = (seeds: number | readonly number[], see: (set: Stage, frame: number, first: boolean) => void, aspect = PHONE, before?: (set: Stage) => void): number => {
      let times = 0;
      for (const seed of typeof seeds === "number" ? Array.from({ length: seeds }, (_, i) => i + 1) : seeds) {
        const set = new Stage(true, false, aspect, seed);
        const { s, director } = set;
        director.show(Take.Play);
        Object.assign(director.clear, { left: 0, top: 0.15, right: 1, bottom: 1 });
        director.closeUps = true;
        before?.(set);
        let on = 0;
        for (let i = 0; i < 9000 && s.phase !== MatchPhase.Over; i++) {
          if (s.last.kind === Play.Make && s.last.points === 2) s.last.points = 3;
          set.frame();
          director.me = s.last.team;
          if (director.starring) {
            if (on === 0) times++;
            see(set, on++, on === 1);
          } else on = 0;
        }
      }
      return times;
    };

    it("goes to whoever scored, near enough to know the face, and nobody stands between", () => {
      let hidden = 0;
      let whole = 0;
      let turned = 0;
      const times = watch(6, (set) => {
        if (!set.director.whole) return;
        const { s, lens } = set;
        const p = s.players[s.last.by];
        if (!p) return;
        whole++;
        expect(set.director.star.who).toBe(s.last.by);
        const eye = lens.position;
        expect(Math.hypot(eye.x - p.x, eye.z - p.z)).toBeLessThan(4.4);
        expect(Math.hypot(eye.x - p.x, eye.z - p.z)).toBeGreaterThan(1.8);
        expect(standTop(eye.x, eye.z)).toBeLessThan(eye.y - 0.3);
        const head = set.seen(p.x, 1.8, p.z);
        expect(head.x).toBeGreaterThan(0.2);
        expect(head.x).toBeLessThan(0.8);
        expect(head.y).toBeGreaterThan(0.16);
        expect(head.y).toBeLessThan(0.55);
        // The arms go up, and are not cut off.
        expect(set.seen(p.x, 2.3, p.z).y).toBeGreaterThan(0.03);
        if (hiding(s, eye, s.last.by, set.director.out)) hidden++;
        // The body is drawn turned to the way it goes, whichever way the match has it look.
        const speed = Math.hypot(p.vx, p.vz);
        const far = Math.hypot(eye.x - p.x, eye.z - p.z);
        if (speed < 0.6 || ((eye.x - p.x) * p.vx + (eye.z - p.z) * p.vz) / far / speed > 0.2) turned++;
      });
      expect(times).toBeGreaterThan(12);
      expect(whole / times / 60).toBeGreaterThan(0.9);
      expect(hidden / whole).toBeLessThan(0.01);
      expect(turned / whole).toBeGreaterThan(0.97);
    });

    it("keeps the whole of them in a wide picture too", () => {
      const times = watch(2, (set) => {
        if (!set.director.whole) return;
        const p = set.s.players[set.s.last.by];
        if (!p) return;
        const head = set.seen(p.x, 1.8, p.z);
        expect(head.x).toBeGreaterThan(0.3);
        expect(head.x).toBeLessThan(0.7);
        expect(head.y).toBeGreaterThan(0.12);
        expect(head.y).toBeLessThan(0.55);
      }, 16 / 9);
      expect(times).toBeGreaterThan(3);
    });

    it("cuts to it once and back once, goes smoothly along with them in between, and leaves time before the ball is in play", () => {
      const last = new Vector3();
      const way = new Quaternion();
      let left = 999;
      const times = watch(4, (set, _, first) => {
        const { lens, director, s } = set;
        expect(director.whole).toBe(true);
        expect(director.cut).toBe(first);
        if (!first) {
          expect(last.distanceTo(lens.position)).toBeLessThan(0.3);
          expect(MathUtils.radToDeg(way.angleTo(lens.quaternion))).toBeLessThan(4);
        }
        last.copy(lens.position);
        way.copy(lens.quaternion);
        expect(s.phase).toBe(MatchPhase.Reset);
        left = Math.min(left, s.phaseT);
      });
      expect(times).toBeGreaterThan(8);
      expect(left).toBeGreaterThan(95);
    });

    it("settles on the cut who is not drawn, whoever is near the lens or will be, and never the scorer", () => {
      let out = 0;
      let left = 0;
      const times = watch(6, ({ director }, _, first) => {
        if (first) {
          out = director.out;
          for (let i = 0; i < 10; i++) left += (out >> i) & 1;
        }
        expect(director.out).toBe(out);
        expect((out >> director.star.who) & 1).toBe(0);
      });
      expect(left / times).toBeGreaterThan(3);
      expect(left / times).toBeLessThan(8);
    });

    it("goes along with them and does not go round them", () => {
      let round = 0;
      let was = 0;
      const times = watch(6, ({ s, lens, director }, _, first) => {
        const p = s.players[director.star.who];
        if (!p) return;
        const from = Math.atan2(lens.position.x - p.x, lens.position.z - p.z);
        if (!first) round += Math.abs(Math.atan2(Math.sin(from - was), Math.cos(from - was)));
        was = from;
      });
      expect(MathUtils.radToDeg(round / times)).toBeLessThan(22);
    });

    // They have two metres to walk, and the match has them look back over their shoulder all the while.
    it("stays in front of somebody who has only a few steps to go, and never swings round to their back", () => {
      let short = 0;
      let way = 0;
      let walks = false;
      watch([7, 10, 11, 15], ({ s, lens, director }, _, first) => {
        const p = s.players[director.star.who];
        if (!p) return;
        if (first) {
          way = Math.atan2(p.markX - p.x, p.markZ - p.z);
          walks = Math.hypot(p.markX - p.x, p.markZ - p.z) < 3;
          if (walks) short++;
        }
        if (!walks) return;
        const from = Math.atan2(lens.position.x - p.x, lens.position.z - p.z) - way;
        expect(Math.abs(MathUtils.radToDeg(Math.atan2(Math.sin(from), Math.cos(from))))).toBeLessThan(75);
      });
      expect(short).toBeGreaterThan(3);
    });

    it("says so when it cuts back, and leaves nothing of its own behind", () => {
      const set = new Stage();
      const { s, director } = set;
      director.show(Take.Play);
      director.closeUps = true;
      let was = false;
      let backs = 0;
      for (let i = 0; i < 9000 && s.phase !== MatchPhase.Over; i++) {
        if (s.last.kind === Play.Make && s.last.points === 2) s.last.points = 3;
        set.frame();
        director.me = s.last.team;
        if (was && !director.starring) {
          backs++;
          expect(director.cut).toBe(true);
          expect(director.out).toBe(0);
          const own = new PerspectiveCamera(58, PHONE, 0.1, 200);
          own.copy(set.lens);
          own.clearViewOffset();
          expect(own.projectionMatrix.equals(set.lens.projectionMatrix)).toBe(true);
          set.frame();
          expect(director.cut).toBe(false);
        }
        was = director.starring;
      }
      expect(backs).toBeGreaterThan(2);
    });

    it("goes up with whoever leaps for joy", () => {
      const heads: number[] = [];
      for (const crown of [2, 2.6]) {
        let seen = Number.NaN;
        watch(1, (set, frame) => {
          set.director.crown = crown;
          const p = set.s.players[set.s.last.by];
          if (p && frame === 60 && Number.isNaN(seen)) seen = set.seen(p.x, crown, p.z).y;
        });
        heads.push(seen);
      }
      expect(heads[0]).toBeGreaterThan(0.2);
      expect(heads[1]).toBeGreaterThan(0.14);
    });

    it("stays with the match when the page does not want it, or somebody has asked for less motion", () => {
      expect(watch(2, () => undefined, PHONE, (set) => (set.director.closeUps = false))).toBe(0);
      const set = new Stage(true, true);
      set.director.show(Take.Play);
      set.director.closeUps = true;
      for (let i = 0; i < 6000 && set.s.phase !== MatchPhase.Over; i++) {
        if (set.s.last.points === 2) set.s.last.points = 3;
        set.director.me = set.s.last.team;
        set.frame();
        expect(set.director.on).toBe(false);
      }
    });

    it("is over at a touch, but not at one that belonged to the play before it", () => {
      const lengths: number[] = [];
      for (const touch of [4, 40, 999]) {
        let most = 0;
        watch(1, (set, frame) => {
          if (frame === touch) set.director.skip();
          most = Math.max(most, frame);
        });
        lengths.push(most);
      }
      expect(lengths[0]).toBe(lengths[2]);
      expect(lengths[1]).toBeLessThan((lengths[2] ?? 0) - 20);
    });
  });

  it("does not draw a basket it is looking past from behind", () => {
    const set = new Stage();
    set.director.show(Take.Menu);
    Object.assign(set.director.clear, MENU);
    for (let i = 0; i < 60 * 60; i++) {
      set.frame();
      const eye = set.lens.position;
      for (const sign of [-1, 1]) {
        const behind = sign * eye.z > HOOP_Z + 1.6 && Math.abs(eye.x) < 1.2;
        if (behind) expect(set.director.inTheWay(sign)).toBe(true);
        if (sign * eye.z < HOOP_Z - 1) expect(set.director.inTheWay(sign)).toBe(false);
      }
    }
  });
});

/**
 * Every play worth showing again in a few whole matches between computers, for one side and then the other, with the camera's work on each.
 * With `jumpers` it is every jump shot that went in instead, whenever that was.
 */
function filmed(aspect: number, indoors: boolean, seeds: readonly number[], jumpers = false): { play: Highlight; frames: Shown[] }[] {
  const out: { play: Highlight; frames: Shown[] }[] = [];
  for (const seed of seeds) {
    const m = new Match(seed, FIVE_WATCH);
    const replay = new Replay();
    replay.follow(m, seed % 2);
    const lens = new PerspectiveCamera(58, aspect, 0.1, 200);
    const director = new Director(lens, indoors, false);
    for (let i = 0; i < 40000 && m.state.phase !== MatchPhase.Over; i++) {
      m.step();
      replay.watch();
      if (jumpers) {
        const e = m.events.items.slice(0, m.events.count).find((one) => one.type === EventType.Score && one.strength > 1);
        const inside = finishes(m.state.players[e?.by ?? -1]?.kind ?? Kind.Jumper);
        // As if each of them had been worth it.
        if (e && !inside) (replay as unknown as { note(kind: Roll, e: SimEvent, s: MatchState, when: number): void }).note(Roll.Far, e, m.state, 0);
        else if (e) replay.end();
      }
      m.events.count = 0;
      if (!replay.roll()) continue;
      const play = { ...replay.play };
      // Those from right under the ring are filmed like a lay-up.
      if (jumpers && (play.kind !== Roll.Far || Math.hypot(play.fromX, Math.abs(play.fromZ) - HOOP_Z) < 1.9)) {
        replay.end();
        continue;
      }
      const frames: Shown[] = [];
      while (replay.on) {
        replay.update(FRAME, () => {});
        if (replay.cut && replay.showing) {
          director.roll(replay.play, m.state.players[play.by]?.team ?? 0);
          replay.scout((s) => director.scout(s));
        }
        if (!replay.showing) continue;
        const s = replay.state;
        director.update(s, replay.alpha, FRAME);
        lens.updateMatrixWorld();
        const by = s.players[play.by];
        const see = (x: number, y: number, z: number): { x: number; y: number } => {
          at.set(x, y, z).project(lens);
          return { x: at.x / 2 + 0.5, y: 0.5 - at.y / 2 };
        };
        const eye = lens.position.clone();
        const sign = Math.sign(play.z) || 1;
        frames.push({
          tick: s.tick,
          cut: director.cut,
          eye,
          way: lens.quaternion.clone(),
          fov: lens.fov,
          ball: see(s.ball.x, s.ball.y, s.ball.z),
          ring: see(0, RIM_HEIGHT, sign * HOOP_Z),
          who: see(by?.x ?? 0, 1.5, by?.z ?? 0),
          hidden: behindSomebody(s, eye, s.ball, play.by),
          close: s.players.reduce((least, p, i) => {
            const near = Math.hypot(p.x - eye.x, p.z - eye.z);
            const ahead = at.set(p.x - eye.x, 0, p.z - eye.z).dot(new Vector3(0, 0, -1).applyQuaternion(lens.quaternion)) > -0.2;
            return i !== play.by && ahead ? Math.min(least, near) : least;
          }, 99),
        });
      }
      out.push({ play, frames });
    }
  }
  return out;
}

interface Shown {
  tick: number;
  /** It is the first from a new place. */
  cut: boolean;
  eye: Vector3;
  way: Quaternion;
  fov: number;
  ball: { x: number; y: number };
  ring: { x: number; y: number };
  who: { x: number; y: number };
  hidden: boolean;
  /** Metres to the nearest player in front of it who is not the one it is about. */
  close: number;
}

/** Whether a body stands on the straight line to the ball. Whoever it is about may. */
function behindSomebody(s: MatchState, eye: Vector3, to: { x: number; y: number; z: number }, by: number): boolean {
  for (let k = 0.02; k < 0.98; k += 0.02) {
    const y = eye.y + (to.y - eye.y) * k;
    if (y > 2) continue;
    const x = eye.x + (to.x - eye.x) * k;
    const z = eye.z + (to.z - eye.z) * k;
    if (s.players.some((p, i) => i !== by && Math.hypot(p.x - x, p.z - z) < 0.24)) return true;
  }
  return false;
}

describe("a replay's camera", () => {
  const WHOLE: Clear = { left: 0.03, top: 0.03, right: 0.97, bottom: 0.97 };
  for (const [name, aspect, indoors] of [
    ["on a phone", PHONE, true],
    ["on a wide screen", 16 / 9, true],
    ["in the street", PHONE, false],
  ] as const) {
    describe(name, () => {
      const all = filmed(aspect, indoors, [3, 4, 8, 11, 12, 13, 15, 16]);

      it("has something to show", () => {
        expect(all.length).toBeGreaterThan(5);
        expect(new Set(all.map((r) => r.play.kind)).size).toBeGreaterThan(2);
      });

      it("stands on the floor, clear of the seats and the fence", () => {
        for (const { frames } of all) {
          for (const { eye } of frames) {
            expect(eye.y).toBeGreaterThan(0.5);
            expect(eye.y).toBeLessThan(4);
            if (indoors) expect(standTop(eye.x, eye.z)).toBeLessThan(eye.y - 0.3);
            else {
              expect(Math.abs(eye.x)).toBeLessThan(11.6);
              expect(Math.abs(eye.z)).toBeLessThan(16);
            }
          }
        }
      });

      it("moves like a camera somebody is holding: no jumps and no whips", () => {
        for (const { play, frames } of all) {
          for (let i = 1; i < frames.length; i++) {
            const a = frames[i - 1] as Shown;
            const b = frames[i] as Shown;
            const what = `kind ${play.kind} at ${b.tick - play.at}`;
            if (b.cut && play.kind === Roll.Far) continue;
            expect(b.cut, what).toBe(false);
            expect(a.eye.distanceTo(b.eye), what).toBeLessThan(0.08);
            expect(MathUtils.radToDeg(a.way.angleTo(b.way)), what).toBeLessThan(2.6);
            expect(Math.abs(a.fov - b.fov), what).toBeLessThan(1.2);
          }
        }
      });

      it("has the moment itself in the picture: the ball, and the ring if that is where it was", () => {
        for (const { play, frames } of all) {
          for (const f of frames) {
            const since = f.tick - play.at;
            const what = `kind ${play.kind} at ${since}`;
            if (since > -26 && since < 6) expect(inside(f.ball, WHOLE), `${what}: ball ${f.ball.x.toFixed(2)}, ${f.ball.y.toFixed(2)}`).toBe(true);
            if (play.kind !== Roll.Block && since > -14 && since < 40) expect(inside(f.ring, WHOLE), `${what}: ring ${f.ring.x.toFixed(2)}, ${f.ring.y.toFixed(2)}`).toBe(true);
            // Whoever it is about is there from the start of it.
            if (play.kind === Roll.Ring && since < -20) expect(inside(f.who, WHOLE), `${what}: who ${f.who.x.toFixed(2)}, ${f.who.y.toFixed(2)}`).toBe(true);
          }
        }
      });

      it("finds a clear view of it, as far as there is one", () => {
        let blocked = 0;
        let looked = 0;
        for (const { play, frames } of all) {
          for (const f of frames) {
            if (Math.abs(f.tick - play.at) > 25) continue;
            looked++;
            if (f.hidden) blocked++;
          }
        }
        expect(blocked / looked).toBeLessThan(0.1);
      });

      it("has nobody walk through the lens", () => {
        let bad = 0;
        let looked = 0;
        let worst = 99;
        for (const { frames } of all) {
          for (const f of frames) {
            looked++;
            if (f.close < 1.7) bad++;
            worst = Math.min(worst, f.close);
          }
        }
        expect(bad / looked, `nearest ${worst.toFixed(2)} m`).toBeLessThan(0.02);
      });

      describe("on a long shot", () => {
        const far = filmed(aspect, indoors, [3, 5, 7, 8, 9, 11], true);
        const tell = (play: Highlight, f: Shown): string => `from ${play.fromX.toFixed(1)}, ${play.fromZ.toFixed(1)}, ${f.tick - play.let} after it was let go and ${f.tick - play.at} from the ring`;

        it("goes over from whoever takes it to where it is going, once, as it leaves the hand", () => {
          expect(far.length).toBeGreaterThan(5);
          let twice = 0;
          for (const { play, frames } of far) {
            const cuts = frames.filter((f, i) => i > 0 && f.cut);
            expect(cuts.length).toBeLessThan(2);
            for (const f of cuts) {
              twice++;
              expect(f.tick - play.let, tell(play, f)).toBeGreaterThan(2);
              expect(f.tick - play.let, tell(play, f)).toBeLessThan(18);
            }
          }
          // Unless nobody can be seen from the front for all the others.
          expect(twice / far.length).toBeGreaterThan(0.6);
        });

        it("has whoever takes it in the picture until then, and the ring all the way from there", () => {
          for (const { play, frames } of far) {
            const cut = frames.findIndex((f, i) => i > 0 && f.cut);
            frames.forEach((f, i) => {
              if (i < cut) expect(inside(f.who, WHOLE), `who ${tell(play, f)}`).toBe(true);
              if (cut >= 0 ? i >= cut : f.tick > play.let + 12) {
                expect(inside(f.ring, WHOLE), `ring ${f.ring.x.toFixed(2)}, ${f.ring.y.toFixed(2)} ${tell(play, f)}`).toBe(true);
                if (f.tick < play.at + 6) expect(inside(f.ball, WHOLE), `ball ${f.ball.x.toFixed(2)}, ${f.ball.y.toFixed(2)} ${tell(play, f)}`).toBe(true);
              }
            });
          }
        });

        it("never looks up into the roof after the ball", () => {
          for (const { play, frames } of far) {
            for (const f of frames) {
              const up = MathUtils.radToDeg(Math.asin(new Vector3(0, 0, -1).applyQuaternion(f.way).y));
              expect(up, tell(play, f)).toBeLessThan(26);
            }
          }
        });

        it("stays on the same side of it, so that the ball never turns round in the air", () => {
          for (const { play, frames } of far) {
            const cut = frames.findIndex((f, i) => i > 0 && f.cut);
            if (cut < 0) continue;
            const side = (eye: Vector3): number => Math.sign((0 - play.fromX) * (eye.z - play.fromZ) - (Math.sign(play.z) * HOOP_Z - play.fromZ) * (eye.x - play.fromX));
            expect(side((frames[cut] as Shown).eye), tell(play, frames[cut] as Shown)).toBe(side((frames[cut - 1] as Shown).eye));
          }
        });
      });

      it("does not take every one from the same side", () => {
        const sides = new Set(all.map(({ play, frames }) => `${play.kind}|${Math.sign(frames[0]?.eye.x ?? 0)}`));
        expect(sides.size).toBeGreaterThan(3);
      });
    });
  }
});

describe("the picture of the two captains", () => {
  /** What the page where the teams are chosen leaves clear, on a phone, on a short one and on a wide screen. */
  const PAGES: readonly (readonly [name: string, aspect: number, clear: Clear])[] = [
    ["a phone", PHONE, { left: 0, top: 0.09, right: 1, bottom: 0.55 }],
    ["a short phone", 360 / 640, { left: 0, top: 0.1, right: 1, bottom: 0.4 }],
    ["a tablet", 768 / 1024, { left: 0, top: 0.08, right: 1, bottom: 0.6 }],
    ["a wide screen", 1280 / 720, { left: 0, top: 0, right: 0.32, bottom: 1 }],
  ];

  it("has both of them beside or above the page, from the hair to the number on the shirt", () => {
    for (const [name, aspect, clear] of PAGES) {
      const set = new Stage(true, false, aspect);
      Object.assign(set.director.clear, clear);
      set.director.show(Take.Teams);
      const f = new FaceOff(5);
      const { half, all } = settingFor(clear, aspect, { half: 0, tall: 0, at: 0, all: false });
      // It says itself how far apart they are to stand, before it has been asked for a picture.
      expect(set.director.apart).toBe(half);
      f.stand(half);
      for (let i = 0; i < 900; i++) {
        f.step();
        set.director.update(f.state, 1, FRAME);
        if (i % 60 !== 0) continue;
        for (const side of [-1, 1]) {
          for (const y of [2.08, 1.25]) {
            const { x, y: down } = set.seen(side * half, y, 0);
            const strip = all ? (side < 0 ? [0, clear.right] : [1 - clear.right, 1]) : [0, 1];
            expect(x, `${name}, side ${side}`).toBeGreaterThan((strip[0] ?? 0) + 0.05);
            expect(x, `${name}, side ${side}`).toBeLessThan((strip[1] ?? 1) - 0.05);
            expect(down, `${name}, ${y} m up`).toBeGreaterThan(clear.top);
            expect(down, `${name}, ${y} m up`).toBeLessThan(clear.bottom);
          }
        }
      }
      expect(set.director.whole).toBe(true);
      expect(set.director.posing).toBe(true);
      set.director.show(Take.Menu);
      expect(set.director.posing).toBe(false);
    }
  });

  it("is cut to, and then only sways a little", () => {
    const set = new Stage();
    Object.assign(set.director.clear, PAGES[0]?.[2]);
    set.director.show(Take.Teams);
    const f = new FaceOff(5);
    const was = new Vector3();
    let least = 9;
    let most = -9;
    for (let i = 0; i < 1200; i++) {
      set.director.update(f.state, 1, FRAME);
      expect(set.director.cut).toBe(i === 0);
      if (i > 0) expect(set.lens.position.distanceTo(was)).toBeLessThan(0.004);
      was.copy(set.lens.position);
      least = Math.min(least, was.x);
      most = Math.max(most, was.x);
    }
    expect(most - least).toBeGreaterThan(0.1);
    expect(most - least).toBeLessThan(0.6);
  });

  it("is there, and still, for somebody who has asked for less motion", () => {
    const set = new Stage(true, true);
    Object.assign(set.director.clear, PAGES[0]?.[2]);
    set.director.show(Take.Teams);
    const f = new FaceOff(5);
    set.director.update(f.state, 1, FRAME);
    expect(set.director.whole).toBe(true);
    const was = set.lens.position.clone();
    for (let i = 0; i < 300; i++) set.director.update(f.state, 1, FRAME);
    expect(set.lens.position.distanceTo(was)).toBe(0);
    set.director.show(Take.Play);
    set.director.update(set.s, 1, FRAME);
    expect(set.director.on).toBe(false);
  });
});

describe("the picture of a ball that is looked at", () => {
  const PAGES: readonly (readonly [name: string, aspect: number, clear: Clear])[] = [
    ["a phone", PHONE, { left: 0, top: 0.1, right: 1, bottom: 0.52 }],
    ["a short phone", 360 / 640, { left: 0, top: 0.1, right: 1, bottom: 0.38 }],
    ["a tablet", 768 / 1024, { left: 0, top: 0.08, right: 1, bottom: 0.6 }],
    ["a wide screen", 1280 / 720, { left: 0, top: 0, right: 0.5, bottom: 1 }],
  ];

  it("has it large in the middle of what the page leaves clear, and all of it", () => {
    for (const [name, aspect, clear] of PAGES) {
      const set = new Stage(true, false, aspect);
      Object.assign(set.director.clear, clear);
      set.director.show(Take.Ball);
      const show = new BallShow(5);
      show.bring(["cobras", "frost"]);
      for (let i = 0; i < 900; i++) {
        show.step();
        set.director.update(show.state, 1, FRAME);
        if (i % 60 !== 0) continue;
        const left = set.seen(-BALL_RADIUS * Math.cos(SEEN_FROM), HANGS, BALL_RADIUS * Math.sin(SEEN_FROM)).x;
        const right = set.seen(BALL_RADIUS * Math.cos(SEEN_FROM), HANGS, -BALL_RADIUS * Math.sin(SEEN_FROM)).x;
        const top = set.seen(0, HANGS + BALL_RADIUS, 0).y;
        const foot = set.seen(0, HANGS - BALL_RADIUS, 0).y;
        const wide = clear.right - clear.left;
        const tall = clear.bottom - clear.top;
        expect(left - clear.left, name).toBeGreaterThan(0.12 * wide);
        expect(clear.right - right, name).toBeGreaterThan(0.12 * wide);
        expect(top - clear.top, name).toBeGreaterThan(0.12 * tall);
        expect(clear.bottom - foot, name).toBeGreaterThan(0.12 * tall);
        // It is what the picture is of.
        expect(Math.max((right - left) / wide, (foot - top) / tall), name).toBeGreaterThan(0.42);
        // The two nearest of those behind it look out from under it, one on either side, and not from behind it.
        const faces = show.state.players.slice(0, 5).map((p) => set.seen(p.x, 1.82, p.z));
        const size = (foot - top) / 2;
        const clearOf = faces.filter((f) => f.x > clear.left && f.x < clear.right && Math.hypot((f.x - (left + right) / 2) * aspect, f.y - (top + foot) / 2) > size + 0.015);
        expect(clearOf.length, name).toBeGreaterThanOrEqual(2);
      }
      expect(set.director.whole).toBe(true);
    }
  });

  it("is there, and still, for somebody who has asked for less motion", () => {
    const set = new Stage(true, true);
    Object.assign(set.director.clear, PAGES[0]?.[2]);
    set.director.show(Take.Ball);
    const show = new BallShow(5);
    show.bring(["cobras", "frost"], true);
    set.director.update(show.state, 1, FRAME);
    expect(set.director.whole).toBe(true);
    const was = set.lens.position.clone();
    for (let i = 0; i < 300; i++) set.director.update(show.state, 1, FRAME);
    expect(set.lens.position.distanceTo(was)).toBe(0);
    set.director.show(Take.Play);
    set.director.update(set.s, 1, FRAME);
    expect(set.director.on).toBe(false);
  });

  it("has nobody pose for it: they look at the ball", () => {
    const set = new Stage();
    set.director.show(Take.Ball);
    expect(set.director.posing).toBe(false);
  });
});

describe("the picture of the cup being handed over", () => {
  /** What its page leaves clear on a phone, and on a wide screen, where the button is at the foot as well. */
  const PAGE: Clear = { left: 0, top: 0.2, right: 1, bottom: 0.86 };
  const WIDE_PAGE: Clear = { left: 0, top: 0.24, right: 1, bottom: 0.84 };

  /** Runs the whole of it and calls `see` for every picture: how far up the cup is, where its foot is, and the second. */
  const crown = (aspect: number, clear: Clear, calm: boolean, see: (set: Stage, up: number, foot: Vector3, t: number) => void): void => {
    const set = new Stage(true, calm, aspect);
    const podium = new Podium(5);
    podium.bring(["cobras", "frost"], [12, 8], calm);
    Object.assign(set.director.clear, clear);
    set.director.show(Take.Crown);
    const foot = new Vector3();
    for (let frame = 0; frame < 60 * 14; frame++) {
      podium.step();
      podium.step();
      const up = podium.up(1);
      // Near enough where the captain holds it (test/render/lift.test.ts).
      foot.set(0, MathUtils.lerp(0.95, 2.08, up), MathUtils.lerp(0.38, 0.14, up) + 0.17 * Math.sin(Math.PI * MathUtils.clamp(up, 0, 1)));
      foot.applyAxisAngle(new Vector3(0, 1, 0), FACING);
      set.director.lift = up;
      set.rig.update(podium.state, 1, FRAME);
      set.director.update(podium.state, 1, FRAME);
      see(set, up, foot, frame / 60);
    }
  };

  for (const [name, aspect, clear] of [
    ["on a phone", PHONE, PAGE],
    ["on a wide screen", 16 / 9, WIDE_PAGE],
  ] as const) {
    describe(name, () => {
      it("has the whole cup and his face in the part the page leaves clear, from the first picture to the last", () => {
        let worst = 1;
        crown(aspect, clear, false, (set, _up, foot) => {
          const top = set.seen(foot.x, foot.y + CUP_HIGH, foot.z);
          const low = set.seen(foot.x, foot.y, foot.z);
          const face = set.seen(0, 1.8, 0.12);
          for (const p of [top, low, face]) worst = Math.min(worst, p.y - clear.top, clear.bottom - p.y, p.x - 0.12, 0.88 - p.x);
        });
        expect(worst).toBeGreaterThan(0);
      });

      it("begins close, and ends with the whole team in the picture", () => {
        let first = 0;
        let last = 9;
        let men = 1;
        crown(aspect, clear, false, (set, _up, foot, t) => {
          const size = set.seen(foot.x, foot.y, foot.z).y - set.seen(foot.x, foot.y + CUP_HIGH, foot.z).y;
          if (t < 1) first = Math.max(first, size);
          if (t < 3.4) return;
          last = Math.min(last, size);
          const podium = new Podium(5);
          podium.bring(["cobras", "frost"], [12, 8]);
          for (let i = 0; i < 5; i++) {
            const p = podium.state.players[i];
            if (!p) continue;
            const head = set.seen(p.x, 1.85, p.z);
            men = Math.min(men, head.x - 0.02, 0.98 - head.x, head.y);
          }
          expect(set.seen(0, 0.5, 0).y).toBeLessThan(clear.bottom);
        });
        expect(first).toBeGreaterThan(0.3);
        expect(last).toBeGreaterThan(0.085);
        expect(last).toBeLessThan(first * 0.5);
        expect(men).toBeGreaterThan(0);
      });

      it("looks up at him from the floor of the hall, without a jump, and never with the far basket behind the cup", () => {
        const before = new Vector3();
        let step = 0;
        crown(aspect, clear, false, (set, _up, foot, t) => {
          const { position } = set.lens;
          expect(position.y).toBeLessThan(1.4);
          expect(position.y).toBeGreaterThan(0.5);
          expect(standTop(position.x, position.z)).toBe(0);
          expect(position.z).toBeLessThan(9);
          if (t > 0) step = Math.max(step, position.distanceTo(before));
          before.copy(position);
          if (t < 3.4) return;
          const ring = set.seen(0, RIM_HEIGHT, -HOOP_Z);
          expect(Math.abs(ring.x - set.seen(foot.x, foot.y, foot.z).x) * aspect).toBeGreaterThan(0.075);
        });
        expect(step).toBeLessThan(0.1);
      });
    });
  }

  it("stands still for somebody who has asked for less motion, and shows the cup up over his head", () => {
    const first = new Vector3();
    let moved = 0;
    let shown = 0;
    crown(PHONE, PAGE, true, (set, up, foot, t) => {
      expect(up).toBe(1);
      expect(set.director.whole).toBe(true);
      if (t === 0) first.copy(set.lens.position);
      moved = Math.max(moved, set.lens.position.distanceTo(first));
      const top = set.seen(foot.x, foot.y + CUP_HIGH, foot.z).y;
      if (top > PAGE.top && top < PAGE.bottom) shown++;
    });
    expect(moved).toBe(0);
    expect(shown).toBe(60 * 14);
  });

  it("has them look at the hall and not at the camera", () => {
    const set = new Stage();
    set.director.show(Take.Crown);
    expect(set.director.posing).toBe(false);
  });
});
