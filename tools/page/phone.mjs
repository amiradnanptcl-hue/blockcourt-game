// Films real matches as a phone held upright shows them, buttons and all, for the front page on GitHub.
//   node tools/page/phone.mjs <folder for the pictures> <take> [<take> …]
// The game's local server has to be running (npm run dev; PORT if it is not 5173). The computer plays both sides, and thumbs.js moves the
// stick and the button with the player. QUICK=1 keeps every tenth picture, small. FPS=60 for twice as many pictures.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { openWindow } from "../ad/window.mjs";

/** The place, the two teams, the match and the step it is about, how many steps before it the film starts, and how many seconds it runs. */
const TAKES = {
  arena: { court: "arena", clubs: ["dragons", "riptide"], seed: 5, tick: 11685, lead: 400, long: 9 },
  street: { court: "street", clubs: ["ninjas", "voltage"], seed: 57, tick: 17788, lead: 620, long: 9 },
  beach: { court: "beach", clubs: ["flamingos", "frost"], seed: 151, tick: 21287, lead: 560, long: 9 },
};
const { env } = process, [folder, ...names] = process.argv.slice(2), FPS = Number(env.FPS ?? 30), quick = !!env.QUICK, each = quick ? 10 : 1;
for (const name of names) {
  const t = TAKES[name], to = join(resolve(folder), name); mkdirSync(to, { recursive: true });
  const kept = { "blockcourt.team": t.clubs[0], "blockcourt.rival": t.clubs[1], "blockcourt.been": "1", "blockcourt.guide": "1" };
  const page = await openWindow({ width: 390, height: 844, scale: quick ? 1 : 2, before: Object.entries(kept).map(([k, v]) => `try { localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)}); } catch {}`) });
  const n = Math.round(t.long * FPS), at = t.tick - t.lead;
  /** Opens the game, starts a match that the computer plays for both, and puts it at the step the film starts with. */
  const set = async () => {
    await page.open(`http://localhost:${env.PORT ?? 5173}/?debug=1&seed=5&court=${t.court}&size=5&take=${Date.now()}`); await new Promise((r) => setTimeout(r, 400));
    await page.wait("!document.querySelector('#splash') && window.blockcourtAdvance", "the game did not open");
    await page.run(`document.querySelector('.debug').style.display = 'none'; const rest = (ms) => new Promise((r) => setTimeout(r, ms)); await document.fonts.ready;
      document.querySelectorAll('[data-id=levels] button')[2]?.click(); document.querySelector('[data-id=play]').click(); await rest(250); document.querySelector('.teams [data-id=go]')?.click(); blockcourtAdvance(330, 1000 / 60);
      const { bothPlayed, jump } = await import('/tools/page/play.js'); bothPlayed();
      jump(${t.seed}, ${at}, 260); while (blockcourt.tick < ${at}) blockcourtAdvance(1, 1000 / 120);`);
  };
  try {
    await set(); const plan = await page.run(`const { rehearse } = await import('/tools/page/thumbs.js'); return rehearse(${n}, () => blockcourtAdvance(${60 / FPS}, 1000 / 60));`);
    await set(); await page.run(`const { thumbs } = await import('/tools/page/thumbs.js'), v = blockcourtView, plan = ${JSON.stringify(plan)}; v.setPixelRatio(${quick ? 1 : 2}); v.setPixelRatio = () => {};
      // Whatever moves on the page moves on by exactly one picture at a time.
      const onward = (ms) => { for (const a of document.getAnimations()) { if (a.at === undefined) { a.at = Number(a.currentTime ?? 0); a.pause(); } a.at += ms; const end = Number(a.effect?.getComputedTiming().endTime ?? Infinity); if (a.at >= end && end !== Infinity) a.finish(); else a.currentTime = a.at; } };
      for (const id of ['aimNote', 'hint']) document.querySelector('[data-id=' + id + ']').style.display = 'none'; const hands = thumbs(); let k = 0; window.next = async () => { hands(plan[k++]); blockcourtAdvance(${60 / FPS}, 1000 / 60); onward(${1000 / FPS}); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); };`);
    for (let i = 0; i < n; i++) {
      await page.run("await next();"); if (i % each) continue;
      const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 95 }); writeFileSync(join(to, `${String(i).padStart(4, "0")}.jpg`), Buffer.from(data, "base64"));
    }
    console.log(`${name}: ${plan.filter((r) => r.hold).length} pictures with the button down, ${plan.filter((r) => r.flick).length} of a flick, ${plan.filter((r) => r.pass).length} of a pass; done at step ${await page.run("return blockcourt.tick")}, ${await page.run("return blockcourt.score.join(':')")}`);
  } catch (e) { console.log("failed:", e.message.slice(0, 900)); process.exitCode = 1; } finally { await page.close(); }
}
