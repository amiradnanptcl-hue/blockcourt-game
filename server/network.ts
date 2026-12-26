// Who counts as one and the same behind an address, wherever something is counted for each: how many lines are open, how
// often the door is knocked at, how many matches are on.

const sixteens = (part: string): number[] =>
  part === ""
    ? []
    : part.split(":").flatMap((group) => {
        if (!group.includes(".")) return [/^[0-9a-f]{1,4}$/i.test(group) ? parseInt(group, 16) : NaN];
        const [a = NaN, b = NaN, c = NaN, d = NaN] = group.split(".").map(Number);
        return [a * 256 + b, c * 256 + d];
      });

/**
 * An address of the older kind (192.0.2.7) stands for itself. Of the newer kind (2001:db8::7) a single home is given more
 * than it could ever use up, and a script there could take a fresh one for every try. So all of a home's count as one: the
 * first 56 of their 128 bits. Whatever cannot be read as an address stands for itself.
 */
export function networkOf(address: string): string {
  if (!address.includes(":")) return address;
  const [front = "", back, more] = address.split("::");
  const [head, tail] = [sixteens(front), sixteens(back ?? "")];
  const all = back === undefined ? head : [...head, ...new Array<number>(Math.max(0, 8 - head.length - tail.length)).fill(0), ...tail];
  if (more !== undefined || all.length !== 8 || !all.every((n) => n >= 0 && n <= 0xffff)) return address;
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = all;
  // One of the older kind, written in the newer way.
  if (a + b + c + d + e === 0 && f === 0xffff) return [g >> 8, g & 255, h >> 8, h & 255].join(".");
  return `${[a, b, c, d & 0xff00].map((n) => n.toString(16)).join(":")}::/56`;
}

/** What is only good inside somebody's own network, and this machine itself. */
const INSIDE = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0:0:0:0::|f[cd]|fe[89ab])/;

/**
 * The same for a server that may have something standing in front of it, or "" where the address says nothing of who is out
 * there: everybody then comes from that one, and must not be counted together.
 */
export function networkOutside(address: string): string {
  const from = networkOf(address);
  return INSIDE.test(from) ? "" : from;
}
