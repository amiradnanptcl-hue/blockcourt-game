// FNV-1a over the exact bytes of every number and flag in the state. Two runs match only
// if every value matches to the last bit. New fields are picked up without a change here.
const scratch = new Float64Array(1);
const bytes = new Uint8Array(scratch.buffer);

function mix(h: number, v: unknown): number {
  if (typeof v === "number" || typeof v === "boolean") {
    scratch[0] = Number(v);
    for (let i = 0; i < 8; i++) h = Math.imul(h ^ (bytes[i] ?? 0), 0x01000193);
    return h;
  }
  if (typeof v === "object" && v !== null) {
    for (const child of Object.values(v)) h = mix(h, child);
    return h;
  }
  throw new Error(`Cannot hash a ${typeof v} in the game state`);
}

/** Works for the drill's state and for a match's: any tree of numbers and flags. */
export function hashState(s: object): string {
  return (mix(0x811c9dc5, s) >>> 0).toString(16).padStart(8, "0");
}
