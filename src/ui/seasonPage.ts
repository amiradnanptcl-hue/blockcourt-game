// The page of a season, in four parts: today's goals with the week's match days, the track of looks, the
// league, and what the Atoshi app is to give for it all. What is on it is worked out in src/season. This
// shows it, and says what was pressed.
import type { Cups } from "../cup/cupStore";
import type { Progress } from "../progress/ladder";
import { weekdayOf } from "../season/calendar";
import type { Desk } from "../season/desk";
import { BEST, DIVISIONS, MARKS, sumOf } from "../season/league";
import { wearing } from "../season/looks";
import { forceOf, VERIFYING } from "../season/rewards";
import { DAYS_WANTED, daysDone, type Season } from "../season/season";
import { goalsOf, wordsOf } from "../season/today";
import { nextStop, type Stop, trackOf } from "../season/track";
import { amountOf, balanceOf, cupLine, daysLine, goalsDone, KIND_LABELS, leagueLine, playLine, rewardRows, seasonTitle, stopLine, timeLeft, weekLine } from "../season/words";
import { BALL_FILE, cupFile, WEEKLY_FILE } from "./brand";
import { ICONS } from "./icons";
import { DAYS, LABELS } from "./labels";
import { put, restart } from "./lit";
import { badge, BOLT, COIN, lookArt, pays, showBadge } from "./seasonArt";

export interface SeasonPageHandlers {
  /** Another part of it, or a look that is not open yet. Nothing comes of it. */
  onTouch(): void;
  /** A look has been pressed that is open to them. */
  onLook(stop: Stop): void;
  /** The ball on the track lands on a look. `last` is the furthest they have come. */
  onHop(last: boolean): void;
  /** To the guide. */
  onHow(): void;
  onPlay(): void;
  onWeek(): void;
  /** To the tables of the world and of their country. */
  onRanks(): void;
  onMenu(): void;
}

export type SeasonTab = "today" | "track" | "league" | "rewards";
const TABS: readonly SeasonTab[] = ["today", "track", "league", "rewards"];

/** What the page is to show. */
export interface SeasonView {
  readonly desk: Desk;
  readonly progress: Progress;
  readonly cups: Cups;
  /** The ball that is played with. */
  readonly ball: string;
  readonly now: number;
  /** Where they stand on the tables (season/ranksWords.ts), or "" if there are none. */
  readonly where: string;
}

const ball = `<img src="${BALL_FILE}" alt="" width="480" height="480" draggable="false" />`;

const HTML = `
  <div class="deck">
    <div class="cup-head"><span class="title" data-id="title"></span><p class="cup-line" data-id="line"></p>${badge(0, "badge")}</div>
    <button class="how-to" type="button" data-id="how"><i class="play-mark"></i><b>${LABELS.howItWorks}</b><span>${LABELS.watch}</span></button>
    <div class="tabs" role="tablist">${TABS.map((tab) => `<button type="button" role="tab" data-tab="${tab}">${LABELS[tab]}</button>`).join("")}</div>
    <div class="panel" data-id="panel" role="tabpanel"></div>
    <button class="action is-ball" type="button" data-id="go"><span><b>${LABELS.play}</b><small data-id="boost"></small></span>${ball}</button>
    <div class="ways">
      <button class="quiet" type="button" data-id="menu">${LABELS.menu}</button>
      <button class="quiet" type="button" data-id="ranks">${LABELS.leaderboard}</button>
      <button class="quiet" type="button" data-id="week">${LABELS.weeklyCup}</button>
    </div>
  </div>`;

/** Long enough that a thumb still tapping at the page before does not press anything on this one. */
const GUARD_MS = 500;
/** The ball on the track is so long in the air between two looks, and no longer than this altogether. */
const HOP_MS = 190;
const WAY_MS = 1900;
/** The track is four looks wide, and goes to and fro. */
const WIDE = 4;

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Where the ball lands on the plate of the `k`th look, in hundredths of its place: beside the look, on the corner. The way comes in from the left. */
function placeOf(k: number): Point {
  if (k < 0) return { x: -18, y: 34 };
  const row = Math.floor(k / WIDE);
  const col = row % 2 === 0 ? k % WIDE : WIDE - 1 - (k % WIDE);
  return { x: col * 100 + 82, y: row * 100 + 34 };
}

/** The highest point of the bounce from the `k`th look to the next, as the corner of a curve. */
function bendOf(k: number): Point {
  const a = placeOf(k);
  const b = placeOf(k + 1);
  // From one end of a row down to the next it swings out over the side.
  if (a.x === b.x) return { x: a.x > (WIDE * 100) / 2 ? a.x + 40 : -34, y: (a.y + b.y) / 2 };
  return { x: (a.x + b.x) / 2, y: a.y - 58 };
}

