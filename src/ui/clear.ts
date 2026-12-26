// What a page leaves of the picture. The director (render/director.ts) puts what there is to see there.

/** As shares of the picture's width and height, from its top left corner. */
export interface Clear {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** As a rule this much of the height counts as clear. */
const LEAST = 0.18;
/** A strip beside a page takes somebody standing if it is this wide, as a share of the picture's height. */
const STANDING = 0.35;

/**
 * `head` is how far down whatever hangs from the top reaches, and `page` where the panel begins, or
 * null when there is none, all in pixels. The strip above the panel is what is clear, or the one
 * beside it on a wide screen, whichever is the bigger. A page that is `between` two people has them
 * beside it wherever there is room for that. However tall the page, `least` of the height counts as clear.
 */
export function clearOf(wide: number, tall: number, head: number, page: { left: number; top: number } | null, out: Clear, between = false, least = LEAST): void {
  out.left = 0;
  out.top = 0;
  out.right = 1;
  out.bottom = 1;
  if (wide <= 0 || tall <= 0) return;
  out.top = head / tall;
  if (!page) return;
  if (page.left * tall > wide * Math.max(0, page.top - head) || (between && page.left > STANDING * tall)) {
    out.top = 0;
    out.right = page.left / wide;
    return;
  }
  out.bottom = page.top / tall;
  if (out.bottom - out.top >= least) return;
  out.bottom = Math.max(least, out.bottom);
  out.top = Math.max(0, out.bottom - least);
}
