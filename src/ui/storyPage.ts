// The guide to the season, watched like a story on a phone: seven pictures that move, one after the other.
// It goes on by itself. A tap on the right goes on at once, one on the left goes back, and a thumb that
// stays down holds it still. What is said is in season/story.ts, and what is drawn is in storyScenes.ts.
import type { Rewards } from "../season/rewards";
import { type SceneId, scenesFor, type StoryScene } from "../season/story";
import { BADGES_FILE, BALL_FILE, HAND_FILE, REWARDS_FILE, SEASON_FILE, SHOOT_FILE, STORY_FILES, WEEKLY_FILE } from "./brand";
import { Cues } from "./cues";
import { LABELS } from "./labels";
import { lit, put, restart } from "./lit";
import { bring, here } from "./pictures";
import type { StorySound, StoryView } from "./storyParts";
import { DRAWN } from "./storyScenes";

export interface StoryHandlers {
  /** Something in the picture lands, opens or is stamped: the `step`th of its kind. */
  onSound(sound: StorySound, step: number): void;
  /** Watched, and on to a match. */
  onPlay(): void;
  /** Watched, or left. */
  onClose(): void;
}

const HTML = `
  <div class="st-parts" data-id="parts" aria-hidden="true"></div>
  <div class="st-words" aria-live="polite"><h2 class="lit" data-id="title"><em></em></h2><p data-id="line"></p></div>
  <div class="st-stage" data-id="stage" aria-hidden="true"></div>
  <div class="st-foot">
    <button class="quiet" type="button" data-id="skip"></button>
    <button class="action" type="button" data-id="next"></button>
  </div>`;

/** A thumb that is down for longer than this holds the picture, and does not turn the page. */
const HOLD_MS = 260;
/** Long enough that a thumb still tapping at the page before does not turn the first picture. */
const GUARD_MS = 450;
/** So much of the page, from the left, goes back. */
const BACK = 0.32;
/** A longer title is set smaller. */
const LONG = 13;
/** What each picture is made from, in the order it is wanted. A scene does not begin before its own are here, unless they take too long. */
const NEEDS: Readonly<Record<SceneId, readonly string[]>> = {
  play: [STORY_FILES.arena, STORY_FILES.man, STORY_FILES.net, HAND_FILE, SHOOT_FILE, BALL_FILE],
  points: [SEASON_FILE],
  goals: [REWARDS_FILE],
  days: [REWARDS_FILE],
  week: [WEEKLY_FILE],
  league: [BADGES_FILE],
  app: [REWARDS_FILE],
};
const PATIENCE_MS = 4000;

export class StoryPage {
  private readonly page = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private readonly cues: Cues;
  private scenes: readonly StoryScene[] = [];
  private view: StoryView | null = null;
  private at = 0;
  private guard = 0;
  /** When a thumb went down on the picture, or 0. */
  private down = 0;
  /** Nobody is looking, or there is something else to be answered first. */
  private away = false;
  /** The picture whose parts are still on their way, or null. */
  private late: Promise<unknown> | null = null;

