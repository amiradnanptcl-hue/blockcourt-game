// The loading screen. The ball and the bar it bounces on are in index.html, so they are on the screen
// before any of the game has downloaded. This fills the bar as the game comes in and then takes the
// screen away. On a slow connection it stays for as long as more is coming, up to a point. A download
// that has stopped is not waited for: the game goes on without whatever is missing. What is there still
// has to be got ready to be drawn, and the bar is full once that is done.
//
// Most browsers let nothing be heard before the first touch, and a game that opens in silence seems
// broken. So where that is so the bar turns into a button, and the touch that opens the game wakes its sound.

/** How long it waits while nothing more comes, and how long in all, in milliseconds. */
export const QUIET_MS = 9000;
export const MOST_MS = 45_000;
/** How long the bar stands full before the ball comes at the camera, how long until it covers the picture, and until it is past (index.html), in milliseconds. */
const FULL_MS = 250;
const COVER_MS = 290;
const FADE_MS = 500;
/** How full the bar starts: by the time any of this runs, the game's own code is here. And the most it shows before all of it is. */
const START = 0.2;
const NEARLY = 0.97;

export class Splash {
  private here = 0;
  private bytes = 0;
  /** All of it is here, or no more of it is coming. */
  private ending = false;
  /** And it has all been got ready. */
  private loaded = false;
  /** The game may be heard, or somebody has touched the page. */
  private free = false;
  private left = false;
  private covered = false;
  private waiting: (() => void)[] = [];
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private most: ReturnType<typeof setTimeout> | undefined;

  /**
   * `parts` is how many things are on their way, and `due` how many bytes of them are counted. `last` is what
   * is left to do once nothing more is coming.
   */
  constructor(
    private readonly el: HTMLElement | null,
    private readonly parts: number,
    private readonly due: number,
    private readonly last?: () => Promise<void>,
  ) {
    if (!el) this.cover();
    this.fill(START);
    this.wait(parts > 0 ? QUIET_MS : 0);
    this.most = setTimeout(() => this.finish(), MOST_MS);
  }

  /** The game can be heard, or whoever is there has touched the page: in, as soon as it is loaded. */
  enter(): void {
    this.free = true;
    if (this.loaded) this.leave();
  }

  /** Nothing more is waited for. */
  private finish(): void {
    if (this.ending || this.left) return;
    this.ending = true;
    clearTimeout(this.quiet);
    clearTimeout(this.most);
    const full = (): void => {
      this.fill(1);
      this.quiet = setTimeout(() => this.done(), FULL_MS);
    };
    if (this.last) this.last().then(full, full);
    else full();
  }

  /** There is nothing more to wait for but a touch, and only where that is needed. */
  private done(): void {
    if (this.left) return;
    this.loaded = true;
    if (this.free) this.leave();
    else this.el?.classList.add("is-ready");
  }

  /** So many bytes more have come. */
  more(bytes: number): void {
    if (this.ending || this.left) return;
    this.bytes += bytes;
    this.fill(Math.min(NEARLY, START + ((1 - START) * this.bytes) / this.due));
    this.wait(QUIET_MS);
  }

  /** One of the parts has come, or is known not to be coming. */
  arrived(): void {
    if (this.ending || this.left) return;
    this.here++;
    if (this.here < this.parts) this.wait(QUIET_MS);
    else this.finish();
  }

  /** Tells `act` of the moment the ball covers the picture, or at once if that has been. */
  whenCovered(act: () => void): void {
    if (this.covered) act();
    else this.waiting.push(act);
  }

  /** The ball has covered the picture: what is behind it is making its entrance, or has. */
  get past(): boolean {
    return this.covered;
  }

  private cover(): void {
    this.covered = true;
    for (const act of this.waiting.splice(0)) act();
  }

  leave(): void {
    if (this.left) return;
    this.left = true;
    clearTimeout(this.quiet);
    clearTimeout(this.most);
    const el = this.el;
    if (!el) return;
    el.classList.add("is-leaving");
    // The page behind makes its entrance as the ball goes by, not while it is still in the way.
    setTimeout(() => {
      this.cover();
      el.classList.add("is-past");
    }, COVER_MS);
    setTimeout(() => el.remove(), FADE_MS);
  }

  private wait(ms: number): void {
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => this.finish(), ms);
  }

  private fill(share: number): void {
    this.el?.style.setProperty("--full", String(share));
  }
}
