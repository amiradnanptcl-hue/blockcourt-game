import { Action } from "../sim/input";

export interface ControlHandlers {
  /** `at` is when the finger moved, on the browser's event clock in milliseconds. */
  onAction(action: Action, at: number): void;
}

/**
 * Level 1 controls: the whole screen is the shoot button. Hold to start, release to shoot.
 * Space does the same on a keyboard, for testing.
 */
export function attachControls(target: HTMLElement, h: ControlHandlers): () => void {
  let held = false;
  let pointer = -1;

  const press = (at: number) => {
    if (held) return;
    held = true;
    h.onAction(Action.ShootDown, at);
  };
  const release = (at: number) => {
    if (!held) return;
    held = false;
    pointer = -1;
    h.onAction(Action.ShootUp, at);
  };

  const down = (e: PointerEvent) => {
    if (!e.isPrimary || (e.target instanceof Element && e.target.closest("[data-ui]"))) return;
    e.preventDefault();
    pointer = e.pointerId;
    target.setPointerCapture?.(e.pointerId);
    press(e.timeStamp);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === pointer) release(e.timeStamp);
  };
  const key = (e: KeyboardEvent) => {
    // On a screen with a button, Space presses the button.
    if (e.code !== "Space" || (e.target instanceof Element && e.target.closest("[data-ui]"))) return;
    e.preventDefault();
    if (e.type === "keydown") {
      if (e.repeat) return;
      press(e.timeStamp);
    } else release(e.timeStamp);
  };
  const blur = (e: Event) => release(e.timeStamp);
  const block = (e: Event) => e.preventDefault();

  // Holding is the main gesture. Without this, iPhones answer a long press with a magnifier.
  const touch = (e: TouchEvent) => {
    if (!(e.target instanceof Element && e.target.closest("[data-ui]"))) e.preventDefault();
  };

  target.addEventListener("touchstart", touch, { passive: false });
  target.addEventListener("pointerdown", down);
  target.addEventListener("pointerup", up);
  target.addEventListener("pointercancel", up);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  window.addEventListener("blur", blur);
  target.addEventListener("contextmenu", block);
  document.addEventListener("gesturestart", block); // iOS pinch
  document.addEventListener("dblclick", block);

  return () => {
    target.removeEventListener("touchstart", touch);
    target.removeEventListener("pointerdown", down);
    target.removeEventListener("pointerup", up);
    target.removeEventListener("pointercancel", up);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
    window.removeEventListener("blur", blur);
    target.removeEventListener("contextmenu", block);
    document.removeEventListener("gesturestart", block);
    document.removeEventListener("dblclick", block);
  };
}
