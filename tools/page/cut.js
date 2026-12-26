// The cutting room of the front page's film. `film.draw(k)` puts picture k of the finished film on the page: the take that is on, the
// title over it, the phones, the eight teams, the end. What comes when is in plan.json, and tools/page/cut.mjs takes the pictures.
import { NameBurst, TOPPED, WHOLE } from "/src/render/nameBurst.ts";
import { BALL_FILE, crestFile, NAME, SHOOT_FILE } from "/src/ui/brand.ts";
import { TEAMS } from "/src/levels/teams.ts";

const plan = await (await fetch("plan.json")).json(), given = new URLSearchParams(location.search);
const FPS = plan.fps, BEAT = (60 / plan.bpm) * FPS, F = (beat) => beat * BEAT, END = Math.round(F(plan.end));
const root = document.querySelector("#film"), W = 1920, H = 1080;

// ---- how things move ---------------------------------------------------------------------------------------------------------------------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const out = (t, p = 3) => 1 - (1 - clamp(t)) ** p, into = (t, p = 3) => clamp(t) ** p;
/** Goes a little over and comes back. */
const over = (t, s = 1.5) => { const u = clamp(t) - 1; return 1 + (s + 1) * u ** 3 + s * u ** 2; };
const el = (html) => { const d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; };
const add = (html, to = root) => to.appendChild(el(html));

// Blur along the way something goes, in a handful of strengths.
const BLURS = [0, 4, 9, 18, 34, 60, 95];
document.body.append(el(`<svg width="0" height="0" style="position:absolute">${BLURS.map((b, i) => `<filter id="b${i}" x="-60%" y="-10%" width="220%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${b} 0.01"/></filter>`).join("")}</svg>`));
const blurred = (speed) => { const want = Math.abs(speed) * 0.3; let i = 0; while (i < BLURS.length - 1 && BLURS[i + 1] <= want) i++; return i ? `url(#b${i})` : "none"; };

// ---- pictures ----------------------------------------------------------------------------------------------------------------------------
const kept = new Map();
async function picture(url) {
  if (!kept.has(url)) kept.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`no ${url}`); return r.blob(); }).then((b) => createImageBitmap(b)));
  if (kept.size > 90) { const [old] = kept.keys(); kept.get(old).then((b) => b.close()); kept.delete(old); }
  return kept.get(url);
}
const four = (n) => String(n).padStart(4, "0"), film = `http://127.0.0.1:${given.get("film")}/plates`, phone = `http://127.0.0.1:${given.get("phone")}/plates`, page = `http://127.0.0.1:${given.get("page")}/plates`;

// ---- what lies over the film, from back to front -----------------------------------------------------------------------------------------
const main = add(`<canvas class="full" width="${W}" height="${H}"></canvas>`), pen = main.getContext("2d", { alpha: false }); pen.imageSmoothingQuality = "high";
const shade = add(`<div class="full shade"></div>`);
const scenes = {};

// Bands along the two sides, in the colours and the order of the game's own wipe: where, how wide, which.
const BEAMS = [[-9, 9.5, "#ff2a86"], [0.5, 3.4, "#fc6812"], [3.9, 1.5, "#ffe04a"], [94.6, 1.5, "#ffe04a"], [96.1, 3.4, "#fc6812"], [99.5, 9.5, "#ff2a86"]];
const ground = (id, more = "") => { const s = add(`<div class="full ground" id="${id}">${BEAMS.map(([x, w, c]) => `<i class="beam" style="left:${x}%;width:${w}%;background:${c}"></i>`).join("")}${more}</div>`); scenes[id] = s; return s; };

// The phones: each plays what was recorded on the real page of a match.
const hand = ground("phones");
const phones = plan.phones.map((p, i) => ({ ...p, box: add(`<div class="phone"><canvas width="824" height="1784"></canvas></div>`, hand), side: i - 1 })).map((p) => ({ ...p, pen: p.box.querySelector("canvas").getContext("2d", { alpha: false }) }));
const thumbs = add(`<div class="say is-tall"><b class="lit" data-text="Two"><em>Two</em></b><b class="lit" data-text="Thumbs"><em>Thumbs</em></b><p>The real game, as it plays</p></div>`, hand);

// The eight teams, half a beat each.
const clubs = ground("teams");
const slabs = Object.entries(TEAMS).map(([id, t], i) => {
  const { top, foot, edge, rim } = t.glow[0], s = add(`<div class="club"><i style="background:linear-gradient(${top},${foot});box-shadow:inset 0 5px 0 ${rim},0 14px 0 ${edge},0 40px 46px rgba(6,0,34,.5)"></i><img src="${crestFile(id)}" alt=""><b class="lit" data-text="${t.name}">${t.name}</b></div>`, clubs);
  s.style.left = `${116 + (i % 4) * 432}px`; s.style.top = `${114 + (i >> 2) * 452}px`; return s;
});

