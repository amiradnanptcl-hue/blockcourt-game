// The phone's side of the network, against the real server on a real port: the connection
// that keeps itself up and keeps time, the guest lobby behind the platform's three calls, and
// a match run on the server's clock.
import { createServer as createWebServer } from "node:http";
import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { NEUTRAL, packCommand } from "../../src/sim/match/command";
import { HASH_EVERY } from "../../src/sim/match/online";
import { hallOf } from "../../src/sim/match/wire";
import type { Invitation, OnlinePlayer } from "../../src/platform/atoshi";
import type { Room } from "../../server/lobby";
import { serve, type Served } from "../../server/serve";
import { accept, type Peer } from "../../server/socket";
import { Phone, stopPhones, until } from "./phone";

let served: Served | null = null;
const halls: Served[] = [];
const airs: Air[] = [];

afterEach(async () => {
  stopPhones();
  for (const a of airs) a.close();
  airs.length = 0;
  await served?.close();
  served = null;
  await Promise.all(halls.splice(0).map((hall) => hall.close()));
});

/** Several match servers side by side, and the ports they listen on. */
async function open(...rooms: Partial<Room>[]): Promise<number[]> {
  for (const [hall, room] of rooms.entries()) halls.push(await serve({ port: 0, origins: [], room: { ...room, hall } }));
  return halls.map((hall) => hall.port);
}

/** What is between a phone and the server, for when it is not there. */
class Air {
  /** Everyone who tries to connect is turned away. */
  shut = false;
  /** Whoever connects gets no answer, not even no. */
  mute = false;
  tried = 0;
  private readonly server: Server;
  private readonly ends: Socket[] = [];
  private deaf: Socket[] = [];

  constructor(to: number) {
    this.server = createServer((phone) => {
      this.tried++;
      phone.on("error", () => {});
      if (this.shut) {
        phone.destroy();
        return;
      }
      const far = connect(to, "127.0.0.1");
      far.on("error", () => {});
      this.ends.push(phone, far);
      if (this.mute) this.deaf.push(phone, far);
      const pass = (from: Socket, into: Socket): void => {
        from.on("data", (chunk) => !this.deaf.includes(from) && into.write(chunk));
        from.on("close", () => into.destroy());
      };
      pass(phone, far);
      pass(far, phone);
    });
    airs.push(this);
  }

  async port(): Promise<number> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    const at = this.server.address();
    return typeof at === "object" && at ? at.port : 0;
  }

  /** The connections there are carry nothing more, and nobody is told. New ones are as good as ever. */
  die(): void {
    this.deaf = [...this.ends];
  }

  close(): void {
    for (const s of this.ends) s.destroy();
    this.server.close();
  }
}

