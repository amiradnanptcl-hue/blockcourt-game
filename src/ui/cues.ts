// What moves in one picture of the guide, and when. Everything is an animation of the browser's own, on
// places and lights only, so that the phone runs it beside the page and not in it. All of it can be held
// still together and let go on again, or be put to any moment and stay there: for somebody who has asked for
// less motion, and to be looked at.

/** Fast and then slow; a little too far and back; faster and faster. */
export const OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
export const POP = "cubic-bezier(0.2, 1.7, 0.4, 1)";
export const FALL = "cubic-bezier(0.5, 0, 0.9, 0.4)";

/** Whether it has come to its end, which one can do in the moment it takes to be held. To play it then would begin it again. */
const over = (a: Animation): boolean => Number(a.currentTime) >= Number(a.effect?.getComputedTiming().endTime);

export class Cues {
  private readonly once: Animation[] = [];
  private readonly loops: Animation[] = [];
  /** What has been moved already: before its first move something stands where that begins, and between two where the last one left it. */
  private readonly begun = new Set<Element>();

  constructor(readonly stage: HTMLElement) {}

  /** The part of the picture that has this name. */
  part(name: string): HTMLElement {
    const el = this.stage.querySelector<HTMLElement>(`[data-p="${name}"]`);
    if (!el) throw new Error(`No part ${name}`);
    return el;
  }

  parts(name: string): HTMLElement[] {
    return [...this.stage.querySelectorAll<HTMLElement>(`[data-p="${name}"]`)];
  }

  /** `el` goes through these frames: it begins at `at`, and takes `lasts`, both in seconds. */
  move(el: Element | string, frames: Keyframe[], at: number, lasts: number, easing = OUT): void {
    const who = typeof el === "string" ? this.part(el) : el;
    this.once.push(who.animate(frames, { delay: at * 1000, duration: lasts * 1000, easing, fill: this.begun.has(who) ? "forwards" : "both" }));
    this.begun.add(who);
  }

  /** To and fro between two frames, for as long as the picture is up. */
  sway(el: Element | string, frames: Keyframe[], lasts: number, at = 0): void {
    const who = typeof el === "string" ? this.part(el) : el;
    this.loops.push(who.animate(frames, { delay: at * 1000, duration: lasts * 1000, easing: "ease-in-out", direction: "alternate", iterations: Infinity }));
  }

  /** Something is done at that moment, and not before the picture is let go on if it is held. */
  say(at: number, act: () => void): void {
    const wait = new Animation(new KeyframeEffect(null, null, { duration: at * 1000 }), document.timeline);
    wait.onfinish = act;
    wait.play();
    this.once.push(wait);
  }

  /** Holds everything still, or lets it go on. */
  hold(on: boolean): void {
    for (const a of [...this.once, ...this.loops]) {
      if (on && a.playState === "running") a.pause();
      else if (!on && a.playState === "paused") over(a) ? a.finish() : a.play();
    }
  }

  /** The picture as it is after so many seconds, held, without a sound. */
  seek(seconds: number): void {
    for (const a of [...this.once, ...this.loops]) {
      a.onfinish = null;
      a.pause();
      a.currentTime = seconds * 1000;
    }
  }

  /** Nothing of it goes on. */
  clear(): void {
    for (const a of [...this.once, ...this.loops]) {
      a.onfinish = null;
      a.cancel();
    }
    this.once.length = this.loops.length = 0;
    this.begun.clear();
  }
}
