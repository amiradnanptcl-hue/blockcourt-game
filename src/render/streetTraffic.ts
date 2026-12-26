// What drives past the street court: a few cabs, cars and vans on the two streets and the avenue, and
// a train on the railway now and then. It is only to look at, so it is worked out here and not in the
// simulation. Plain numbers and no Three.js; streetCars.ts draws it.
//
// Every car follows a road of its own, a line of points a metre apart. It slows for the car in front
// and for a red light, whichever comes first, and when it has gone it comes back after a while on
// another road.
import { paintRandom } from "./canvas";
import { CARS, CROSS, LANES, RAILWAY } from "./streetPlan";

// ---- the lights at the avenue --------------------------------------------------------------

export const Lamp = { Red: 0, Amber: 1, Green: 2 } as const;
/** Seconds: how long each road goes, how long amber stays, and how long everybody waits in between. */
const STREET_GOES = 13;
const AVENUE_GOES = 8;
const AMBER = 2.2;
const HOLD = 1.6;
export const CYCLE = STREET_GOES + AVENUE_GOES + 2 * (AMBER + HOLD);

const lamps: [street: number, avenue: number] = [Lamp.Green, Lamp.Red];
/** What the lights show `t` seconds in: for whoever drives along the street, and for the avenue. */
export function lampsAt(t: number): readonly [street: number, avenue: number] {
  const at = t % CYCLE;
  const turn = STREET_GOES + AMBER + HOLD;
  lamps[0] = at < STREET_GOES ? Lamp.Green : at < STREET_GOES + AMBER ? Lamp.Amber : Lamp.Red;
  lamps[1] = at < turn ? Lamp.Red : at < turn + AVENUE_GOES ? Lamp.Green : at < turn + AVENUE_GOES + AMBER ? Lamp.Amber : Lamp.Red;
  return lamps;
}

// ---- the roads they take -------------------------------------------------------------------

interface Road {
  /** Points a metre apart: x and z in turn. */
  readonly at: Float32Array;
  readonly long: number;
  /** How far along it the line is that a car stops at, and whose light it waits for. Below nought there is none. */
  readonly stop: number;
  readonly light: 0 | 1;
}

/** A line through these places, with its corners rounded to `r` metres. */
function road(places: readonly (readonly [number, number])[], stopAt: readonly [number, number] | null, light: 0 | 1, r = 5): Road {
  // First every corner as it is, however far one point is from the next.
  const bends: (readonly [number, number])[] = [];
  places.forEach(([x, z], i) => {
    const before = places[i - 1];
    const after = places[i + 1];
    if (!before || !after) {
      bends.push([x, z]);
      return;
    }
    const a = Math.hypot(before[0] - x, before[1] - z);
    const b = Math.hypot(after[0] - x, after[1] - z);
    const from = [x + ((before[0] - x) / a) * r, z + ((before[1] - z) / a) * r] as const;
    const to = [x + ((after[0] - x) / b) * r, z + ((after[1] - z) / b) * r] as const;
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      bends.push([(1 - t) ** 2 * from[0] + 2 * t * (1 - t) * x + t * t * to[0], (1 - t) ** 2 * from[1] + 2 * t * (1 - t) * z + t * t * to[1]]);
    }
  });
  // Then a point for every metre along it.
  const line: (readonly [number, number])[] = [];
  let gone = 0;
  for (let i = 1; i < bends.length; i++) {
    const [ax, az] = bends[i - 1]!;
    const [bx, bz] = bends[i]!;
    const long = Math.hypot(bx - ax, bz - az);
    while (line.length <= gone + long) {
      const t = (line.length - gone) / long;
      line.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
    gone += long;
  }
  let stop = -1;
  if (stopAt) {
    let near = Number.POSITIVE_INFINITY;
    line.forEach(([x, z], i) => {
      const off = Math.hypot(x - stopAt[0], z - stopAt[1]);
      if (off < near) [near, stop] = [off, i];
    });
  }
  return { at: new Float32Array(line.flat()), long: line.length - 1, stop, light };
}

