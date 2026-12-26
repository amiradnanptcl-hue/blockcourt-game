// Entry point. The match, the shooting drill and the proof of the athletes are separate
// downloads, so a player who opens one never pays for the others.
const params = new URLSearchParams(window.location.search);
/** That download did not come, or cannot run. What happens then is in index.html, which is here whatever else is not. */
const lost = (err: unknown): void => {
  console.error(err);
  window.dispatchEvent(new Event("blockcourt:lost"));
};
if (params.get("proof") === "1") import("./proof/proof").catch(lost);
// The picture booth for the home screen's cards. For making the game, and in no build of it.
else if (import.meta.env.DEV && params.get("proof") === "cards") void import("./proof/cards");
// The same for the balls that stars open.
else if (import.meta.env.DEV && params.get("proof") === "balls") void import("./proof/balls");
// And for the looks of a season.
else if (import.meta.env.DEV && params.get("proof") === "season") void import("./proof/season");
// And for the first scene of the guide to it.
else if (import.meta.env.DEV && params.get("proof") === "story") void import("./proof/story");
// The loading screen, kept on the page to be looked at.
else if (import.meta.env.DEV && params.get("proof") === "loading") {
  const splash = document.getElementById("splash");
  splash?.style.setProperty("--full", params.get("full") ?? "0.6");
  if (params.has("ready")) splash?.classList.add("is-ready");
}
else if (params.get("drill") === "1") import("./game").catch(lost);
else import("./match").catch(lost);
