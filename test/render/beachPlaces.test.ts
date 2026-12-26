// What stands round the beach court is laid out by hand, and the cameras go where the match takes
// them. This plays matches and holds the one clear of the other.
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, test } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { oneOnOne } from "../../src/levels/oneOnOne";
import { ARCH, BAR, BENCHES, BOARDS, BOAT, FLAGS, HUT, HUTS, KIOSK, LAMPS, PALM_SHAPES, PALMS, PARASOLS, ROW, STANDS, TABLE, TOWER, WALK } from "../../src/render/beachPlaces";
import { LAMP, SLAB_X, SLAB_Z, wayTo } from "../../src/render/beachPlan";
import { Director, Take } from "../../src/render/director";
import { MatchCamera } from "../../src/render/matchCamera";
import { HALF_LENGTH, HALF_WIDTH } from "../../src/sim/match/court";
import type { MatchRules } from "../../src/sim/match/rules";
import { Court } from "../match/harness";
import { FIVE_WATCH } from "../match/rules";
import { playInTeam } from "../match/teamPerson";

const PHONE = 390 / 844;
type Place = readonly [x: number, y: number, z: number];
interface Box {
  what: string;
  lo: Place;
  hi: Place;
}

function inMatch(rules: MatchRules, seeds: readonly number[]): Vector3[] {
  const all: Vector3[] = [];
  for (const seed of seeds) {
    const lens = new PerspectiveCamera(58, PHONE, 0.1, 200);
    const rig = new MatchCamera(lens, 0, false);
    rig.resize(PHONE);
    let n = 0;
    playInTeam(rules, seed, { spread: 10, late: 45, passes: true }, (c) => {
      if (++n % 2) return;
      rig.update(c.s, 1, 1 / 60);
      if (n % 12 === 0) all.push(lens.position.clone());
    });
  }
  return all;
}

function between(seeds: readonly number[]): Vector3[] {
  const all: Vector3[] = [];
  for (const seed of seeds) {
    for (const take of [Take.Menu, Take.Opening, Take.Winners]) {
      const lens = new PerspectiveCamera(58, PHONE, 0.1, 200);
      const rig = new MatchCamera(lens, 0, false);
      rig.resize(PHONE);
      const director = new Director(lens, false, false);
      const court = new Court(FIVE_WATCH, seed);
      director.show(take);
      Object.assign(director.clear, { left: 0, top: 0.36, right: 1, bottom: 0.6 });
      for (let i = 0; i < 60 * (take === Take.Menu ? 60 : 14); i++) {
        if (take !== Take.Opening) for (let k = 0; k < 2; k++) court.step();
        rig.update(court.s, 1, 1 / 60);
        director.update(court.s, 1, 1 / 60);
        if (i % 6 === 0) all.push(lens.position.clone());
      }
    }
  }
  return all;
}

const eyes = [...inMatch(fiveASide[1]!.rules, [1, 2, 3]), ...inMatch(oneOnOne[1]!.rules, [1, 2, 3]), ...between([3, 4])];

const box = (what: string, x0: number, x1: number, y1: number, z0: number, z1: number): Box => ({ what, lo: [Math.min(x0, x1), 0, z0], hi: [Math.max(x0, x1), y1, z1] });

/** A block of seats, with whoever sits or stands in its last row. */
function blockOf(s: (typeof STANDS)[number]): Box {
  const deep = s.rows * ROW.deep;
  const top = (s.rows - 1) * ROW.rise + 2.2;
  if (s.turn === 0) return box("seats", s.x - s.wide / 2, s.x + s.wide / 2, top, s.z, s.z + deep);
  return box("seats", s.x, s.x + deep, top, s.z - s.wide / 2, s.z + s.wide / 2);
}