  /** `root` is the page everything over the picture is on. `calm` is for somebody who has asked for less motion: each picture stands still where it tells the most, and waits. */
  constructor(
    root: HTMLElement,
    private readonly calm: boolean,
    private readonly h: StoryHandlers,
  ) {
    const { page } = this;
    page.className = "screen story";
    page.dataset["ui"] = "";
    page.hidden = true;
    page.setAttribute("role", "dialog");
    page.setAttribute("aria-label", LABELS.howItWorks);
    page.innerHTML = HTML;
    for (const el of page.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    this.cues = new Cues(this.el("stage"));
    this.el("next").addEventListener("click", () => this.next(true));
    this.el("skip").addEventListener("click", h.onClose);
    page.addEventListener("pointerdown", (e) => {
      if (e.target instanceof Element && e.target.closest("button")) return;
      this.down = e.timeStamp;
      this.still();
    });
    page.addEventListener("pointerup", (e) => {
      if (this.down === 0) return;
      const short = e.timeStamp - this.down < HOLD_MS;
      this.down = 0;
      if (!short || performance.now() < this.guard) this.still();
      else if (e.clientX < page.clientWidth * BACK) this.turn(Math.max(0, this.at - 1));
      else this.next(false);
    });
    page.addEventListener("pointercancel", () => {
      this.down = 0;
      this.still();
    });
    window.addEventListener("resize", () => this.open && this.measure());
    document.addEventListener("keydown", (e) => {
      if (!this.open) return;
      if (e.code === "ArrowRight") this.next(false);
      else if (e.code === "ArrowLeft") this.turn(Math.max(0, this.at - 1));
    });
    root.append(page);
  }

  private el(id: string): HTMLElement {
    const e = this.els.get(id);
    if (!e) throw new Error(`No element ${id}`);
    return e;
  }

  get open(): boolean {
    return !this.page.hidden;
  }

  /** Asks for all the guide is made from, the first scene first. For a moment when nothing else is on its way. */
  bring(): void {
    for (const file of Object.values(NEEDS).flat()) bring(file);
  }

  show(view: StoryView, rewards: Rewards): void {
    this.bring();
    this.view = view;
    this.scenes = scenesFor(rewards);
    this.el("parts").innerHTML = "<i><b></b></i>".repeat(this.scenes.length);
    this.guard = performance.now() + GUARD_MS;
    this.page.hidden = false;
    this.measure();
    this.turn(0);
  }

  /** The picture is as large as the page lets it be, and a browser's own bars take some of what CSS calls the height. */
  private measure(): void {
    this.page.style.setProperty("--high", `${this.page.clientHeight / 100}px`);
  }

  close(): void {
    this.page.hidden = true;
    this.late = null;
    this.cues.clear();
    this.el("stage").textContent = "";
  }

  /** Holds it while nobody is looking or something else is to be answered, or lets it go on. */
  hold(on: boolean): void {
    this.away = on;
    if (this.open) this.still();
  }

  private still(): void {
    this.cues.hold(this.away || this.down > 0 || this.late !== null);
  }

  /** On to the next picture. After the last the button leads to a match, and a tap to nothing. */
  private next(pressed: boolean): void {
    if (this.at + 1 < this.scenes.length) this.turn(this.at + 1);
    else if (pressed) this.h.onPlay();
    else this.still();
  }

  /** The `k`th picture, from its beginning. */
  private turn(k: number): void {
    const { cues, view } = this;
    const scene = this.scenes[k];
    if (!scene || !view) return;
    this.at = k;
    const last = k === this.scenes.length - 1;
    cues.clear();
    this.page.dataset["scene"] = scene.id;
    lit(this.el("title"), scene.title);
    this.el("title").classList.toggle("is-long", scene.title.length > LONG);
    put(this.el("line"), scene.line);
    put(this.el("next"), last ? LABELS.playNow : LABELS.next);
    put(this.el("skip"), last ? LABELS.toSeason : LABELS.skipStep);
    this.page.classList.toggle("is-last", last);
    DRAWN[scene.id](cues, view, (sound, step = 0) => this.h.onSound(sound, step));
    [...this.el("parts").children].forEach((part, i) => {
      part.className = i < k || (i === k && this.calm) ? "is-seen" : "";
      if (i === k && !this.calm) cues.move(part.firstElementChild as HTMLElement, [{ transform: "translateX(-101%)" }, { transform: "none" }], 0, scene.lasts, "linear");
    });
    if (this.calm) {
      cues.seek(scene.still ?? scene.lasts);
      return;
    }
    restart(this.page, "is-cut");
    if (!last) cues.say(scene.lasts, () => this.turn(k + 1));
    const coming = [...this.el("stage").querySelectorAll("img"), ...NEEDS[scene.id].map(bring)].map(here).filter((one) => one !== undefined);
    this.late = null;
    if (coming.length > 0) {
      const late = (this.late = Promise.race([Promise.all(coming), new Promise((done) => setTimeout(done, PATIENCE_MS))]));
      void late.then(() => {
        if (this.late !== late) return;
        this.late = null;
        this.still();
      });
    }
    this.still();
  }

  /** For looking at it: the `k`th picture as it is after so many seconds, held. */
  look(k: number, seconds: number): void {
    this.turn(k);
    this.cues.seek(seconds);
  }
}
