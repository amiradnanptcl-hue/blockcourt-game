// One piece of news, over the page at the end of a match: a move has opened. A hand does it on a drawing of
// a phone, or the key goes down where there is a keyboard, and the Demo's lesson for it is one tap away.
import type { NewMove } from "../progress/moves";
import { wordsFor } from "../tour/script";
import { HAND_FILE, SHOOT_FILE } from "./brand";
import { ICONS } from "./icons";
import { LABELS } from "./labels";
import { lit } from "./lit";

export interface NewsHandlers {
  /** To the lesson for the move that has opened. */
  onTry(lesson: string): void;
  onClose(): void;
}

/** The keys each move is done with, in the order they go down. */
const KEYS: Readonly<Record<string, readonly string[]>> = {
  stepback: ["C"],
  alleyoop: ["Shift", "Space"],
  fire: [],
  spin: ["V"],
  round: ["Space", "Q", "E"],
  euro: ["Space", "Q", "E"],
  fade: ["S", "Space"],
};

const hand = (cls: string): string => `<div class="show-hand ${cls}"><img src="${HAND_FILE}" alt="" width="192" height="420" draggable="false" /></div>`;

const HTML = `
  <i class="rays" aria-hidden="true"></i>
  <div class="deck">
    <span class="news-kind">${LABELS.newMove}</span>
    <h2 class="lit" data-id="name"><em></em></h2>
    <div class="show" data-id="show" aria-hidden="true">
      <div class="phone"><i class="show-stick"><i></i></i><i class="show-pass">${ICONS.lob}</i><i class="show-main"><img src="${SHOOT_FILE}" alt="" width="288" height="288" draggable="false" /></i><i class="show-trail"></i>${hand("is-left")}${hand("is-right")}</div>
      <div class="show-keys" data-id="keys"></div>
      <div class="show-fire"><i></i><i></i><i></i></div>
    </div>
    <p class="news-how" data-id="how"></p>
    <button class="action" type="button" data-id="try">${LABELS.tryIt}</button>
    <button class="quiet" type="button" data-id="close">${LABELS.carryOn}</button>
  </div>`;

/** Long enough that a thumb still tapping at the page underneath does not put it away unread. */
const GUARD_MS = 600;
/** A longer name is set a little smaller. */
const LONG_NAME = 9;

export class NewsPage {
  private readonly page = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private lesson = "";
  private guard = 0;

  /** `root` is the page everything over the picture is on, and `touch` says that it is played with thumbs. */
  constructor(
    root: HTMLElement,
    private readonly touch: boolean,
    h: NewsHandlers,
  ) {
    const { page } = this;
    page.className = "screen news";
    page.dataset["ui"] = "";
    page.hidden = true;
    page.innerHTML = HTML;
    for (const el of page.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    this.el("try").addEventListener("click", () => {
      if (performance.now() >= this.guard) h.onTry(this.lesson);
    });
    this.el("close").addEventListener("click", () => {
      if (performance.now() >= this.guard) h.onClose();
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

  /** Says that `move` has opened. */
  tell(move: NewMove): void {
    this.lesson = move.lesson;
    lit(this.el("name"), move.title);
    this.el("name").classList.toggle("is-long", move.title.length > LONG_NAME);
    this.el("how").textContent = wordsFor(move.how, this.touch);
    const show = this.el("show");
    show.dataset["show"] = move.lesson;
    show.classList.toggle("has-keys", !this.touch);
    const keys = this.el("keys");
    keys.textContent = "";
    for (const name of KEYS[move.lesson] ?? []) {
      const key = document.createElement("kbd");
      key.textContent = name;
      keys.append(key);
    }
    this.guard = performance.now() + GUARD_MS;
    this.page.hidden = false;
  }

  close(): void {
    this.page.hidden = true;
  }
}