describe("a phone's connection", () => {
  it("is given a guest name, and has the same one when it comes back", async () => {
    served = await serve({ port: 0, origins: [] });
    const p = new Phone(served.port);
    await until(() => p.lobby.me !== null);
    const first = p.lobby.me!;
    expect(first.name).toMatch(/^Guest \d{4}$/);
    expect(p.token).not.toBe("");
    expect(p.lobby.connected).toBe(true);
    // The line drops. Nobody has to do anything for it to come back.
    p.link.drop();
    await until(() => !p.lobby.connected);
    await until(() => p.ups === 2 && p.lobby.me !== null, 5000);
    expect(p.lobby.me).toEqual(first);
  });

  it("finds out what the server's clock says", async () => {
    served = await serve({ port: 0, origins: [] });
    const p = new Phone(served.port);
    await until(() => p.link.rtt >= 0);
    // Here the server is in the same process, so its clock is this one. Measured by asking and
    // waiting, it can be out by half the wait and no more, however busy the machine is.
    expect(Math.abs(p.link.offset)).toBeLessThanOrEqual(p.link.rtt / 2 + 0.01);
  });

  it("finds the server's clock again when the phone has slept, and its own clock has not counted the time", async () => {
    served = await serve({ port: 0, origins: [] });
    let slept = 0;
    const p = new Phone(served.port, () => performance.now() - slept);
    await until(() => p.link.rtt >= 0);
    // It has settled: several answers in, and they agree.
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(Math.abs(p.link.offset)).toBeLessThan(5);
    slept = 30_000;
    p.link.wake();
    await until(() => Math.abs(p.link.offset - 30_000) < 5, 1000);
  });

  it("finds it again without being told that the phone slept", async () => {
    served = await serve({ port: 0, origins: [] });
    let slept = 0;
    const p = new Phone(served.port, () => performance.now() - slept);
    await until(() => p.link.rtt >= 0);
    p.link.pace(true);
    await new Promise((resolve) => setTimeout(resolve, 900));
    slept = 4000;
    // With the next answer, which is asked for every two seconds while a match is on or waited for.
    await until(() => Math.abs(p.link.offset - 4000) < 5, 2600);
  });

  it("does not wait long, once awake, for a line that died while it slept", async () => {
    served = await serve({ port: 0, origins: [] });
    const air = new Air(served.port);
    const p = new Phone(await air.port());
    await until(() => p.lobby.me !== null);
    const { name } = p.lobby.me!;
    air.die();
    p.link.wake();
    await until(() => p.ups === 2 && p.lobby.connected, 4000);
    expect(p.lobby.me!.name).toBe(name);
  });

  it("tries again at once when the phone wakes, however long it meant to wait", async () => {
    served = await serve({ port: 0, origins: [] });
    const air = new Air(served.port);
    air.shut = true;
    const p = new Phone(await air.port());
    // Turned away at once, after 0.3 s and after 0.6 s more. Now it means to wait for 1.2 s.
    await until(() => air.tried === 3);
    await new Promise((resolve) => setTimeout(resolve, 100));
    air.shut = false;
    p.link.wake();
    await until(() => p.lobby.me !== null, 600);
  });

  it("gives up on a try that gets no answer, and makes another", async () => {
    served = await serve({ port: 0, origins: [] });
    const air = new Air(served.port);
    air.mute = true;
    const p = new Phone(await air.port());
    await until(() => air.tried === 1);
    air.mute = false;
    await until(() => p.lobby.me !== null, 5500);
  });

  it("stops for good when told to", async () => {
    served = await serve({ port: 0, origins: [] });
    const p = new Phone(served.port);
    await until(() => p.lobby.me !== null);
    p.link.close();
    await until(() => served!.lobby.online === 0);
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(served.lobby.online).toBe(0);
  });
});

describe("the guest lobby, through the platform's three calls", () => {
  it("says who is online, sends an invitation and receives one", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    let seenByA: readonly OnlinePlayer[] = [];
    const stop = a.platform.watchOnline((players) => (seenByA = players));
    const invitations: Invitation[] = [];
    b.platform.onInvitation((invitation) => invitations.push(invitation));
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    await until(() => seenByA.length === 1, 4000);
    // The list is of other people: never the phone's own guest.
    expect(seenByA[0]).toEqual({ id: b.lobby.me!.id, name: b.lobby.me!.name, busy: false });
    a.platform.invite(seenByA[0]!.id);
    await until(() => invitations.length === 1);
    expect(invitations[0]!.from).toBe(a.lobby.me!.name);
    invitations[0]!.accept();
    await until(() => a.starts.length === 1 && b.starts.length === 1);
    expect(a.starts[0]!.slot).toBe(0);
    expect(b.starts[0]!.slot).toBe(1);
    expect(a.starts[0]!.names).toEqual([a.lobby.me!.name, b.lobby.me!.name]);
    stop();
  });

  it("knows how many others are here, and is sent their names only while somebody watches", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    await until(() => a.lobby.others === 1 && b.lobby.others === 1, 7000);
    expect(a.lobby.online).toEqual([]);
    const stop = a.platform.watchOnline(() => {});
    await until(() => a.lobby.online.length === 1);
    // It is still watching after its line has dropped and come back.
    a.link.drop();
    await until(() => !a.lobby.connected);
    expect(a.lobby.others).toBe(0);
    await until(() => a.lobby.online.length === 1, 5000);
    stop();
    expect(a.lobby.online).toEqual([]);
    const c = new Phone(served.port);
    await until(() => c.lobby.me !== null);
    await until(() => a.lobby.others === 2, 7000);
    expect(a.lobby.online).toEqual([]);
  });

  it("tells the person who asked when the other says not now", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    const invitations: Invitation[] = [];
    b.platform.onInvitation((invitation) => invitations.push(invitation));
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    a.platform.invite(b.lobby.me!.id);
    expect(a.lobby.waiting).toBe("ask");
    await until(() => invitations.length === 1);
    invitations[0]!.decline();
    await until(() => a.lobby.refused !== "");
    expect(a.lobby.refused).toBe(`${b.lobby.me!.name} cannot play just now`);
    expect(a.lobby.waiting).toBe("");
    expect(a.starts).toHaveLength(0);
  });

  it("joins a match by an invitation's code, as a link carries it", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    a.lobby.invite();
    await until(() => a.lobby.code !== "");
    expect(a.lobby.waiting).toBe("invite");
    b.lobby.join(a.lobby.code);
    expect(b.lobby.waiting).toBe("join");
    await until(() => a.starts.length === 1 && b.starts.length === 1);
    expect(b.lobby.waiting).toBe("");
    expect(a.lobby.waiting).toBe("");
    expect(a.lobby.code).toBe("");
    // A wrong code is said to be wrong.
    const c = new Phone(served.port);
    await until(() => c.lobby.me !== null);
    c.lobby.join("ZZZZZ");
    await until(() => c.lobby.refused !== "");
    expect(c.lobby.refused).toMatch(/invitation/i);
  });
});

