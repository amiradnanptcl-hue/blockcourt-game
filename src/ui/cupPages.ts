// The pages of the championship: the shelf, where a cup is picked and the groups are drawn, the board of
// the one that is on, with its tables, its fixtures and its knock-out, and the cup itself for whoever has
// won it. What is on them is worked out in src/cup. This shows it, and says what was pressed.
import { courtOf, type Cup, CUPS, type Fixture, groupTable, nextMatch, programme, ROUNDS, roundOf, Stage } from "../cup/cup";
import { type Cups, isOpen } from "../cup/cupStore";
import type { Row } from "../cup/table";
import { CUP_LABELS, endLine, endTitle, GROUP_LABELS, groupsFirst, homeLine, matchName, pickLine, playLabel, ROUND_LABELS, rowLabel, seat } from "../cup/words";
import { bannersFor } from "../levels/matchUp";
import { TEAMS } from "../levels/teams";
import type { TeamId } from "../sim/match/teams";
import { BALL_FILE, courtFile, crestFile, cupFile } from "./brand";
import { crestTiles } from "./crestTiles";
import { ICONS } from "./icons";
import { COURT_LABELS, LABELS, TABLE } from "./labels";
import { lightsOf } from "./lights";
import { lit, restart } from "./lit";

export interface CupPagesHandlers {
  /** A cup or a team was picked, or another part of the board. Nothing comes of it yet. */
  onTouch(): void;
  /** Draw a championship of this rank for this team. */
  onDraw(rank: number, team: TeamId): void;
  /** On to the next match. */
  onPlay(): void;
  /** Give up the championship that is on. */
  onLeave(): void;
  /** To the shelf, once one is over. */
  onNew(): void;
  onMenu(): void;
  /** A team has landed in its group. `last` is the eighth of them. */
  onLand(last: boolean): void;
}

type View = "shelf" | "board" | "prize";
type Tab = "tables" | "fixtures" | "knockOut";
const TABS: readonly Tab[] = ["tables", "fixtures", "knockOut"];

const ball = `<img src="${BALL_FILE}" alt="" width="480" height="480" draggable="false" />`;
const cupImage = (rank: number, id = ""): string => `<img${id === "" ? "" : ` data-id="${id}"`} src="${cupFile(rank)}" alt="" width="374" height="520" draggable="false" />`;

const SHELF = `
  <div class="marquee"><span class="title">${LABELS.championship}</span></div>
  <div class="deck">
    <div class="shelf" data-id="shelf" role="group" aria-label="Cup">${CUPS.map((_, rank) => `<button type="button" data-rank="${rank}" aria-label="${CUP_LABELS[rank]}">${cupImage(rank)}<i class="lock">${ICONS.lock}</i></button>`).join("")}</div>
    <h2 class="lit" data-id="cupName"><em></em></h2>
    <p class="cup-line" data-id="pick"></p>
    <span class="who-title">${LABELS.team}<b data-id="teamName"></b></span>
    <div class="crests" data-id="crests" role="group" aria-label="${LABELS.team}"></div>
    <button class="action is-ball" type="button" data-id="draw"><b>${LABELS.draw}</b>${ball}</button>
    <button class="quiet" type="button" data-id="shelfMenu">${LABELS.menu}</button>
  </div>`;

const plate = (id: "own" | "other", side: string): string => `<div class="side ${side}" data-id="${id}"><img class="crest" alt="" width="320" height="320" draggable="false" /><strong></strong></div>`;

const BOARD = `
  <div class="deck">
    <div class="cup-head"><span class="title" data-id="title"></span><p class="cup-line" data-id="line"></p>${cupImage(0, "headCup")}</div>
    <div class="tie" data-id="tie">${plate("own", "is-mine")}${plate("other", "is-theirs")}<b class="lit" data-text="${LABELS.versus}" aria-hidden="true"><em>${LABELS.versus}</em></b></div>
    <div class="tabs" role="tablist">${TABS.map((tab) => `<button type="button" role="tab" data-tab="${tab}">${LABELS[tab]}</button>`).join("")}</div>
    <div class="panel" data-id="panel" role="tabpanel"></div>
    <button class="action is-ball" type="button" data-id="go"><b data-id="goWord"></b>${ball}</button>
    <div class="ways">
      <button class="quiet" type="button" data-id="boardMenu">${LABELS.menu}</button>
      <button class="quiet" type="button" data-id="leave">${LABELS.leaveCup}</button>
    </div>
  </div>`;

