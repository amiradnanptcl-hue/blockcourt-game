// A small picture of the ball in one of its looks. Those that stars open are on one sheet, and those of a
// season's track are on the sheet with its other looks. Both are four across.
import { type Look, LOOKS } from "../goals/looks";
import { TRACKS } from "../season/track";
import { BALLS_FILE, SEASON_FILE } from "./brand";

const ACROSS = 4;
const SEASON = TRACKS.flat().map((stop) => stop.id);

/** To be filled by `showBall`. The class says how large it is. */
export const BALL_ART = `<i class="ball-art" aria-hidden="true"></i>`;

/** `el` shows this ball from now on. */
export function showBall(el: HTMLElement, look: Look): void {
  const star = LOOKS.indexOf(look);
  const [file, at, all] = star < 0 ? [SEASON_FILE, Math.max(0, SEASON.indexOf(look.id)), SEASON.length] : [BALLS_FILE, star, LOOKS.length];
  const down = Math.ceil(all / ACROSS);
  if (el.dataset["sheet"] !== file) {
    el.dataset["sheet"] = file;
    el.style.backgroundImage = `url("${file}")`;
    el.style.backgroundSize = `${ACROSS * 100}% ${down * 100}%`;
  }
  el.style.backgroundPosition = `${((at % ACROSS) / (ACROSS - 1)) * 100}% ${(Math.floor(at / ACROSS) / (down - 1)) * 100}%`;
}
