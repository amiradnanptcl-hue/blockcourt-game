// Small helpers for textures painted at load time. Nothing here is downloaded.

export function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("2D canvas unavailable");
  return [canvas, g];
}

/** Local seeded generator so painted textures look the same on every load. Not game state. */
export function paintRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fine speckle and soft wear patches, the difference between paint and a flat colour. */
export function paintGrain(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  amount: number,
  patches = 28,
): void {
  const rand = paintRandom(seed);
  g.save();
  for (let i = 0; i < patches; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = (0.04 + rand() * 0.12) * Math.max(w, h);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() < 0.6;
    grad.addColorStop(0, dark ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.05)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const dots = Math.round(w * h * amount);
  g.fillStyle = "rgba(0,0,0,0.16)";
  for (let i = 0; i < dots; i++) g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
  g.fillStyle = "rgba(255,255,255,0.08)";
  for (let i = 0; i < dots; i++) g.fillRect(rand() * w, rand() * h, 1 + rand() * 1.5, 1 + rand() * 1.5);
  g.restore();
}