describe("a guest name in two places at once", () => {
  it("goes to the newer page, and the older one becomes another guest, as when a tab is duplicated", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    await until(() => a.lobby.me !== null);
    const { name } = a.lobby.me!;
    const copy = new Phone(served.port);
    copy.token = a.token;
    await until(() => a.ups === 2 && a.lobby.connected && copy.lobby.connected);
    // And there it rests: neither turns the other out again.
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect([a.ups, copy.ups]).toEqual([2, 1]);
    expect(copy.lobby.me!.name).toBe(name);
    expect(a.lobby.me!.name).not.toBe(name);
    a.lobby.quick();
    copy.lobby.quick();
    await until(() => a.starts.length === 1 && copy.starts.length === 1);
  });
});

describe("a server that says no", () => {
  it("is asked less and less often", async () => {
    let asked = 0;
    const server = createWebServer();
    server.on("upgrade", (request, socket: Socket, head) => {
      asked++;
      const peer: Peer | null = accept(request, socket, head, { text: () => peer?.close(), bytes: () => {}, closed: () => {} });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const p = new Phone((server.address() as AddressInfo).port);
    await new Promise((resolve) => setTimeout(resolve, 1900));
    p.stop();
    server.close();
    server.closeAllConnections();
    // At once, then after about 0.3, 0.6 and 1.2 seconds more, each give or take half.
    expect(asked).toBeGreaterThanOrEqual(3);
    expect(asked).toBeLessThanOrEqual(4);
  });
});

describe("waiting for a match while the phone comes and goes", () => {
  it("goes on looking after the line has dropped", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    a.lobby.quick();
    a.link.drop();
    expect(a.lobby.waiting).toBe("");
    await until(() => a.ups === 2 && a.lobby.connected);
    expect(a.lobby.waiting).toBe("quick");
    b.lobby.quick();
    await until(() => a.starts.length === 1 && b.starts.length === 1);
  });

  it("has the same invitation out after the line has dropped", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    await until(() => a.lobby.me !== null);
    a.lobby.invite();
    await until(() => a.lobby.code !== "");
    const { code } = a.lobby;
    a.link.drop();
    expect(a.lobby.code).toBe("");
    await until(() => a.lobby.code !== "");
    expect(a.lobby.code).toBe(code);
    expect(a.lobby.waiting).toBe("invite");
  });

  it("holds the match for the person who sent the link, and says so to the friend who opened it", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    a.lobby.invite();
    await until(() => a.lobby.code !== "");
    const { code } = a.lobby;
    // Off to another app to send it.
    a.link.rest();
    await new Promise((resolve) => setTimeout(resolve, 100));
    b.lobby.join(code);
    await until(() => b.lobby.heldBy !== "");
    expect(b.lobby.heldBy).toBe(a.lobby.me!.name);
    expect(b.lobby.waiting).toBe("join");
    // The friend's own line drops, and it is still waiting when it is back.
    b.link.drop();
    await until(() => b.ups === 2 && b.lobby.heldBy !== "");
    expect(a.starts.length + b.starts.length).toBe(0);
    a.link.wake();
    await until(() => a.starts.length === 1 && b.starts.length === 1, 1000);
    expect(b.lobby.heldBy).toBe("");
  });

  it("waits for a friend whose loading screen is still up, and says so to the person who sent the link", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    await until(() => a.lobby.me !== null);
    a.lobby.invite();
    await until(() => a.lobby.code !== "");
    const { code } = a.lobby;
    const b = new Phone(served.port, undefined, code);
    b.link.rest();
    await until(() => a.lobby.heldBy !== "");
    expect(a.lobby.heldBy).toBe(b.lobby.me!.name);
    expect(a.lobby.waiting).toBe("invite");
    expect(a.lobby.code).toBe(code);
    expect([b.lobby.waiting, b.lobby.heldBy]).toEqual(["join", ""]);
    // The friend gives up, and opens the link again later.
    b.link.close();
    await until(() => a.lobby.heldBy === "");
    expect([a.lobby.waiting, a.lobby.code]).toEqual(["invite", code]);
    const c = new Phone(served.port, undefined, code);
    c.link.rest();
    await until(() => a.lobby.heldBy !== "");
    expect(a.starts.length + b.starts.length + c.starts.length).toBe(0);
    c.link.wake();
    await until(() => a.starts.length === 1 && c.starts.length === 1, 1000);
    expect(a.lobby.heldBy).toBe("");
  });

  it("starts nothing for a phone that comes back while its page is out of sight, as one does that is loaded behind another", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    a.lobby.invite();
    await until(() => a.lobby.code !== "");
    const { code } = a.lobby;
    // The line goes first and the page after it, so the server could not be told.
    a.link.drop();
    a.link.rest();
    b.lobby.join(code);
    await until(() => b.lobby.heldBy !== "");
    a.link.close();
    a.link.open();
    await until(() => a.ups === 2 && a.lobby.connected);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(a.starts.length + b.starts.length).toBe(0);
    a.link.wake();
    await until(() => a.starts.length === 1 && b.starts.length === 1, 1000);
  });

  it("leaves nothing waiting from before the page was loaded again", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    a.lobby.invite();
    await until(() => a.lobby.code !== "");
    const { code } = a.lobby;
    a.stop();
    const again = new Phone(served.port);
    again.token = a.token;
    await until(() => again.lobby.me !== null);
    expect(again.lobby.me).toEqual(a.lobby.me);
    await new Promise((resolve) => setTimeout(resolve, 100));
    b.lobby.join(code);
    await until(() => b.lobby.refused !== "");
    expect(b.lobby.refused).toMatch(/invitation/i);
  });
});