const END = CROSS.x - 2;
const { north, south, avenue } = LANES;
const FAR = -170;
/** Whoever stops for the light stops here, clear of the crossing. */
export const STOP_STREET = 8.9;
export const STOP_AVENUE = -(CROSS.fronts + 1.05);
const ROADS: readonly Road[] = [
  road([[-END, north.east], [END, north.east]], [-STOP_STREET, north.east], 0),
  road([[END, north.west], [-END, north.west]], [STOP_STREET, north.west], 0),
  // off the avenue, round to the right
  road([[avenue.south, FAR], [avenue.south, north.west], [-END, north.west]], [avenue.south, STOP_AVENUE], 1, 3.4),
  // along the street and up the avenue, round to the right
  road([[END, north.west], [avenue.north, north.west], [avenue.north, FAR]], [STOP_STREET, north.west], 0, 3.4),
  road([[-END, south.east], [END, south.east]], null, 0),
  road([[END, south.west], [-END, south.west]], null, 0),
];

// ---- the cars ------------------------------------------------------------------------------

/** Metres from nose to tail, by the kind. As tools/art/street_parts.py builds them. */
const LONG = [4.72, 4.86, 5.7] as const;
export interface Car {
  /** Whether it is on a road at all. */
  on: boolean;
  x: number;
  z: number;
  /** The way its nose points. */
  dx: number;
  dz: number;
  /** Metres a second, and metres along its road. */
  v: number;
  s: number;
  road: number;
  readonly kind: 0 | 1 | 2;
  readonly long: number;
  /** The paint of a family car. */
  readonly paint: string;
  /** Seconds until it comes back. */
  wait: number;
}

const FLEET: readonly (readonly [kind: 0 | 1 | 2, paint: string])[] = [
  [CARS.cab, "#ffffff"],
  [CARS.car, "#b9402e"],
  [CARS.cab, "#ffffff"],
  [CARS.van, "#ffffff"],
  [CARS.car, "#2c5d8a"],
  [CARS.cab, "#ffffff"],
  [CARS.car, "#d8d2c4"],
  [CARS.car, "#3b4a3f"],
];
const FAST = 9.5;
const PULLS = 2.4;
/** How hard it plans to brake, and how hard it can. */
const EASES = 2.6;
const BRAKES = 7;
/** Metres it leaves to the car in front, and how far ahead it looks. */
const ROOM = 1.5;
const LOOKS = 30;

const spot = { x: 0, z: 0 };
const back = { x: 0, z: 0 };
const front = { x: 0, z: 0 };
/** Where a road is `s` metres along it. */
function along(at: Float32Array, long: number, s: number, out: typeof spot): void {
  const i = Math.min(Math.max(0, Math.floor(s)), long - 1);
  const t = Math.min(Math.max(0, s - i), 1);
  out.x = at[2 * i]! + (at[2 * i + 2]! - at[2 * i]!) * t;
  out.z = at[2 * i + 1]! + (at[2 * i + 3]! - at[2 * i + 1]!) * t;
}

export class Traffic {
  readonly cars: readonly Car[];
  time = 0;
  private readonly rand = paintRandom(77);

  constructor() {
    this.cars = FLEET.map(([kind, paint], i) => {
      const car: Car = { on: true, x: 0, z: 0, dx: 1, dz: 0, v: 7, s: 0, road: [0, 1, 2, 4, 3, 5, 0, 1][i]!, kind, long: LONG[kind], paint, wait: 0 };
      // Spread out along their roads, so that there is something to see at once.
      car.s = [52, 30, 96, 60, 8, 40, 14, 110][i]!;
      this.place(car);
      return car;
    });
  }

