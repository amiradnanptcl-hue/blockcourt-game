// Takes pictures of the game's own pages, three times as fine as a phone counts, for the front page on GitHub.
//   node tools/page/screens.mjs <folder for the pictures> [<page> …]
// The game's local server has to be running (npm run dev), and for the pages about other people the match server too (npm run server).
// Everything in them is an example: a season under way, a cup half played, and tables with made-up names, all kept only in the window that
// takes the picture.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { openWindow } from "../ad/window.mjs";

const { env } = process, [folder, ...asked] = process.argv.slice(2), PORT = env.PORT ?? 5173, SCALE = Number(env.SCALE ?? 3), to = resolve(folder);
mkdirSync(to, { recursive: true });

/** What somebody has who has been playing for some weeks. */
const LIVED_IN = `
  const DAY = 86400000, day = Math.floor(Date.now() / DAY), keep = (k, v) => localStorage.setItem('blockcourt.' + k, typeof v === 'string' ? v : JSON.stringify(v));
  const { NO_CUPS, started, took, writeCups } = await import('/src/cup/cupStore.ts'), { goalsOf } = await import('/src/season/today.ts'), { weekOf } = await import('/src/sim/season/calendar.ts').catch(() => import('/src/season/calendar.ts'));
  keep('been', '1'); keep('guide', '1'); keep('lessons', ''); keep('team', 'dragons'); keep('rival', 'riptide'); keep('level', 'five-medium');
  keep('progress', { played: 46, climbs: { 'five-easy': { up: 5, lost: 0 }, 'five-medium': { up: 3, lost: 0 } }, stars: 62 }); keep('seen', '62'); keep('ball', 'lava');
  let cups = { ...NO_CUPS, won: [['dragons', 'cobras'], [], []] }; cups = started(cups, 1, 'dragons', 21); for (const score of [[17, 12], [14, 15], [19, 11]]) cups = took(cups, score); keep('cups', writeCups(cups));
  const goals = goalsOf(day).map((g, i) => (i < 2 ? g.need : 0));
  keep('season', { day, points: 1180, goals, days: 29, best: [22, 20, 20, 18, 16, 14, 12], division: 2, cup: [[17, 12], [21, 15], null], cups: 2, past: [], moved: null, week: weekOf(day) });
  keep('seasonSeen', String(day)); keep('looks', '');`;

/** The Gold Cup with everything won but its final, for whoever wants to see the end of one. */
const FINAL = `{ const { NO_CUPS, started, took, writeCups } = await import('/src/cup/cupStore.ts'); let cups = { ...NO_CUPS, won: [['dragons', 'cobras'], ['dragons'], []] }; cups = started(cups, 2, 'dragons', 33);
  for (const score of [[15, 12], [18, 11], [13, 10], [16, 14]]) cups = took(cups, score); localStorage.setItem('blockcourt.cups', writeCups(cups)); }`;
/** Eight matches played: the ninth opens a move. */
const EIGHT = `localStorage.setItem('blockcourt.progress', JSON.stringify({ played: 8, climbs: { 'five-easy': { up: 4, lost: 0 } }, stars: 19 })); localStorage.setItem('blockcourt.seen', '19'); localStorage.setItem('blockcourt.level', 'five-easy');`;

/** Answers in place of the season's server: tables with people who do not exist. */
const TABLES = `{ const names = ['Swift Otter 27', 'Golden Heron 8', 'Quiet Tiger 51', 'Lucky Falcon 3', 'Brave Panda 64', 'Rapid Fox 19', 'Calm Whale 72', 'Clever Lynx 40', 'Bold Raven 11', 'Merry Gecko 95'];
  const lines = (top, step, mine) => names.map((_, k) => ({ place: k + 1, name: k + 1 === mine ? 'Bright Comet 23' : names[(k * 7 + top) % 10], points: top - k * step - (k % 3), me: k + 1 === mine }));
  const table = (top, step, mine) => ({ world: lines(top, step, 0), home: lines(top - 9, step, mine) }), at = (place, of, points) => ({ place, of, points, next: points + 4 }), both = (p) => ({ world: at(41, 3580, p), home: at(4, 212, p) });
  const said = { t: 'ok', name: 'Bright Comet 23', country: 'PH', standing: { week: both(206), season: both(1180), cup: both(33) }, tickets: [], lists: { week: table(243, 9, 4), season: table(1420, 58, 4), cup: table(51, 4, 4) } };
  const real = window.fetch; window.fetch = async (what, ...more) => (/\\/season$/.test(String(what?.url ?? what)) ? new Response(JSON.stringify(said)) : real(what, ...more)); }`;

const tap = (q) => `{ const el = document.querySelector(${JSON.stringify(q)}); if (!el) throw new Error('nothing at ' + ${JSON.stringify(q)}); el.click(); }`, rest = (ms) => `await new Promise((r) => setTimeout(r, ${ms}));`;
/** Goes to the last seconds of a match that is won, and plays it out. */
const WON = `blockcourtAdvance(330, 1000 / 60); const { bothPlayed, handBack, jump, wonBy } = await import('/tools/page/play.js'), over = wonBy(5); bothPlayed(); jump(over.seed, over.tick - 200, 200); while (blockcourt.tick < over.tick - 8) blockcourtAdvance(1, 1000 / 60); handBack(); while (blockcourt.phase !== 4) blockcourtAdvance(1, 1000 / 60); blockcourtAdvance(-1);
  for (let i = 0; i < 90 && document.querySelector('.results')?.closest('[hidden]') !== null; i++) { ${rest(200)} document.querySelector('[data-id=skip]')?.click(); }`;