describe("leaving a match while the line is down", () => {
  it("is leaving it: nobody is pulled back into it when the line returns, and they can play somebody else", async () => {
    served = await serve({ port: 0, origins: [] });
    const [a, b, c] = [new Phone(served.port), new Phone(served.port), new Phone(served.port)];
    await until(() => a.lobby.connected && b.lobby.connected && c.lobby.connected);
    a.lobby.quick();
    b.lobby.quick();
    await until(() => a.starts.length === 1 && b.starts.length === 1);
    a.link.drop();
    a.match!.leave();
    a.match = null;
    await until(() => a.ups === 2 && a.lobby.connected);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(a.starts).toHaveLength(1);
    a.lobby.quick();
    c.lobby.quick();
    await until(() => a.starts.length === 2 && c.starts.length === 1);
    expect(a.starts[1]).toMatchObject({ seed: c.starts[0]!.seed, resume: false });
    expect(b.starts).toHaveLength(1);
  });
});

describe("several match servers", () => {
  it("take whoever does not fit in the first into the next, and a friend to where the invitation is from, full or not", async () => {
    const ports = await open({ phones: 1 }, { phones: 1 }, {});
    const a = new Phone(ports);
    await until(() => a.lobby.connected);
    const b = new Phone(ports);
    await until(() => b.lobby.connected);
    expect([a, b].map((p) => hallOf(p.token))).toEqual([0, 1]);
    b.lobby.invite();
    await until(() => b.lobby.code !== "");
    // Anybody else goes to the third by now.
    const c = new Phone(ports);
    await until(() => c.lobby.connected);
    expect(hallOf(c.token)).toBe(2);
    const friend = new Phone(ports, undefined, b.lobby.code);
    await until(() => friend.starts.length === 1 && b.starts.length === 1);
    expect(friend.starts[0]!.seed).toBe(b.starts[0]!.seed);
  });

  it("send on those who want a match when they have no room for one, and nobody has to ask twice", async () => {
    const ports = await open({ matches: 0 }, {});
    const [a, b] = [new Phone(ports), new Phone(ports)];
    await until(() => a.lobby.connected && b.lobby.connected);
    expect([a, b].map((p) => hallOf(p.token))).toEqual([0, 0]);
    for (const p of [a, b]) {
      p.shown.length = 0;
      p.lobby.quick();
    }
    await until(() => a.starts.length === 1 && b.starts.length === 1);
    expect(halls.map((hall) => hall.lobby.matches)).toEqual([0, 1]);
    // All that they were shown the while is that somebody is being looked for.
    for (const p of [a, b]) expect(p.shown).toEqual(["quick", ""]);
  });

  it("say so when there is no room in any of them", async () => {
    const ports = await open({ phones: 0 }, { phones: 0 });
    const p = new Phone(ports);
    await until(() => p.lobby.crowded);
    expect(p.lobby.connected).toBe(false);
    expect(p.shown).toEqual(["no line"]);
  });

  it("have a phone back in its match, in the hall that has it, when its line has dropped", async () => {
    const ports = await open({ matches: 0 }, {});
    const [a, b] = [new Phone(ports), new Phone(ports)];
    await until(() => a.lobby.connected && b.lobby.connected);
    a.lobby.quick();
    b.lobby.quick();
    await until(() => a.starts.length === 1 && b.starts.length === 1);
    a.link.drop();
    await until(() => a.starts.length === 2, 5000);
    expect(a.starts[1]).toMatchObject({ seed: a.starts[0]!.seed, slot: a.starts[0]!.slot, resume: true });
  });

  it("take over from one that has gone for good", async () => {
    const ports = await open({}, {});
    const p = new Phone(ports);
    await until(() => p.lobby.connected);
    await halls[0]!.close();
    await until(() => !p.lobby.connected);
    await until(() => p.lobby.connected, 9000);
    expect(hallOf(p.token)).toBe(1);
  }, 15_000);
});

