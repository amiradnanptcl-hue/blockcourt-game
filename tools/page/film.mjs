// Films wide shots of real matches for the front page on GitHub, in a browser window nobody sees.
//   node tools/page/film.mjs <folder for the pictures> <shot> [<shot> …]
// The game's local server has to be running (npm run dev; PORT if it is not 5173). The camera is the advert's (tools/ad/cine.js), the
// shots are in shots.js. QUICK=1 films every third picture, small, to see whether a camera is right. SIZE=1920x1080 how big.
// COURT=arena|beach|street the place, CLUBS=dragons,riptide the teams, LEVEL how well the computer plays (0, 1 or 2).
import { openDesk, openWindow } from "../ad/window.mjs";

const { env } = process, [folder, ...names] = process.argv.slice(2);
const [W, H] = (env.SIZE ?? (env.QUICK ? "960x540" : "1920x1080")).split("x").map(Number), [own, other] = (env.CLUBS ?? "dragons,riptide").split(",");
const kept = { "blockcourt.team": own, "blockcourt.rival": other, "blockcourt.been": "1", "blockcourt.guide": "1" };
const desk = await openDesk(folder), page = await openWindow({ before: Object.entries(kept).map(([k, v]) => `try { localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)}); } catch {}`) });
try {
  await page.open(`http://localhost:${env.PORT ?? 5173}/?debug=1&seed=5&court=${env.COURT ?? "arena"}&size=5`);
  await page.wait("!document.querySelector('#splash') && window.blockcourtAdvance", "the game did not open");
  console.log(await page.run(`document.querySelector('.debug').style.display = 'none'; const rest = (ms) => new Promise((r) => setTimeout(r, ms));
    document.querySelectorAll('[data-id=levels] button')[${Number(env.LEVEL ?? 2)}]?.click(); document.querySelector('[data-id=play]').click(); await rest(250); document.querySelector('.teams [data-id=go]')?.click(); blockcourtAdvance(330, 1000 / 60);
    window.play = await import('/tools/page/play.js'); play.bothPlayed();
    const { cine } = await import('/tools/ad/cine.js'); window.me = await cine(${W}, ${H}); me.port = ${desk.port}; me.every = ${env.QUICK ? 3 : 1}; me.clean(); window.shots = (await import('/tools/page/shots.js')).shots; return 'ready on ' + blockcourtView.gpu;`));
  for (const entry of names) {
    const [name, given = ""] = entry.split(":"), began = Date.now(), had = desk.kept;
    const said = await page.run(`window.wanted = [${given}]; if (!shots['${name}']) throw new Error('no shot called ${name}'); return await shots['${name}'](me);`);
    console.log(`${said ?? name} | ${desk.kept - had} pictures in ${((Date.now() - began) / 1000).toFixed(1)} s`);
  }
} catch (e) { console.log("failed:", e.message.slice(0, 900)); process.exitCode = 1; } finally { desk.close(); await page.close(); }
