// What this build is told from outside, when it is built.
interface ImportMetaEnv {
  /**
   * Where the match servers are: ws:// or wss:// addresses with commas between them, in the order
   * they are to fill (src/net/halls.ts). The first is hall 0, and each server is told its own number
   * (server/main.ts). A server that can be reached in several ways has them all, with a space between:
   * whichever lets a phone through is taken (src/net/knock.ts). Or "auto" for port 8787 on the machine
   * the page came from, which is how it is tested at home. Unset, the game offers no online play.
   */
  readonly VITE_MATCH_SERVER?: string;
  /**
   * Where the season's server is, that checks matches and keeps the tables: http:// or https:// addresses with a space
   * between them, one for each way in (src/net/post.ts), or "auto" for the one behind the match server at home. Unset, a
   * season counts on the phone only and no page speaks of tables.
   */
  readonly VITE_SEASON_SERVER?: string;
  /**
   * "test" gives ATOS and force for playing, to a test balance on the phone (src/platform/account.ts), and
   * "hidden" takes every word of them off the season's pages. Anything else, and the amounts of the approved
   * plan are shown as planned, with "Nothing is paid yet" beside them.
   */
  readonly VITE_REWARDS?: string;
}
