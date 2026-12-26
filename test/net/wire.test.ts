// What travels between a phone and the match server. In a match it is a few bytes at a time,
// written into one buffer that is used again. Around a match it is small JSON messages.
import { describe, expect, it } from "vitest";
import { TEAM_MATE, TEAM_MEDIUM, teamRules } from "../../src/levels/fiveASide";
import { AWAY, decodeRecord, encodeRecord, InputRecord, NEUTRAL, packCommand } from "../../src/sim/match/command";
import { formatRules, FORMATS } from "../../src/sim/match/online";
import {
  CODE,
  createFrame,
  hallLetters,
  hallOf,
  Kind,
  nextFrame,
  parseClientMessage,
  parseServerMessage,
  readFrame,
  recordFrame,
  writeAt,
  writeClientInput,
  writeHash,
  writeLate,
  writeSeal,
  writeServerInput,
} from "../../src/sim/match/wire";
import { NOTHING } from "../../src/sim/season/wear";

const buffer = new Uint8Array(16);
const view = new DataView(buffer.buffer);
const sent = (bytes: number): Uint8Array => buffer.slice(0, bytes);

describe("a frame in a match", () => {
  it("carries a person's input to the server", () => {
    const command = packCommand(-7, 7, true, 1, 15);
    const f = createFrame();
    expect(readFrame(sent(writeClientInput(view, 4_000_000_000, 21_599, command)), f)).toBe(true);
    expect(f).toMatchObject({ kind: Kind.ClientInput, seq: 4_000_000_000, tick: 21_599, command });
  });

  it("carries an input from the server, with whose it is and the away mark", () => {
    const f = createFrame();
    expect(readFrame(sent(writeServerInput(view, 1, 0, 400, NEUTRAL | AWAY)), f)).toBe(true);
    expect(f).toMatchObject({ kind: Kind.ServerInput, slot: 1, seq: 0, tick: 400, command: NEUTRAL | AWAY });
  });

  it("carries how far a phone has got, how far the inputs are final, and a hash", () => {
    const f = createFrame();
    expect(readFrame(sent(writeAt(view, 77)), f)).toBe(true);
    expect(f).toMatchObject({ kind: Kind.At, tick: 77 });
    // With how far the inputs are final comes how often the server needs to hear.
    expect(readFrame(sent(writeSeal(view, 3_000_000, 6)), f)).toBe(true);
    expect(f).toMatchObject({ kind: Kind.Seal, tick: 3_000_000, every: 6 });
    expect(readFrame(sent(writeHash(view, 240, 0xdeadbeef)), f)).toBe(true);
    expect(f).toMatchObject({ kind: Kind.Hash, tick: 240, hash: 0xdeadbeef });
    expect(readFrame(sent(writeLate(view, 812)), f)).toBe(true);
    expect(f).toMatchObject({ kind: Kind.Late, seq: 812 });
  });

  it("carries a whole record to a phone that is coming back", () => {
    const r = new InputRecord(2);
    r.set(0, 40, packCommand(7, 0, true, 0, 3));
    r.set(1, 90, NEUTRAL | AWAY);
    const frame = recordFrame(encodeRecord(r));
    const f = createFrame();
    expect(readFrame(frame, f)).toBe(true);
    expect(f.kind).toBe(Kind.Record);
    const back = decodeRecord(frame.subarray(1));
    expect(back.read(0, 41)).toBe(packCommand(7, 0, true, 0, 3));
    expect(back.read(1, 500)).toBe(NEUTRAL | AWAY);
  });

  it("can travel with others in one message, and they are read in the order they were put in", () => {
    const message = Uint8Array.from([
      ...sent(writeServerInput(view, 1, 7, 400, NEUTRAL | AWAY)),
      ...sent(writeLate(view, 12)),
      ...sent(writeSeal(view, 399, 3)),
    ]);
    const f = createFrame();
    let at = nextFrame(message, 0, f);
    expect(f).toMatchObject({ kind: Kind.ServerInput, slot: 1, seq: 7, tick: 400 });
    at = nextFrame(message, at, f);
    expect(f).toMatchObject({ kind: Kind.Late, seq: 12 });
    at = nextFrame(message, at, f);
    expect(f).toMatchObject({ kind: Kind.Seal, tick: 399, every: 3 });
    expect(at).toBe(message.length);
    // One that is cut short is not taken for a whole one.
    expect(nextFrame(message.subarray(0, message.length - 1), 17, f)).toBe(-1);
    expect(nextFrame(message, message.length, f)).toBe(-1);
  });

  it("is refused when it is the wrong length or of no known kind", () => {
    const f = createFrame();
    const good = sent(writeClientInput(view, 1, 2, 3));
    expect(readFrame(good.slice(0, good.length - 1), f)).toBe(false);
    expect(readFrame(Uint8Array.from([...good, 0]), f)).toBe(false);
    expect(readFrame(Uint8Array.from([99, 0, 0, 0, 0]), f)).toBe(false);
    expect(readFrame(new Uint8Array(0), f)).toBe(false);
    const slot = sent(writeServerInput(view, 0, 1, 2, 3));
    slot[1] = 2;
    expect(readFrame(slot, f)).toBe(false);
  });
});

