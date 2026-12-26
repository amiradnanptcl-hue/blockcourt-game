// Things worth hearing, seeing or feeling. The simulation writes them; sound, vibration and
// effects read them. They never feed back into the simulation, so they are not game state.

export const EventType = {
  Floor: 1,
  Rim: 2,
  Board: 3,
  Score: 4,
  Miss: 5,
  Takeoff: 6,
  Release: 7,
  Fake: 8,
  BallReady: 9,
  Over: 10,
  // From here on, a match only.
  Dribble: 11,
  Cross: 12,
  Steal: 13,
  Block: 14,
  Pickup: 15,
  Whistle: 16,
  Buzzer: 17,
  Leap: 18,
  Reach: 19,
  // From here on, a team match only.
  Pass: 20,
  Catch: 21,
  /** A foul is called. Its strength is the free throws it gives, or -1 while the shot it was on is still in the air. */
  Foul: 22,
  /** A dunk has hold of the ring. */
  Grab: 23,
  /** One of the moves that open in time has begun. Its strength is which (`Trick`). */
  Trick: 24,
  /** A defender has lost their feet to a move. Its strength is who, and `by` whose move it was. */
  Shake: 25,
} as const;
export type EventType = (typeof EventType)[keyof typeof EventType];

export interface SimEvent {
  type: number;
  x: number;
  y: number;
  z: number;
  /** Impact speed in m/s for hits, points for a score, grade for a release, metres for a pass. */
  strength: number;
  /**
   * In a match, the player whose doing it was: who scored, who blocked it, who gave the foul. -1 for nobody.
   * Ask this and not `last.by` in the state, which a foul in the same step writes over.
   */
  by: number;
}

export interface SimEvents {
  readonly items: SimEvent[];
  count: number;
}

const CAPACITY = 64;

/** One fixed block of slots, reused every frame. When full, later events are dropped. */
export function createEvents(): SimEvents {
  const items: SimEvent[] = [];
  for (let i = 0; i < CAPACITY; i++) items.push({ type: 0, x: 0, y: 0, z: 0, strength: 0, by: -1 });
  return { items, count: 0 };
}

export function emit(ev: SimEvents, type: EventType, x: number, y: number, z: number, strength: number, by = -1): void {
  const e = ev.items[ev.count];
  if (!e) return;
  ev.count++;
  e.type = type;
  e.x = x;
  e.y = y;
  e.z = z;
  e.strength = strength;
  e.by = by;
}
