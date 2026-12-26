// The two teams' colours, under the names the page's styles know them by. What is mine and what is
// theirs is said in them and in nothing else, so a team brings its own scoreboard with it.
import type { Banner } from "../levels/matchUp";
import type { Glow } from "../levels/teams";

function shades(side: string, { light, rim, top, foot, edge }: Glow): [name: string, value: string][] {
  return [
    [side, light],
    [`${side}-rim`, rim],
    [`${side}-top`, top],
    [`${side}-foot`, foot],
    [`${side}-edge`, edge],
  ];
}

/** Every name a side's colours go by in the styles, and what each of them is just now: the person's own side, then the other. */
export function lightsOf(mine: Banner, theirs: Banner): [name: string, value: string][] {
  return [...shades("--mine", mine.glow), ...shades("--theirs", theirs.glow)];
}
