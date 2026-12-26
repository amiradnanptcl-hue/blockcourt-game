// The page where the teams of a match against the computer are chosen: whose team it is to be, which
// of the eight, and off it goes. Over it stand the two captains (render/faceOff.ts). What has been
// chosen is kept in choosing.ts. This shows it, and says what was pressed.
import type { Clubs } from "../levels/matchUp";
import { TEAMS } from "../levels/teams";
import type { TeamId } from "../sim/match/teams";
import { BALL_FILE, crestFile } from "./brand";
import type { Choosing } from "./choosing";
import { crestTiles } from "./crestTiles";
import { LABELS } from "./labels";
import { restart, stop } from "./lit";

export interface TeamsPageHandlers {
  /** The crests are for this side from now on: 0 is the person's own, 1 the computer's. */
  onSide(side: 0 | 1): void;
  onTeam(team: TeamId): void;
  /** Leave both to chance. */
  onSurprise(): void;
  /** That is it: begin. */
  onGo(): void;
  onBack(): void;
}

const plate = (id: "mine" | "theirs", who: string): string => `
      <button class="side is-${id}" type="button" data-id="${id}">
        <img class="crest" alt="" width="320" height="320" draggable="false" /><span>${who}</span><strong></strong><i>${LABELS.change}</i>
      </button>`;

const HTML = `
  <div class="marquee"><span class="title" data-id="title"></span></div>
  <div class="deck">
    <div class="sides">${plate("mine", LABELS.you)}${plate("theirs", LABELS.computer)}
      <b class="lit" data-text="${LABELS.versus}" aria-hidden="true"><em>${LABELS.versus}</em></b>
    </div>
    <div class="crests" data-id="crests" role="group" aria-label="Teams"></div>
    <button class="action is-ball" type="button" data-id="go"><b>${LABELS.tipOff}</b><img src="${BALL_FILE}" alt="" width="480" height="480" draggable="false" /></button>
    <div class="ways">
      <button class="quiet" type="button" data-id="back">${LABELS.back}</button>
      <button class="quiet" type="button" data-id="surprise">${LABELS.surprise}</button>
    </div>
  </div>`;

/** A name longer than this is set a little smaller. */
export const LONG_NAME = 7;

export class TeamsPage {
  private readonly page = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private readonly tiles: ReadonlyMap<TeamId, HTMLButtonElement>;
  /** What it showed last, or null while nobody has seen it. */
  private shown: Clubs | null = null;

  /** `root` is the page everything over the picture is on. */
  constructor(root: HTMLElement, h: TeamsPageHandlers) {
    const { page } = this;
    page.className = "screen teams";
    page.dataset["ui"] = "";
    // It stands between the two captains where there is the room (clear.ts).
    page.dataset["between"] = "";
    page.hidden = true;
    page.innerHTML = HTML;
    for (const el of page.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    this.tiles = crestTiles(this.el("crests"), h.onTeam);
    this.el("mine").addEventListener("click", () => h.onSide(0));
    this.el("theirs").addEventListener("click", () => h.onSide(1));
    this.el("go").addEventListener("click", h.onGo);
    this.el("back").addEventListener("click", h.onBack);
    this.el("surprise").addEventListener("click", h.onSurprise);
    root.append(page);
  }

  private el(id: string): HTMLElement {
    const e = this.els.get(id);
    if (!e) throw new Error(`No element ${id}`);
    return e;
  }

  /** Puts the page up, or takes it away. */
  open(on: boolean): void {
    if (this.page.hidden !== on) return;
    this.page.hidden = !on;
    this.shown = null;
  }

  /** Whose teams they are now, and which side is being chosen for. A plate whose team has changed says so. */
  show({ clubs, side }: Choosing): void {
    this.el("title").textContent = side === 0 ? LABELS.yourTeam : LABELS.theirTeam;
    this.page.classList.toggle("is-theirs", side === 1);
    (["mine", "theirs"] as const).forEach((id, index) => {
      const club = clubs[index as 0 | 1];
      const { name } = TEAMS[club];
      const el = this.el(id);
      el.setAttribute("aria-pressed", String(index === side));
      const words = el.querySelector("strong");
      if (words) words.textContent = name;
      el.classList.toggle("is-long", name.length > LONG_NAME);
      const crest = el.querySelector("img");
      const file = crestFile(club);
      if (crest && crest.getAttribute("src") !== file) crest.src = file;
      if (this.shown && this.shown[index as 0 | 1] !== club) restart(el, "is-hit");
      else if (!this.shown) stop(el, "is-hit");
    });
    for (const [team, tile] of this.tiles) {
      const has = clubs.indexOf(team);
      tile.setAttribute("aria-pressed", String(has === side));
      // The other side's is marked with whose it is. To press it has the two of them swap.
      tile.classList.toggle("is-taken", has >= 0 && has !== side);
      const tag = tile.lastElementChild;
      if (tag) tag.textContent = has < 0 || has === side ? "" : has === 0 ? LABELS.you : LABELS.computer;
    }
    this.shown = clubs;
  }
}
