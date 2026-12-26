// Two thumbs on an upright phone. Left half of the screen: drag to move. Right half: hold
// and let go for the action button, or flick: sideways to step past a defender, down to hop back
// and up to spin. A thumb that holds the button on the way up to the ring may still slide to the
// side, for a turn in the air or a wide step. The screen draws that button where the thumb rests,
// but the whole right half takes the press. The keyboard does the same for testing: W A S D, Space
// or F, Q and E for either side, C and V for back and round, and Shift for the second button,
// which on a phone is a button of its own on the screen. The stick is read against the
// picture: the camera turns to stand behind whichever team has the ball, and up is always
// into the screen.
import { Move } from "../sim/match/command";
import type { Pad } from "./pad";
import { steerX, steerZ, swipeSide } from "./steer";

export interface MatchControlHooks {
  /** A finger or a key went down on the court, whatever it may turn out to mean. */
  onPress(): void;
  /** Whether the thumbs are playing right now. On a menu they are not. */
  playing(): boolean;
  /** The simulation time, in steps, of something that happened at `at` on the event clock. */
  tickAt(at: number): number;
  /** Whether a flick could mean anything: the person has the ball and is not already shooting. */
  canSwipe(): boolean;
  /** Whether the person's own shot is on its way up to the ring with the ball still in the hand: a slide to the side adds something to it. */
  finishing(): boolean;
  /** Whether a flick may take its time, because there is nothing else a thumb could mean. */
  unhurried(): boolean;
  /** Steps by which a release just now is judged early: what the eye had seen. */
  early(): number;
  /** The way the camera looks right now, in radians. */
  heading(): number;
  /** The action button went down or came up, for the picture of it on the screen. */
  onButton(down: boolean): void;
  onPause(): void;
}

/** Thumb travel, in CSS pixels, that pushes the stick flat out. */
const STICK_RADIUS = 52;
/** Share of the stick's travel that counts as standing still. */
const DEAD_ZONE = 0.14;
/** A flick has to cover this much ground, this quickly, or it was a press. */
const SWIPE_PX = 16;
const SWIPE_MS = 80;
/** One up or down a little more: a thumb that comes down hard rolls that way. */
const SWIPE_UP_PX = 21;
/** It goes one way rather than the other when it is this much further along it. */
const MOSTLY = 1.2;
/** A thumb that is down and slides has to get this far from where it was a moment ago, and how long a moment is. One that creeps never does. */
const SLIDE_PX = 22;
const SLIDE_MS = 90;