const PRIZE = `
  <i class="rays" aria-hidden="true"></i>
  <div class="marquee"><h2 class="lit" data-id="hallWord"><em></em></h2></div>
  <div class="deck">
    <div class="trophy">${cupImage(0, "prizeCup")}<i></i><i></i><i></i></div>
    <h2 class="lit" data-id="prizeWord"><em></em></h2>
    <p class="cup-line" data-id="prizeWho"></p>
    <p class="cup-line is-next" data-id="prizeNext"></p>
    <button class="action" type="button" data-id="prizeOn">${LABELS.carryOn}</button>
    <button class="quiet" type="button" data-id="prizeMenu">${LABELS.menu}</button>
  </div>`;

/** Between one team landing in its group and the next, in milliseconds, and before the first. */
const LANDS_MS = 230;
const FIRST_MS = 420;
/** So long has somebody to say that they do mean to leave the championship. */
const SURE_MS = 3200;
/** Long enough that a thumb still tapping at the page before does not press anything on this one. */
const GUARD_MS = 500;

export class CupPages {
  private readonly pages: Readonly<Record<View, HTMLElement>>;
  private readonly els = new Map<string, HTMLElement>();
  private readonly crests: ReadonlyMap<TeamId, HTMLButtonElement>;
  private view: View | null = null;
  /** What was said last, for the parts of the page that are written again when something else is pressed. */
  private cups: Cups | null = null;
  /** The cup that is picked on the shelf, and the team. */
  private rank = 0;
  private team: TeamId = "dragons";
  private tab: Tab = "tables";
  /** The round whose matches are listed. */
  private round = 0;
  private timer = 0;
  private sureUntil = 0;
  private guard = 0;

