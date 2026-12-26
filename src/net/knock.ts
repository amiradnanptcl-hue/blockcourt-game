// Opens a line to a hall by whichever of its ways in lets this phone through. There is more than one because a network may
// cut off a way that is open everywhere else. On the usual port browsers hide the name of a server that Cloudflare runs
// behind one name for all of them, and some networks cut off every line that carries it. On another port they do not hide
// it, but a network at a school or an office may let nobody out by another port.

/** How long a way may say nothing before the next is tried beside it. One that is cut off is not waited for at all. */
const BESIDE_MS = 1000;
/** A page that was too busy to read what has come for it gets round to that in this time. Only then can it say that nothing has. */
export const READ_MS = 50;

/** Lets go of a line, open or not, without hearing from it again. */
export function shut(ws: WebSocket): void {
  ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
  try {
    ws.close();
  } catch {
    // Already closed.
  }
}

/**
 * Tries the ways in their order. `opened` is given the first line that opens and the way it goes by, and the others are let
 * go. `failed` is told when there is none left to hope for. Neither is called before this returns, and neither once what it
 * returns has been called: that gives up every line still being tried.
 */
export function knock(ways: readonly string[], opened: (ws: WebSocket, way: string) => void, failed: () => void): () => void {
  const trying = new Set<WebSocket>();
  let next = 0;
  let beside: ReturnType<typeof setTimeout> | undefined;

  const stop = (): void => {
    clearTimeout(beside);
    trying.forEach(shut);
    trying.clear();
  };

  const go = (): void => {
    clearTimeout(beside);
    const way = ways[next++];
    if (way === undefined) {
      if (trying.size === 0) failed();
      return;
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(way);
    } catch {
      // No address at all, or one that this page may not go to.
      beside = setTimeout(go, 0);
      return;
    }
    trying.add(ws);
    ws.onopen = () => {
      if (!trying.delete(ws)) return;
      stop();
      opened(ws, way);
    };
    ws.onclose = ws.onerror = () => {
      if (!trying.delete(ws)) return;
      shut(ws);
      go();
    };
    if (next < ways.length) beside = setTimeout(() => (beside = setTimeout(go, READ_MS)), BESIDE_MS);
  };

  go();
  return stop;
}
