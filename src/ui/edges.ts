// An upright phone cannot show the whole width of a court, so a player who is off the edge of
// the picture gets an arrow at that edge with their number in it: the team-mates while there
// is a pass to be made, and always the person's own. The one a pass would go to is marked in
// the same colours as the ring on the floor.
import type { Aim } from "../render/markers";

export interface Spot {
  /** The middle of the arrow, in CSS pixels. */
  x: number;
  y: number;
  /** Where the player would be, were the picture big enough to show them. */
  toX: number;
  toY: number;
}

/** The way an arrow points, in radians: nought is to the right, a quarter turn is down. */
export const pointing = (s: Spot, x = s.x, y = s.y): number => Math.atan2(s.toY - y, s.toX - x);

/** What the arrows need to know about the picture. */
export interface Picture {
  readonly tanX: number;
  readonly tanY: number;
  readonly width: number;
  readonly height: number;
  /** Where a player is as the camera sees them: metres to its right, above it, and ahead of it. */
  sight(slot: number, out: { right: number; up: number; ahead: number }): void;
}

/** From the side of the picture to the middle of an arrow. */
const INSET = 24;
/** From the middle of one arrow to the next on the same side, at the least: one is 40 across, dark edge and all. */
export const APART = 42;
/** How soon an arrow is where it belongs when another one makes room or takes it, in seconds. */
const SLIDE = 0.07;
/** Shares of the height between which arrows sit: under the scoreboard, and above the teaching line. */
const TOP = 0.24;
const FOOT = 0.8;
/**
 * The thumb buttons are to the right of this and below that, both in pixels from the bottom right-hand
 * corner, with room for half an arrow. They follow .main and .second in match.css.
 */
const THUMBS_X = 168;
const thumbsY = (height: number): number => Math.max(0.28 * height, 242) + 106;

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

/**
 * Says where the arrow for a player goes. False when they are in the picture and need none.
 * `tanX` and `tanY` are how far the picture reaches across and up, a metre from the eye. `bar` is
 * how much of the foot of the screen the phone keeps for itself, which lifts the buttons.
 */
export function edgeSpot(right: number, up: number, ahead: number, tanX: number, tanY: number, width: number, height: number, out: Spot, bar = 0): boolean {
  let x: number;
  let y: number;
  if (ahead > 0.5) {
    x = right / (ahead * tanX);
    y = -up / (ahead * tanY);
    if (Math.abs(x) < 1 && Math.abs(y) < 1) return false;
  } else {
    // Level with the camera or behind it: off the foot of the picture, on their own side.
    x = (2 * right) / (Math.abs(right) + 0.5 - ahead + 1);
    y = 3;
  }
  const px = (0.5 + 0.5 * x) * width;
  const py = (0.5 + 0.5 * y) * height;
  out.x = clamp(px, INSET, width - INSET);
  out.y = clamp(py, height * TOP, height * FOOT);
  const thumbs = height - bar - thumbsY(height);
  if (out.y > thumbs && out.x > width - THUMBS_X) {
    // Beyond the side it goes up out of the way of the buttons. Beyond the foot it goes across.
    if (Math.abs(x) > 1 && ahead > 0.5) out.y = thumbs;
    else out.x = width - THUMBS_X;
  }
  out.toX = px;
  out.toY = py;
  return true;
}

/** The arrows on one side, in the order they stand in, what that order goes by, and their places along the side. */
const row: Spot[] = [];
const order: number[] = [];
const places: number[] = [];
/** More than any player's place down the side of a picture: at the foot they come after all of those. */
const AFTER = 1e6;

/**
 * Makes room between arrows that would lie on each other: along the side they are on, in the order their players are
 * in, and by no more than it takes. The left-hand side and the foot of the picture are one way round its corner.
 */
export function makeRoom(spots: readonly Spot[], count: number, width: number, height: number, bar = 0): void {
  const foot = height * FOOT;
  for (let side = 0; side < 2; side++) {
    const left = side === 0;
    const x = left ? INSET : width - INSET;
    let n = 0;
    for (let i = 0; i < count; i++) {
      const s = spots[i]!;
      if (s.x !== x && !(left && s.y === foot && s.x !== width - INSET)) continue;
      const by = s.x === x ? s.toY : AFTER + s.toX;
      let k = n++;
      for (; k > 0 && order[k - 1]! > by; k--) {
        row[k] = row[k - 1]!;
        order[k] = order[k - 1]!;
      }
      row[k] = s;
      order[k] = by;
    }
    if (n < 2) continue;
    for (let k = 0; k < n; k++) places[k] = row[k]!.y + Math.abs(row[k]!.x - x);
    spread(places, n, height * TOP, left ? foot + width - THUMBS_X - INSET : Math.min(foot, height - bar - thumbsY(height)));
    for (let k = 0; k < n; k++) {
      const s = row[k]!;
      s.y = Math.min(places[k]!, foot);
      s.x = x + Math.max(0, places[k]! - foot);
    }
  }
}

