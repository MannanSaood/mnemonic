// URL shortener playground: one short link clicked from four browsers, and three ways to make a key.
//
// After this, the reader can answer: "Which redirect status do I send, and how do I make the key?"
// Core insight: the system is a single lookup, so two choices decide everything. A 301 may be kept
// by the browser, so later clicks never reach the server and a changed target is never seen. A
// counter never collides and tells everybody the neighbouring keys; hash and random keys hide them
// and need a check for collisions.
//
// Assumed: browsers keep a 301 that has no cache headers and do not keep a 302. The hash is a small
// stand-in for a cut-off SHA-256 and the "random" keys are seeded so runs repeat. Pure.

/* ---------------- clicks ---------------- */

export const BROWSERS = ["Phone", "Laptop", "Tablet", "Office PC"] as const;
export type Status = 301 | 302;
export const STATUSES: Status[] = [301, 302];
export type Target = "spring" | "summer";

export interface Server {
  /** requests that arrived, which is all the server can count */
  counted: number;
  /** what each browser has kept for the short link */
  kept: (Target | null)[];
  /** clicks that ended on a page the link no longer points to */
  wrong: number;
  last: { asked: boolean; to: Target } | null;
}
const emptyServer = (): Server => ({ counted: 0, kept: BROWSERS.map(() => null), wrong: 0, last: null });

export function follow(s: Server, status: Status, browser: number, target: Target): Server {
  const kept = s.kept[browser];
  const to = kept ?? target;
  return {
    counted: s.counted + (kept ? 0 : 1),
    kept: status === 301 && !kept ? s.kept.map((k, i) => (i === browser ? target : k)) : s.kept,
    wrong: s.wrong + (to === target ? 0 : 1),
    last: { asked: !kept, to },
  };
}

/* ---------------- keys ---------------- */

export const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export type Maker = "counter" | "hash" | "random";
export const MAKERS: Maker[] = ["counter", "hash", "random"];
export const LENGTHS = [3, 4, 7] as const;
export const GUESSES = 100;
export const MAX_LINKS = 20_000;
export const space = (len: number) => 62 ** len;

export function base62(n: number, len = 1): string {
  let s = "";
  do { s = ALPHABET[n % 62] + s; n = Math.floor(n / 62); } while (n > 0);
  return s.padStart(len, "0");
}

/** A small 53-bit hash, standing in for the first digits of SHA-256. */
export function hash53(text: string): number {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

export interface KeyRun {
  /** a key was taken and another had to be tried */
  retries: number;
  last: string;
  /** links of other people found by trying the 100 keys just below your own */
  found: number;
}

/** Make a key for each of n links and count what went wrong. */
export function makeKeys(maker: Maker, links: number, len: number): KeyRun {
  const size = space(len), used = new Set<number>();
  let retries = 0, last = 0;
  for (let i = 1; i <= links; i++) {
    let attempt = 0;
    do {
      last = maker === "counter" ? i
        : hash53(maker === "hash" ? `https://shop.example/offer/${i}#${attempt}` : `seed ${i * 31} ${attempt}`) % size;
      if (used.has(last)) retries++;
      attempt++;
    } while (used.has(last));
    used.add(last);
  }
  let found = 0;
  for (let g = 1; g <= GUESSES; g++) if (used.has((last - g + size) % size)) found++;
  return { retries, last: base62(last, len), found };
}

/* ---------------- the run ---------------- */

export interface State {
  clicks: number;
  target: Target;
  servers: Record<Status, Server>;
  links: number;
  len: number;
  prediction: string | null;
}
export type Action =
  | { type: "click"; browser: number }
  | { type: "round" } // every browser clicks once
  | { type: "retarget" }
  | { type: "shorten"; links: number }
  | { type: "length"; len: number }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({
  clicks: 0, target: "spring", servers: { 301: emptyServer(), 302: emptyServer() }, links: 1_000, len: 7, prediction: null,
});

/** Every browser has clicked, and there were enough repeat clicks to see the difference. */
export const revealed = (s: State) => s.clicks >= 12 && s.servers[301].kept.every(Boolean);

function click(s: State, browser: number): State {
  const go = (st: Status) => follow(s.servers[st], st, browser, s.target);
  return { ...s, clicks: s.clicks + 1, servers: { 301: go(301), 302: go(302) } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, prediction: a.value };
    case "click": return click(s, a.browser);
    case "round": return BROWSERS.reduce((t, _, i) => click(t, i), s);
    case "retarget": return { ...s, target: s.target === "spring" ? "summer" : "spring" };
    case "shorten": return { ...s, links: Math.min(MAX_LINKS, s.links + a.links) };
    case "length": return { ...s, len: a.len };
  }
}