// The ways to play: two pages of the game beside the name of each.
const ways = ground("modes");
const modes = plan.modes.map((m, i) => ({ ...m, i, boxes: m.pages.map((name, n) => ({ name, n, box: add(`<div class="phone is-page${n ? " is-second" : ""}"><img alt=""></div>`, ways) })), say: words(m, ways) }));

// The end: the name comes together as it does when the game opens.
const end = ground("end", `<div class="menu">${NAME}</div><div class="play lit" data-text="Play Free">Play Free<img src="${BALL_FILE}" alt=""></div>`);
const name = end.querySelector(".wordmark"), play = end.querySelector(".play");

/** A name in the game's own lettering, and under it a line about it. */
function words({ big, small }, to = root) { return add(`<div class="say"><b class="lit" data-text="${big}"><em>${big}</em></b><p>${small}</p></div>`, to); }
const says = plan.words.map((w) => ({ ...w, el: words(w) }));
const by = add(`<div class="by"><img src="/docs/brand/atoshi-logo.svg" alt=""><div><b>ATOSHI</b><span>Presents</span></div></div>`);
const dark = root.insertBefore(el(`<div class="full" style="background:radial-gradient(90% 90% at 50% 50%, #1a0a45, #07021a)"></div>`), says[0].el);
const flash = add(`<div class="full" style="background:#fff"></div>`);
const wipe = add(`<div class="wipe"><div></div><img src="${SHOOT_FILE}" alt=""></div>`);

// ---- one picture -------------------------------------------------------------------------------------------------------------------------
/** A name: it lands from close by, light runs over it, and it leaves the way it leans. `u` counts the pictures since it came, `v` those until it goes. */
function tell(s, u, v) {
  const on = u >= 0 && v > 0; s.hidden = !on; if (!on) return;
  const [bs, p] = [s.querySelectorAll("b"), s.querySelector("p")], go = into(1 - v / 5, 2), gone = -760 * go;
  bs.forEach((b, i) => {
    const t = u - 2 * i, z = mix(1.75, 1, over(t / 7, 1.2)), run = clamp((t - 7) / 13);
    b.style.transform = `translateX(${gone + 0.16 * u}px) skewX(-10deg) scale(${z})`; b.style.opacity = clamp(t / 2.5) * (1 - go); b.style.filter = go > 0 ? blurred(150 * go) : "none";
    b.querySelector("em").style.backgroundImage = `linear-gradient(100deg, rgba(255,255,255,0) ${run * 150 - 40}%, #fff ${run * 150 - 24}%, rgba(255,255,255,0) ${run * 150 - 8}%), linear-gradient(to bottom, #fff3a6 10%, var(--gold) 26%, var(--gold-2) 48%, #ff5a3c 66%, var(--pink) 90%)`;
  });
  const t = u - 5, x = mix(-240, 0, over(t / 7, 1.1)); p.style.transform = `translateX(${x + gone * 1.2 + 0.26 * u}px)`; p.style.opacity = clamp(t / 3) * (1 - go); p.style.filter = go > 0 ? blurred(150 * go) : t < 4 ? blurred(60 - 14 * t) : "none";
}

/** Whether a clip is on, and how many pictures it has been. */
const clips = plan.clips.map((c, i) => ({ ...c, first: Math.round(F(c.at)), last: i + 1 < plan.clips.length ? Math.round(F(plan.clips[i + 1].at)) : END, falls: c.lands.map((b) => Math.round(F(b))) }));
const COUNT = Object.fromEntries((given.get("counts") ?? "").split(",").map((p) => p.split(":")).map(([n, c]) => [n, Number(c)]));
const falls = clips.flatMap((c) => c.falls);
const problems = [];
for (const c of clips) if (c.take) {
  c.of = (k) => { const p = c.hit[0] + (k - F(c.hit[1])), [a, b, f] = c.quick ?? [1e9, 1e9, 1], run = (b - a) / f; return Math.round(p <= a ? p : p < a + run ? a + (p - a) * f : b + (p - a - run)); }; const a = c.of(c.first), b = c.of(c.last - 1), n = COUNT[c.take] ?? 0;
  if (a < -1 || b > n) problems.push(`${c.take}: wants ${a} to ${b} of ${n}`);
}

