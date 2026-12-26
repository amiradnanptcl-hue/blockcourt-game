// One piece of the season's news, over whatever page is up: a look has opened, the day's goals are done, five
// match days are there, the Weekly Cup is won, or a Monday has brought another division.
import type { Award } from "../season/awards";
import type { Stop } from "../season/track";
import { WEEKLY_FILE } from "./brand";
import { LABELS } from "./labels";
import { lit, put, restart } from "./lit";
import { badge, COIN, lookArt } from "./seasonArt";

export interface AwardPageHandlers {
  /** Put this look on. */
  onWear(stop: Stop): void;
  /** Read. Whatever is next can come. */
  onClose(): void;
}

const HTML = `
  <i class="rays" aria-hidden="true"></i>
  <div class="deck">
    <span class="news-kind" data-id="label"></span>
    <h2 class="lit" data-id="name"><em></em></h2>
    <div class="prize-art" data-id="art" aria-hidden="true"></div>
    <p class="news-how" data-id="line"></p>
    <button class="action" type="button" data-id="wear">${LABELS.putOn}</button>
    <button class="action" type="button" data-id="on">${LABELS.carryOn}</button>
    <button class="quiet" type="button" data-id="later">${LABELS.carryOn}</button>
  </div>`;

/** Long enough that a thumb still tapping at the page underneath does not put it away unread. */
const GUARD_MS = 600;
/** A longer name is set a little smaller. */
const LONG_NAME = 9;

export class AwardPage {
  private readonly page = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private stop: Stop | null = null;
  private guard = 0;

  constructor(root: HTMLElement, h: AwardPageHandlers) {
    const { page } = this;
    page.className = "screen news award";
    page.dataset["ui"] = "";
    page.hidden = true;
    page.innerHTML = HTML;
    for (const el of page.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    const press = (id: string, act: () => void): void =>
      this.el(id).addEventListener("click", () => {
        if (performance.now() >= this.guard) act();
      });
    press("wear", () => {
      if (this.stop) h.onWear(this.stop);
      h.onClose();
    });
    press("on", h.onClose);
    press("later", h.onClose);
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

  tell({ label, name, line, art }: Award): void {
    put(this.el("label"), label);
    lit(this.el("name"), name);
    this.el("name").classList.toggle("is-long", name.length > LONG_NAME);
    put(this.el("line"), line);
    this.stop = art.kind === "look" ? art.stop : null;
    this.el("wear").hidden = this.stop === null;
    this.el("later").hidden = this.stop === null;
    this.el("on").hidden = this.stop !== null;
    const el = this.el("art");
    el.dataset["art"] = art.kind;
    el.innerHTML =
      art.kind === "look" ? lookArt(art.stop) : art.kind === "badge" ? badge(art.division) : art.kind === "cup" ? `<img src="${WEEKLY_FILE}" alt="" width="374" height="520" draggable="false" />` : COIN;
    el.insertAdjacentHTML("beforeend", "<s></s><s></s><s></s>");
    this.guard = performance.now() + GUARD_MS;
    this.page.hidden = false;
    // The next piece of news comes in on the same page, and is to come in as the first one did.
    restart(this.page, "is-told");
  }

  close(): void {
    this.page.hidden = true;
  }
}
