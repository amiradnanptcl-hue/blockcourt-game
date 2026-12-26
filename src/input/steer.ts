// The stick is read against the picture, not the court. The camera turns to stand behind
// whichever team has the ball, and up on the stick is always into the screen. `heading` is
// the way the camera looks: nought towards -z, growing as it turns to its right. A push is
// (x, y) on the screen, with y growing downwards as on a web page.

/** How far along the court's x a push on the screen goes. */
export function steerX(x: number, y: number, heading: number): number {
  return x * Math.cos(heading) - y * Math.sin(heading);
}

/** How far along the court's z a push on the screen goes. */
export function steerZ(x: number, y: number, heading: number): number {
  return x * Math.sin(heading) + y * Math.cos(heading);
}

/** A flick to one side of the screen, as a side of the court: -1 towards -x, 1 towards +x. */
export function swipeSide(x: number, heading: number): number {
  return x * Math.cos(heading) < 0 ? -1 : 1;
}
