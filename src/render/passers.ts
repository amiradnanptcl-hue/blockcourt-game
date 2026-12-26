// Everyday life round a court out of doors: people who walk past on the pavement or along the water,
// who have stopped to look, or who sit on the sand. It is only to look at, so it is worked out here
// and not in the simulation. Plain numbers and no Three.js; walkers.ts draws them.
//
// Everybody keeps to a line, one behind the other and all at the same pace, so nobody ever walks into
// anybody and nothing has to be looked out for. When they come to its end they begin it again.
import { paintRandom } from "./canvas";
import { SCALE, WALKERS } from "./walkersTable";

/** What somebody does on their picture: the first number of each line in walkersTable.ts. */
export const Kind = { Passes: 0, Comes: 1, Goes: 2, Sits: 3 } as const;

export interface Line {
  /** Where it goes, from one place to the next. Its corners are rounded off. */
  readonly through: readonly (readonly [x: number, z: number])[];
  /** Metres a second. */
  readonly pace: number;
  readonly people: number;
  /** How many of them have somebody with them, who walks half a step behind on the side the next line is not. */
  readonly friends?: number;
  readonly on?: "left" | "right";
}

export interface Still {
  readonly x: number;
  readonly z: number;
  /** The way they look, as the crowd's shader counts it: nought is towards +z. */
  readonly faces: number;
  /** Which of those who stand facing us, or of those who sit on the ground. */
  readonly who: number;
  readonly sits?: true;
}

export interface Life {
  readonly place: keyof typeof WALKERS;
  /** Two lines that pass close by each other come one after the other, so that nobody meets themselves. */
  readonly lines: readonly Line[];
  readonly stills: readonly Still[];
  /** What they wear. */
  readonly shirts: readonly string[];
  /** How high the ground is. */
  readonly up: (x: number, z: number) => number;
  readonly seed: number;
}

/**
 * They were photographed at the longest of a long stride. Walking past a court they take a shorter one,
 * this much of it. And a foot comes down on its heel and leaves by its toe, which is this much further on, in dots.
 */
export const OPEN = 0.82;
export const HEEL_TO_TOE = 8;
/** How far one of them goes in a step, in metres. The feet are drawn by the same numbers, so none of them slides. */
export function stepOf(place: Life["place"], who: number, size: number): number {
  const reach = WALKERS[place][who]?.[8] ?? 0;
  return ((2 * (OPEN * reach + HEEL_TO_TOE)) / SCALE) * size;
}

/** How far to the side a friend walks, and how far behind. */
const ASIDE = 0.29;
const BEHIND = 0.55;
/** How round a corner is walked. */
const CORNER = 1.2;

interface Path {
  /** x and z in turn, and how far along each place is. */
  readonly at: Float32Array;
  readonly gone: Float32Array;
  readonly long: number;
}

function path(through: Line["through"]): Path {
  const places: (readonly [number, number])[] = [];
  through.forEach(([x, z], i) => {
    const before = through[i - 1];
    const after = through[i + 1];
    if (!before || !after) {
      places.push([x, z]);
      return;
    }
    const a = Math.hypot(before[0] - x, before[1] - z);
    const b = Math.hypot(after[0] - x, after[1] - z);
    const r = Math.min(CORNER, 0.48 * a, 0.48 * b);
    const from = [x + ((before[0] - x) / a) * r, z + ((before[1] - z) / a) * r] as const;
    const to = [x + ((after[0] - x) / b) * r, z + ((after[1] - z) / b) * r] as const;
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      places.push([(1 - t) ** 2 * from[0] + 2 * t * (1 - t) * x + t * t * to[0], (1 - t) ** 2 * from[1] + 2 * t * (1 - t) * z + t * t * to[1]]);
    }
  });
  const gone = new Float32Array(places.length);
  for (let i = 1; i < places.length; i++) gone[i] = gone[i - 1]! + Math.hypot(places[i]![0] - places[i - 1]![0], places[i]![1] - places[i - 1]![1]);
  return { at: new Float32Array(places.flat()), gone, long: gone[gone.length - 1]! };
}

interface Walker {
  readonly path: Path;
  readonly pace: number;
  readonly aside: number;
  readonly step: number;
  /** How far along they are, and past which place on it. */
  gone: number;
  past: number;
}

export class Passers {
  readonly count: number;
  /** Four numbers for each: where they are, and how far through two steps, one with each foot. */
  readonly at: Float32Array;
  /** The way they go or look (x and z), 1 if they walk and nought if they stand, and 1 if their picture is turned over. */
  readonly way: Float32Array;
  /** Which picture shows them from the side, from in front and from behind, and their size. */
  readonly who: Float32Array;
  /** What they wear, as the colour is written. */
  readonly shirt: Float32Array;
  private readonly walkers: Walker[] = [];
  private readonly up: Life["up"];

