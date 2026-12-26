// The page of the Demo: whose turn it is, the few things a move is made of and which of them it is at, the one
// word beside the control there is something to do with, the two hands that show it, the names on the court,
// and the list of lessons. What is on it is worked out in tourPage.ts, where the hands belong in
// src/tour/pointing.ts, and how they move there in finger.ts.
import { smoothstep } from "../sim/math";
import type { Pointing } from "../tour/pointing";
import { type Lean, NOWHERE, Point, Way, wordsFor } from "../tour/script";
import { STEPS } from "../tour/steps";
import { Shout, type Tour, Turn } from "../tour/tour";
import { HAND_FILE } from "./brand";
import { Finger } from "./finger";
import { ICONS } from "./icons";
import { LABELS, PARTS } from "./labels";
import { lit, put, restart, stop } from "./lit";
import { createCall, createOffer, keysFor, Leads, MODES, Mood, namesOn, offer, PAGES, Page, SHOUTS, tell, Tone } from "./tourPage";

export interface TourHudHandlers {
  /** On: to the next thing said, to the person's own turn, or to the next lesson. */
  onNext(): void;
  /** To the lesson before, or to see this one done. */
  onBack(): void;
  onLesson(index: number): void;
  /** From the list of lessons: on with the Demo, to a match, or to the home screen. */
  onLead(to: Leads): void;
  /** When the move that a lesson is about opens in matches, or nothing if it is theirs already. */
  opens(lesson: string): string;
}

/** Somewhere on the screen, in CSS pixels. */
export interface Spot {
  x: number;
  y: number;
}

/** Where the stick is drawn, as shares of the screen: where a left thumb rests. How far it goes, as in play. */
const STICK_X = 0.25;
const STICK_Y = 0.745;
const STICK_PX = 52;
const KNOB = 34;
/** The keys in its place where there is a keyboard: how far each is from the middle of the four, in CSS pixels. */
const KEYS = [
  { name: "W", x: 0, y: -26 },
  { name: "A", x: -51, y: 26 },
  { name: "S", x: 0, y: 26 },
  { name: "D", x: 51, y: 26 },
] as const;
/** A fingertip is on the lower half of a key, so that its letter can be read. */
const ON_KEY = 9;
/** How far off the glass a hand is held, in CSS pixels, and how much nearer to the eye that brings it. */
const LIFT_PX = 15;
const LIFT_SIZE = 0.05;
/** How far a hand leans, in degrees. At the top of the screen, a share of it, it lies down, so that it is not over what is said below. */
const LEAN = 26;
const LEAN_HIGH = 70;
const HIGH = 0.13;
const LOW = 0.24;
/** The most letters in the name of a lesson that has the whole line to itself. */
const LONG_TITLE = 12;
/** With time going by slower than this, the edges of the picture go dark. */
const HUSHED = 0.3;
/** The most things that a move is made of. */
const MOST = Math.max(...STEPS.map((step) => step.rows.length));

const hand = (id: string, cls: string): string =>
  `<i class="touch" data-id="${id}Touch"></i><div class="hand${cls}" data-id="${id}" hidden><img src="${HAND_FILE}" alt="" width="192" height="420" draggable="false" /></div>`;
const tag = (id: string): string => `<div class="tag" data-id="${id}" hidden><b></b></div>`;

