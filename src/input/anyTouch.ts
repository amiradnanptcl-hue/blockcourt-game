// Every touch and every key press there is, wherever on the page and whatever else comes of it. A browser lets
// a page be heard for one of these and for nothing else, and only for some of what a touch is made of: a
// finger counts as it comes up again, a mouse or a key as it goes down.
const DOWN = ["pointerdown", "keydown"] as const;
const COUNTS = ["mousedown", "keydown", "pointerup", "touchend", "click"] as const;

/** Tells `began` as one goes down, and `counts` as the browser takes it for a touch, both before anything on the page hears of it. */
export function onAnyTouch(began: () => void, counts: () => void): void {
  const listen = (types: readonly string[], act: () => void): void => {
    for (const type of types) {
      // The key that leaves a page is no touch to a browser.
      window.addEventListener(type, (e) => (e as KeyboardEvent).key !== "Escape" && act(), { capture: true, passive: true });
    }
  };
  listen(DOWN, began);
  listen(COUNTS, counts);
}
