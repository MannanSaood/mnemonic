// Random walk playground: a reader who clicks random links in a help centre.
//
// After this, the reader can answer: "Which page is important: the one with the most links to
// it, or the one a random reader keeps coming back to?"
// Core insight: a link is worth the traffic of the page it sits on. Many links from pages that
// nobody opens lose to a few links from busy pages. A jump now and then keeps the walk from
// getting trapped.
//
// Pure: a seeded generator moves the reader; exact shares come from repeated averaging.

export const PAGES = [
  { id: "home", label: "Home", x: 178, y: 42 }, { id: "billing", label: "Billing", x: 62, y: 42 },
  { id: "refunds", label: "Refunds", x: 62, y: 130 }, { id: "api", label: "API", x: 294, y: 42 },
  { id: "auth", label: "Auth", x: 294, y: 130 }, { id: "status", label: "Status", x: 178, y: 130 },
  { id: "incidents", label: "Incidents", x: 178, y: 214 }, { id: "importer", label: "Importer", x: 62, y: 214 },
] as const;
export const HOME = 0, STATUS = 5, INCIDENTS = 6, IMPORTER = 7, CORE = PAGES.length, MAX_RELEASES = 12, LONG = 10_000;
const LINKS = [[1, 3, 5], [0, 2], [1], [0, 4], [3], [0, 6], [5], [0]];
export const JUMPS = [0, 0.15, 0.5] as const;

/** Page p links to the pages in links[p]. Every release page links to the importer page only. */
export function site(releases: number, statusHome: boolean): number[][] {
  const core = LINKS.map((out, p) => (p === STATUS && !statusHome ? [INCIDENTS] : [...out]));
  return [...core, ...Array.from({ length: releases }, () => [IMPORTER])];
}
export function linksTo(links: number[][]): number[] {
  const count = new Array<number>(links.length).fill(0);
  for (const out of links) for (const q of out) count[q]++;
  return count;
}

/** The long-run share of visits. Only defined for every site when the reader sometimes jumps. */
export function shares(links: number[][], jump: number): number[] | null {
  if (jump <= 0) return null;
  const n = links.length;
  let rank = new Array<number>(n).fill(1 / n);
  for (;;) {
    const next = new Array<number>(n).fill(jump / n);
    links.forEach((out, p) => { for (const q of out) next[q] += ((1 - jump) * rank[p]) / out.length; });
    const change = next.reduce((sum, r, p) => sum + Math.abs(r - rank[p]), 0);
    rank = next;
    if (change < 1e-10) return rank;
  }
}

/** One draw of mulberry32: a number from 0 to 1 and the next seed. */
function draw(seed: number): [number, number] {
  const a = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

export const CHALLENGES = [
  { id: "count", text: "Give Importer more links than any other page, then take 10,000 steps." },
  { id: "trap", text: "Trap the reader: remove the link from Status to Home, allow no jumps, take 10,000 steps." },
  { id: "free", text: "Free the reader with a jump chance of 15%." },
] as const;

export type Prediction = "importer" | "home" | "equal";
export interface State {
  releases: number;
  statusHome: boolean;
  jump: number;
  at: number;
  jumped: boolean;
  visits: number[];
  steps: number;
  seed: number;
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "releases"; by: number }
  | { type: "status" }
  | { type: "jump"; value: number }
  | { type: "walk"; steps: number }
  | { type: "reset" };

const fresh = (s: State): State => ({ ...s, at: HOME, jumped: false, steps: 0, visits: new Array<number>(CORE + s.releases).fill(0) });
export const init = (): State => fresh({
  releases: 8, statusHome: true, jump: 0.15, at: HOME, jumped: false, visits: [], steps: 0, seed: 21,
  prediction: null, revealed: false, done: { count: false, trap: false, free: false },
});

function walk(s: State, steps: number): State {
  const links = site(s.releases, s.statusHome), visits = [...s.visits];
  let { at, seed, jumped } = s, u = 0;
  for (let i = 0; i < steps; i++) {
    [u, seed] = draw(seed);
    jumped = u < s.jump;
    [u, seed] = draw(seed);
    const choices = links[at];
    at = jumped ? Math.floor(u * links.length) : choices[Math.floor(u * choices.length)];
    visits[at]++;
  }
  return { ...s, at, seed, jumped, visits, steps: s.steps + steps };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "releases": {
      const releases = Math.max(0, Math.min(MAX_RELEASES, s.releases + a.by));
      return releases === s.releases ? s : fresh({ ...s, releases });
    }
    case "status": return fresh({ ...s, statusHome: !s.statusHome });
    case "jump": return fresh({ ...s, jump: a.value });
    case "walk": {
      const n = walk(s, a.steps), long = n.steps >= LONG, count = linksTo(site(n.releases, n.statusHome));
      const most = count.every((c, p) => p === IMPORTER || c < count[IMPORTER]);
      const caught = (n.visits[STATUS] + n.visits[INCIDENTS]) / n.steps;
      return {
        ...n, revealed: n.revealed || (long && most && n.statusHome && n.jump > 0),
        done: {
          count: n.done.count || (long && most && n.statusHome && n.jump > 0),
          trap: n.done.trap || (long && !n.statusHome && n.jump === 0 && caught > 0.95),
          free: n.done.free || (long && !n.statusHome && n.jump === 0.15),
        },
      };
    }
    case "reset": return init();
  }
}
