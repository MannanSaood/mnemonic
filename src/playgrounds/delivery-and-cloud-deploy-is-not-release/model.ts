// Deploying puts code on the servers. A flag decides who gets to use it.
//
// After this, the reader can answer: the new checkout is broken, so how fast can we take it away?
// (With a flag in seconds, because the old code is still there. A rollback of the deploy takes as
// long as a deploy.) And: what does the flag cost? (Each one that stays doubles the number of
// programs that could be running.)
//
// 100 customers, each orders once a minute. One order in five through the new checkout fails.
// The rollback time and the fault are made up. The buckets are calculated as in the lesson's code.
// Pure state + step, tested in tests/delivery-and-cloud-deploy-is-not-release.test.ts.

export const USERS = Array.from({ length: 100 }, (_, i) => `c-${1000 + i}`);
export const SHARES = [0, 1, 5, 25, 50, 100] as const;
export const FAIL = 0.2, WATCH = 5, ROLLBACK = 12;
export type Method = "random" | "user" | "flag";
export const FLAG = "new-checkout", OTHER = "new-search";

export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
}
/** The number from 0 to 99 that decides. "random" draws a new one for each request. */
export const bucket = (method: Method, flag: string, user: string, request: number) =>
  fnv1a(method === "random" ? `${flag}:${user}:${request}` : method === "user" ? user : `${flag}:${user}`) % 100;
export const on = (m: Method, flag: string, share: number, request: number) => USERS.map((u) => bucket(m, flag, u, request) < share);

export interface State {
  method: Method; share: number; request: number;
  /** customers whose version changed with the last request */ flipped: number;
  live: "none" | "running" | "watched" | "flagged off" | "rolled back";
  failed: number; minutes: number;
  flags: string[]; removed: number;
  seen: { flip: boolean; off: boolean; rollback: boolean };
  best: number | null; worst: number | null;
}
export type Action =
  | { type: "method"; value: Method } | { type: "share"; value: number } | { type: "request" }
  | { type: "watch" } | { type: "off" } | { type: "rollback" }
  | { type: "addFlag" } | { type: "removeFlag"; name: string } | { type: "reset" };

const NAMES = ["new-checkout", "new-search", "gift-cards", "fast-invoices", "dark-mode", "loyalty", "new-tax", "bulk-export", "chat", "one-click"];
export const init = (): State => ({ method: "random", share: 5, request: 0, flipped: 0, live: "none", failed: 0, minutes: 0, flags: ["new-checkout"], removed: 0, seen: { flip: false, off: false, rollback: false }, best: null, worst: null });
export const perMinute = (share: number) => (share / 100) * USERS.length * FAIL;
export const programs = (flags: number) => 2 ** flags;
/** Customers who are in the first 5% of both features. */
export const both = (m: Method, request: number) => { const a = on(m, FLAG, 5, request), b = on(m, OTHER, 5, request); return a.filter((x, i) => x && b[i]).length; };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "method": return { ...s, method: a.value, request: 0, flipped: 0 };
    case "share": return { ...s, share: a.value, flipped: 0, live: "none", failed: 0, minutes: 0 };
    case "request": {
      const now = on(s.method, FLAG, s.share, s.request), next = on(s.method, FLAG, s.share, s.request + 1);
      const flipped = now.filter((x, i) => x !== next[i]).length;
      return { ...s, request: s.request + 1, flipped, seen: { ...s.seen, flip: s.seen.flip || flipped > 0 } };
    }
    case "watch": return s.live === "none" || s.live === "watched" ? { ...s, live: "watched", minutes: s.minutes + WATCH, failed: s.failed + perMinute(s.share) * WATCH } : { ...s, live: "watched", minutes: WATCH, failed: perMinute(s.share) * WATCH };
    case "off": case "rollback": {
      if (s.live !== "watched") return s;
      const back = a.type === "rollback", failed = s.failed + (back ? perMinute(s.share) * ROLLBACK : 0);
      return { ...s, live: back ? "rolled back" : "flagged off", failed, minutes: s.minutes + (back ? ROLLBACK : 0),
        best: s.best === null ? failed : Math.min(s.best, failed), worst: s.worst === null ? failed : Math.max(s.worst, failed),
        seen: { ...s.seen, off: s.seen.off || !back, rollback: s.seen.rollback || back } };
    }
    case "addFlag": { const next = NAMES[s.flags.length + s.removed]; return next ? { ...s, flags: [...s.flags, next] } : s; }
    case "removeFlag": return s.flags.includes(a.name) ? { ...s, flags: s.flags.filter((f) => f !== a.name), removed: s.removed + 1 } : s;
  }
}