  constructor(life: Life) {
    this.up = life.up;
    const rand = paintRandom(life.seed);
    const all = WALKERS[life.place];
    const of = (kind: number): number[] => all.flatMap((line, i) => (line[0] === kind ? [i] : []));
    const [sides, fronts, backs, seated] = [of(Kind.Passes), of(Kind.Comes), of(Kind.Goes), of(Kind.Sits)] as const;
    // Shuffled once, and dealt out in turn: half of them to every second line, the rest to the others.
    for (let i = sides.length - 1; i > 0; i--) {
      const k = Math.floor(rand() * (i + 1));
      [sides[i], sides[k]] = [sides[k]!, sides[i]!];
    }
    const half = Math.ceil(sides.length / 2);
    const hands = [sides.slice(0, half), sides.slice(half)];
    const people = life.lines.reduce((n, l) => n + l.people + (l.friends ?? 0), 0);
    this.count = people + life.stills.length;
    this.at = new Float32Array(this.count * 4);
    this.way = new Float32Array(this.count * 4);
    this.who = new Float32Array(this.count * 4);
    this.shirt = new Float32Array(this.count * 3);

    let n = 0;
    const add = (side: number, front: number, back: number, size: number): number => {
      this.who.set([side, front, back, size], 4 * n);
      const hex = Number.parseInt((life.shirts[Math.floor(rand() * life.shirts.length)] ?? "#808080").slice(1), 16);
      this.shirt.set([(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255], 3 * n);
      return n++;
    };
    life.lines.forEach((line, k) => {
      const hand = hands[k % 2]!;
      let next = Math.floor(rand() * hand.length);
      const way = path(line.through);
      const apart = way.long / line.people;
      const walk = (gone: number, aside: number): void => {
        const side = hand[next++ % hand.length]!;
        const size = 0.95 + 0.1 * rand();
        const i = add(side, fronts[Math.floor(rand() * fronts.length)]!, backs[Math.floor(rand() * backs.length)]!, size);
        this.at[4 * i + 3] = 2 * rand();
        this.way[4 * i + 2] = 1;
        this.way[4 * i + 3] = rand() < 0.5 ? 1 : 0;
        this.walkers.push({ path: way, pace: line.pace, aside, step: stepOf(life.place, side, size), gone: (gone + way.long) % way.long, past: 0 });
      };
      for (let i = 0; i < line.people; i++) {
        const gone = apart * (i + 0.5 * (rand() - 0.5));
        walk(gone, 0);
        // The friends are spread out along the line too.
        const friends = line.friends ?? 0;
        if (Math.floor(((i + 1) * friends) / line.people) > Math.floor((i * friends) / line.people)) walk(gone - BEHIND, line.on === "right" ? -ASIDE : ASIDE);
      }
    });
    for (const s of life.stills) {
      const from = s.sits ? seated : fronts;
      const front = from[s.who % from.length]!;
      const i = s.sits ? add(front, front, front, 0.96 + 0.08 * rand()) : add(sides[(3 * s.who + n) % sides.length]!, front, backs[s.who % backs.length]!, 0.96 + 0.08 * rand());
      this.at.set([s.x, life.up(s.x, s.z), s.z, 0.5], 4 * i);
      this.way.set([Math.sin(s.faces), Math.cos(s.faces), 0, rand() < 0.5 ? 1 : 0], 4 * i);
    }
    this.update(0);
  }

  update(dt: number): void {
    const { at, way, walkers } = this;
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i]!;
      const { path } = w;
      w.gone += w.pace * dt;
      if (w.gone >= path.long) {
        w.gone -= path.long;
        w.past = 0;
      }
      while (w.past < path.gone.length - 2 && path.gone[w.past + 1]! <= w.gone) w.past++;
      const k = w.past;
      const long = path.gone[k + 1]! - path.gone[k]!;
      const t = (w.gone - path.gone[k]!) / long;
      const ax = path.at[2 * k]!;
      const az = path.at[2 * k + 1]!;
      const dx = (path.at[2 * k + 2]! - ax) / long;
      const dz = (path.at[2 * k + 3]! - az) / long;
      const x = ax + dx * long * t + dz * w.aside;
      const z = az + dz * long * t - dx * w.aside;
      at[4 * i] = x;
      at[4 * i + 1] = this.up(x, z);
      at[4 * i + 2] = z;
      at[4 * i + 3] = (at[4 * i + 3]! + (w.pace * dt) / w.step) % 2;
      way[4 * i] = dx;
      way[4 * i + 1] = dz;
    }
  }
}
