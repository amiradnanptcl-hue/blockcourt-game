// The two goals of a match, wherever a page shows them: as it begins, while it waits, for a moment in
// play when one of them has come further, and at the end with the stars they were worth.
import { wordsOf } from "../goals/goals";
import type { Row } from "../goals/tally";
import { countLine } from "../goals/words";
import { put } from "./lit";

const SHAPE = "M12 1.9l3 6.4 7 .9-5.1 4.9 1.3 7L12 17.7l-6.2 3.4 1.3-7L2 9.2l7-.9z";

/** What a star is lit with, once for the whole page: every star that has been won asks for it by name. */
export const STAR_LIGHTS = `<svg class="star-lights" width="0" height="0" aria-hidden="true" focusable="false"><linearGradient id="starLights" x1="0" y1="0" x2="0" y2="1"><stop offset=".16" stop-color="#fff0a0"/><stop offset=".4" stop-color="#ffd83e"/><stop offset=".66" stop-color="#ff9a1c"/><stop offset=".98" stop-color="#ff3f7c"/></linearGradient></svg>`;

/** A star: an outline until it is won, which the class `is-won` says. */
export const STAR = `<i class="star"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${SHAPE}"/></svg></i>`;

/** The words of one goal, its star, and how far it has come. */
export class GoalRow {
  readonly el = document.createElement("div");
  private readonly words = document.createElement("b");
  private readonly count = document.createElement("span");

  constructor() {
    this.el.className = "aim";
    this.el.innerHTML = STAR;
    this.el.append(this.words, this.count);
  }

  show(row: Readonly<Row>): void {
    const words = wordsOf(row.goal);
    const count = countLine(row);
    put(this.words, words);
    put(this.count, count);
    this.el.classList.toggle("is-won", row.done);
    this.el.setAttribute("aria-label", [words, row.done ? "Done" : count].filter(Boolean).join(". "));
  }
}
