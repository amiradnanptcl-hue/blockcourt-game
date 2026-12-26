// Pixel ratio control: start at the device ratio capped at 1.75, step down when frames
// drop. It only steps down: stepping back up makes the picture visibly pulse.

export const PIXEL_RATIO_CAP = 1.75;
export const PIXEL_RATIO_MIN = 1;
const STEP = 0.25;
const WINDOW_MS = 1000;
const WARMUP_MS = 2500;
/** Below 50 frames a second on average across a window counts as a slow window. */
const SLOW_FRAME_MS = 20;
const SLOW_WINDOWS_TO_DROP = 2;

export interface QualityState {
  pixelRatio: number;
  elapsed: number;
  windowMs: number;
  windowFrames: number;
  slowWindows: number;
}

export function createQuality(devicePixelRatio: number): QualityState {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return {
    pixelRatio: Math.max(PIXEL_RATIO_MIN, Math.min(PIXEL_RATIO_CAP, dpr)),
    elapsed: 0,
    windowMs: 0,
    windowFrames: 0,
    slowWindows: 0,
  };
}

/** Feed one frame time. Returns true when the pixel ratio changed. */
export function updateQuality(q: QualityState, frameMs: number): boolean {
  if (!(frameMs > 0) || frameMs > 250) return false; // pauses and hitches say nothing about speed
  q.elapsed += frameMs;
  if (q.elapsed < WARMUP_MS) return false; // shader compiles and first uploads
  q.windowMs += frameMs;
  q.windowFrames++;
  if (q.windowMs < WINDOW_MS) return false;
  const average = q.windowMs / q.windowFrames;
  q.windowMs = 0;
  q.windowFrames = 0;
  if (average <= SLOW_FRAME_MS) {
    q.slowWindows = 0;
    return false;
  }
  q.slowWindows++;
  if (q.slowWindows < SLOW_WINDOWS_TO_DROP || q.pixelRatio <= PIXEL_RATIO_MIN) return false;
  q.slowWindows = 0;
  q.pixelRatio = Math.max(PIXEL_RATIO_MIN, q.pixelRatio - STEP);
  return true;
}