  /** `root` is the page everything over the picture is on. `calm` is for somebody who has asked for less motion. */
  constructor(
    root: HTMLElement,
    private readonly calm: boolean,
    private readonly h: CupPagesHandlers,
  ) {
    const page = (name: string, html: string): HTMLElement => {
      const el = document.createElement("div");
      el.className = `screen ${name}`;
      el.dataset["ui"] = "";
      el.hidden = true;
      el.innerHTML = html;
      for (const part of el.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(part.dataset["id"] ?? "", part);
      root.append(el);
      return el;
    };
    this.pages = { shelf: page("cups", SHELF), board: page("cup", BOARD), prize: page("prize", PRIZE) };

    const press = (id: string, act: () => void): void =>
      this.el(id).addEventListener("click", () => {
        if (performance.now() >= this.guard) act();
      });
    for (const button of this.el("shelf").querySelectorAll<HTMLButtonElement>("button")) {
      button.addEventListener("click", () => {
        this.rank = Number(button.dataset["rank"]);
        h.onTouch();
        this.pick();
      });
    }
    this.crests = crestTiles(this.el("crests"), (team) => {
      this.team = team;
      h.onTouch();
      this.pick();
    });
    press("draw", () => {
      if (this.cups && isOpen(this.cups, this.rank)) h.onDraw(this.rank, this.team);
    });
    press("shelfMenu", h.onMenu);
    for (const tab of this.pages.board.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
      tab.addEventListener("click", () => {
        h.onTouch();
        this.land();
        this.turn(tab.dataset["tab"] as Tab);
      });
    }
    press("go", () => {
      if (this.cups?.cup && nextMatch(this.cups.cup)) h.onPlay();
      else h.onNew();
    });
    press("boardMenu", h.onMenu);
    // It cannot be had back, so it is asked for twice.
    press("leave", () => {
      if (performance.now() < this.sureUntil) h.onLeave();
      else {
        this.sureUntil = performance.now() + SURE_MS;
        this.el("leave").textContent = LABELS.leaveSure;
        window.setTimeout(() => {
          if (performance.now() >= this.sureUntil) this.el("leave").textContent = LABELS.leaveCup;
        }, SURE_MS + 50);
      }
    });
    press("prizeOn", h.onNew);
    press("prizeMenu", h.onMenu);
  }

  private el(id: string): HTMLElement {
    const e = this.els.get(id);
    if (!e) throw new Error(`No element ${id}`);
    return e;
  }

  private open(view: View): void {
    this.view = view;
    for (const [name, page] of Object.entries(this.pages)) page.hidden = name !== view;
    this.guard = performance.now() + GUARD_MS;
  }

  close(): void {
    this.view = null;
    window.clearTimeout(this.timer);
    for (const page of Object.values(this.pages)) page.hidden = true;
  }

  // ---- the shelf

  /** Three cups, and which team is to go for one of them. */
  shelf(cups: Cups, rank: number, team: TeamId): void {
    this.cups = cups;
    this.rank = rank;
    this.team = team;
    this.open("shelf");
    this.pick();
  }

  /** What is picked on the shelf has changed. */
  private pick(): void {
    const { cups, rank, team } = this;
    if (!cups) return;
    const page = this.pages.shelf;
    page.dataset["cup"] = CUPS[rank];
    for (const button of this.el("shelf").querySelectorAll<HTMLButtonElement>("button")) {
      const which = Number(button.dataset["rank"]);
      button.setAttribute("aria-pressed", String(which === rank));
      button.classList.toggle("is-shut", !isOpen(cups, which));
    }
    const name = CUP_LABELS[rank] ?? "";
    if (this.el("cupName").dataset["text"] !== name) {
      lit(this.el("cupName"), name);
      restart(this.el("cupName"), "is-hit");
    }
    this.el("pick").textContent = pickLine(cups, rank);
    this.el("teamName").textContent = TEAMS[team].name;
    for (const [id, tile] of this.crests) {
      tile.setAttribute("aria-pressed", String(id === team));
      const has = cups.won[rank as 0 | 1 | 2]?.includes(id) ?? false;
      tile.classList.toggle("has-cup", has);
      const tag = tile.lastElementChild;
      if (tag) tag.textContent = has ? LABELS.won : "";
    }
    this.el("draw").classList.toggle("is-shut", !isOpen(cups, rank));
  }

  // ---- the board

  /** The championship that is on, or how it ended. `was` is how it stood when it was last looked at, and `drawn` has the teams land in their groups. */
  board(cups: Cups, was: Cup | null, drawn: boolean): void {
    const { cup } = cups;
    if (!cup) return;
    this.cups = cups;
    this.open("board");
    window.clearTimeout(this.timer);
    this.sureUntil = 0;
    this.el("leave").textContent = LABELS.leaveCup;
    const page = this.pages.board;
    page.dataset["cup"] = CUPS[cup.rank];
    const next = nextMatch(cup);
    this.el("title").textContent = next ? (CUP_LABELS[cup.rank] ?? "") : endTitle(cup);
    this.el("title").classList.toggle("is-long", !next);
    this.el("line").textContent = next ? homeLine(cups) : endLine(cups);
    const picture = this.el("headCup") as HTMLImageElement;
    if (picture.getAttribute("src") !== cupFile(cup.rank)) picture.src = cupFile(cup.rank);
    this.el("tie").hidden = !next;
    if (next) this.dress(cup.team, (next.home === cup.team ? next.away : next.home) ?? cup.team);
    this.el("goWord").textContent = next ? playLabel(next) : LABELS.newCup;
    this.el("leave").hidden = !next;
    const round = Math.min(roundOf(cup), ROUNDS - 1);
    this.round = round;
    this.turn(groupsFirst(cup, was) ? "tables" : "knockOut", was, drawn && !this.calm);
  }

  /** The two teams of the next match, each on a plate in its own colours. */
  private dress(own: TeamId, other: TeamId): void {
    const [mine, theirs] = bannersFor([own, other], 0);
    for (const [name, value] of lightsOf(mine, theirs)) this.pages.board.style.setProperty(name, value);
    for (const [id, team] of [["own", own], ["other", other]] as const) {
      const el = this.el(id);
      const crest = el.querySelector("img");
      if (crest) crest.src = crestFile(team);
      const name = el.querySelector("strong");
      if (name) name.textContent = TEAMS[team].name;
    }
  }

  /** Another part of the board. */
  private turn(tab: Tab, was: Cup | null = null, drawn = false): void {
    const cup = this.cups?.cup;
    if (!cup) return;
    this.tab = tab;
    for (const button of this.pages.board.querySelectorAll<HTMLButtonElement>("[data-tab]")) button.setAttribute("aria-selected", String(button.dataset["tab"] === tab));
    const panel = this.el("panel");
    panel.dataset["tab"] = tab;
    panel.classList.toggle("is-drawing", drawn);
    this.pages.board.classList.toggle("is-drawing", drawn);
    panel.textContent = "";
    if (tab === "tables") panel.append(table(cup, 0, was), table(cup, 1, was));
    else if (tab === "fixtures") panel.append(this.chips(cup), matches(cup, this.round));
    else panel.append(...knockOut(cup));
    if (drawn) this.draw();
  }

  /** The teams land in their groups one after another, first in the one and then in the other. */
  private draw(): void {
    const [a, b] = [...this.el("panel").querySelectorAll("ol")].map((list) => [...list.children]);
    const order = (a ?? []).flatMap((row, i) => [row, b?.[i]]).filter((row): row is Element => row !== undefined);
    const next = (i: number): void => {
      const row = order[i];
      if (!row) {
        this.land();
        return;
      }
      row.classList.add("is-in");
      this.h.onLand(i === order.length - 1);
      this.timer = window.setTimeout(() => next(i + 1), LANDS_MS);
    };
    this.timer = window.setTimeout(() => next(0), FIRST_MS);
  }

  /** The draw is over, or nobody waits for the end of it. */
  private land(): void {
    window.clearTimeout(this.timer);
    this.el("panel").classList.remove("is-drawing");
    this.pages.board.classList.remove("is-drawing");
  }

  /** One for every round, over its matches. */
  private chips(cup: Cup): HTMLElement {
    const row = document.createElement("div");
    row.className = "rounds";
    ROUND_LABELS.forEach((label, round) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.textContent = label;
      chip.setAttribute("aria-pressed", String(round === this.round));
      chip.classList.toggle("is-done", round < roundOf(cup));
      chip.addEventListener("click", () => {
        this.h.onTouch();
        this.round = round;
        this.turn("fixtures");
      });
      row.append(chip);
    });
    return row;
  }