/** Moves places along a line apart, least of all in sum. They come in order, and stay between two ends. */
function spread(at: number[], n: number, from: number, to: number): void {
  const step = Math.min(APART, (to - from) / (n - 1));
  // Measured from where each would be in a row without gaps, they only have to stay in order.
  for (let i = 0; i < n; i++) at[i]! -= i * step;
  for (let i = 1; i < n; i++) {
    // One that is out of order shares the middle with those before it that it runs into.
    let first = i;
    let sum = at[i]!;
    while (first > 0 && at[first - 1]! > sum / (i - first + 1)) sum += at[--first]!;
    for (let k = first, mid = sum / (i - first + 1); k <= i; k++) at[k] = mid;
  }
  for (let i = 0; i < n; i++) at[i] = clamp(at[i]!, from, to - (n - 1) * step) + i * step;
}

const sight = { right: 0, up: 0, ahead: 0 };

interface Chip {
  readonly root: HTMLElement;
  readonly point: HTMLElement;
  readonly label: HTMLElement;
  readonly spot: Spot;
  /** Where it would be if it were the only one, and how far from there it stands to make room for others. */
  ownX: number;
  ownY: number;
  asideX: number;
  asideY: number;
  /** For somebody who was not at the edge a moment ago: it is where it belongs at once. */
  fresh: boolean;
  slot: number;
  text: string;
  on: boolean;
  state: string;
  x: number;
  y: number;
  turn: number;
}

export class Edges {
  private readonly chips: readonly Chip[];
  /** Those that show in this picture, and their places. */
  private readonly shown: Chip[] = [];
  private readonly spots: Spot[] = [];
  /** How much of the foot of the screen the phone keeps for itself, in pixels. */
  private bar = 0;

  /** `most` is how many players may need an arrow at once. */
  constructor(host: HTMLElement, most: number) {
    this.chips = Array.from({ length: most }, () => {
      const root = document.createElement("div");
      root.className = "edge";
      const point = document.createElement("i");
      const label = document.createElement("b");
      root.append(point, label);
      host.append(root);
      const spot = { x: 0, y: 0, toX: 0, toY: 0 };
      return { root, point, label, spot, ownX: 0, ownY: 0, asideX: 0, asideY: 0, fresh: true, slot: -1, text: "", on: false, state: "", x: -1, y: -1, turn: 9 };
    });
    const measure = (): void => {
      this.bar = parseFloat(getComputedStyle(host).paddingBottom) || 0;
    };
    measure();
    window.addEventListener("resize", measure);
  }

  /**
   * `slots` are the players who may need an arrow, `count` how many of them. `mine` is the
   * person's own player, and `aim` the one a pass would go to. `dt` is the time since the last picture, in seconds.
   */
  update(p: Picture, slots: readonly number[], count: number, mine: number, numberOf: (slot: number) => number, aim: Aim, dt: number): void {
    let n = 0;
    for (let i = 0; i < this.chips.length; i++) {
      const c = this.chips[i]!;
      const slot = i < count ? (slots[i] ?? -1) : -1;
      let on = false;
      if (slot >= 0) {
        p.sight(slot, sight);
        on = edgeSpot(sight.right, sight.up, sight.ahead, p.tanX, p.tanY, p.width, p.height, c.spot, this.bar);
      }
      c.fresh = !c.on || slot !== c.slot;
      c.slot = slot;
      if (on !== c.on) {
        c.on = on;
        c.root.classList.toggle("is-on", on);
      }
      if (!on) continue;
      const text = slot === mine ? "You" : String(numberOf(slot));
      if (text !== c.text) c.label.textContent = c.text = text;
      const state = slot === mine ? "me" : slot !== aim.slot ? "" : aim.open ? "open" : "shut";
      if (state !== c.state) c.root.dataset["state"] = c.state = state;
      this.shown[n] = c;
      this.spots[n++] = c.spot;
    }
    this.place(p, n, dt);
  }

  /** Puts the first so many of `shown` where they belong, out of each other's way. */
  private place(p: Picture, n: number, dt: number): void {
    for (let i = 0; i < n; i++) {
      const c = this.shown[i]!;
      c.ownX = c.spot.x;
      c.ownY = c.spot.y;
    }
    makeRoom(this.spots, n, p.width, p.height, this.bar);
    const part = 1 - Math.exp(-dt / SLIDE);
    for (let i = 0; i < n; i++) {
      const c = this.shown[i]!;
      const soon = c.fresh ? 1 : part;
      c.asideX += (c.spot.x - c.ownX - c.asideX) * soon;
      c.asideY += (c.spot.y - c.ownY - c.asideY) * soon;
      const x = c.ownX + c.asideX;
      const y = c.ownY + c.asideY;
      if (Math.abs(x - c.x) > 0.4 || Math.abs(y - c.y) > 0.4) {
        c.x = x;
        c.y = y;
        c.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
      const turn = pointing(c.spot, x, y);
      if (Math.abs(turn - c.turn) > 0.02) {
        c.turn = turn;
        c.point.style.transform = `rotate(${turn.toFixed(2)}rad)`;
      }
    }
  }

  hide(): void {
    for (const c of this.chips) {
      if (!c.on) continue;
      c.on = false;
      c.root.classList.remove("is-on");
    }
  }
}
