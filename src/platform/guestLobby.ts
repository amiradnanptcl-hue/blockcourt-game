// The guest lobby: who is online and who is asking whom to a match, as the match server
// tells it. Players here are guests with names the server made up. Once the app is linked, the
// Atoshi app's own names and invitations take this file's place behind the same three calls.
//
// It knows nothing of the network: messages are handed in, and it is given a way to answer.
import type { ClientMessage, ServerMessage } from "../sim/match/wire";
import { MockPlatform, type AtoshiPlatform, type Invitation, type OnlinePlayer } from "./atoshi";

/** What this guest is waiting for: nothing, anyone at all, someone to use its code, a guest it asked, or to be let into a match. */
export type Waiting = "" | "quick" | "invite" | "ask" | "join";

/**
 * The link that brings a friend into a match, from the page at `path`. At the bare address a chat would find the game's own
 * page and show no invitation (vercel.json), so there the link is to one of its other names.
 */
export function invitationLink(origin: string, path: string, code: string): string {
  return `${origin}${path === "/" ? "/play" : path}?join=${code}`;
}

export class GuestLobby {
  /** This guest, once the server has said who it is. The name is kept while the line is down. */
  me: { id: string; name: string } | null = null;
  /** The server knows this guest, and can be asked for a match. */
  connected = false;
  /** There is no room online just now. This phone will be let in when there is. */
  crowded = false;
  /** How many others are looking at the game. */
  others = 0;
  /** Some of them by name, or all when they are few, while somebody watches: see `watch`. */
  online: readonly OnlinePlayer[] = [];
  waiting: Waiting = "";
  /** The code of this guest's open invitation, or "". */
  code = "";
  /** Who the match waits for: the person whose invitation this guest has taken up, or whoever has taken up its own. They are not looking at the game yet. */
  heldBy = "";
  /** Why the server last said no, or "". */
  refused = "";

  /** The code this guest is joining with. */
  private joining = "";
  /** What was being waited for when the line went, to be asked for again when it is back. */
  private before: Waiting = "";
  /** This phone is between two halls. */
  private between = false;
  private readonly watchers = new Set<(players: readonly OnlinePlayer[]) => void>();
  private readonly hosts = new Set<(invitation: Invitation) => void>();

  /**
   * `say` sends a message to the server. `changed` is called when anything here that a menu
   * might show has changed. `keep` is given the guest token to hold on to for next time.
   */
  constructor(
    private readonly say: (m: ClientMessage) => void,
    private readonly changed: () => void,
    private readonly keep: (token: string) => void,
  ) {}

  /** Whether the screen should show this guest as online: that they change halls while somebody is looked for is nothing they need to see. */
  get here(): boolean {
    return this.connected || (this.between && this.waiting !== "");
  }

  /** The line has come up. */
  up(): void {
    if (!this.between) this.settled();
    this.changed();
  }

  /** This phone is on its way to another hall, to ask there for what it is waiting for. */
  moving(): void {
    this.connected = false;
    this.between = true;
    if (this.waiting !== "") this.before = this.waiting;
  }

  /** Every hall is full, and the line is down. */
  full(): void {
    this.crowded = true;
    this.changed();
  }

  /** The line has gone down. */
  down(): void {
    this.connected = this.between = false;
    if (this.waiting !== "") this.before = this.waiting;
    this.settled();
    this.others = 0;
    this.list([]);
    this.changed();
  }

  /** Nothing is being waited for any more. */
  private settled(): void {
    this.waiting = "";
    this.code = "";
    this.heldBy = "";
    this.refused = "";
  }

  /**
   * The server knows this guest again. A phone is cut off when its person goes to another app,
   * to send an invitation's link among other things, so whatever it was waiting for it asks for
   * again: the server has kept the invitation open. A page that has only just been loaded was
   * waiting for nothing, and the server is told to let go of anything left from the page before.
   */
  private resume(): void {
    if (this.watchers.size > 0) this.say({ t: "watch", on: true });
    const was = this.before;
    this.before = "";
    if (was === "quick") this.quick();
    else if (was === "invite") this.invite();
    else if (was === "join") this.join(this.joining);
    else this.say({ t: "cancel" });
  }

