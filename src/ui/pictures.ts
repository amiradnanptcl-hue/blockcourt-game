// Pictures a page needs before it can begin.

/** Resolves when this picture is here, or is known not to be coming. Not decode(): a page nobody is looking at would wait for that for ever. */
export const here = (img: HTMLImageElement): Promise<void> | undefined =>
  img.complete ? undefined : new Promise((done) => ["load", "error"].forEach((type) => img.addEventListener(type, () => done(), { once: true })));

const brought = new Map<string, HTMLImageElement>();

/** Asks for a picture that a page will want later on, once, and after whatever else is on its way. */
export function bring(file: string): HTMLImageElement {
  let img = brought.get(file);
  if (!img) {
    img = new Image();
    img.fetchPriority = "low";
    img.src = file;
    brought.set(file, img);
  }
  return img;
}