  // ---- the cup itself

  /** It has been won. With `hall` the captain is lifting it in the hall behind the page, and the page leaves room for him. */
  prize(cups: Cups, who: string, hall: boolean): void {
    const { cup } = cups;
    if (!cup) return;
    this.cups = cups;
    this.open("prize");
    this.pages.prize.dataset["cup"] = CUPS[cup.rank];
    this.pages.prize.classList.toggle("is-hall", hall);
    (this.el("prizeCup") as HTMLImageElement).src = cupFile(cup.rank);
    for (const id of ["hallWord", "prizeWord"]) lit(this.el(id), endTitle(cup));
    this.el("prizeWho").textContent = who;
    this.el("prizeNext").textContent = endLine(cups);
  }

  /** Which of the pages is up, for a test script. */
  get showing(): string {
    return this.view === "board" ? `board ${this.tab}` : (this.view ?? "");
  }
}

// ---- the parts of the board. Whatever is written here is ours: the names of teams, and numbers.

const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));

/** A team in its own colours, for the row or the strip that is the person's. */
function own(el: HTMLElement, team: TeamId): void {
  const [glow] = TEAMS[team].glow;
  el.classList.add("is-own");
  for (const shade of ["rim", "top", "foot", "edge"] as const) el.style.setProperty(`--${shade}`, glow[shade]);
}

const crest = (team: TeamId): string => `<img src="${crestFile(team)}" alt="" width="320" height="320" draggable="false" />`;