describe("a message to the server", () => {
  it("is read when it is well formed", () => {
    expect(parseClientMessage('{"t":"hello","v":1}')).toEqual({ t: "hello", v: 1 });
    expect(parseClientMessage('{"t":"hello","v":1,"token":"abc123"}')).toEqual({ t: "hello", v: 1, token: "abc123" });
    expect(parseClientMessage('{"t":"hello","v":1,"hid":true}')).toEqual({ t: "hello", v: 1, hid: true });
    expect(parseClientMessage('{"t":"hello","v":1,"code":"AAKKKKK"}')).toEqual({ t: "hello", v: 1, code: "AAKKKKK" });
    expect(parseClientMessage('{"t":"hello","v":1,"token":"abc123","hid":true}')).toEqual({ t: "hello", v: 1, token: "abc123", hid: true });
    expect(parseClientMessage('{"t":"hello","v":1,"club":"cobras"}')).toEqual({ t: "hello", v: 1, club: "cobras" });
    expect(parseClientMessage('{"t":"hello","v":1,"club":"cobras","wear":{"kit":"blackout","shoes":"","joy":"salute"}}')).toEqual({
      t: "hello",
      v: 1,
      club: "cobras",
      wear: { kit: "blackout", shoes: "", joy: "salute" },
    });
    expect(parseClientMessage('{"t":"club","club":"frost","wear":{"kit":"","shoes":"cherry","joy":""}}')).toEqual({ t: "club", club: "frost", wear: { kit: "", shoes: "cherry", joy: "" } });
    expect(parseClientMessage('{"t":"join","code":"K7QM"}')).toEqual({ t: "join", code: "K7QM" });
    expect(parseClientMessage('{"t":"ping","a":12.5}')).toEqual({ t: "ping", a: 12.5 });
    expect(parseClientMessage('{"t":"ping","a":12.5,"hid":true}')).toEqual({ t: "ping", a: 12.5, hid: true });
    expect(parseClientMessage('{"t":"ping","a":12.5,"hid":"yes"}')).toEqual({ t: "ping", a: 12.5 });
    expect(parseClientMessage('{"t":"over","k":21600,"h":"00ff00ff","s":[40,38],"w":0}')).toEqual({ t: "over", k: 21600, h: "00ff00ff", s: [40, 38], w: 0 });
    for (const t of ["quick", "invite", "cancel", "leave"]) expect(parseClientMessage(`{"t":"${t}"}`)).toEqual({ t });
    expect(parseClientMessage('{"t":"decline","code":"ABCDE"}')).toEqual({ t: "decline", code: "ABCDE" });
    expect(parseClientMessage('{"t":"decline","code":"abc"}')).toBeNull();
  });

  it("keeps only what it knows, so nothing extra rides in", () => {
    expect(parseClientMessage('{"t":"quick","admin":true,"__proto__":{"x":1}}')).toEqual({ t: "quick" });
  });

  it("is refused when it is anything else", () => {
    for (const text of [
      "",
      "not json",
      "null",
      "[]",
      '{"t":"nonsense"}',
      '{"t":"hello"}',
      '{"t":"hello","v":"1"}',
      '{"t":"hello","v":1,"token":5}',
      '{"t":"hello","v":1,"code":"no"}',
      '{"t":"hello","v":1,"club":"nobody"}',
      '{"t":"club"}',
      '{"t":"club","club":"nobody","wear":{"kit":"","shoes":"","joy":""}}',
      '{"t":"club","club":0,"wear":{"kit":"","shoes":"","joy":""}}',
      '{"t":"club","club":"frost"}',
      '{"t":"club","club":"frost","wear":"blackout"}',
      '{"t":"club","club":"frost","wear":{"kit":"cherry","shoes":"","joy":""}}',
      '{"t":"club","club":"frost","wear":{"kit":"","shoes":"","joy":"<b>"}}',
      '{"t":"hello","v":1,"wear":{"kit":"gold","shoes":"","joy":""}}',
      '{"t":"join"}',
      '{"t":"join","code":"lower"}',
      '{"t":"join","code":"TOOLONGCODE"}',
      '{"t":"ask","id":""}',
      '{"t":"ping","a":"now"}',
      '{"t":"ping","a":1e400}',
      '{"t":"over","k":-1,"h":"00ff00ff","s":[1,2],"w":0}',
      '{"t":"over","k":10,"h":"xyz","s":[1,2],"w":0}',
      '{"t":"over","k":10,"h":"00ff00ff","s":[1],"w":0}',
      '{"t":"over","k":10,"h":"00ff00ff","s":[1,2],"w":2}',
      `{"t":"hello","v":1,"token":"${"a".repeat(200)}"}`,
    ]) {
      expect(parseClientMessage(text), text).toBeNull();
    }
  });
});