const SEATS = STANDS.map(blockOf);
const BUILT: readonly Box[] = [
  ...SEATS,
  box("arch", -ARCH.x - 0.4, ARCH.x + 0.4, ARCH.top + 0.6, ARCH.z - 0.4, ARCH.z + 0.4),
  box("bar", BAR.x0 - 0.6, BAR.x1 + 0.6, WALK.up + 5, BAR.z0 - 0.9, BAR.z1 + 0.4),
  box("ice cream stand", KIOSK.x0 - 0.2, KIOSK.x1 + 0.2, WALK.up + 5.3, KIOSK.z0 - 1, KIOSK.z1 + 0.2),
  ...HUTS.map((x) => box("hut", x - HUT.wide / 2 - 0.2, x + HUT.wide / 2 + 0.2, WALK.up + 3.1, HUT.z - 0.3, HUT.z + HUT.deep + 0.2)),
  ...LAMPS.x.map((x) => box("lamp", x - 0.2, x + 0.2, WALK.up + LAMPS.tall + 0.5, LAMPS.z - 0.2, LAMPS.z + 0.2)),
  box("tower", TOWER.x - TOWER.half, TOWER.x + TOWER.half, TOWER.top, TOWER.z - TOWER.half, TOWER.z + TOWER.half),
  ...BOARDS.map(([x, z]) => box("surfboard", x - 0.35, x + 0.35, 2.2, z - 0.3, z + 0.3)),
  box("boat", BOAT.x - 1.6, BOAT.x + 1.6, 1.2, BOAT.z - 1.9, BOAT.z + 1.9),
  ...[-1, 1].map((s) => box("bench", BENCHES.x - 0.6, BENCHES.x + 0.4, 1.4, s * BENCHES.z - BENCHES.long / 2, s * BENCHES.z + BENCHES.long / 2)),
  box("table", TABLE.x - 1.2, TABLE.x + 0.4, 2.9, TABLE.z - TABLE.long / 2, TABLE.z + TABLE.long / 2),
  ...PARASOLS.map(([x, z]) => box("parasol", x - 1.5, x + 1.5, 2.5, z - 1.5, z + 1.5)),
  ...FLAGS.map(([x, z]) => box("flag", x - 0.1, x + 0.1, 4.6, z - 0.1, z + 0.1)),
];

/** How far a place is from a box: nought inside it. */
function off(p: Vector3, b: Box): number {
  const d = [p.x, p.y, p.z].map((v, i) => Math.max(b.lo[i]! - v, 0, v - b.hi[i]!));
  return Math.hypot(...d);
}

/** Where a palm's leaves all start, and how far out they reach. */
function crownOf([shape, x, z, way, size]: (typeof PALMS)[number]): { at: Vector3; reach: number } {
  const s = PALM_SHAPES[shape];
  const a = (way * Math.PI) / 180;
  return { at: new Vector3(x + Math.sin(a) * s.lean * size, s.tall * size, z - Math.cos(a) * s.lean * size), reach: s.reach * size };
}

/** The nearest any camera comes to something. */
const nearest = (far: (p: Vector3) => number): number => eyes.reduce((least, p) => Math.min(least, far(p)), Infinity);

describe("what stands round the beach court", () => {
  test("cameras were followed through whole matches and the menu", () => {
    expect(eyes.length).toBeGreaterThan(5000);
  });

  test.each(BUILT.map((b) => [b.what, b] as const))("no camera comes within half a metre of the %s", (_, b) => {
    expect(nearest((p) => off(p, b))).toBeGreaterThan(0.5);
  });

  test.each(PALMS.map((palm) => [palm[1], palm[2], palm] as const))("nor of the leaves of the palm at %f, %f", (_x, _z, palm) => {
    const { at, reach } = crownOf(palm);
    expect(nearest((p) => p.distanceTo(at) - reach)).toBeGreaterThan(0.5);
  });

  test("the shade of a palm falls on the edge of the court at most, never on the middle of the play", () => {
    const way = new Vector3(...wayTo(LAMP));
    for (const palm of PALMS) {
      const { at } = crownOf(palm);
      const x = at.x - (way.x / way.y) * at.y;
      const z = at.z - (way.z / way.y) * at.y;
      expect(Math.max(Math.abs(x) - (HALF_WIDTH - 1.5), Math.abs(z) - (HALF_LENGTH - 1.5)), `the palm at ${palm[1]}, ${palm[2]}`).toBeGreaterThan(0);
    }
  });

  test("nothing stands on the court or its painted border", () => {
    for (const b of BUILT) {
      const clear = Math.max(b.lo[0] - SLAB_X, -SLAB_X - b.hi[0], b.lo[2] - SLAB_Z, -SLAB_Z - b.hi[2]);
      expect(clear, b.what).toBeGreaterThan(0.3);
    }
  });

  test("the seats leave the way in from the street open, and do not run into each other", () => {
    for (const [i, a] of SEATS.entries()) {
      for (const b of SEATS.slice(i + 1)) {
        const apart = Math.max(a.lo[0] - b.hi[0], b.lo[0] - a.hi[0], a.lo[2] - b.hi[2], b.lo[2] - a.hi[2]);
        expect(apart).toBeGreaterThan(1.5);
      }
    }
    expect(Math.max(...SEATS.map((s) => s.hi[2]))).toBeLessThan(WALK.from + 0.1);
  });
});
