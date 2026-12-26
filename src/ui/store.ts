// Small things remembered on this device. The game must work without storage, so every
// call may fail quietly and fall back to memory that lasts until the page closes.
import { type Look, wornLook } from "../goals/looks";
import type { Clubs } from "../levels/matchUp";
import { DEFAULT_CLUBS } from "../levels/teams";
import { ballOf } from "../season/looks";
import { isTeam } from "../sim/match/teams";

const memory = new Map<string, string>();

export function readText(key: string): string {
  try {
    const v = window.localStorage.getItem(key);
    if (v !== null) return v;
  } catch {
    // Private mode or a locked-down web view.
  }
  return memory.get(key) ?? "";
}

export function saveText(key: string, value: string): void {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Kept in memory until the page closes.
  }
}

/** Whether what was kept under a name will still be there when this page has gone. Not in a private window, nor in some web views. */
export function lasts(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === memory.get(key);
  } catch {
    return false;
  }
}

/** Whether this phone keeps anything at all for the next time. */
export function remembers(): boolean {
  const key = "blockcourt.probe";
  try {
    const { localStorage } = window;
    localStorage.setItem(key, "1");
    const kept = localStorage.getItem(key) === "1";
    localStorage.removeItem(key);
    return kept;
  } catch {
    return false;
  }
}

/** The menu's sound and music switches. They are on until somebody turns them off, and the drill obeys them too. */
export type Switch = "sound" | "music";

export function readSwitch(name: Switch): boolean {
  return readText(`blockcourt.${name}`) !== "off";
}

export function saveSwitch(name: Switch, on: boolean): void {
  saveText(`blockcourt.${name}`, on ? "" : "off");
}

/**
 * Kept for this tab only, and through a reload of it. Two windows on one device are then
 * two people, which is what playing each other needs.
 */
export function readTab(key: string): string {
  try {
    const v = window.sessionStorage.getItem(key);
    if (v !== null) return v;
  } catch {
    // Private mode or a locked-down web view.
  }
  return memory.get(key) ?? "";
}

export function saveTab(key: string, value: string): void {
  memory.set(key, value);
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Kept in memory until the page closes.
  }
}

/** The team this person plays as, and the one the computer does. They are never the same. */
export function readClubs(): Clubs {
  const own = readText("blockcourt.team");
  const mine = isTeam(own) ? own : DEFAULT_CLUBS[0];
  const other = readText("blockcourt.rival");
  if (isTeam(other) && other !== mine) return [mine, other];
  return [mine, mine === DEFAULT_CLUBS[1] ? DEFAULT_CLUBS[0] : DEFAULT_CLUBS[1]];
}

export function saveClubs([mine, theirs]: Clubs): void {
  saveText("blockcourt.team", mine);
  saveText("blockcourt.rival", theirs);
}

/** The ball this person plays with, who has so many stars and these looks of the season's track: the one they picked, while it is theirs. */
export function readLook(stars: number, owned: readonly string[]): Look {
  const id = readText("blockcourt.ball");
  return (owned.includes(id) && ballOf(id)) || wornLook(id, stars);
}

export function saveLook(look: Look): void {
  saveText("blockcourt.ball", look.id);
}