/** The table of a group. Whoever stood somewhere else before slides from there to where they stand now. */
function table(cup: Cup, group: 0 | 1, was: Cup | null): HTMLElement {
  const box = document.createElement("div");
  box.className = "group";
  box.innerHTML = `<div class="heads"><b>${GROUP_LABELS[group]}</b>${TABLE.map((head) => `<span>${head}</span>`).join("")}</div>`;
  const list = document.createElement("ol");
  const rows = groupTable(cup, group);
  const before = was && was.scores.length < cup.scores.length ? groupTable(was, group) : null;
  rows.forEach((row, at) => {
    const line = tableRow(row, at);
    if (row.team === cup.team) own(line, row.team);
    if (before) {
      const stood = before.findIndex((r) => r.team === row.team);
      line.style.setProperty("--by", String(stood - at));
      line.classList.toggle("is-moved", stood !== at);
      line.classList.toggle("is-new", before[stood]?.played !== row.played);
    }
    list.append(line);
  });
  box.append(list);
  return box;
}

function tableRow(row: Row, at: number): HTMLElement {
  const line = document.createElement("li");
  line.setAttribute("aria-label", rowLabel(row, at));
  line.innerHTML = `<i>${at + 1}</i>${crest(row.team)}<b>${TEAMS[row.team].name}</b><span>${row.won}</span><span>${row.lost}</span><span>${signed(row.scored - row.against)}</span><strong>${row.points}</strong>`;
  return line;
}

/** One side of a match: the crest and the name, and what it scored. Or who is to be there. */
function sideOf(f: Fixture, side: 0 | 1): string {
  const team = side === 0 ? f.home : f.away;
  const lost = f.score !== null && f.score[side] < f.score[side === 0 ? 1 : 0];
  if (!team) return `<div class="team is-open"><b>${seat(f, side)}</b></div>`;
  return `<div class="team${lost ? " is-beaten" : ""}">${crest(team)}<b>${TEAMS[team].name}</b>${f.score ? `<strong>${f.score[side]}</strong>` : ""}</div>`;
}

/** A match in one strip, or as two lines one over the other in the knock-out. */
function strip(cup: Cup, f: Fixture): HTMLElement {
  const el = document.createElement("div");
  el.className = "strip";
  if (f.home === cup.team || f.away === cup.team) own(el, cup.team);
  el.innerHTML = `${sideOf(f, 0)}${f.score ? "" : `<em>${LABELS.versus}</em>`}${sideOf(f, 1)}`;
  return el;
}

function headed(text: string): HTMLElement {
  const el = document.createElement("span");
  el.className = "headed";
  el.textContent = text;
  return el;
}

/** The matches of one round, and the court they are on. */
function matches(cup: Cup, round: number): HTMLElement {
  const box = document.createElement("div");
  box.className = "matches";
  const court = courtOf(round);
  box.innerHTML = `<div class="place"><img src="${courtFile(court)}" alt="" width="336" height="144" draggable="false" /><b>${COURT_LABELS[court]}</b></div>`;
  let over = "";
  for (const f of programme(cup).filter((m) => m.round === round)) {
    const head = f.stage === Stage.Group ? (GROUP_LABELS[f.group as 0 | 1] ?? "") : matchName(f);
    if (head !== over) box.append(headed(head));
    over = head;
    box.append(strip(cup, f));
  }
  return box;
}

/** The semi-finals on the left. Between them, on the right, what they lead to, and under that who is third. */
function knockOut(cup: Cup): HTMLElement[] {
  const [one, two, third, final] = programme(cup).slice(-4) as [Fixture, Fixture, Fixture, Fixture];
  const box = (cls: string, ...parts: HTMLElement[]): HTMLElement => {
    const el = document.createElement("div");
    el.className = cls;
    el.append(...parts);
    return el;
  };
  const match = (cls: string, f: Fixture): HTMLElement => box(cls, headed(matchName(f)), strip(cup, f));
  const last = match("last", final);
  last.append(match("third", third));
  return [box("semis", match("semi", one), match("semi", two)), last];
}
