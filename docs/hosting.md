# Running BlockCourt Yourself

The game is a folder of files that any web host can hand out. Playing against the computer needs nothing else. Playing online and the Leaderboard need a server, and there are three ways to have one.

## At Home

`npm run home` builds the game and serves it with both servers from this computer, for the phones in the same Wi-Fi. It prints the address to open. `npm run dev` and `npm run server` in two terminals do the same for working on it.

## On a Machine of Your Own

`npm run server:build` writes `dist-server/`. `node dist-server/main.js` runs it, with Node 22.12 or later and nothing else, and holds the match server and the season's server in one. The season's tables are only in its memory there and begin anew when it is started again: to keep them, take Cloudflare. It is told about its surroundings in the environment:

| | |
| --- | --- |
| `PORT` | Where it listens. 8787 if nothing is said |
| `ALLOWED_ORIGINS` | The web addresses that your game is served from, with commas between them. Without it any page may connect |
| `ADDRESS_HEADER` | The header in which whatever stands in front of the server says where a phone is. Without it there is no limit to what one network may take up |
| `MOST_PHONES`, `MOST_MATCHES` | How many it takes at once |
| `HALLS`, `HALL` | How many servers to run side by side on this machine, on the ports from `PORT` on, and the number of the first |
| `COUNTRY` | Two letters for the country that everybody counts as, because here nobody says where a phone is |

`node tools/load.mjs 100 400 1000` says how many matches a machine carries. It only ever tries the machine it runs on.

## On Cloudflare

`server/cloud` has both servers as Workers with Durable Objects. They fit on the free plan for as long as not too many people play.

1. In `server/cloud/wrangler.jsonc` and `season.jsonc`, set `ORIGINS` to the address of your game and `REGION` to where your players are. If you have more than one account there, name the right one as `account_id` in both.
2. `npm run cloud:setup` fetches Cloudflare's own tool, and `npm run cloud:login` opens their page in your browser. It keeps the login outside of this folder.
3. `npm run cloud` and `npm run season` try the two on this computer, in Cloudflare's own runtime.
4. `npm run season:deploy`, then `npm run cloud:deploy`.
5. `npm run cloud:check -- <your match server> <your game's address>` plays against the server where it really runs.

`npm run cloud:logs` and `npm run season:logs` show faults as they come.

## The Game Itself

1. In `.env.production`, set the addresses of your two servers, or leave nothing after the `=` for a game without them. `VITE_REWARDS="hidden"` takes the Atoshi app's rewards off the season's pages.
2. In `index.html`, set the addresses that a shared link shows.
3. `npm run build`, and put `dist/` on your host. `vercel.json` has the short addresses and the headers that we use. On another host, set the same ones there.

`test/net/address.test.ts`, `test/policy.test.ts` and `test/share.test.ts` hold all these places together. They know our addresses, so tell them yours.

When all three have changed, they go up in this order: the season's server, the match server while nobody is playing, the game. A phone that has an older page open is told to load it anew. One that has the newer page before the servers know it would be turned away.

## Three Things to Mind

- **Our servers let in our own page only.** A copy that still has our addresses plays against the computer, and only knocks for nothing.
- **A copy on the internet needs a name and art of its own:** [`LICENSE-ART.md`](../LICENSE-ART.md).
- **Whoever plays a changed version has a right to its code.** That is what the [AGPL](../LICENSE) asks for: show them where to find it.
