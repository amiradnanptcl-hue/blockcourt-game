// The season's small pictures. Each is a part of a sheet that season.css asks for, and the class says how
// large it is: the badge of a division, a look of the track, the coin that stands for ATOS and the bolt
// that stands for force. They say nothing the words beside them do not.
import { amountOf } from "../season/words";
import { type Stop, TRACKS } from "../season/track";
import { ICONS } from "./icons";

const ACROSS = 4;
const ORDER = TRACKS.flat().map((stop) => stop.id);

export const badge = (division: number, id = ""): string => `<i class="badge"${id === "" ? "" : ` data-id="${id}"`} style="--at:${division}" aria-hidden="true"></i>`;
/** Changes the division of one that is there. */
export const showBadge = (el: HTMLElement, division: number): void => el.style.setProperty("--at", String(division));

export const lookArt = ({ id }: Pick<Stop, "id">): string => {
  const at = Math.max(0, ORDER.indexOf(id));
  return `<i class="look-art" style="--x:${at % ACROSS};--y:${Math.floor(at / ACROSS)}" aria-hidden="true"></i>`;
};

export const COIN = `<i class="coin" aria-hidden="true"></i>`;
export const BOLT = `<i class="bolt" aria-hidden="true"></i>`;

/** So much of it, beside its coin or its bolt. With a tick once it has come in. */
export const pays = (kind: "atos" | "force", amount: number | string, done = false): string =>
  `<span class="pays is-${kind}"><b>${typeof amount === "number" ? amountOf(amount) : amount}</b>${kind === "atos" ? COIN : BOLT}${done ? ICONS.tick : ""}</span>`;