const MOVE_KEYS: Record<string, readonly [x: number, y: number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

export class MatchControls {
  private readonly stick = document.createElement("div");
  private readonly knob = document.createElement("i");
  private stickId = -1;
  private originX = 0;
  private originY = 0;
  /** Where the thumb or the keys push, as a share of flat out on the screen: right and down. */
  private pushX = 0;
  private pushY = 0;
  private buttonId = -1;
  /** A touch on the right that may yet turn out to be a flick. */
  private pending = false;
  private pendingX = 0;
  private pendingY = 0;
  private pendingAt = 0;
  private pendingSeen = 0;
  /** The touch on the right has been used up by a flick. */
  private spent = false;
  /** Where the thumb that is down was a moment ago, when that was, and whether it has slid already. */
  private slideX = 0;
  private slideY = 0;
  private slideAt = 0;
  private slid = false;
  private readonly keys = new Set<string>();
  private readonly off: (() => void)[] = [];

  constructor(
    private readonly target: HTMLElement,
    private readonly pad: Pad,
    private readonly h: MatchControlHooks,
  ) {
    this.stick.className = "stick";
    this.stick.append(this.knob);
    target.append(this.stick);

    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn, opts);
      this.off.push(() => el.removeEventListener(type, fn, opts));
    };
    const onWindow = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void) => {
      window.addEventListener(type, fn);
      this.off.push(() => window.removeEventListener(type, fn));
    };
    const block = (e: Event) => e.preventDefault();

    // Holding is the main gesture. Without this, iPhones answer a long press with a magnifier.
    on(target, "touchstart", (e) => !inUi(e.target) && e.preventDefault(), { passive: false });
    on(target, "pointerdown", (e) => this.down(e));
    on(target, "pointermove", (e) => this.move(e));
    on(target, "pointerup", (e) => this.up(e));
    on(target, "pointercancel", (e) => this.up(e));
    on(target, "contextmenu", block);
    onWindow("keydown", (e) => this.key(e, true));
    onWindow("keyup", (e) => this.key(e, false));
    onWindow("blur", () => this.reset());
    document.addEventListener("gesturestart", block); // iOS pinch
    document.addEventListener("dblclick", block);
    this.off.push(() => {
      document.removeEventListener("gesturestart", block);
      document.removeEventListener("dblclick", block);
    });
  }

  private down(e: PointerEvent): void {
    if (inUi(e.target)) return;
    e.preventDefault();
    this.h.onPress();
    if (!this.h.playing()) return;
    try {
      this.target.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer that has already gone cannot be captured. The touch still counts.
    }
    const box = this.target.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    if (x < box.width / 2) {
      if (this.stickId !== -1) return;
      this.stickId = e.pointerId;
      this.originX = x;
      this.originY = y;
      this.stick.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      this.knob.style.transform = "";
      this.stick.classList.add("is-on");
      this.push(0, 0);
    } else {
      if (this.buttonId !== -1) return;
      this.buttonId = e.pointerId;
      this.spent = this.slid = false;
      this.slideX = x;
      this.slideY = y;
      this.slideAt = e.timeStamp;
      this.h.onButton(true);
      if (this.h.canSwipe()) {
        // With the ball a touch may be a flick. It waits a moment to find out, and if it was
        // a press after all the game is told when the thumb really landed.
        this.pending = true;
        this.pendingX = x;
        this.pendingY = y;
        this.pendingAt = e.timeStamp;
        this.pendingSeen = performance.now();
      } else this.pad.press(this.h.tickAt(e.timeStamp));
    }
  }

  private move(e: PointerEvent): void {
    const box = this.target.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    if (e.pointerId === this.stickId) {
      let dx = x - this.originX;
      let dy = y - this.originY;
      const far = Math.sqrt(dx * dx + dy * dy) / STICK_RADIUS;
      if (far > 1) {
        // Past the edge, the ring is dragged along, so turning back is always quick.
        this.originX += dx - dx / far;
        this.originY += dy - dy / far;
        dx /= far;
        dy /= far;
        this.stick.style.transform = `translate(${Math.round(this.originX)}px, ${Math.round(this.originY)}px)`;
      }
      this.knob.style.transform = `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
      if (far < DEAD_ZONE) this.push(0, 0);
      else this.push(dx / STICK_RADIUS, dy / STICK_RADIUS);
    } else if (e.pointerId === this.buttonId) {
      if (this.pending) this.flick(x - this.pendingX, y - this.pendingY);
      else if (!this.spent) this.slide(x, y, e.timeStamp);
    }
  }

  /** The thumb is so far from where it came down, and may not be a press at all. */
  private flick(dx: number, dy: number): void {
    const across = Math.abs(dx);
    const along = Math.abs(dy);
    const side = across >= SWIPE_PX && across > along * MOSTLY;
    const up = along >= SWIPE_UP_PX && along > across * MOSTLY;
    if ((!side && !up) || this.late(performance.now())) return;
    this.pending = false;
    this.spent = true;
    this.h.onButton(false);
    if (side) this.pad.swipe(swipeSide(dx, this.h.heading()));
    else this.pad.swipe(1, dy > 0 ? Move.Back : Move.Spin);
  }

  /** The thumb is on the button and has moved. It stays on it whatever comes of this. */
  private slide(x: number, y: number, at: number): void {
    const dx = x - this.slideX;
    const far = Math.abs(dx);
    if (!this.slid && far >= SLIDE_PX && far > Math.abs(y - this.slideY) * MOSTLY && this.h.finishing()) {
      this.slid = true;
      this.pad.swipe(swipeSide(dx, this.h.heading()));
    }
    const share = 1 - Math.exp(-Math.max(0, at - this.slideAt) / SLIDE_MS);
    this.slideX += dx * share;
    this.slideY += (y - this.slideY) * share;
    this.slideAt = at;
  }

  private up(e: PointerEvent): void {
    if (e.pointerId === this.stickId) {
      this.stickId = -1;
      this.stick.classList.remove("is-on");
      this.steerFromKeys();
    } else if (e.pointerId === this.buttonId) {
      this.buttonId = -1;
      this.h.onButton(false);
      if (this.pending) {
        // Down and up again before it could be a flick: a quick tap.
        this.pending = false;
        this.pad.press(this.h.tickAt(this.pendingAt));
      }
      if (!this.spent) this.pad.release(this.h.tickAt(e.timeStamp), this.h.early());
    }
  }

  private push(x: number, y: number): void {
    this.pushX = x;
    this.pushY = y;
    this.steer();
  }

  /** Tells the game which way on the court the push on the screen points, as the camera stands now. */
  private steer(): void {
    if (this.pushX === 0 && this.pushY === 0) this.pad.setStick(0, 0);
    else {
      const heading = this.h.heading();
      this.pad.setStick(steerX(this.pushX, this.pushY, heading), steerZ(this.pushX, this.pushY, heading));
    }
  }

  /**
   * Call once a frame. The camera may have turned under a thumb that has not moved, and a
   * touch that has waited long enough without flicking becomes a press.
   */
  poll(now: number): void {
    this.steer();
    if (this.pending && this.late(now)) {
      this.pending = false;
      this.pad.press(this.h.tickAt(this.pendingAt));
    }
  }

  /** Too late for it to be a flick. */
  private late(now: number): boolean {
    return now - this.pendingSeen > SWIPE_MS && !this.h.unhurried();
  }

  private steerFromKeys(): void {
    let x = 0;
    let y = 0;
    for (const code of this.keys) {
      const move = MOVE_KEYS[code];
      if (move) {
        x += move[0];
        y += move[1];
      }
    }
    const length = Math.sqrt(x * x + y * y);
    if (length > 0) this.push(x / length, y / length);
    else this.push(0, 0);
  }

  private key(e: KeyboardEvent, down: boolean): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;
    // The way out is the same everywhere: it stops a match, and it leaves a page.
    if (code === "Escape") {
      if (!down || e.repeat) return;
      this.h.onPause();
      return;
    }
    // On a screen with buttons, the other keys work the buttons.
    if (inUi(e.target)) return;
    const button = code === "Space" || code === "KeyF";
    const second = code === "ShiftLeft" || code === "ShiftRight";
    const side = code === "KeyQ" || code === "KeyE";
    const turn = code === "KeyC" || code === "KeyV";
    const known = button || second || side || turn || code in MOVE_KEYS || code === "KeyP";
    if (!known) return;
    e.preventDefault();
    if (down && e.repeat) return;
    if (down) this.h.onPress();
    if (!this.h.playing()) {
      this.keys.delete(code);
      return;
    }
    if (code in MOVE_KEYS) {
      if (down) this.keys.add(code);
      else this.keys.delete(code);
      if (this.stickId === -1) this.steerFromKeys();
    } else if (button) {
      // Both keys are the one button, so the second to go down or the first to come up changes nothing.
      const before = this.keys.has("Space") || this.keys.has("KeyF");
      if (down) this.keys.add(code);
      else this.keys.delete(code);
      const after = this.keys.has("Space") || this.keys.has("KeyF");
      if (after && !before) {
        this.h.onButton(true);
        this.pad.press(this.h.tickAt(e.timeStamp));
      } else if (before && !after) {
        this.h.onButton(false);
        this.pad.release(this.h.tickAt(e.timeStamp), this.h.early());
      }
    } else if (second) {
      if (down) this.pad.pass();
    } else if (side) {
      if (down && (this.h.canSwipe() || this.h.finishing())) this.pad.swipe(swipeSide(code === "KeyQ" ? -1 : 1, this.h.heading()));
    } else if (turn) {
      if (down && this.h.canSwipe()) this.pad.swipe(1, code === "KeyC" ? Move.Back : Move.Spin);
    } else if (down) this.h.onPause();
  }

  /** Lets go of everything: a new match, a pause, or the window losing focus. */
  reset(): void {
    this.stickId = this.buttonId = -1;
    this.pending = this.spent = this.slid = false;
    this.pushX = this.pushY = 0;
    this.keys.clear();
    this.stick.classList.remove("is-on");
    this.h.onButton(false);
    this.pad.reset();
  }

  dispose(): void {
    for (const off of this.off) off();
    this.stick.remove();
  }
}

function inUi(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-ui]") !== null;
}