  /** A message from the server. True if it was the lobby's business and nobody else's. */
  take(m: ServerMessage): boolean {
    switch (m.t) {
      case "welcome":
        this.me = { id: m.id, name: m.name };
        this.connected = true;
        this.between = this.crowded = false;
        this.keep(m.token);
        this.resume();
        break;
      case "pong": {
        const others = Math.max(0, m.n - 1);
        if (others === this.others) return true;
        this.others = others;
        break;
      }
      case "lobby": {
        const mine = this.me?.id;
        this.list(m.online.filter((g) => g.id !== mine).map((g) => ({ id: g.id, name: g.name, busy: g.busy })));
        break;
      }
      case "queued":
        this.waiting = "quick";
        break;
      case "invited":
        this.code = m.code;
        this.heldBy = "";
        if (this.waiting !== "ask") this.waiting = "invite";
        break;
      case "held":
        if (this.waiting !== "invite" && this.waiting !== "ask") this.waiting = "join";
        this.heldBy = m.by;
        break;
      case "asked": {
        const code = m.code;
        const invitation: Invitation = {
          from: m.from,
          accept: () => this.join(code),
          decline: () => {
            if (this.connected) this.say({ t: "decline", code });
          },
        };
        for (const host of this.hosts) host(invitation);
        return true;
      }
      case "refused":
        this.settled();
        this.refused = m.why;
        break;
      case "start":
        // A match. Nothing is being waited for any more, and the match is someone else's business.
        this.settled();
        this.changed();
        return false;
      default:
        return false;
    }
    this.changed();
    return true;
  }

  /** Play whoever else is waiting. */
  quick(): void {
    this.ask0({ t: "quick" }, "quick");
  }

  /** Open an invitation. Its code arrives in `code`. */
  invite(): void {
    this.ask0({ t: "invite" }, "invite");
  }

  /** Take up the invitation with this code. */
  join(code: string): void {
    this.joining = code;
    this.ask0({ t: "join", code }, "join");
  }

  /** Ask a guest who is online to a match. */
  ask(id: string): void {
    this.ask0({ t: "ask", id }, "ask");
  }

  /** Stop waiting. */
  cancel(): void {
    if (this.connected) this.say({ t: "cancel" });
    this.before = "";
    this.settled();
    this.changed();
  }

  /** The server sends names only while somebody here wants them. With thousands online they would be most of what it sends. */
  watch(listener: (players: readonly OnlinePlayer[]) => void): () => void {
    this.watchers.add(listener);
    if (this.watchers.size === 1 && this.connected) this.say({ t: "watch", on: true });
    listener(this.online);
    return () => {
      if (!this.watchers.delete(listener) || this.watchers.size > 0) return;
      this.online = [];
      if (this.connected) this.say({ t: "watch", on: false });
    };
  }

  onInvitation(listener: (invitation: Invitation) => void): () => void {
    this.hosts.add(listener);
    return () => this.hosts.delete(listener);
  }

  private ask0(m: ClientMessage, waiting: Waiting): void {
    if (!this.connected) return;
    this.settled();
    this.waiting = waiting;
    this.say(m);
    this.changed();
  }

  private list(players: readonly OnlinePlayer[]): void {
    this.online = players;
    for (const watcher of this.watchers) watcher(players);
  }
}

/** The platform as it stands before the Atoshi app is joined on: the mock, with the guest lobby answering who is online. */
export class GuestPlatform implements AtoshiPlatform {
  private readonly rest = new MockPlatform();

  constructor(private readonly lobby: GuestLobby) {}

  get rewards(): AtoshiPlatform["rewards"] {
    return this.rest.rewards;
  }
  account(...asked: Parameters<AtoshiPlatform["account"]>): ReturnType<AtoshiPlatform["account"]> {
    return this.rest.account(...asked);
  }

  async getPlayer(): Promise<{ id: string; name: string } | null> {
    return this.lobby.me;
  }
  submitRun(): Promise<void> {
    return this.rest.submitRun();
  }
  submitMatch(): Promise<void> {
    return this.rest.submitMatch();
  }
  getUnlockedLevels(): Promise<number[]> {
    return this.rest.getUnlockedLevels();
  }
  requestUnlock(): Promise<"unlocked" | "cancelled" | "unavailable"> {
    return this.rest.requestUnlock();
  }
  watchOnline(listener: (players: readonly OnlinePlayer[]) => void): () => void {
    return this.lobby.watch(listener);
  }
  invite(id: string): void {
    this.lobby.ask(id);
  }
  onInvitation(listener: (invitation: Invitation) => void): () => void {
    return this.lobby.onInvitation(listener);
  }
}
