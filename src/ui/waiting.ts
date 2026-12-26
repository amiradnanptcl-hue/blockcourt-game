// What is said while an online match waits: on the online screen for somebody to play, and over
// the court for the line.
import { SIM_HZ } from "../sim/constants";

export interface Wait {
  /** What is being waited for, if anything. */
  waiting: "" | "quick" | "invite" | "ask" | "join";
  /** The name of the guest who has been asked, while their answer is waited for. */
  asked: string;
  /** Who the match by a link is being held for, while they are not looking at the game: whoever sent it, or whoever opened it. */
  held: string;
  /** The link that brings a friend into the match, while one is open. */
  link: string;
  /** It has gone on for so long that the computer is offered instead. */
  late: boolean;
  /** There is no room online. This phone is let in as soon as there is. */
  full: boolean;
  /** The match server has not answered for a good while. It goes on being tried. */
  gone: boolean;
}

/** Under the button that leads to playing somebody else: who is there, or why nobody can be played just now. */
export function onlineLine(here: boolean, others: number, full: boolean, gone: boolean): string {
  if (here) return others <= 0 ? "Invite a friend" : others === 1 ? "1 other here" : `${others} others here`;
  return full ? "Full just now" : gone ? "No connection" : "Connecting";
}

const INSTEAD = "Keep waiting, or play the computer.";

export function waitingFor(w: Wait): string {
  if (w.full) return "Every online court is taken just now. This phone goes in as soon as there is room.";
  if (w.gone) return "Online play cannot be reached just now. This phone keeps trying.";
  if (w.held !== "" && (w.waiting === "invite" || w.waiting === "ask")) return `${w.held} is on the way. The match starts when their game is ready.`;
  switch (w.waiting) {
    case "quick":
      return w.late ? `Nobody else is looking just now. ${INSTEAD}` : "Looking for another player";
    case "ask":
      if (w.late) return `${w.asked === "" ? "No answer yet" : `${w.asked} has not answered yet`}. ${INSTEAD}`;
      return `Asked ${w.asked === "" ? "them" : w.asked}. Waiting for an answer`;
    case "join":
      return w.held === "" ? "Joining the match" : `${w.held} has the game in the background. The match starts when they come back to it.`;
    case "invite":
      return w.link === "" ? "Making a link" : "Send this link to a friend. The match starts when they open it.";
    default:
      return "";
  }
}

/** On the plate of whoever is to be played: who that is, as far as anybody knows, and how it stands. */
export function rivalPlate(w: Wait, connected: boolean): readonly [who: string, how: string] {
  if (!connected) return ["Match Server", "Connecting"];
  if (w.held !== "") return [w.held, "Joining"];
  switch (w.waiting) {
    case "quick":
      return ["Another Player", "Looking"];
    case "ask":
      return [w.asked === "" ? "Another Player" : w.asked, "Asked"];
    case "join":
      return ["Your Friend", "Joining"];
    case "invite":
      return ["Your Friend", w.link === "" ? "Rival" : "Invited"];
    default:
      return ["Another Player", "Rival"];
  }
}

/** The server forgets nobody who has been gone for less than this, in milliseconds. */
const REMEMBERED = 9 * 60_000;

/**
 * Why the match is not there any more that this phone has come back to, after `away` milliseconds without a line. `known`
 * is whether the server still knew the phone. One that has started again knows nobody, and its matches went with it.
 */
export function matchLost(known: boolean, away: number): string {
  return known || away > REMEMBERED ? "That match ended while you were away" : "The match server had to start again, and that match was lost";
}

/** A picture that has stood still for this long, in steps, wants a word about why. */
const STILL = SIM_HZ;

/**
 * What is the matter with the line, or null when nothing is. `down` is a line that has gone and
 * is being tried again, `timed` one whose server's clock is known, `catching` a phone that is
 * running through what it missed, and `behind` how many steps the picture is short of the present.
 */
export function lineTrouble(down: boolean, timed: boolean, catching: boolean, behind: number): string | null {
  if (down) return "Connection lost. Rejoining";
  if (!timed) return "Connecting";
  if (catching) return "Rejoining the match";
  return behind > STILL ? "Waiting for the connection" : null;
}