describe("a match on a real server", () => {
  it("starts together on both phones, runs on the server's clock, and the phones agree", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    await until(() => a.lobby.me !== null && b.lobby.me !== null);
    a.lobby.quick();
    await until(() => a.lobby.waiting === "quick");
    b.lobby.quick();
    await until(() => a.match !== null && b.match !== null);
    expect(a.match!.tickAt(performance.now())).toBeLessThan(-300);
    a.thumbs = (tick) => (tick > 100 ? packCommand(7, 0, false, 0, 0) : NEUTRAL);
    b.thumbs = (tick) => (tick > 130 ? packCommand(0, -7, false, 0, 0) : NEUTRAL);
    a.play();
    b.play();
    // Three seconds to the first step, then a little over two of play.
    await until(() => a.match!.session.sure.state.tick > 2 * HASH_EVERY + 10 && b.match!.session.sure.state.tick > 2 * HASH_EVERY + 10, 9000);
    for (const p of [a, b]) {
      expect(p.match!.session.broken).toBe(false);
      expect(p.other.filter((m) => m.t === "void")).toEqual([]);
    }
    // Both level with the server's clock, and never past it. At times they are further behind: this machine may be busy,
    // and the server and both phones are all on it.
    for (const p of [a, b]) {
      expect(Math.min(...p.behind)).toBeGreaterThan(-0.01);
      expect(Math.min(...p.behind)).toBeLessThan(2);
    }
    // Each saw the other's stick, and the server has checked their hashes against each other.
    expect(a.fastest[1]).toBeGreaterThan(1);
    expect(b.fastest[0]).toBeGreaterThan(1);
    expect(served.lobby.agreed).toBeGreaterThanOrEqual(2);
    expect(served.lobby.matches).toBe(1);
  });
});