/** A point of that bounce, `t` of the way along it. */
function along(k: number, t: number): Point {
  const a = placeOf(k);
  const b = placeOf(k + 1);
  const c = bendOf(k);
  const at = (p: number, q: number, r: number): number => (1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * r;
  return { x: at(a.x, c.x, b.x), y: at(a.y, c.y, b.y) };
}

export class SeasonPage {
  private readonly page = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private view: SeasonView | null = null;
  private tab: SeasonTab = "today";
  /** The look on the track that is spoken of. */
  private stop: Stop | null = null;
  private guard = 0;
  private timers: number[] = [];

  /** `root` is the page everything over the picture is on. `calm` is for somebody who has asked for less motion. */
  constructor(
    root: HTMLElement,
    private readonly calm: boolean,
    private readonly h: SeasonPageHandlers,
  ) {
    const { page } = this;
    page.className = "screen cup season";
    page.dataset["ui"] = "";
    page.hidden = true;
    page.innerHTML = HTML;
    for (const el of page.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    for (const button of page.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
      button.addEventListener("click", () => {
        h.onTouch();
        this.turn(button.dataset["tab"] as SeasonTab);
      });
    }
    const press = (id: string, act: () => void): void =>
      this.el(id).addEventListener("click", () => {
        if (performance.now() >= this.guard) act();
      });
    press("how", h.onHow);
    press("go", h.onPlay);
    press("menu", h.onMenu);
    press("week", h.onWeek);
    press("ranks", h.onRanks);
    // The parts are written again and again, so what is pressed in them is heard here.
    this.el("panel").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button") : null;
      if (button?.dataset["at"] !== undefined) this.look(Number(button.dataset["at"]));
      else if (button?.dataset["to"] === "ranks") h.onRanks();
      else if (button) h.onWeek();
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
    this.still();
  }

  /** Puts the page up. */
  show(view: SeasonView, tab: SeasonTab = "today"): void {
    this.view = view;
    this.page.hidden = false;
    this.guard = performance.now() + GUARD_MS;
    const { season, rewards } = view.desk;
    put(this.el("title"), seasonTitle(season.number));
    put(this.el("line"), weekLine(season.day));
    showBadge(this.el("badge"), season.division);
    this.page.classList.toggle("is-untold", rewards === "hidden");
    this.el("ranks").hidden = view.where === "";
    this.turn(tab);
  }

  /** The server has said where they stand. */
  placed(where: string): void {
    if (this.view) this.view = { ...this.view, where };
    const line = this.el("panel").querySelector<HTMLElement>("[data-to] span");
    if (line) put(line, where);
  }

  /** Something on it has changed: a look was put on, or the day has. */
  refresh(view: SeasonView): void {
    this.view = view;
    if (this.tab === "track") this.dress();
    else this.turn(this.tab);
  }

  /** Nothing goes on moving, or sounding, on a part that is not there any more. */
  private still(): void {
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers = [];
  }

  /** Another part of it. */
  private turn(tab: SeasonTab): void {
    const { view } = this;
    if (!view) return;
    this.still();
    this.tab = tab;
    for (const button of this.page.querySelectorAll<HTMLButtonElement>("[data-tab]")) button.setAttribute("aria-selected", String(button.dataset["tab"] === tab));
    const panel = this.el("panel");
    panel.dataset["tab"] = tab;
    panel.innerHTML = tab === "today" ? this.today(view) : tab === "track" ? this.track(view) : tab === "league" ? this.league(view) : this.rewards(view);
    put(this.el("boost"), playLine(view.desk.season, view.desk.rewards, tab === "today" || tab === "rewards"));
    if (tab === "track") this.walk(view);
    if (!this.calm) restart(panel, "is-in");
  }

  // ---- today

  private today({ desk, now }: SeasonView): string {
    const { season, rewards, account } = desk;
    const told = rewards !== "hidden";
    const test = account !== null;
    const goals = goalsOf(season.day).map((goal, k) => {
      const have = season.goals[k] ?? 0;
      const done = have >= goal.need;
      return `<li class="${done ? "is-done" : ""}" style="--far:${(100 * have) / goal.need}%;--k:${k}"><b>${wordsOf(goal)}</b><span>${done ? ICONS.tick : `${have} of ${goal.need}`}</span></li>`;
    });
    const at = weekdayOf(season.day);
    const days = DAYS.map((day, k) => `<li class="${season.days & (1 << k) ? "is-played" : ""} ${k === at ? "is-today" : k < at ? "is-past" : ""}" style="--k:${k}"><i>${ball}</i><b>${day}</b></li>`);
    return `
      <div class="heading"><b>${LABELS.daysGoals}</b><span>${timeLeft(now)}</span>${told ? pays("atos", VERIFYING.goals, test && goalsDone(season) === goals.length) : ""}</div>
      <ul class="day-goals">${goals.join("")}</ul>
      <div class="heading"><b>${LABELS.matchDays}</b><span>${daysLine(season)}</span>${told ? pays("atos", VERIFYING.days, test && daysDone(season) >= DAYS_WANTED) : ""}</div>
      <ol class="match-days">${days.join("")}</ol>
      <button class="to-week" type="button"><img src="${WEEKLY_FILE}" alt="" width="374" height="520" draggable="false" /><b>${LABELS.weeklyCup}</b><span>${cupLine(season)}</span></button>
      <p class="aside">${account ? `${COIN}Your test balance: ${amountOf(account.atos)} verifying ATOS` : told ? `${COIN}The Atoshi app is to pay these. Nothing is paid yet` : "Every match against the computer counts, won or lost"}</p>`;
  }

  // ---- the track

  private track({ desk }: SeasonView): string {
    const { number, points } = desk.season;
    const stops = trackOf(number);
    const arcs = stops.map((_, k) => {
      const a = placeOf(k - 1);
      const b = placeOf(k);
      const c = bendOf(k - 1);
      return `<path class="${(stops[k]?.at ?? 0) <= points ? "is-done" : ""}" d="M${a.x} ${a.y}Q${c.x} ${c.y} ${b.x} ${b.y}"/>`;
    });
    const places = stops.map((stop, k) => {
      const row = Math.floor(k / WIDE);
      const col = row % 2 === 0 ? k % WIDE : WIDE - 1 - (k % WIDE);
      return `<button type="button" data-at="${k}" style="grid-area:${row + 1}/${col + 1}">${lookArt(stop)}<b>${amountOf(stop.at)}</b><i class="on-mark">${ICONS.tick}</i></button>`;
    });
    return `
      <div class="road"><svg viewBox="0 0 400 400" preserveAspectRatio="none" aria-hidden="true">${arcs.join("")}</svg>${places.join("")}<i class="road-ball">${ball}</i></div>
      <div class="look-line"><p><b></b><span></span></p><strong>${amountOf(points)}<small>${LABELS.yourPoints}</small></strong></div>`;
  }

  /** What each look on the track is to this person, and the line about the one that is spoken of. */
  private dress(): void {
    const { view, stop } = this;
    if (!view) return;
    const { desk } = view;
    const { number, points } = desk.season;
    const next = nextStop(number, points);
    const on = (s: Stop): boolean => (s.kind === "ball" ? view.ball === s.id : wearing(desk.wear, s));
    const stops = trackOf(number);
    for (const button of this.el("panel").querySelectorAll<HTMLElement>("[data-at]")) {
      const s = stops[Number(button.dataset["at"])];
      if (!s) continue;
      const has = s.at <= points || desk.has(s);
      button.classList.toggle("is-far", !has);
      button.classList.toggle("is-next", s === next);
      button.classList.toggle("is-on", has && on(s));
      button.setAttribute("aria-pressed", String(s === stop));
      button.setAttribute("aria-label", `${s.name}, ${KIND_LABELS[s.kind]}. ${stopLine(s, has ? s.at : points, on(s))}`);
    }
    const line = this.el("panel").querySelector(".look-line p");
    if (!line || !stop) return;
    const has = stop.at <= points || desk.has(stop);
    put(line.firstElementChild as HTMLElement, `${stop.name} ${KIND_LABELS[stop.kind]}`);
    put(line.lastElementChild as HTMLElement, stopLine(stop, has ? stop.at : points, on(stop)));
  }

  /** The ball comes in and bounces from look to look, as far as this person has come. */
  private walk(view: SeasonView): void {
    const { number, points } = view.desk.season;
    const stops = trackOf(number);
    const next = nextStop(number, points);
    this.stop = next ?? stops.at(-1) ?? null;
    this.dress();
    const road = this.el("panel").querySelector<HTMLElement>(".road");
    const hop = road?.querySelector<HTMLElement>(".road-ball");
    if (!road || !hop) return;
    // The last look they have, and how much of the way to the next.
    const last = stops.filter((s) => s.at <= points).length - 1;
    const from = stops[last]?.at ?? 0;
    const part = next ? (points - from) / (next.at - from) : 0;
    const [wide, high] = [road.clientWidth / 400, road.clientHeight / 400];
    const move = ({ x, y }: Point): string => `translate(${(x * wide).toFixed(1)}px, ${(y * high).toFixed(1)}px)`;
    hop.style.transform = move(along(last, part));
    if (this.calm) return;
    const hops = last + 1 + part;
    if (hops === 0) return;
    const each = Math.min(HOP_MS, WAY_MS / hops);
    const frames: Keyframe[] = [];
    for (let k = -1; k <= last; k++) {
      const most = k === last ? part : 1;
      for (let i = k === -1 ? 0 : 1; i <= 8; i++) if (i / 8 <= most) frames.push({ transform: move(along(k, i / 8)), offset: (k + 1 + i / 8) / hops });
    }
    frames.push({ transform: move(along(last, part)), offset: 1 });
    hop.animate(frames, { duration: hops * each, delay: 160, fill: "backwards", easing: "linear" });
    road.querySelectorAll<HTMLElement>("[data-at]").forEach((place, k) => {
      if (k > last) return;
      place.style.setProperty("--after", `${160 + (k + 1) * each}ms`);
      place.classList.add("is-lighting");
      this.timers.push(window.setTimeout(() => this.h.onHop(k === last), 160 + (k + 1) * each));
    });
  }

  /** One of the looks has been pressed. */
  private look(k: number): void {
    const { view } = this;
    const stop = view && trackOf(view.desk.season.number)[k];
    if (!view || !stop) return;
    this.stop = stop;
    if (stop.at <= view.desk.season.points || view.desk.has(stop)) this.h.onLook(stop);
    else this.h.onTouch();
    this.dress();
    const line = this.el("panel").querySelector<HTMLElement>(".look-line");
    if (line && !this.calm) restart(line, "is-hit");
  }

  // ---- the league

  private league({ desk, where }: SeasonView): string {
    const { season } = desk;
    const { division, best } = season;
    const points = sumOf(best);
    const mark = MARKS[division] ?? MARKS[0];
    const { up = 0, down = 0 } = mark ?? {};
    // The bar goes a little beyond the furthest mark there is on it, or as far as they have come.
    const all = Math.max(Number.isFinite(up) ? up * 1.18 : down * 1.6, points, 1);
    const at = (n: number): string => `${Math.min(100, (100 * n) / all).toFixed(1)}%`;
    const flag = (n: number, cls: string): string => (n > 0 && Number.isFinite(n) ? `<i class="flag ${cls} ${points >= n ? "is-past" : ""}" style="left:${at(n)}"><b>${n}</b></i>` : "");
    const rungs = DIVISIONS.map((name, k) => `<li class="${k === division ? "is-mine" : k < division ? "is-past" : ""}" style="--n:${k}">${badge(k)}<b>${name}</b></li>`);
    const ten = Array.from({ length: BEST }, (_, k) => `<li class="${best[k] ? "is-full" : ""}">${best[k] ?? ""}</li>`);
    return `
      <ol class="rungs">${rungs.join("")}</ol>
      <div class="week-bar" style="--far:${at(points)}"><i></i>${flag(down, "is-down")}${flag(up, "is-up")}</div>
      <p class="league-line">${leagueLine(season)}</p>
      <div class="heading"><b>${LABELS.bestTen}</b><span>${points}</span></div>
      <ol class="ten">${ten.join("")}</ol>
      <p class="aside${where === "" ? "" : " is-spare"}">Your ten best matches of the week count. On Monday you go up, stay or go down</p>
      ${where === "" ? "" : `<button class="to-week to-ranks" type="button" data-to="ranks"><img src="${cupFile(2)}" alt="" width="374" height="520" draggable="false" /><b>${LABELS.leaderboard}</b><span>${where}</span></button>`}`;
  }

  // ---- what it brings in the Atoshi app

  private rewards({ desk, progress, cups, now }: SeasonView): string {
    const { season, account } = desk;
    const rows = rewardRows(season, progress, cups, account !== null).map(
      ({ kind, what, how, amount, done }) => `<li class="is-${kind}${done ? " is-done" : ""}">${kind === "atos" ? COIN : BOLT}<p><b>${what}</b><span>${how}</span></p><strong>${amount}${done ? ICONS.tick : ""}</strong></li>`,
    );
    if (account) {
      const { atos, force, how } = balanceOf(account, forceOf(progress, cups), now);
      return `
      <div class="purse"><p>${COIN}<b>${atos}</b><span>${LABELS.verifying}</span><em>${LABELS.testOnly}</em></p><p class="is-force">${BOLT}<b>${force}</b><span>${how}</span></p></div>
      <ul class="pay-rows">${rows.join("")}</ul>
      <p class="aside is-spare">Kept on this phone as a test. It is not in your Atoshi account</p>`;
    }
    return `
      <div class="heading"><b>${LABELS.inApp}</b><em>${LABELS.notPaid}</em></div>
      <ul class="pay-rows">${rows.join("")}</ul>
      <p class="aside is-key"><span>${COIN}Verifying ATOS</span><span>${BOLT}Force for your mining</span></p>`;
  }
}

/** The part of the page that has something new to show after a season has moved on from `was`. */
export const tabFor = (was: Season, now: Season): SeasonTab => (nextStop(now.number, was.points)?.at !== nextStop(now.number, now.points)?.at ? "track" : "today");
