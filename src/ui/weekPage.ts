// The page of the Weekly Cup: the three matches everybody has this week, on their court, with the best this
// person has made of each. Any of them can be picked and played, as often as they like.
import { TEAMS } from "../levels/teams";
import type { Desk } from "../season/desk";
import type { TeamId } from "../sim/match/teams";
import { courtOfWeek, matchesOf, nextOf, totalOf, wonAll } from "../season/weekly";
import { cupLine, resultLine, weekLevel, weekMatchLabel } from "../season/words";
import { weekdayOf } from "../season/calendar";
import { BALL_FILE, courtFile, crestFile, WEEKLY_FILE } from "./brand";
import { bars, ICONS } from "./icons";
import { COURT_LABELS, LABELS } from "./labels";
import { put, restart } from "./lit";

export interface WeekPageHandlers {
  /** Another of the three was picked. */
  onTouch(): void;
  /** On to the match of this level. */
  onPlay(level: number): void;
  onSeason(): void;
  /** To the table of the cup. */
  onRanks(): void;
  onMenu(): void;
}

const ball = `<img src="${BALL_FILE}" alt="" width="480" height="480" draggable="false" />`;

const HTML = `
  <div class="deck">
    <div class="cup-head"><span class="title">${LABELS.weeklyCup}</span><p class="cup-line" data-id="line"></p><img src="${WEEKLY_FILE}" alt="" width="374" height="520" draggable="false" /></div>
    <div class="week-court"><img data-id="court" alt="" draggable="false" /><b data-id="courtName"></b></div>
    <div class="week-ties" data-id="ties" role="group" aria-label="${LABELS.weeklyCup}"></div>
    <p class="aside" data-id="note"></p>
    <button class="action is-ball" type="button" data-id="go"><b data-id="goWord"></b>${ball}</button>
    <div class="ways">
      <button class="quiet" type="button" data-id="menu">${LABELS.menu}</button>
      <button class="quiet" type="button" data-id="ranks">${LABELS.leaderboard}</button>
      <button class="quiet" type="button" data-id="season">${LABELS.season}</button>
    </div>
  </div>`;

const GUARD_MS = 500;

export class WeekPage {
  private readonly page = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  /** Which of the three is picked. */
  private at = 0;
  private guard = 0;

  constructor(
    root: HTMLElement,
    private readonly calm: boolean,
    h: WeekPageHandlers,
  ) {
    const { page } = this;
    page.className = "screen cup season weekly";
    page.dataset["ui"] = "";
    page.hidden = true;
    page.innerHTML = HTML;
    for (const el of page.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    const press = (id: string, act: () => void): void =>
      this.el(id).addEventListener("click", () => {
        if (performance.now() >= this.guard) act();
      });
    press("go", () => h.onPlay(this.at));
    press("menu", h.onMenu);
    press("season", h.onSeason);
    press("ranks", h.onRanks);
    this.el("ties").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-at]") : null;
      if (!button) return;
      h.onTouch();
      this.pick(Number(button.dataset["at"]));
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

  /** Puts the page up for somebody who plays for `own`. `at` is the match they have just played, or -1 for the next one to win. `tables` says that there are any. */
  show({ season }: Desk, own: TeamId, at = -1, tables = true): void {
    this.page.hidden = false;
    this.el("ranks").hidden = !tables;
    this.guard = performance.now() + GUARD_MS;
    const left = 7 - weekdayOf(season.day);
    put(this.el("line"), `The same three matches for everybody. ${left === 1 ? "Last day" : `${left} days left`}`);
    const court = courtOfWeek(season.week);
    const picture = this.el("court") as HTMLImageElement;
    if (picture.getAttribute("src") !== courtFile(court)) picture.src = courtFile(court);
    put(this.el("courtName"), COURT_LABELS[court]);
    this.el("ties").innerHTML = matchesOf(season.week, own)
      .map(({ level, rival }, k) => {
        const score = season.cup[k] ?? null;
        const won = score !== null && score[0] > score[1];
        return `<button type="button" data-at="${k}" class="${won ? "is-won" : score ? "is-lost" : ""}" style="--k:${k}"><span>${bars(level + 1)}<b>${weekLevel(k)}</b></span><img src="${crestFile(rival)}" alt="" width="320" height="320" draggable="false" /><strong>${TEAMS[rival].name}</strong><em>${resultLine(score)}</em><i>${won ? ICONS.tick : ""}</i></button>`;
      })
      .join("");
    const total = totalOf(season.cup);
    const played = season.cup.some((score) => score !== null);
    put(this.el("note"), played ? `${cupLine(season)}. Together ${total > 0 ? "+" : ""}${total} points. Your best results count` : "Try each as often as you like. Your best results count");
    this.page.classList.toggle("is-whole", wonAll(season.cup));
    this.pick(at < 0 ? nextOf(season.cup) : at);
    if (!this.calm) restart(this.el("ties"), "is-in");
  }

  private pick(at: number): void {
    this.at = at;
    for (const button of this.el("ties").querySelectorAll<HTMLElement>("[data-at]")) button.setAttribute("aria-pressed", String(Number(button.dataset["at"]) === at));
    put(this.el("goWord"), weekMatchLabel(at));
  }
}
