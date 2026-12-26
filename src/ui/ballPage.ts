// The page where the ball somebody plays with is picked. Over it hangs the ball itself (render/ballShow.ts).
// Under it are all eight, those that are open and those still to come, each of these with the stars it
// takes. To press one that is open is to put it on. Whoever presses another sees it, and how far off it is.
// Those that a season's track has opened to them stand in a row of their own underneath.
import { type Look, LOOKS } from "../goals/looks";
import { ballLine, HOW } from "../goals/words";
import { SEASON_BALLS } from "../season/looks";
import { BALL_ART, showBall } from "./ballArt";
import { STAR } from "./goalRows";
import { LABELS } from "./labels";
import { lit, put, restart, stop } from "./lit";

export interface BallPageHandlers {
  /** This one has been pressed. */
  onBall(look: Look): void;
  onBack(): void;
}

/** What the page is to show. */
export interface Shelf {
  /** The one that is looked at, and the one that is played with. */
  readonly look: Look;
  readonly worn: Look;
  readonly stars: number;
  /** How many stars there were when somebody last had a look at this page: what has opened since is new to them. */
  readonly seen: number;
  /** The looks of the season's track that are theirs, whatever they are. */
  readonly owned: readonly string[];
}

const HTML = `
  <div class="marquee"><span class="title">${LABELS.ball}</span><span class="purse is-won">${STAR}<b data-id="stars"></b></span></div>
  <div class="deck">
    <div class="called" data-id="called"><b class="lit" data-id="name"><em></em></b><p data-id="line"></p></div>
    <div class="balls" data-id="balls" role="group" aria-label="Balls"></div>
    <div class="balls is-more" data-id="more" role="group" aria-label="Season"></div>
    <p class="star-how">${HOW}</p>
    <button class="action is-second" type="button" data-id="back">${LABELS.back}</button>
  </div>`;

/** The first ball has no trail of its own to take its colours from: it is in the game's gold. */
const GOLD = { core: "#fff6d0", hot: "#ffe04a", edge: "#ffa31c", tail: "#8a3c06" } as const;

export class BallPage {
  private readonly page = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private readonly tiles = new Map<Look, HTMLButtonElement>();
  private shown: Look | null = null;

  /** `root` is the page everything over the picture is on. */
  constructor(root: HTMLElement, h: BallPageHandlers) {
    const { page } = this;
    page.className = "screen ballpage";
    page.dataset["ui"] = "";
    page.hidden = true;
    page.innerHTML = HTML;
    for (const el of page.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    for (const look of [...LOOKS, ...SEASON_BALLS]) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.innerHTML = `${BALL_ART}<b>${look.name}</b><span class="is-won">${STAR}${look.stars}</span><i class="ribbon"></i>`;
      const art = tile.querySelector<HTMLElement>(".ball-art");
      if (art) showBall(art, look);
      this.dye(tile, look);
      tile.addEventListener("click", () => h.onBall(look));
      this.el(LOOKS.includes(look) ? "balls" : "more").append(tile);
      this.tiles.set(look, tile);
    }
    this.el("back").addEventListener("click", h.onBack);
    root.append(page);
  }

  private el(id: string): HTMLElement {
    const e = this.els.get(id);
    if (!e) throw new Error(`No element ${id}`);
    return e;
  }

  /** Whatever is lit in `el` is lit in the colours of this ball's trail. */
  private dye(el: HTMLElement, look: Look): void {
    const { core, hot, edge, tail } = look.trail ?? GOLD;
    el.style.setProperty("--rim", core);
    el.style.setProperty("--top", hot);
    el.style.setProperty("--foot", edge);
    el.style.setProperty("--edge", tail);
  }

  /** Puts the page up, or takes it away. */
  open(on: boolean): void {
    if (this.page.hidden !== on) return;
    this.page.hidden = !on;
    this.shown = null;
  }

  show({ look, worn, stars, seen, owned }: Shelf): void {
    const more = SEASON_BALLS.filter(({ id }) => owned.includes(id));
    this.page.classList.toggle("has-more", more.length > 0);
    for (const one of SEASON_BALLS) (this.tiles.get(one) as HTMLElement).hidden = !more.includes(one);
    put(this.el("stars"), `${stars}`);
    lit(this.el("name"), look.name);
    put(this.el("line"), ballLine(look, stars));
    const called = this.el("called");
    this.dye(called, look);
    called.classList.toggle("is-far", look.stars > stars);
    for (const [one, tile] of this.tiles) {
      const far = one.stars > stars;
      const fresh = !far && one.stars > seen;
      tile.setAttribute("aria-pressed", String(one === look));
      tile.setAttribute("aria-label", `${one.name}. ${far ? ballLine(one, stars) : one === worn ? LABELS.inPlay : fresh ? LABELS.isNew : ""}`);
      tile.classList.toggle("is-far", far);
      tile.classList.toggle("is-new", fresh && one !== worn);
      const tag = tile.lastElementChild as HTMLElement | null;
      if (tag) put(tag, one === worn && one !== look ? LABELS.inPlay : fresh && one !== worn ? LABELS.isNew : "");
    }
    if (this.shown && this.shown !== look) restart(called, "is-hit");
    else stop(called, "is-hit");
    this.shown = look;
  }
}
