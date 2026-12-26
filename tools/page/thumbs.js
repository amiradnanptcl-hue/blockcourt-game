// Two thumbs for a film of the game on a phone. In such a film the computer plays both sides, so nothing would touch the glass: the stick,
// the button and the thumb on it are moved here as a person's would have to be for what the player on the court does. Loaded into the page
// of the local server in debug mode, never by the game.

const HELD = 0, PASS = 4, LIVE = 1, SHOOT = 1, UP = 2, FULL = 5.4;

/** Goes through n pictures of the match unseen by the film and writes down what the thumbs would be doing at each. */
export function rehearse(n, step) {
  const rows = []; let was = null;
  for (let k = 0; k < n; k++) {
    step(); const s = blockcourt, i = s.control[0], p = s.players[i], h = blockcourtView.heading ?? 0, row = { x: 0, y: 0, hold: false, flick: 0, pass: false, live: s.phase === LIVE };
    if (was && was.i === i) { const dt = Math.max(1, s.tick - was.tick) / 120, wx = (p.x - was.x) / dt / FULL, wz = (p.z - was.z) / dt / FULL; row.x = wx * Math.cos(h) + wz * Math.sin(h); row.y = -wx * Math.sin(h) + wz * Math.cos(h); }
    row.hold = (p.act === SHOOT && s.ballMode === HELD && s.holder === i) || p.act === UP;
    if (was && p.crossCool > was.cool + 5 && was.i === i) row.flick = Math.sign(p.burstDir * Math.cos(h)) || 1;
    if (was && s.ballMode === PASS && was.mode !== PASS && was.holder >= 0 && was.holder < s.size) row.pass = true;
    was = { i, x: p.x, z: p.z, tick: s.tick, cool: p.crossCool, mode: s.ballMode, holder: s.holder }; rows.push(row);
  }
  // A thumb moves evenly, comes down a little before the thing it does and leaves a little after.
  const even = (key, k) => { let a = 0, b = 0; for (let j = Math.max(0, k - 9); j <= Math.min(n - 1, k + 9); j++) { const g = Math.exp(-(((j - k - 1.5) / 3) ** 2) / 2); a += g; b += g * rows[j][key]; } return b / a; };
  return rows.map((r, k) => {
    const x = even("x", k), y = even("y", k), far = Math.hypot(x, y), m = far > 1 ? 1 / far : 1, next = (j, what) => rows[k + j]?.[what];
    return { x: x * m, y: y * m, live: r.live, hold: r.hold || !!next(1, "hold"), flick: [0, 1, 2, 3, 4, 5].map((j) => next(j - 2, "flick") ? [next(j - 2, "flick"), 5 - j] : 0).find(Boolean) || 0, pass: [0, 1, 2, 3].some((j) => next(j - 1, "pass")) };
  });
}

/** Puts the thumbs on the glass as a row of the plan says. */
export function thumbs() {
  const glass = blockcourtView.renderer.domElement, q = (id) => document.querySelector(`[data-id=${id}]`), mark = document.createElement("div"), down = new Map();
  mark.style.cssText = "position:fixed;left:0;top:0;width:74px;height:74px;margin:-37px 0 0 -37px;border-radius:50%;z-index:99;pointer-events:none;opacity:0;background:radial-gradient(closest-side,rgba(255,255,255,.42),rgba(255,255,255,.2) 70%,rgba(255,255,255,.62) 88%,rgba(255,255,255,0))";
  document.body.append(mark);
  const say = (type, id, x, y, on = glass) => on.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: "touch", isPrimary: id === 1 }));
  const put = (id, x, y, on) => { if (down.has(id)) say("pointermove", id, x, y, on); else say("pointerdown", id, x, y, on); down.set(id, [x, y, on]); };
  const lift = (id) => { const at = down.get(id); if (at) { say("pointerup", id, ...at); down.delete(id); } };
  const mid = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  let shown = 0, at = [300, 680];
  return (row) => {
    const home = [92, innerHeight - 172];
    if (row.live) { if (!down.has(1)) put(1, ...home); put(1, home[0] + row.x * 50, home[1] + row.y * 50); } else lift(1);
    const main = q("main"), second = q("second"), way = row.flick ? row.flick : null; let on = 0;
    if (row.live && row.pass && second && !second.hidden) { at = mid(second); on = 1; put(3, ...at, second); } else lift(3);
    if (row.live && !on && main && !main.hidden && (row.hold || way)) { const c = mid(main); at = way ? [c[0] - way[0] * 16 + way[0] * (5 - way[1]) * 15, c[1]] : c; on = 1; if (!way) put(2, ...c); } else lift(2);
    shown += (on - shown) * (on ? 0.7 : 0.4); mark.style.opacity = shown.toFixed(3); mark.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px) scale(${(1.25 - 0.25 * shown).toFixed(3)})`;
  };
}