let burst = null; const born = new Map();
/** The page's own animations of the name, moved on by hand: each counts from the picture it was first seen in. */
function onward(k) { for (const a of name.getAnimations({ subtree: true })) { if (!born.has(a)) { a.pause(); born.set(a, k); } a.currentTime = ((k - born.get(a)) * 1000) / FPS; } }

async function draw(k) {
  const c = clips.find((x) => k >= x.first && k < x.last) ?? clips.at(-1), u = k - c.first;
  // The blow of a landing: the picture jumps, shakes and lights up.
  let zoom = c.scene || c.first === 0 ? 1 : 1 + 0.055 * (1 - out(u / 8)), x = 0, y = 0, light = 0;
  for (const f of falls) { const d = k - f; if (d < 0 || d > 16) continue; const e = Math.exp(-d / 4.4); zoom += 0.04 * e; x += 9 * Math.sin(d * 2.3 + 1) * e; y += 12 * Math.cos(d * 2.0) * e; light += (c.scene ? 0.2 : 0.34) * Math.exp(-d / 1.5); }
  main.hidden = !!c.scene; for (const [id, s] of Object.entries(scenes)) s.hidden = id !== c.scene;
  if (c.take) { const n = COUNT[c.take], p = await picture(`${film}/${c.take}/${four(clamp(c.of(k), 0, n - 1))}.jpg`), w = W * zoom, h = H * zoom; pen.drawImage(p, (W - w) / 2 + x, (H - h) / 2 + y, w, h); }
  let told = 0;
  for (const s of says) { const a = k - F(s.from), b = F(s.till) - k; tell(s.el, a, b); if (a >= 0 && b > 0) told = Math.max(told, Math.min(clamp(a / 5), clamp(b / 5))); }
  shade.hidden = !!c.scene; shade.style.opacity = 0.25 + 0.75 * told;
  // It begins in the dark, and the hall lights up while the card is still there.
  dark.style.opacity = 1 - 0.42 * out(k / 14) - 0.58 * into((k - F(1.7)) / F(1.8), 1.4); dark.hidden = k > F(3.8);
  // Over a take it is the camera that is dazzled: what is dark stays dark.
  const veil = c.scene ? light : light * 0.22; flash.style.opacity = clamp(veil); flash.hidden = veil < 0.01; main.style.filter = light > 0.01 && c.take ? `brightness(${1 + 1.7 * light}) saturate(${1 + 0.4 * light})` : "none";

  // Who shows it.
  const p1 = k - F(0.45), p2 = F(3.35) - k; by.hidden = p1 < 0 || p2 <= 0;
  if (!by.hidden) { const a = out(p1 / 12), g = into(1 - p2 / 8, 2); by.style.opacity = clamp(p1 / 8) * (1 - g); by.style.transform = `translate(-50%, -50%) scale(${mix(1.16, 1, a) + 0.0006 * p1 + 0.5 * g})`; }

  if (c.scene === "phones") await showPhones(k, u, c); if (c.scene === "teams") showTeams(k, u, c); if (c.scene === "modes") await showModes(k, u, c); if (c.scene === "end") await showEnd(k, u, c);
  if (c.scene) for (const [i, b] of [...scenes[c.scene].querySelectorAll(".beam")].entries()) b.style.transform = `translateX(${(i < 3 ? 1 : -1) * (mix(-420, 0, out((u - 1.5 * (i < 3 ? i : 5 - i)) / 16)) + 0.12 * u)}px) skewX(-10deg)`;

  // The wipe of the game itself, over the cut to another place.
  let near = null; for (const q of clips) if (q.wipe && Math.abs(k - q.first) <= 9) near = k - q.first;
  wipe.hidden = near === null;
  if (near !== null) {
    const t = near / 9, way = Math.sign(t) * Math.abs(t) ** 1.35, [band, ball] = wipe.children;
    band.style.transform = `translate3d(${way * 100}%, 0, 0)`; band.style.filter = blurred(260 * Math.abs(t) ** 0.35);
    ball.style.transform = `translateX(${way * 1500}px) rotate(${near * 26}deg) scale(1.9)`; ball.style.filter = blurred(170 * Math.abs(t) ** 0.35);
  }
}

