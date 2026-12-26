// Small exact helpers. Only + - * /, so every browser and the server agree to the last bit.
// If a later phase needs sine, cosine or power in src/sim, add fixed versions here.

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 0 before a, 1 after b, eased at both ends. */
export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
