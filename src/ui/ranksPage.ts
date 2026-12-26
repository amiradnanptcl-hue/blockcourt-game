// The tables of the world and of a country: the first three on a podium, those behind them, and always where this
// person stands. A second page of it says what the server keeps of them, and has it deleted. What it says is worked
// out in src/season. This shows it, and says what was pressed.
import type { Ranks } from "../season/ranks";
import { boardLine, chaseLine, countryName, FORGOTTEN, KEPT, NOT_DELETED, NOT_NAMED, spotOf, stateLine, worthOf } from "../season/ranksWords";
import { amountOf } from "../season/words";
import { type BoardName, BOARDS, type Line } from "../sim/season/talk";
import { BALL_FILE, cupFile } from "./brand";
import { ICONS } from "./icons";
import { LABELS } from "./labels";
import { put, restart } from "./lit";

export interface RanksPageHandlers {
  /** Another table, or the page about what is kept. Nothing comes of it. */
  onTouch(): void;
  /** They want to be called something else. False if nobody could be reached. */
  onName(): Promise<boolean>;
  /** Everything about them on the server is to be deleted. False if it was not. */
  onForget(): Promise<boolean>;
  /** They want to be on the tables again. */
  onJoin(): void;
  /** Once more, after something was in the way. */
  onAgain(): void;
  /** To a match that counts on the table that is on show. */
  onPlay(board: BoardName): void;
  onSeason(): void;
  onMenu(): void;
}

/** What the page is to show. */
export interface RanksView {
  readonly ranks: Pick<Ranks, "on" | "state" | "name" | "country" | "standing" | "lists">;
  readonly day: number;
}

type Where = "world" | "home";
const TABS: Readonly<Record<BoardName, string>> = { week: LABELS.thisWeek, season: LABELS.season, cup: LABELS.weeklyCup };
/** The cup that stands on each step of the podium: gold, silver and bronze. */
const METALS = ["gold", "silver", "bronze"] as const;
/** From left to right: the second, the first, the third. */
const STEPS = [1, 0, 2] as const;

const ball = `<img src="${BALL_FILE}" alt="" width="480" height="480" draggable="false" />`;

const HTML = `
  <div class="deck" data-id="table">
    <div class="cup-head"><span class="title">${LABELS.leaderboard}</span><p class="cup-line" data-id="line"></p></div>
    <div class="tabs" role="tablist">${BOARDS.map((board) => `<button type="button" role="tab" data-tab="${board}">${TABS[board]}</button>`).join("")}</div>
    <div class="wheres" data-id="wheres" role="group" aria-label="${LABELS.leaderboard}"><button type="button" data-where="world">${LABELS.world}</button><button type="button" data-where="home" data-id="home"></button></div>
    <ol class="podium" data-id="podium"></ol>
    <ol class="ranked" data-id="lines" start="4"></ol>
    <div class="rank-note" data-id="note"><p data-id="noteWords"></p><button class="action is-second" type="button" data-id="again"></button></div>
    <button class="my-rank" type="button" data-id="mine"><b data-id="spot"></b><small data-id="of"></small><p><strong><span data-id="name"></span>${ICONS.switch}</strong><i data-id="chase"></i></p><em data-id="worth"></em></button>
    <p class="aside" data-id="aside"></p>
    <button class="action is-ball" type="button" data-id="go"><b data-id="goWord"></b>${ball}</button>
    <div class="ways">
      <button class="quiet" type="button" data-id="menu">${LABELS.menu}</button>
      <button class="quiet" type="button" data-id="data">${LABELS.yourData}</button>
      <button class="quiet" type="button" data-id="season">${LABELS.season}</button>
    </div>
  </div>
  <div class="deck my-data" data-id="sheet" hidden>
    <span class="title">${LABELS.yourData}</span>
    <div class="called"><span>${LABELS.yourName}</span><strong data-id="called"></strong><button class="action is-second" type="button" data-id="rename">${ICONS.switch}${LABELS.anotherName}</button></div>
    <ul class="kept">${KEPT.map((line) => `<li>${line}</li>`).join("")}</ul>
    <button class="action" type="button" data-id="close">${LABELS.close}</button>
    <button class="quiet" type="button" data-id="forget"></button>
    <p class="aside" data-id="undone" role="status"></p>
  </div>`;