describe("a message from the server", () => {
  it("is read when it is well formed", () => {
    const start = { t: "start", seed: 123456789, format: "five", slot: 1, names: ["Guest 4821", "Guest 0310"], clubs: ["frost", "dragons"], wears: [NOTHING, { kit: "showtime", shoes: "ice", joy: "" }], t0: 5000.25, resume: false };
    expect(parseServerMessage(JSON.stringify(start))).toEqual(start);
    const lobby = { t: "lobby", online: [{ id: "a1", name: "Guest 4821", busy: false }] };
    expect(parseServerMessage(JSON.stringify(lobby))).toEqual(lobby);
    expect(parseServerMessage('{"t":"pong","a":1,"b":2,"n":3}')).toEqual({ t: "pong", a: 1, b: 2, n: 3 });
    expect(parseServerMessage('{"t":"held","by":"Guest 4821"}')).toEqual({ t: "held", by: "Guest 4821" });
    expect(parseServerMessage('{"t":"ended","score":[40,38],"winner":0}')).toEqual({ t: "ended", score: [40, 38], winner: 0 });
  });

  it("is refused when it names a format this build does not have, or is malformed", () => {
    const start = { t: "start", seed: 1, format: "five", slot: 0, names: ["a", "b"], clubs: ["frost", "frost"], wears: [NOTHING, NOTHING], t0: 0, resume: false };
    expect(parseServerMessage(JSON.stringify(start))).toEqual(start);
    for (const wrong of [{ format: "eleven" }, { slot: 2 }, { clubs: undefined }, { clubs: ["frost"] }, { clubs: ["frost", "nobody"] }, { wears: undefined }, { wears: [NOTHING] }, { wears: [NOTHING, { ...NOTHING, kit: "nothing of the kind" }] }]) {
      expect(parseServerMessage(JSON.stringify({ ...start, ...wrong })), JSON.stringify(wrong)).toBeNull();
    }
    expect(parseServerMessage('{"t":"lobby","online":"everyone"}')).toBeNull();
    expect(parseServerMessage('{"t":"held","by":""}')).toBeNull();
    expect(parseServerMessage("{")).toBeNull();
  });
});

describe("the letters of a hall", () => {
  it("begin its codes and its tokens, and say which hall they are from", () => {
    const all = new Set<string>();
    for (let hall = 0; hall < 1024; hall++) {
      const letters = hallLetters(hall);
      expect(letters).toHaveLength(2);
      expect(`${letters}KKKKK`).toMatch(CODE);
      expect(hallOf(`${letters}-any_thing9`)).toBe(hall);
      all.add(letters);
    }
    expect(all.size).toBe(1024);
    expect(hallLetters(0)).toBe("AA");
  });

  it("are not found where there are none", () => {
    for (const text of ["", "A", "a", "aa", "01xyz", "-_"]) expect(hallOf(text), text).toBe(-1);
  });
});

describe("an online match", () => {
  it("is five a side between two people, with team-mates the computer plays", () => {
    const rules = formatRules("five");
    expect(rules).not.toBeNull();
    expect(rules!.teamSize).toBe(5);
    expect(rules!.skills).toEqual([null, null]);
    expect(rules!.mates[0]).toEqual(rules!.mates[1]);
    // The same team-mates a person gets against the computer, and the same clocks.
    expect(rules!.mates[0]).toEqual(TEAM_MATE);
    expect(rules!.halfSeconds).toBe(teamRules(TEAM_MEDIUM).halfSeconds);
    expect(rules!.shotClockSeconds).toBe(teamRules(TEAM_MEDIUM).shotClockSeconds);
    // And the same help in defence for both.
    expect(rules!.guide).toBe(teamRules(TEAM_MEDIUM).guide);
    expect(FORMATS).toContain("five");
    expect(formatRules("eleven")).toBeNull();
  });
});