  update(dt: number): void {
    this.time += dt;
    for (const car of this.cars) {
      if (!car.on) {
        car.wait -= dt;
        if (car.wait > 0) continue;
        if (!this.enter(car)) continue;
      }
      const go = Math.min(FAST, Math.sqrt(2 * EASES * Math.max(0, this.room(car))));
      car.v = go > car.v ? Math.min(go, car.v + PULLS * dt) : Math.max(go, car.v - BRAKES * dt);
      car.s += car.v * dt;
      if (car.s >= ROADS[car.road]!.long - 1) {
        car.on = false;
        car.wait = 1.5 + 9 * this.rand();
      } else this.place(car);
    }
  }

  /** Puts a car at the beginning of a road that is free there. */
  private enter(car: Car): boolean {
    car.road = Math.floor(this.rand() * ROADS.length);
    const { at } = ROADS[car.road]!;
    for (const other of this.cars) {
      if (other.on && Math.hypot(other.x - at[0]!, other.z - at[1]!) < 18) {
        car.wait = 1;
        return false;
      }
    }
    car.on = true;
    car.s = 0;
    car.v = FAST * 0.8;
    this.place(car);
    return true;
  }

  /** It points the way it goes over its own length, so that it turns smoothly and not from point to point. */
  private place(car: Car): void {
    const { at, long } = ROADS[car.road]!;
    along(at, long, car.s - 1.4, back);
    along(at, long, car.s + 1.4, front);
    along(at, long, car.s, spot);
    const far = Math.hypot(front.x - back.x, front.z - back.z) || 1;
    car.x = spot.x;
    car.z = spot.z;
    car.dx = (front.x - back.x) / far;
    car.dz = (front.z - back.z) / far;
  }

  /** Metres it may still go before it has to stand. */
  private room(car: Car): number {
    let room = LOOKS;
    const { stop, light } = ROADS[car.road]!;
    const to = stop - car.s - car.long / 2;
    if (stop >= 0 && to > -0.4) {
      const lamp = lampsAt(this.time)[light];
      // On amber whoever can still stop does.
      if (lamp === Lamp.Red || (lamp === Lamp.Amber && to > (car.v * car.v) / (2 * BRAKES * 0.6))) room = Math.min(room, to);
    }
    for (const other of this.cars) {
      if (other === car || !other.on) continue;
      const ox = other.x - car.x;
      const oz = other.z - car.z;
      const ahead = ox * car.dx + oz * car.dz;
      if (ahead <= 0 || ahead > LOOKS + 8) continue;
      const side = Math.abs(-ox * car.dz + oz * car.dx);
      // One that comes the other way is in the lane beside this one.
      if (side > 1.75 || other.dx * car.dx + other.dz * car.dz < -0.3) continue;
      room = Math.min(room, ahead - (car.long + other.long) / 2 - ROOM);
    }
    return room;
  }
}

// ---- the train -----------------------------------------------------------------------------

export const TRAIN_CARS = 4;
export const CARRIAGE = 15.8;
const TRAIN_FAST = 13;
/** Seconds from one train to the next, and until the first. */
const TRAIN_EVERY = 41;
const TRAIN_FIRST = 9;
const RUN = RAILWAY.x + (TRAIN_CARS + 1) * CARRIAGE;
const train = { on: false, x: 0, z: 0, way: 1 };

/** The middle of the first carriage, the track it is on and the way it goes, `t` seconds in. */
export function trainAt(t: number): Readonly<typeof train> {
  const since = t - TRAIN_FIRST;
  const n = Math.floor(since / TRAIN_EVERY);
  const gone = (since - n * TRAIN_EVERY) * TRAIN_FAST;
  train.way = n % 2 === 0 ? 1 : -1;
  // They keep to the right too.
  train.z = (RAILWAY.z0 + RAILWAY.z1) / 2 + train.way * 1.73;
  train.x = train.way * (gone - RAILWAY.x);
  train.on = since >= 0 && gone < RAILWAY.x + RUN - CARRIAGE;
  return train;
}