const HTML = `
  <div class="tour" data-id="tour" hidden>
    <div class="hush" data-id="hush"></div>
    ${tag("tag0")}${tag("tag1")}
    <div class="tour-card" data-id="card">
      <div class="tour-head">
        <b class="tour-mode">${ICONS.eye}${ICONS.tour}${ICONS.tick}<span data-id="mode"></span></b>
        <div class="tour-way" data-id="way" aria-hidden="true"></div>
      </div>
      <h2 class="lit" data-id="title"><em></em></h2>
      <div class="tour-steps" data-id="steps">
        <ol>${`<li><i></i>${ICONS.tick}<span></span></li>`.repeat(MOST)}</ol>
        <small data-id="when" hidden></small>
      </div>
      <p class="tour-say" data-id="say" aria-live="polite">${ICONS.tick}<span data-id="words"></span></p>
    </div>
    <div class="turn-sign" data-id="turn" role="status"><b>${ICONS.eye}${ICONS.tour}<span data-id="turnWord"></span></b></div>
    <div class="stick" data-id="stick"><i data-id="knob"></i></div>
    <div class="keys" data-id="keys">${KEYS.map((k) => `<kbd style="left:${k.x}px;top:${k.y}px">${k.name}</kbd>`).join("")}</div>
    <div class="flick" data-id="flick"><i></i><i></i></div>
    <div class="caps" data-id="caps"><kbd class="is-main">Space</kbd><kbd class="is-second">Shift</kbd><kbd class="is-left" data-id="capLeft">Q</kbd><kbd class="is-right" data-id="capRight">E</kbd><kbd class="is-back" data-id="capBack">C</kbd><kbd class="is-round" data-id="capRound">V</kbd></div>
    ${hand("left", " is-left")}${hand("right", "")}
    <div class="does" data-id="does" hidden><b></b></div>
    <div class="tour-go" data-ui>
      <button class="quiet" type="button" data-id="back">${LABELS.back}</button>
      <button class="action" type="button" data-id="next">${LABELS.next}</button>
    </div>
  </div>
  <div class="screen lessons" data-ui data-id="lessons" hidden>
    <div class="deck">
      <span class="title" data-id="head">${LABELS.lessons}</span>
      <span class="how" data-id="note"></span>
      <div class="lesson-list" data-id="list"></div>
      <button class="action" type="button" data-id="go">${LABELS.carryOn}</button>
      <button class="quiet" type="button" data-id="out">${LABELS.leaveTour}</button>
    </div>
  </div>`;

const TONES: Record<Tone, string> = { [Tone.Watch]: "watch", [Tone.Yours]: "yours", [Tone.Tip]: "tip", [Tone.Done]: "done" };
const MOODS: Record<Mood, string> = { [Mood.Wait]: "wait", [Mood.Go]: "go", [Mood.Now]: "now", [Mood.Good]: "good" };
const TURNS: Readonly<Record<Shout, string>> = { [Shout.None]: "", [Shout.Watch]: "watch", [Shout.Yours]: "yours" };
/** What the controls are called in tour.css. */
const CONTROLS: Partial<Record<Point, string>> = { [Point.Stick]: "stick", [Point.Main]: "main", [Point.Second]: "second", [Point.Flick]: "flick" };
/**
 * Which way a flick goes: where the hand moves, what the arrows beside the button are called, the key that does the same
 * and how far that key is to one side of the middle of the button, in CSS pixels.
 */
const FLICKS: Readonly<Record<Way, readonly [right: number, down: number, arrows: string, cap: string, aside: number]>> = {
  [Way.Right]: [1, 0, "side", "capRight", 31],
  [Way.Left]: [-1, 0, "side", "capLeft", -31],
  [Way.Up]: [0, -1, "up", "capRound", 0],
  [Way.Down]: [0, 1, "down", "capBack", 0],
};
/** And how far these keys are over where a finger is on the button. */
const CAPS_UP = 115;
/** The names on the court there is room for at once. */
const TAGS = ["tag0", "tag1"] as const;

