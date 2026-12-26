// A level is data. The renderer and the rules read it; nothing here runs.
import type { CourtName } from "../sim/levels/courts";
import type { LevelRules } from "../sim/rules";

export interface CourtLook {
  /** Ground beyond the court lines. */
  apron: string;
  /** Painted playing surface inside the lines. */
  surface: string;
  /** The key, in the ATOSHI accent. */
  key: string;
  lines: string;
  rim: string;
  pole: string;
}

export interface LightLook {
  /** The sky over whoever plays, and where it meets the ground. Where both are the same nothing is painted: the picture is cleared to it. */
  skyTop: string;
  skyHorizon: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sun: string;
  sunIntensity: number;
  /** Direction the sunlight comes from: [x, y, z], need not be normalised. */
  sunFrom: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  /**
   * Light that comes back at the players from everything round the court, the same from every
   * side: its colour and its strength. Without it a player's side that faces away from the
   * sun goes too dark to read on a phone.
   */
  bounce?: string;
  bounceIntensity?: number;
  /** More lights that throw no shadow: their colour, their strength and where they shine from. */
  fills?: readonly { colour: string; intensity: number; from: readonly [number, number, number] }[];
  /** Half the width and height of what the one shadow map covers in a match, in metres. */
  shadowHalf?: readonly [number, number];
  exposure: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  /** What a match here is played in. */
  venue: CourtName;
  rules: LevelRules;
  court: CourtLook;
  light: LightLook;
}
