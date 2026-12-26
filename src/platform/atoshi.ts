// The only place that will know about the Atoshi app. Until the app is linked this is
// an interface and a mock: no wallets, tokens or payments. What playing brings goes to an
// account that is only a test (account.ts). The three calls about who is online are
// answered by the guest lobby (guestLobby.ts) until then.
import type { Memory } from "../season/desk";
import type { Rewards } from "../season/rewards";
import { type Account, TestAccount } from "./account";

/** Someone who could be played against. */
export interface OnlinePlayer {
  id: string;
  name: string;
  /** In a match, so not to be invited just now. */
  busy: boolean;
}

/** Someone has asked this player to a match. */
export interface Invitation {
  /** Their name, as the lobby gives it. */
  from: string;
  accept(): void;
  decline(): void;
}

export interface AtoshiPlatform {
  /** What the pages may say of ATOS and force, and whether they are given, if only as a test. */
  readonly rewards: Rewards;
  /** Where that goes to, or null while nothing is given. `memory` and `now` are the phone's. */
  account(memory: Memory, now: () => number): Account | null;
  getPlayer(): Promise<{ id: string; name: string } | null>;
  submitRun(run: { level: number; seed: number; inputs: Uint8Array; score: number }): Promise<void>;
  /** A finished match: enough to play it again and confirm the score. */
  submitMatch(run: { mode: string; seed: number; ticks: number; inputs: Uint8Array; score: number[] }): Promise<void>;
  getUnlockedLevels(): Promise<number[]>;
  requestUnlock(level: number): Promise<"unlocked" | "cancelled" | "unavailable">;
  /**
   * Who is online. The listener is told now, and again whenever the list changes. Returns a
   * way to stop. The guest lobby answers this until the app is linked; then the Atoshi app does.
   */
  watchOnline(listener: (players: readonly OnlinePlayer[]) => void): () => void;
  /** Asks a player who is online to a match. */
  invite(id: string): void;
  /** The listener is told when someone asks this player to a match. Returns a way to stop. */
  onInvitation(listener: (invitation: Invitation) => void): () => void;
}

export class MockPlatform implements AtoshiPlatform {
  /** One line in .env.production says it. A word that is not known gives nothing. */
  readonly rewards: Rewards = import.meta.env.VITE_REWARDS === "hidden" ? "hidden" : import.meta.env.VITE_REWARDS === "test" ? "test" : "planned";

  account(memory: Memory, now: () => number): Account | null {
    return this.rewards === "test" ? new TestAccount(memory, now) : null;
  }

  async getPlayer(): Promise<{ id: string; name: string } | null> {
    return null;
  }
  async submitRun(): Promise<void> {}
  async submitMatch(): Promise<void> {}
  async getUnlockedLevels(): Promise<number[]> {
    return [1, 2, 3, 4, 5];
  }
  async requestUnlock(): Promise<"unavailable"> {
    return "unavailable";
  }
  watchOnline(listener: (players: readonly OnlinePlayer[]) => void): () => void {
    listener([]);
    return () => {};
  }
  invite(): void {}
  onInvitation(): () => void {
    return () => {};
  }
}
