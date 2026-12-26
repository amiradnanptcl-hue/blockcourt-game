// One table: the points of everybody on it, as how many have how many, and its first few by name. Whoever
// has more than somebody else is before them, and those with as many share a place. So a place is known from
// the counts alone, however long the table is, and all of it is kept as one thing: a server that has slept
// has it back with one look, and a match changes it with one entry.

export interface Row {
  readonly id: string;
  /** Which of their names they go by: server/season/names.ts. */
  readonly turn: number;
  readonly points: number;
}

export interface Board {
  /** How many have so many points. */
  readonly counts: ReadonlyMap<number, number>;
  /** The first few, the first first. Of those who are level, whoever got there before the others. */
  readonly top: readonly Row[];
}

export const EMPTY: Board = { counts: new Map(), top: [] };
/** So many are known by name. */
export const TOP = 100;

export const manyOf = ({ counts }: Board): number => [...counts.values()].reduce((sum, n) => sum + n, 0);

/** The place that so many points have. */
export function placeOf({ counts }: Board, points: number): number {
  let place = 1;
  for (const [p, n] of counts) if (p > points) place += n;
  return place;
}

/** The points of whoever is next above, or null at the very top. */
export function nextAbove({ counts }: Board, points: number): number | null {
  let next: number | null = null;
  for (const p of counts.keys()) if (p > points && (next === null || p < next)) next = p;
  return next;
}

/** One less with `less` points and one more with `more`. */
function counted(counts: Board["counts"], less: number | null, more: number | null): Board["counts"] {
  const next = new Map(counts);
  if (less !== null) {
    const left = (next.get(less) ?? 0) - 1;
    if (left > 0) next.set(less, left);
    else next.delete(less);
  }
  if (more !== null) next.set(more, (next.get(more) ?? 0) + 1);
  return next;
}

/** Somebody has so many points now. `was` is how many they had on this table before, or null if they are new to it. */
export function enter(b: Board, row: Row, was: number | null): Board {
  const counts = counted(b.counts, was, row.points);
  const others = b.top.filter((r) => r.id !== row.id);
  const at = others.findIndex((r) => r.points < row.points);
  // At the end only if nobody can be missing in between: there may be some whom only the counts know.
  const isEnd = at < 0 && others.length < TOP && others.length === manyOf(b) - (was === null ? 0 : 1);
  const top = at >= 0 ? [...others.slice(0, at), row, ...others.slice(at)].slice(0, TOP) : isEnd ? [...others, row] : others;
  return { counts, top };
}

/** Somebody has gone, who had so many points on it, or null if they had none. */
export const leave = (b: Board, id: string, was: number | null): Board => ({ counts: counted(b.counts, was, null), top: b.top.filter((r) => r.id !== id) });
