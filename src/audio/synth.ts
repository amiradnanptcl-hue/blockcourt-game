// Sounds made from maths at load time. Some are only ever made this way: the chime of a perfect
// release, the ticks of the last seconds, the drum in the stands. The rest stand in for the recorded
// ones (takes.ts) until those have downloaded, or for good on a phone that never gets them.
// Pure functions, so they can be tested without a sound card.

export const SOUNDS = ["floor", "rim", "board", "net", "release", "perfect", "squeak", "tick", "buzzer", "slap", "whistle", "drum", "whoosh", "gather"] as const;
export type SoundName = (typeof SOUNDS)[number];

const TAU = Math.PI * 2;

/** Repeatable noise in [-1, 1], so the sounds are the same on every load. */
export function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

interface Voice {
  seconds: number;
  level: number;
  /** Returns a sampler: time in seconds to a value. Called once per sample, in order. */
  make(rate: number): (t: number) => number;
}

/** Ringing partials, each with its own decay: struck metal, wood or rubber. */
function struck(partials: readonly (readonly [hz: number, gain: number, decay: number])[]): (t: number) => number {
  return (t) => {
    let v = 0;
    for (const [hz, gain, decay] of partials) v += gain * Math.sin(TAU * hz * t) * Math.exp(-t / decay);
    return v;
  };
}

/** Noise between two frequencies: a one-pole low-pass, less a slower one. */
function band(rate: number, lo: number, hi: number, seed: number): () => number {
  const n = noise(seed);
  const kHi = 1 - Math.exp((-TAU * hi) / rate);
  const kLo = 1 - Math.exp((-TAU * lo) / rate);
  let a = 0;
  let b = 0;
  let c = 0;
  return () => {
    a += kHi * (n() - a);
    b += kHi * (a - b);
    c += kLo * (b - c);
    return b - c;
  };
}

const hump = (t: number, at: number, width: number) => Math.exp(-(((t - at) / width) ** 2));