/** By name: the court behind it, how to get there from the home screen, and how long to wait until everything has landed. */
const PAGES = {
  home: { court: "beach", go: "", wait: 3600 },
  homeArena: { court: "arena", go: "", wait: 3600 },
  homeStreet: { court: "street", go: "", wait: 3600 },
  teams: { court: "arena", go: tap("[data-id=play]"), wait: 1500 },
  ball: { court: "beach", go: tap("[data-id=ball]"), wait: 1500 },
  season: { court: "arena", go: tap("[data-id=season]") + rest(900) + tap("[data-tab=today]"), wait: 1500 },
  league: { court: "arena", go: tap("[data-id=season]") + rest(900) + tap("[data-tab=league]"), wait: 1500 },
  track: { court: "beach", go: tap("[data-id=season]") + rest(900) + tap("[data-tab=track]"), wait: 1500 },
  rewards: { court: "arena", go: tap("[data-id=season]") + rest(900) + tap("[data-tab=rewards]"), wait: 1500 },
  week: { court: "arena", go: tap("[data-id=season]") + rest(900) + tap("[data-id=week]"), wait: 1500 },
  leaders: { court: "arena", go: tap("[data-id=season]") + rest(900) + tap("[data-id=ranks]"), wait: 2200 },
  cup: { court: "arena", go: tap("[data-id=cup]"), wait: 1800 },
  tables: { court: "arena", go: tap("[data-id=cup]") + rest(900) + tap(".cup:not([hidden]) [data-tab=tables]"), wait: 1500 },
  how: { court: "beach", go: tap("[data-id=season]") + rest(1600) + tap(".season:not([hidden]) [data-id=how]"), wait: 5200 },
  online: { court: "beach", go: tap("[data-id=online]"), wait: 3500, guests: 2 },
  results: { court: "arena", first: FINAL, go: tap("[data-id=cup]") + rest(1400) + tap(".cup:not([hidden]) [data-id=go]") + rest(700) + WON, wait: 4800 },
  crown: { court: "arena", after: "results", go: `document.querySelector('.results [data-id=again]').click();`, wait: 3600 },
  news: { court: "street", first: EIGHT, go: tap("[data-id=play]") + rest(1200) + tap(".teams [data-id=go]") + rest(300) + WON, wait: 5200 },
  demo: { court: "street", go: tap("[data-id=tour]") + `for (let i = 0; i < 120 && !/Your Turn/.test(document.body.innerText); i++) ${rest(200)}`, wait: 1900 },
};
const said = async (name, page) => { const { data } = await page.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(to, `${name}.png`), Buffer.from(data, "base64")); console.log(name, await page.run("return [...document.querySelectorAll('button,[data-tab]')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 4 && r.height > 4 && !b.closest('[hidden]'); }).map((b) => (b.dataset.id ?? b.dataset.tab ?? '-') + ':' + b.innerText.replace(/\\s+/g, ' ').slice(0, 22)).join(' | ')")); };
const page = await openWindow({ width: 390, height: 844, scale: SCALE, before: [TABLES] });
try {
  const open = async (court) => { await page.open(`http://localhost:${PORT}/?debug=1&seed=5&court=${court}&size=5&new=${Date.now()}`); await new Promise((r) => setTimeout(r, 500)); await page.wait("!document.querySelector('#splash') && window.blockcourtAdvance", "the game did not open"); await page.run("document.querySelector('.debug').style.display = 'none'; await document.fonts.ready;"); };
  await open("arena"); await page.run(LIVED_IN);
  for (const name of asked.length > 0 ? asked : Object.keys(PAGES)) { const p = PAGES[name]; if (p.first) { await open(p.court); await page.run(p.first); } if (!p.after) await open(p.court);
    // Somebody else has to be in the lobby to be seen there.
    const guests = []; for (let i = 0; i < (p.guests ?? 0); i++) { const g = await openWindow({ width: 390, height: 844, before: [`localStorage.setItem('blockcourt.been', '1'); localStorage.setItem('blockcourt.team', '${["ninjas", "flamingos"][i]}');`] }); guests.push(g); await g.open(`http://localhost:${PORT}/?debug=1&court=beach&size=5`); await g.wait("!document.querySelector('#splash') && window.blockcourtAdvance", "a guest did not get in"); await g.run(tap("[data-id=online]")); }
    await page.run(`blockcourtView.setPixelRatio(${SCALE}); blockcourtView.setPixelRatio = () => {}; ${p.after ? "" : rest(500)} ${p.go} ${rest(p.wait)}`); await said(name, page); for (const g of guests) await g.close(); }
} catch (e) { console.log("failed:", e.message.slice(0, 900)); process.exitCode = 1; } finally { await page.close(); }
