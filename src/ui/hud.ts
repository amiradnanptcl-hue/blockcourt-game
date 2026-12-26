// The shooting drill's own HUD, built from the same pieces as the match's: a board that hangs from
// the top edge, plates for what a shot did, and three pages. Text is only written when it changes.
import { SIM_HZ } from "../sim/constants";
import { Grade } from "../sim/shot";
import { type GameState, Phase } from "../sim/state";
import { CALLS, COUNTS, LABELS, streak } from "./labels";
import { lit, put, restart, stop } from "./lit";

export interface Results {
  score: number;
  target: number;
  makes: number;
  shots: number;
  perfects: number;
  bestStreak: number;
  best: number;
  newBest: boolean;
}

export interface HudHandlers {
  onStart(): void;
  onResume(): void;
  onAgain(): void;
}

/** Long enough that a thumb still tapping at the buzzer does not skip the results. */
const RESULTS_GUARD_MS = 700;

const HTML = `
  <div class="hud">
    <div class="board">
      <div class="side is-mine" data-id="plate"><span data-id="target"></span><b data-id="score">0</b></div>
      <div class="clock"><b data-id="clock"></b></div>
    </div>
    <div class="streak" data-id="streak"></div>
    <div class="calls"><div class="call" data-side="mine" data-id="call"><p><i data-id="callPoints"></i><b class="lit" data-id="callText"><em></em></b></p><span data-id="callNote"></span></div></div>
    <div class="hint" data-id="hint"></div>
  </div>
  <div class="notice" data-id="notice" hidden></div>
  <a class="back" data-ui data-id="back" href="./">${LABELS.menu}</a>
  <button class="screen start" data-ui data-id="start" type="button">
    <span class="deck">
      <span class="title">${LABELS.drill}</span>
      <span class="how">Hold to jump. Let go at the top.</span>
      <span class="goal" data-id="goal"></span>
      <span class="action">${LABELS.start}</span>
    </span>
  </button>
  <button class="screen paused" data-ui data-id="paused" type="button" hidden>
    <span class="deck">
      <span class="title">${LABELS.paused}</span>
      <span class="action">${LABELS.carryOn}</span>
    </span>
  </button>
  <div class="screen results" data-ui data-id="results" hidden>
    <div class="deck">
      <div class="verdict"><b class="lit" data-id="verdict"><em></em></b></div>
      <div class="total" data-id="total"></div>
      <dl>
        <div><dt>${COUNTS.made}</dt><dd data-id="made"></dd></div>
        <div><dt>${COUNTS.perfects}</dt><dd data-id="perfects"></dd></div>
        <div><dt>${COUNTS.longest}</dt><dd data-id="longest"></dd></div>
        <div><dt data-id="bestLabel">${COUNTS.best}</dt><dd data-id="best"></dd></div>
      </dl>
      <button class="action" type="button" data-id="again">${LABELS.again}</button>
    </div>
  </div>`;

export class Hud {
  private readonly root = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private score = -1;
  private seconds = -1;
  private streak = -1;
  private guard = 0;

  constructor(host: HTMLElement, target: number, seconds: number, h: HudHandlers) {
    this.root.className = "ui drill";
    this.root.innerHTML = HTML;
    for (const el of this.root.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    host.append(this.root);
    this.el("target").textContent = `Target ${target}`;
    this.el("goal").textContent = `Score ${target} in ${seconds} seconds`;
    this.el("start").addEventListener("click", h.onStart);
    this.el("paused").addEventListener("click", h.onResume);
    this.el("again").addEventListener("click", () => {
      if (performance.now() >= this.guard) h.onAgain();
    });
  }

  private el(id: string): HTMLElement {
    const e = this.els.get(id);
    if (!e) throw new Error(`No element ${id}`);
    return e;
  }

  /** Shows one screen, or none during play. */
  screen(name: "start" | "paused" | "results" | null): void {
    for (const id of ["start", "paused", "results"]) this.el(id).hidden = id !== name;
    this.el("back").hidden = name === null;
    this.el("streak").hidden = name === "results";
    if (name !== "results") return;
    // What was said of the last ball is not left hanging over the page.
    stop(this.el("call"), "is-on");
    this.guard = performance.now() + RESULTS_GUARD_MS;
  }

  update(s: GameState): void {
    if (s.score !== this.score) {
      const up = s.score > this.score && this.score >= 0;
      this.score = s.score;
      put(this.el("score"), String(s.score));
      if (up) restart(this.el("plate"), "is-hit");
    }
    const seconds = Math.ceil(s.timeLeft / SIM_HZ);
    if (seconds !== this.seconds) {
      this.seconds = seconds;
      const clock = this.el("clock");
      put(clock, String(seconds));
      clock.classList.toggle("is-low", seconds <= 10 && s.phase !== Phase.Warmup);
    }
    if (s.streak !== this.streak) {
      this.streak = s.streak;
      const el = this.el("streak");
      el.classList.toggle("is-on", s.streak >= 2);
      if (s.streak >= 2) put(el, streak(s.streak));
    }
  }

  hint(text: string | null): void {
    const el = this.el("hint");
    if (text !== null) put(el, text);
    el.classList.toggle("is-on", text !== null);
  }

  private call(text: string, note = "", points = 0): void {
    put(this.el("callPoints"), points > 0 ? `+${points}` : "");
    lit(this.el("callText"), text);
    put(this.el("callNote"), note);
    restart(this.el("call"), "is-on");
  }

  /** Says how the release was, the moment it happens. */
  released(grade: number): void {
    if (grade === Grade.Perfect) this.call("Perfect");
    else if (grade === Grade.Good) this.call("Good");
    else if (grade === Grade.Early) this.call("Early", "Hold a little longer");
    else if (grade === Grade.Late) this.call("Late", "Let go sooner");
  }

  scored(points: number): void {
    this.call("", "", points);
  }

  /** A miss after a Good release still needs a reason. */
  missed(s: GameState): void {
    if (s.last.grade !== Grade.Good) return;
    const ms = Math.round((Math.abs(s.last.error) * 1000) / SIM_HZ);
    this.call(CALLS.offRim, s.last.error < 0 ? `${ms} ms early` : `${ms} ms late`);
  }

  faked(): void {
    this.call(CALLS.short, "Keep holding until the top");
  }

  results(r: Results): void {
    const short = r.target - r.score;
    lit(this.el("verdict"), short <= 0 ? CALLS.cleared : `${short} Short`);
    this.el("total").textContent = String(r.score);
    this.el("made").textContent = `${r.makes} of ${r.shots}`;
    this.el("perfects").textContent = String(r.perfects);
    this.el("longest").textContent = String(r.bestStreak);
    this.el("bestLabel").textContent = r.newBest ? COUNTS.newBest : COUNTS.best;
    this.el("best").textContent = String(r.best);
    this.el("results").classList.toggle("is-lost", short > 0);
    this.el("results").classList.toggle("is-best", r.newBest);
  }

  notice(text: string | null): void {
    const el = this.el("notice");
    el.hidden = text === null;
    el.textContent = text ?? "";
  }
}