const VOICES: Record<SoundName, Voice> = {
  floor: {
    seconds: 0.3,
    level: 0.95,
    make(rate) {
      const slap = band(rate, 500, 2600, 11);
      const ring = struck([
        [236, 0.3, 0.05],
        [412, 0.16, 0.035],
      ]);
      return (t) => {
        // The pitch drops as the ball flattens and springs back.
        const phase = TAU * (72 * t + (62 / 34) * (1 - Math.exp(-34 * t)));
        return Math.sin(phase) * Math.exp(-t / 0.065) + ring(t) + slap() * 2.2 * Math.exp(-t / 0.008);
      };
    },
  },
  rim: {
    seconds: 0.75,
    level: 0.75,
    make(rate) {
      const hit = band(rate, 900, 5000, 12);
      const metal = struck([
        [311, 0.5, 0.11],
        [522, 0.62, 0.16],
        [873, 0.4, 0.12],
        [1391, 0.26, 0.08],
        [2130, 0.15, 0.05],
        [3275, 0.08, 0.03],
      ]);
      // The loose bracket buzzes a little after the hit.
      return (t) => metal(t) * (1 + 0.22 * Math.sin(TAU * 31 * t) * Math.exp(-t / 0.12)) + hit() * 1.6 * Math.exp(-t / 0.006);
    },
  },
  board: {
    seconds: 0.4,
    level: 0.85,
    make(rate) {
      const hit = band(rate, 300, 2400, 13);
      const wood = struck([
        [118, 0.8, 0.07],
        [203, 0.6, 0.06],
        [347, 0.35, 0.045],
        [590, 0.16, 0.03],
      ]);
      return (t) => wood(t) + hit() * 1.8 * Math.exp(-t / 0.012);
    },
  },
  net: {
    seconds: 0.36,
    level: 0.45,
    make(rate) {
      const air = band(rate, 1100, 4200, 16);
      return (t) => air() * (hump(t, 0.07, 0.04) + 0.35 * hump(t, 0.18, 0.06));
    },
  },
  release: {
    seconds: 0.09,
    level: 0.3,
    make(rate) {
      const flick = band(rate, 1500, 4500, 17);
      return (t) => flick() * hump(t, 0.026, 0.013);
    },
  },
  perfect: {
    seconds: 0.55,
    level: 0.5,
    make() {
      const low = struck([
        [784, 0.6, 0.1],
        [1568, 0.14, 0.05],
      ]);
      const high = struck([
        [1175, 0.7, 0.16],
        [2350, 0.12, 0.06],
      ]);
      return (t) => low(t) + (t > 0.07 ? high(t - 0.07) : 0);
    },
  },
  squeak: {
    seconds: 0.11,
    level: 0.3,
    make(rate) {
      const grit = band(rate, 1800, 4200, 18);
      return (t) => (Math.sin(TAU * (2050 * t + 3600 * t * t)) * 0.5 + grit() * 0.6) * hump(t, 0.045, 0.02);
    },
  },
  tick: {
    seconds: 0.09,
    level: 0.7,
    make: () =>
      struck([
        [1040, 0.7, 0.014],
        [2080, 0.25, 0.008],
      ]),
  },
  buzzer: {
    seconds: 0.95,
    level: 0.5,
    make: () => (t) => {
      let v = 0;
      for (let k = 1; k <= 7; k++) v += (Math.sin(TAU * 196 * k * t) + Math.sin(TAU * 247 * k * t)) / k;
      return v * Math.min(1, (0.95 - t) / 0.12);
    },
  },
  // A hand on the ball: a steal, a block or a catch.
  slap: {
    seconds: 0.16,
    level: 0.7,
    make(rate) {
      const skin = band(rate, 700, 3800, 19);
      const thud = struck([
        [168, 0.7, 0.03],
        [305, 0.3, 0.02],
      ]);
      return (t) => skin() * 2.4 * Math.exp(-t / 0.011) + thud(t);
    },
  },
  // Somebody at the back with a big drum.
  drum: {
    seconds: 0.5,
    level: 0.9,
    make(rate) {
      const beater = band(rate, 200, 1500, 21);
      return (t) => Math.sin(TAU * (61 * t + 1.1 * (1 - Math.exp(-26 * t)))) * Math.exp(-t / 0.12) + beater() * 0.9 * Math.exp(-t / 0.012);
    },
  },
  // The wipe that takes the picture to a replay and back: air that rises as it comes and falls as it goes.
  whoosh: {
    seconds: 0.7,
    level: 0.42,
    make(rate) {
      const n = noise(22);
      let a = 0;
      let b = 0;
      let c = 0;
      return (t) => {
        const hz = 320 + 3000 * hump(t, 0.34, 0.15);
        const high = 1 - Math.exp((-TAU * hz) / rate);
        const low = 1 - Math.exp((-TAU * hz * 0.35) / rate);
        a += high * (n() - a);
        b += high * (a - b);
        c += low * (b - c);
        return (b - c) * hump(t, 0.34, 0.17);
      };
    },
  },
  // An explosion that runs backwards: rubble and air that come from nothing, louder and higher, and stop dead.
  gather: {
    seconds: 1.29,
    level: 0.6,
    make(rate) {
      const n = noise(23);
      const rubble = noise(24);
      let a = 0;
      let b = 0;
      let c = 0;
      let hit = 0;
      return (t) => {
        const near = Math.exp((t - 1.29) / 0.27);
        const hz = 180 + 3400 * near * near;
        const high = 1 - Math.exp((-TAU * hz) / rate);
        const low = 1 - Math.exp((-TAU * hz * 0.3) / rate);
        a += high * (n() - a);
        b += high * (a - b);
        c += low * (b - c);
        // More and more of the parts click home.
        hit = rubble() > 1 - 0.0016 * near ? 1 : hit * 0.985;
        return ((b - c) * 2.1 + Math.sin(TAU * (46 * t + 30 * near)) * 0.5) * near + hit * rubble() * 0.55 * near;
      };
    },
  },
  // A pea whistle: one tone that warbles as the pea goes round.
  whistle: {
    seconds: 0.42,
    level: 0.4,
    make(rate) {
      const breath = band(rate, 2400, 6000, 20);
      return (t) => {
        const warble = 1 + 0.45 * Math.sin(TAU * 38 * t);
        const tone = Math.sin(TAU * 2850 * t + 1.6 * Math.sin(TAU * 38 * t)) + 0.3 * Math.sin(TAU * 5700 * t);
        return (tone * warble + breath() * 0.5) * Math.min(1, t / 0.012) * Math.min(1, (0.42 - t) / 0.06);
      };
    },
  },
};

const ATTACK = 0.0015;
const TAIL = 0.02;

export function synthesise(name: SoundName, rate: number): Float32Array<ArrayBuffer> {
  const voice = VOICES[name];
  const n = Math.round(voice.seconds * rate);
  const out = new Float32Array(n);
  const sample = voice.make(rate);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const v = sample(t) * Math.min(1, t / ATTACK) * Math.min(1, (voice.seconds - t) / TAIL);
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  const gain = peak > 0 ? voice.level / peak : 0;
  for (let i = 0; i < n; i++) out[i] = (out[i] ?? 0) * gain;
  return out;
}
