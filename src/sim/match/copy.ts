// Saving and restoring. The match state is numbers and flags held in plain objects and lists,
// so one walk copies all of it. Nothing is created: the target keeps its own objects.

type Bag = Record<string, unknown>;

/** Makes `to` equal to `from`. Both must have the same shape, as two states of one match do. */
export function copyInto<T extends object>(to: T, from: T): void {
  if (Array.isArray(from)) {
    const target = to as unknown as unknown[];
    for (let i = 0; i < from.length; i++) {
      const v: unknown = from[i];
      if (typeof v === "object" && v !== null) copyInto(target[i] as object, v);
      else target[i] = v;
    }
    return;
  }
  const source = from as Bag;
  const target = to as Bag;
  for (const key in source) {
    const v = source[key];
    if (typeof v === "object" && v !== null) copyInto(target[key] as object, v);
    else target[key] = v;
  }
}