/** Long enough that a thumb still tapping at the page before does not press anything on this one. */
const GUARD_MS = 500;

/** A name on two lines: what somebody is like, and what they are. */
const twoLines = (name: string): string => name.replace(" ", "<br>");

export class RanksPage {
  private readonly page = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private view: RanksView | null = null;
  private board: BoardName = "week";
  private where: Where = "world";
  private guard = 0;
  /** "Delete Everything" has been pressed once. */
  private sure = false;
  /** Something is being asked of the server. */
  private asking = false;
  /** What is on the podium and in the lines at the moment, so that nothing is written, or moves, a second time. */
  private drawn = "";

  /** `root` is the page everything over the picture is on. `calm` is for somebody who has asked for less motion. */
  constructor(
    root: HTMLElement,
    private readonly calm: boolean,
    private readonly h: RanksPageHandlers,
  ) {
    const { page } = this;
    page.className = "screen cup season ranks";
    page.dataset["ui"] = "";
    page.hidden = true;
    page.innerHTML = HTML;
    for (const el of page.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    for (const button of page.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
      button.addEventListener("click", () => {
        this.board = button.dataset["tab"] as BoardName;
        h.onTouch();
        this.draw();
      });
    }
    for (const button of page.querySelectorAll<HTMLButtonElement>("[data-where]")) {
      button.addEventListener("click", () => {
        this.where = button.dataset["where"] as Where;
        h.onTouch();
        this.draw();
      });
    }
    const press = (id: string, act: () => void): void =>
      this.el(id).addEventListener("click", () => {
        if (performance.now() >= this.guard) act();
      });
    press("go", () => h.onPlay(this.board));
    press("menu", h.onMenu);
    press("season", h.onSeason);
    press("again", () => (this.view?.ranks.on === false ? h.onJoin() : h.onAgain()));
    for (const id of ["mine", "data"]) press(id, () => this.data(true));
    press("close", () => this.data(false));
    press("rename", () => void this.wait(h.onName(), NOT_NAMED));
    press("forget", () => {
      if (this.sure) void this.wait(h.onForget(), NOT_DELETED);
      else this.ask(true);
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

  close(): void {
    this.page.hidden = true;
  }

  /** Puts the page up with one of its tables. */
  show(view: RanksView, board: BoardName = "week"): void {
    this.view = view;
    this.board = board;
    this.drawn = "";
    this.page.hidden = false;
    this.guard = performance.now() + GUARD_MS;
    this.turn(false);
    this.draw();
  }

  /** The server has said something, or somebody has another name. */
  refresh(view: RanksView): void {
    this.view = view;
    // Nothing is left to be read about somebody who has been forgotten.
    if (!view.ranks.on) this.turn(false);
    this.draw();
  }

  /** To what the server keeps of them, or back. */
  private data(open: boolean): void {
    // Whoever is not on the tables yet, and has never been heard of, has nothing there to look at but the words.
    this.h.onTouch();
    this.guard = performance.now() + GUARD_MS / 2;
    this.turn(open);
  }

  private turn(data: boolean): void {
    this.el("sheet").hidden = !data;
    this.el("table").hidden = data;
    put(this.el("undone"), "");
    this.ask(false);
  }

  /** The server has been asked for something that somebody looking at this page waits for. If it comes to nothing they are told so. */
  private async wait(done: Promise<boolean>, otherwise: string): Promise<void> {
    this.asking = true;
    this.lock();
    put(this.el("undone"), "");
    const did = await done;
    this.asking = false;
    this.ask(false);
    if (!did) put(this.el("undone"), otherwise);
  }

  private lock(): void {
    for (const id of ["rename", "forget"]) (this.el(id) as HTMLButtonElement).disabled = this.asking;
  }

  private ask(sure: boolean): void {
    this.sure = sure;
    put(this.el("forget"), sure ? LABELS.deleteSure : LABELS.deleteAll);
    this.el("forget").classList.toggle("is-sure", sure);
    this.lock();
  }

  private draw(): void {
    const { view, board, page } = this;
    if (!view) return;
    const { ranks, day } = view;
    const country = countryName(ranks.country);
    // Somebody whose country nobody knows has the world.
    const where: Where = country === "" ? "world" : this.where;
    put(this.el("line"), boardLine(board, day));
    for (const button of page.querySelectorAll<HTMLElement>("[data-tab]")) button.setAttribute("aria-selected", String(button.dataset["tab"] === board));
    for (const button of page.querySelectorAll<HTMLElement>("[data-where]")) button.setAttribute("aria-pressed", String(button.dataset["where"] === where));
    this.el("wheres").hidden = country === "" || !ranks.on;
    put(this.el("home"), country);
    this.el("home").classList.toggle("is-long", country.length > 14);

    const lines = ranks.on ? ranks.lists?.[board][where] : undefined;
    const wrong = stateLine(ranks.state);
    const note = !ranks.on ? FORGOTTEN : lines ? "" : wrong;
    page.classList.toggle("is-noted", note !== "");
    put(this.el("noteWords"), note);
    put(this.el("again"), !ranks.on ? LABELS.joinAgain : ranks.state === "old" ? LABELS.loadIt : LABELS.tryAgain);
    // The lists of a little while ago are still good to look at, with a word on what is wrong now.
    put(this.el("aside"), note !== "" ? "" : wrong || "Matches count here when you are online as they begin");
    this.list(`${board} ${where}`, note === "" ? lines : []);

    const at = ranks.on ? (ranks.standing[board]?.[where] ?? null) : null;
    const mine = this.el("mine");
    mine.hidden = !ranks.on || (ranks.name === "" && note !== "");
    mine.classList.toggle("is-on", at !== null);
    put(this.el("spot"), at ? spotOf(at.place) : "");
    this.el("spot").classList.toggle("is-long", (at?.place ?? 0) > 9999);
    put(this.el("of"), at ? `of ${amountOf(at.of)}` : "");
    put(this.el("name"), ranks.name || LABELS.you);
    put(this.el("chase"), chaseLine(board, at));
    put(this.el("worth"), at ? worthOf(board, at.points) : "");
    put(this.el("called"), ranks.name);
    page.classList.toggle("is-nameless", ranks.name === "");
    this.el("forget").hidden = !ranks.on;
    put(this.el("goWord"), board === "cup" ? LABELS.weeklyCup : LABELS.play);
  }

  /** The first three and those behind them, or places that are still being waited for. */
  private list(of: string, lines: readonly Line[] | undefined): void {
    const { board } = this;
    const text = `${of} ${JSON.stringify(lines ?? null)}`;
    if (text === this.drawn) return;
    const another = !this.drawn.startsWith(`${of} [`);
    this.drawn = text;
    // Names are made of plain words and have been looked at letter by letter (sim/season/talk.ts).
    this.el("podium").innerHTML = STEPS.map((k) => {
      const line = lines?.[k];
      const place = Math.min(3, line?.place ?? k + 1);
      const metal = METALS[place - 1] ?? "bronze";
      const words = line ? `<strong>${twoLines(line.name)}</strong><em>${worthOf(board, line.points)}</em>` : `<strong>${lines ? LABELS.free : ""}</strong>`;
      return `<li class="is-${metal}${line ? (line.me ? " is-me" : "") : " is-free"}" data-cup="${metal}" style="--k:${2 - k};--n:${3 - place}"><img src="${cupFile(3 - place)}" alt="" width="374" height="520" draggable="false" /><div><b>${place}</b>${words}</div></li>`;
    }).join("");
    this.el("lines").innerHTML = (lines ?? []).slice(3)
      .map((line, k) => `<li class="${line.me ? "is-me" : ""}" style="--k:${k}"><b>${line.place}</b><strong>${line.name}</strong><em>${worthOf(board, line.points)}</em></li>`)
      .join("");
    this.page.classList.toggle("is-waiting", lines === undefined);
    this.page.classList.toggle("is-few", (lines ?? []).length < 4);
    if (!this.calm && lines && another) for (const id of ["podium", "lines"]) restart(this.el(id), "is-in");
  }
}