export class TourHud {
  private readonly els = new Map<string, HTMLElement>();
  private readonly dashes: HTMLElement[] = [];
  private readonly steps: HTMLElement[];
  private readonly chips: HTMLButtonElement[] = [];
  private readonly left: Finger;
  private readonly right: Finger;
  private readonly now = createOffer();
  private readonly call = createCall();
  /** The keys that steer, and which of them are down. */
  private readonly keys: HTMLElement[];
  private readonly held = [false, false, false, false];
  private readonly spot: Spot = { x: 0, y: 0 };
  private scene = -1;
  private said = "";
  private tone: Tone | -1 = -1;
  private row = -1;
  private shout: Shout = Shout.None;
  private next: string | null = null;
  private back: string | null = null;
  private loud = true;
  private word = "";
  private wordAt: Point | typeof NOWHERE = NOWHERE;
  private mood: Mood | -1 = -1;
  private way: string | null = null;
  /** The last way a thumb was to go. */
  private flick: Way = Way.Right;
  private hushed = false;
  private idle = false;
  private past = false;
  private shown = false;
  private leaf: Page = Page.List;
  private knobX = 0;
  private knobY = 0;
  private leftTouches = 0;
  private rightTouches = 0;

  /** `root` is the page the game's own buttons are on, and `touch` says that it is played with thumbs. */
  constructor(
    private readonly root: HTMLElement,
    private readonly touch: boolean,
    calm: boolean,
    private readonly h: TourHudHandlers,
  ) {
    const all = document.createElement("template");
    all.innerHTML = HTML;
    for (const el of all.content.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    this.keys = [...this.el("keys").querySelectorAll("kbd")];
    this.steps = [...this.el("steps").querySelectorAll("li")];
    // Thumbs have a stick and two buttons, and anybody else has keys.
    this.el(touch ? "keys" : "stick").remove();
    if (touch) this.el("caps").remove();
    this.el("tour").classList.toggle("has-keys", !touch);
    this.left = new Finger(-1, calm);
    this.right = new Finger(1, calm);
    let row: HTMLElement | null = null;
    STEPS.forEach((step, index) => {
      const dash = document.createElement("i");
      // A little room between one part of the game and the next.
      if (step.part !== STEPS[index - 1]?.part) {
        dash.className = "is-first";
        row = document.createElement("div");
        const name = document.createElement("b");
        name.textContent = PARTS[step.part];
        row.append(name);
        this.el("list").append(row);
      }
      this.el("way").append(dash);
      this.dashes.push(dash);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.innerHTML = `${ICONS.tick}<span>${step.title}</span>`;
      chip.addEventListener("click", () => h.onLesson(index));
      row?.append(chip);
      this.chips.push(chip);
    });
    // It has left the picture, and does not come back by itself.
    this.el("turn").addEventListener("animationend", () => this.el("turn").classList.remove("is-gone"));
    this.el("next").addEventListener("click", h.onNext);
    this.el("back").addEventListener("click", h.onBack);
    this.el("go").addEventListener("click", () => h.onLead(PAGES[this.leaf].goes));
    this.el("out").addEventListener("click", () => h.onLead(PAGES[this.leaf].leaves));
    root.append(all.content);
  }

  private el(id: string): HTMLElement {
    const e = this.els.get(id);
    if (!e) throw new Error(`No element ${id}`);
    return e;
  }

  /** The Demo is on the court, or no longer is. */
  show(on: boolean): void {
    this.el("tour").hidden = !on;
    this.root.classList.toggle("is-tour", on);
    this.root.classList.remove("is-past", "is-shown");
    this.past = this.shown = false;
    this.scene = -1;
  }

  /** Writes the list of lessons, for wherever in the Demo somebody is. */
  list(tour: Tour, leaf: Page): void {
    this.leaf = leaf;
    const { head, note, go, out } = PAGES[leaf];
    this.el("head").textContent = head;
    this.el("note").textContent = note;
    this.el("go").textContent = go;
    this.el("out").textContent = out;
    // To say that they can play it takes only what they have just learnt, or what there is still to come.
    const { classList } = this.el("lessons");
    classList.toggle("is-short", leaf === Page.Enough);
    classList.toggle("is-moves", leaf === Page.Whole || leaf === Page.Learnt);
    this.chips.forEach((chip, i) => {
      chip.classList.toggle("is-done", tour.done[i] === true);
      chip.classList.toggle("is-now", leaf === Page.List && i === tour.at);
    });
  }

  /** Shows that list, or takes it away. */
  page(on: boolean): void {
    this.el("lessons").hidden = !on;
  }

  /** Writes whatever has changed since the last frame. */
  update(tour: Tour): void {
    if (tour.scene !== this.scene) this.stage(tour);
    this.say(tour);
    this.made(tour);
    this.turn(tour);
    this.tell(tour);
  }

  private say(tour: Tour): void {
    offer(tour, this.now);
    const { tone, next, back, loud } = this.now;
    const words = wordsFor(tour.words, this.touch);
    if (words !== this.said || tone !== this.tone) {
      const say = this.el("say");
      this.el("words").textContent = words;
      say.hidden = words === "";
      if (tone !== this.tone) {
        this.el("card").dataset["tone"] = TONES[tone];
        put(this.el("mode"), MODES[tone]);
        if (tone === Tone.Done) {
          this.dashes[tour.at]?.classList.add("is-done");
          restart(this.el("title"), "is-hit");
        }
      }
      this.said = words;
      this.tone = tone;
      restart(say, "is-new");
    }
    if (next !== this.next || loud !== this.loud) {
      const button = this.el("next");
      button.hidden = next === "";
      button.textContent = next;
      button.classList.toggle("is-soft", !loud);
      this.next = next;
      this.loud = loud;
    }
    // While it waits for a tap, the button to tap says so.
    this.el("next").classList.toggle("is-calling", tour.told);
    if (back !== this.back) {
      this.back = back;
      this.el("back").hidden = back === "";
      this.el("back").textContent = back;
    }
  }

  /** The few things a move is made of: those that are done, and the one it is at. They begin again as everybody goes back. */
  private made(tour: Tour): void {
    const { row } = tour;
    if (row === this.row) return;
    this.row = row;
    this.steps.forEach((step, i) => {
      step.classList.toggle("is-done", i < row);
      step.classList.toggle("is-now", i === row);
    });
  }

  /** Whose turn it is, across the whole picture and for a moment. */
  private turn(tour: Tour): void {
    const { shout } = tour;
    if (shout === this.shout) return;
    this.shout = shout;
    const el = this.el("turn");
    if (shout === Shout.None) {
      stop(el, "is-on");
      el.classList.add("is-gone");
      return;
    }
    el.classList.remove("is-gone");
    el.dataset["turn"] = TURNS[shout];
    put(this.el("turnWord"), SHOUTS[shout]);
    restart(el, "is-on");
  }

  /** The one thing to do, in a word beside the control it is done with. */
  private tell(tour: Tour): void {
    const { call } = this;
    tell(tour, this.touch, call);
    const does = this.el("does");
    if (call.word !== this.word || call.at !== this.wordAt) {
      if (call.word === "") does.hidden = true;
      else {
        does.hidden = false;
        does.dataset["at"] = (call.at === NOWHERE ? undefined : CONTROLS[call.at]) ?? "";
        put(does.firstElementChild as HTMLElement, call.word);
        restart(does, "is-new");
      }
      this.word = call.word;
      this.wordAt = call.at;
      // While it is the second button's turn the big one is out of the way: the word stands where it is.
      this.root.classList.toggle("at-second", call.word !== "" && call.at === Point.Second);
    }
    // Arrows, for as long as a thumb is to go one way across the glass.
    if (tour.cue?.way !== undefined) this.flick = tour.cue.way;
    const way = tour.cue?.way === undefined ? "" : FLICKS[tour.cue.way][2];
    if (way !== this.way) {
      this.way = way;
      this.el("flick").hidden = way === "";
      this.el("flick").dataset["way"] = way;
    }
    // With nothing to do, nothing asks to be pressed.
    const idle = call.word === "" && tour.step?.next !== undefined;
    if (idle !== this.idle) {
      this.idle = idle;
      this.root.classList.toggle("is-idle", idle);
    }
    // The stick under a thumb of theirs is nothing to look at while a move is shown: it steers nobody.
    const shown = tour.turn === Turn.Watch || tour.rewinding;
    if (shown !== this.shown) {
      this.shown = shown;
      this.root.classList.toggle("is-shown", shown);
    }
    // Once it is over the controls are out of the way: what they say by then has nothing to do with it.
    if (tour.past !== this.past) {
      this.past = tour.past;
      this.root.classList.toggle("is-past", tour.past);
    }
    if (call.mood !== this.mood) {
      this.mood = call.mood;
      does.dataset["mood"] = MOODS[call.mood];
    }
    // The world holds its breath for them.
    const hushed = call.mood === Mood.Now && tour.pace < HUSHED;
    if (hushed !== this.hushed) {
      this.hushed = hushed;
      this.el("hush").classList.toggle("is-on", hushed);
    }
  }

  /** The floor has been set for a lesson: its name, what it is made of, how far along its part of the game it is, and only the controls it is about. */
  private stage(tour: Tour): void {
    this.scene = tour.scene;
    this.tone = this.row = -1;
    const { step } = tour;
    if (!step) return;
    lit(this.el("title"), step.title);
    this.el("title").classList.toggle("is-long", step.title.length > LONG_TITLE);
    this.el("steps").hidden = step.rows.length === 0;
    this.steps.forEach((el, i) => {
      const row = step.rows[i];
      el.hidden = !row;
      if (!row) return;
      put(el.firstElementChild as HTMLElement, String(i + 1));
      put(el.lastElementChild as HTMLElement, wordsFor(row.say, this.touch));
    });
    this.dashes.forEach((dash, i) => {
      dash.hidden = STEPS[i]?.part !== step.part;
      dash.classList.toggle("is-done", tour.done[i] === true);
      dash.classList.toggle("is-past", i < tour.at);
      dash.classList.toggle("is-now", i === tour.at);
    });
    TAGS.forEach((id, i) => {
      const name = step.tags?.[i];
      if (name) put(this.el(id).firstElementChild as HTMLElement, wordsFor(name[1], this.touch));
    });
    const when = this.h.opens(step.id);
    this.el("when").textContent = when;
    this.el("when").hidden = when === "";
    this.root.dataset["lesson"] = step.id;
    this.uses(tour.uses(Point.Stick), tour.uses(Point.Main), tour.uses(Point.Second), tour.uses(Point.Flick), step.board === true);
  }

  /** Draws the two hands. `place` says where on the screen something is, or that it cannot be seen, and `own` how the person is steering. */
  hands(p: Pointing, place: (point: Point, out: Spot) => boolean, dt: number, own: Readonly<Lean>): void {
    const { left, right, spot } = this;
    const page = this.el("tour");
    const wide = page.clientWidth;
    const tall = page.clientHeight;
    const cx = wide * STICK_X;
    const cy = tall * STICK_Y;
    if (this.touch) this.stick(p, cx, cy, dt);
    else this.press(p, cx, cy, dt, own);
    if (p.tap) right.tap();
    if (p.flick !== 0) {
      const [x, y, , cap] = FLICKS[p.flick];
      if (this.touch) right.flick(x, y);
      else {
        right.tap();
        restart(this.el(cap), "is-hit");
      }
    }
    const there = p.right !== NOWHERE && place(p.right, spot);
    // On a keyboard a flick is a key of its own, whatever else is held down meanwhile.
    const onKey = !this.touch && p.right === Point.Flick;
    if (onKey) {
      spot.x += FLICKS[this.flick][4];
      spot.y -= CAPS_UP;
    }
    right.update(dt, there ? spot : null, p.down && !onKey);
    this.leftTouches = this.draw("left", left, tall, this.leftTouches);
    this.rightTouches = this.draw("right", right, tall, this.rightTouches);
  }

  /** The names on the court. `over` says where each belongs. */
  names(tour: Tour, over: (point: Point, out: Spot) => boolean): void {
    const names = namesOn(tour);
    for (let i = 0; i < TAGS.length; i++) {
      const el = this.el(TAGS[i] ?? "");
      const name = names[i];
      const seen = name !== undefined && over(name[0], this.spot);
      if (el.hidden === seen) el.hidden = !seen;
      if (seen) el.style.transform = `translate3d(${this.spot.x.toFixed(1)}px, ${this.spot.y.toFixed(1)}px, 0)`;
    }
  }

  /** The left hand on the keys, and the ones it holds. On somebody's own turn, the ones they hold themselves. */
  private press(p: Pointing, cx: number, cy: number, dt: number, own: Readonly<Lean>): void {
    const { held, spot } = this;
    const before = held.join();
    keysFor(p.left ? p.lean : own, held);
    // One finger can be on one of them. Of two it takes the one to the side: between them is a third.
    const at = KEYS[held[1] ? 1 : held[3] ? 3 : held[0] ? 0 : 2];
    spot.x = cx + at.x;
    spot.y = cy + at.y + ON_KEY;
    this.left.update(dt, p.left ? spot : null, p.drag);
    if (held.join() !== before) this.keys.forEach((key, i) => key.classList.toggle("is-down", held[i] === true));
    this.el("keys").style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;
  }

  /** The left thumb on the stick, and the knob under it. */
  private stick(p: Pointing, cx: number, cy: number, dt: number): void {
    const { left, spot } = this;
    const push = p.drag ? STICK_PX : 0;
    spot.x = cx + p.lean.right * push;
    spot.y = cy - p.lean.up * push;
    left.update(dt, p.left ? spot : null, p.drag);
    // The knob goes where the thumb takes it, and back to the middle when it is let go.
    const k = 1 - Math.exp(-dt * KNOB);
    this.knobX += (p.lean.right * push - this.knobX) * k;
    this.knobY += (-p.lean.up * push - this.knobY) * k;
    const stick = this.el("stick");
    stick.classList.toggle("is-on", p.stick);
    if (p.stick || left.seen > 0) {
      stick.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;
      this.el("knob").style.transform = `translate(${this.knobX.toFixed(1)}px, ${this.knobY.toFixed(1)}px)`;
    }
  }

  private draw(id: "left" | "right", f: Finger, tall: number, touches: number): number {
    const el = this.el(id);
    if (f.seen === 0) {
      if (!el.hidden) el.hidden = true;
      return f.touches;
    }
    if (el.hidden) el.hidden = false;
    const x = f.x + f.slide;
    const y = f.y + f.drop;
    const off = f.lift * LIFT_PX;
    const high = 1 - smoothstep(HIGH, LOW, f.y / tall);
    el.style.opacity = f.seen.toFixed(2);
    el.style.transform = `translate3d(${(x + f.side * off * 0.55).toFixed(1)}px, ${(y + off).toFixed(1)}px, 0) rotate(${(-f.side * (LEAN + (LEAN_HIGH - LEAN) * high)).toFixed(1)}deg) scale(${(1 + f.lift * LIFT_SIZE).toFixed(3)})`;
    if (f.touches !== touches) {
      const ring = this.el(`${id}Touch`);
      ring.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      restart(ring, "is-on");
    }
    return f.touches;
  }

  /** Which of the controls a lesson has a use for, and whether it is about the board. */
  private uses(stick: boolean, main: boolean, second: boolean, flick: boolean, board: boolean): void {
    const { classList } = this.root;
    classList.toggle("no-stick", !stick);
    classList.toggle("no-main", !main && !flick);
    classList.toggle("no-hold", !main);
    classList.toggle("no-second", !second);
    classList.toggle("no-board", !board);
  }
}