async function showPhones(k, u, c) {
  await Promise.all(phones.map(async (p, i) => {
    const n = clamp(Math.round(p.hit[0] + k - F(p.hit[1])), 0, 269), pic = await picture(`${phone}/${p.folder}/${four(n)}.jpg`); p.pen.imageSmoothingQuality = "high"; p.pen.drawImage(pic, 0, 0, 824, 1784);
    const t = u - 3 - 4 * i, up = mix(1180, 0, over(t / 17, 0.8)), d = k - Math.round(F(p.hit[1])), kick = d >= 0 && d < 30 ? Math.exp(-d / 7) : 0, lead = d >= -12 && d < 26 ? Math.min(clamp((d + 12) / 8), clamp((26 - d) / 10)) : 0;
    p.box.style.left = `${[652, 1060, 1468][i]}px`; p.box.style.top = "80px"; p.box.style.zIndex = lead > 0.3 ? 3 : 2 - Math.abs(p.side);
    p.box.style.transform = `perspective(2600px) translate3d(${-p.side * 8}px, ${up + [26, -8, 26][i] - 0.12 * u - 10 * kick}px, ${mix(-90, 130, lead)}px) rotateY(${mix(-p.side * 19, 0, lead * 0.75) + 0.02 * (u - 70)}deg) rotateZ(${p.side * 1.6 * (1 - lead)}deg) scale(${1 + 0.05 * kick})`;
  }));
  tell(thumbs, u - F(0.5), c.last - k);
}

function showTeams(k, u, c) {
  slabs.forEach((s, i) => { const t = u - (i * BEAT) / 2, a = over(t / 7, 1.9); s.hidden = t < 0; s.style.transform = `scale(${Math.max(0.01, mix(0.25, 1, a))}) translateY(${mix(130, 0, out(t / 7))}px)`; const crest = s.querySelector("img"); crest.style.transform = `translateY(${-16 * Math.exp(-Math.max(0, t - 5) / 5) * Math.sin(Math.max(0, t - 5) * 0.7)}px) scale(${1 + 0.16 * Math.exp(-Math.max(0, t) / 6)})`; });
  clubs.style.transform = `scale(${1.05 - 0.05 * out(u / (c.last - c.first), 1.4)})`;
}

async function showModes(k, u, c) {
  const each = F(2);
  for (const m of modes) {
    const t = u - m.i * each + (m.i === 0 ? 3 : 0), v = m.i === modes.length - 1 ? 999 : each - (u - m.i * each); const on = t >= -1 && v > -7; m.say.hidden = !on;
    for (const { name, n, box } of m.boxes) {
      box.hidden = !on; if (!on) continue; const img = box.querySelector("img"); if (!img.src) img.src = `${page}/${name}.png`; await img.decode();
      const come = out((t - 2 * n) / 9, 3), go = into((7 - v + n) / 9, 2), x = mix(1300, 0, come) - 1900 * go, speed = t < 11 ? (2600 / 9) * (1 - clamp((t - 2 * n) / 9)) : 420 * go;
      box.style.transform = `perspective(2600px) translate3d(${x}px, ${(n ? 0.4 : -0.5) * t}px, 0) rotateY(${n ? -24 + 6 * come : 8 - 16 * (1 - come)}deg) rotateZ(${n ? 2.4 : -2}deg)`; box.style.filter = blurred(speed * 0.6);
    }
    if (on) tell(m.say, t - 2, v + 1);
  }
}

async function showEnd(k, u, c) {
  const from = F(plan.burst.from), whole = F(plan.burst.whole), t = ((k - from) / (whole - from)) * WHOLE, late = k - whole;
  const time = t <= WHOLE ? Math.max(0, t) : WHOLE + late / FPS;
  if (!burst && t < WHOLE) { burst = await NameBurst.ready(name, () => false); if (!burst) throw new Error("the name does not come together here"); }
  if (burst) { burst.time = time; if (time < WHOLE + 0.3) burst.draw(); else { burst.end(); burst = null; } }
  // The ball falls so that it lands a moment after the letters are whole.
  if (time >= TOPPED) name.classList.add("is-topped"); if (time >= WHOLE) { name.classList.add("is-whole"); name.classList.remove("is-apart"); }
  onward(k);
  const pu = k - F(plan.play), a = over(pu / 8, 1.7); play.hidden = pu < 0; play.style.transform = `scale(${Math.max(0.01, mix(0.3, 1, a) + 0.018 * Math.max(0, Math.sin(((k - F(82)) / BEAT) * Math.PI * 2)) * (k > F(82) ? 1 : 0))})`; play.querySelector("img").style.transform = `translateX(${mix(420, 0, out(pu / 16))}px) rotate(${mix(400, 0, out(pu / 16))}deg)`;
}

window.film = { end: END, draw, clips: clips.map(({ first, last, take, scene, falls }) => ({ first, last, what: take ?? scene, falls })), problems, seconds: END / FPS };
await document.fonts.load("900 100px 'Big Shoulders'"); await document.fonts.load("600 40px 'Barlow Condensed'"); await document.fonts.ready; await Promise.all([...document.images].filter((i) => i.src).map((i) => i.decode().catch(() => {})));
window.ready = true;
