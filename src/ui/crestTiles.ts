// The eight crests to press, one for each team: on the page where the teams of a match are chosen
// (teamsPage.ts), and in one row on the page for playing somebody else online (matchHud.ts).
import { TEAMS } from "../levels/teams";
import { TEAM_IDS, type TeamId } from "../sim/match/teams";
import { crestFile } from "./brand";

/** Puts them into `row`, each ready to light up in its own team's colours, and gives back the buttons. */
export function crestTiles(row: HTMLElement, onTeam: (team: TeamId) => void): ReadonlyMap<TeamId, HTMLButtonElement> {
  const tiles = new Map<TeamId, HTMLButtonElement>();
  for (const team of TEAM_IDS) {
    const { name, glow } = TEAMS[team];
    const tile = document.createElement("button");
    tile.type = "button";
    tile.innerHTML = `<img src="${crestFile(team)}" alt="" width="320" height="320" fetchpriority="low" draggable="false" /><b>${name}</b><i></i>`;
    for (const shade of ["rim", "top", "foot", "edge"] as const) tile.style.setProperty(`--${shade}`, glow[0][shade]);
    tile.addEventListener("click", () => onTeam(team));
    row.append(tile);
    tiles.set(team, tile);
  }
  return tiles;
}
