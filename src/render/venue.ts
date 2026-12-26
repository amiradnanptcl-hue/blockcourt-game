// What a match asks of the place it is played in, beyond something to look at.
import type { Group, Texture } from "three";
import type { Banner } from "../levels/matchUp";
import type { SimEvent } from "../sim/events";
import type { MatchState } from "../sim/match/state";
import type { CrowdMood } from "./crowdMood";
import type { Basket } from "./basket";

export interface Venue {
  readonly group: Group;
  /** The basket at z = -HOOP_Z, then the one at z = +HOOP_Z. */
  readonly hoops: readonly [Basket, Basket];
  /** What the people watching feel. They are drawn from it, and heard from it. */
  readonly mood: CrowdMood;
  /** What the renderer has to be given ahead of time, so that nothing stalls when it is first drawn. */
  textures(): Texture[];
  /** Puts out the names and the colours of the two teams, wherever the place shows them, and dresses those who follow them. */
  dress(mine: Banner, theirs: Banner): void;
  /** `home` is the side the person is on: most of the people are there for it. */
  onEvent(e: SimEvent, s: MatchState, home: number): void;
  /** What a replay does over again. */
  onReplay(e: SimEvent, s: MatchState, home: number): void;
  /** One of the teams has just been chosen: 0 is the person's own, 1 the other. Those who follow it are glad. */
  hail(side: number): void;
  /** `cut` says that this is the first picture from a new place. */
  update(s: MatchState, dt: number, home: number, cut: boolean): void;
}
