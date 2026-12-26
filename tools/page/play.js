// What a film of the game needs of a match: put it at any step of any match, and say who is seen. Loaded into the page of the local
// server in debug mode, for the pictures of the front page on GitHub. The game itself never loads it.

const { Match } = await import("/src/sim/match/match.ts"), { AWAY } = await import("/src/sim/match/command.ts");

/** Goes on with the match on the page: n pictures of a sixtieth of a second. */
export const go = (n) => blockcourtAdvance(n, 1000 / 60);

/** Puts the match on the page at `back` steps before `tick` of a match that both sides left to the computer from its first step. */
export function jump(seed, tick, back = 330) {
  const m = blockcourtReplay.match, other = new Match(seed, m.rules);
  while (other.state.tick < tick - back) { other.setCommand(0, AWAY); other.step(); other.events.count = 0; }
  for (const list of [...m.record.ticks, ...m.record.commands]) list.length = 0;
  m.record.rewind(); m.restore(other.snapshot()); blockcourtReplay.follow(m, 0); blockcourtView.rig.cut(); blockcourtView.reset();
}

/** Leaves the person's side to the computer as well. */
export function bothPlayed() {
  const m = blockcourtReplay.match, own = Object.getPrototypeOf(m).setCommand;
  m.setCommand = function (slot) { own.call(this, slot, AWAY); }; m.setCommand(0, 0);
}

/** Everybody drawn with the finest body there is, near or far. */
export function finest() { for (let i = 0; i < blockcourt.players.length; i++) blockcourtView.players.athlete(i).detail(true); }

/** Goes through whole matches and writes down what is worth filming: each move and what came of it, blocks, steals, shots on the buzzer. */
export function scout(from, many) {
  const rules = blockcourtReplay.match.rules, out = [], names = ["", "stepback", "spin", "round", "euro", "fade", "lob"], kinds = ["jumper", "set", "layup", "dunk", "slam", "short"];
  const at = (s, i) => { const p = s.players[i]; return [+p.x.toFixed(1), +p.z.toFixed(1)]; };
  const near = (s, i) => { const p = s.players[i], mine = i < s.size; let d = 99; s.players.forEach((q, k) => { if (k < s.size !== mine) d = Math.min(d, Math.hypot(q.x - p.x, q.z - p.z)); }); return +d.toFixed(1); };
  for (let seed = from; seed < from + many; seed++) {
    const m = new Match(seed, rules), s = m.state; let did = [], shot = null, guard = 0;
    while (s.phase !== 4 && guard++ < 60000) {
      m.setCommand(0, AWAY); m.step();
      for (let k = 0; k < m.events.count; k++) {
        const e = m.events.items[k], t = s.tick;
        if (e.type === 24) did.push([t, names[e.strength], e.by, at(s, e.by)]);
        if (e.type === 25) did.push([t, "shake", e.by, at(s, e.by)]);
        if (e.type === 13) did.push([t, "steal", e.by, e.by >= 0 ? at(s, e.by) : 0]);
        if (e.type === 14) out.push({ what: "block", seed, t, by: e.by, y: +e.y.toFixed(1), at: at(s, e.by), of: s.last.by, clock: +(s.clock / 120).toFixed(1) });
        if (e.type === 7) shot = { t, by: e.by, kind: kinds[s.players[e.by].kind], at: at(s, e.by), near: near(s, e.by), clock: +(s.clock / 120).toFixed(1), half: s.half, run: s.run[e.by < s.size ? 0 : 1] };
        if (e.type === 4 && shot && shot.by === e.by) {
          const lead = did.filter((c) => shot.t - c[0] < 420 && shot.t >= c[0] - 40 && (c[2] === shot.by || c[1] === "lob"));
          out.push({ what: lead.length ? lead.map((c) => c[1]).join("+") : shot.clock < 1 ? "buzzer" : "plain", seed, ...shot, in: t, pts: e.strength, lead: lead.map((c) => `${c[1]}@${shot.t - c[0]}`).join(" ") });
        }
      }
      m.events.count = 0; if (did.length > 40) did.splice(0, 25);
    }
  }
  return out;
}

/** A match by the rules of the one on the page that the person's side wins in the end by so many points or more: which one, and the step it is over at. */
export function wonBy(least, from = 1) {
  const { rules } = blockcourtReplay.match;
  for (let seed = from; seed < from + 60; seed++) {
    const m = new Match(seed, rules), s = m.state; let guard = 0;
    while (s.phase !== 4 && guard++ < 60000) { m.setCommand(0, AWAY); m.step(); m.events.count = 0; }
    if (s.score[0] - s.score[1] >= least) return { seed, tick: s.tick, score: [...s.score] };
  }
  return null;
}

/** The person has their side back: whoever has left theirs to the computer when a match ends has lost it. */
export function handBack() { const m = blockcourtReplay.match; delete m.setCommand; m.setCommand(0, 0); }
