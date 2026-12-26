// The best score on this device. The game must work without storage, so every call may fail quietly.
const key = (level: number) => `blockcourt.best.${level}`;
const memory = new Map<number, number>();

export function readBest(level: number): number {
  try {
    const v = Number(window.localStorage.getItem(key(level)));
    if (Number.isFinite(v) && v > 0) return v;
  } catch {
    // Private mode or a locked-down web view.
  }
  return memory.get(level) ?? 0;
}

export function saveBest(level: number, score: number): void {
  memory.set(level, score);
  try {
    window.localStorage.setItem(key(level), String(score));
  } catch {
    // Kept in memory until the page closes.
  }
}
