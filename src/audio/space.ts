// The echo of a place, made from maths: what a single clap in it would sound like. Every sound on the
// court is recorded close and dry, and is then heard through this, so they all belong to one room.
import { noise } from "./synth";

export type Space = "arena" | "street" | "beach";

interface Room {
  /** Seconds until the echo has gone. */
  seconds: number;
  /** Seconds before the first of it comes back. */
  late: number;
  /** Seconds in which it falls to about a third: the low half of it, and the high half. */
  low: number;
  high: number;
  /** Single returns, from the nearest hard things: seconds, and how strong. */
  returns: readonly (readonly [at: number, gain: number])[];
  /** How much there is of the rest of it, against a hall's. */
  wash: number;
}

const ROOMS: Record<Space, Room> = {
  arena: {
    seconds: 1.3,
    late: 0.018,
    low: 0.27,
    high: 0.13,
    returns: [
      [0.021, 0.9],
      [0.034, 0.7],
      [0.047, 0.62],
      [0.063, 0.5],
      [0.082, 0.42],
    ],
    wash: 1,
  },
  // A brick wall on one side, a fence on the other, and the sky.
  street: {
    seconds: 0.34,
    late: 0.03,
    low: 0.05,
    high: 0.035,
    returns: [
      [0.036, 0.8],
      [0.071, 0.45],
      [0.118, 0.2],
    ],
    wash: 1,
  },
  // Sand, which gives nothing back, and the open sea. All there is comes off the hotels behind the seats.
  beach: {
    seconds: 0.3,
    late: 0.05,
    low: 0.05,
    high: 0.03,
    returns: [
      [0.112, 0.26],
      [0.153, 0.12],
    ],
    wash: 0.3,
  },
};

/** The echo for the left ear and for the right. */
export function echo(space: Space, rate: number): [left: Float32Array<ArrayBuffer>, right: Float32Array<ArrayBuffer>] {
  const room = ROOMS[space];
  const n = Math.round(room.seconds * rate);
  const first = Math.round(room.late * rate);
  const ear = (seed: number, apart: number): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(n);
    const hiss = noise(seed);
    // One slow follower splits the noise in two, so that the top of it can die sooner, as air and people make it.
    const k = 1 - Math.exp((-2 * Math.PI * 1400) / rate);
    let slow = 0;
    for (let i = first; i < n; i++) {
      const v = hiss();
      slow += k * (v - slow);
      const t = (i - first) / rate;
      const end = Math.min(1, (n - i) / (0.05 * rate));
      out[i] = 0.24 * room.wash * end * (2.2 * slow * Math.exp(-t / room.low) + 0.7 * (v - slow) * Math.exp(-t / room.high));
    }
    for (const [at, gain] of room.returns) {
      const i = Math.round(at * (1 + apart) * rate);
      if (i < n) out[i] = (out[i] ?? 0) + 0.5 * gain;
    }
    return out;
  };
  return [ear(71, 0), ear(72, 0.09)];
}
