// Purpose. After this, the reader can answer: "Every site has at least two links. Can one failure
// still cut the network in half?" Take one site or link away and count the groups that are left.
// If there are more than before, that one thing is a single point of failure. The number of sites
// and the number of links per site do not decide it. Where the links are does.
//
// The model: 8 sites in two regions, 11 links, and a real removal check over every site and link.
// The reader takes things down one at a time, then lays new cables and sees which one helps.
//
// Plain data + pure functions, so it can be tested without a browser.

export type Site = "LON" | "AMS" | "FRA" | "PAR" | "NYC" | "CHI" | "DAL" | "ATL";
export type Link = [Site, Site];
export const SITES: Site[] = ["LON", "AMS", "FRA", "PAR", "NYC", "CHI", "DAL", "ATL"];
export const CITY: Record<Site, string> = { LON: "London", AMS: "Amsterdam", FRA: "Frankfurt", PAR: "Paris", NYC: "New York", CHI: "Chicago", DAL: "Dallas", ATL: "Atlanta" };
export const START: Link[] = [
  ["LON", "AMS"], ["AMS", "FRA"], ["FRA", "PAR"], ["PAR", "LON"], ["AMS", "PAR"],
  ["NYC", "CHI"], ["CHI", "DAL"], ["DAL", "ATL"], ["ATL", "NYC"], ["CHI", "ATL"],
  ["LON", "NYC"],
];
export const key = ([a, b]: Link) => (SITES.indexOf(a) < SITES.indexOf(b) ? `${a}-${b}` : `${b}-${a}`);
export const MAX_CABLES = 4;

/* ---------------- the graph ---------------- */

/** Groups of sites that can still reach each other, largest first. */
export function groups(sites: Site[], links: Link[]): Site[][] {
  const seen = new Set<Site>(), out: Site[][] = [];
  for (const s of sites) {
    if (seen.has(s)) continue;
    const group: Site[] = [], todo = [s];
    seen.add(s);
    while (todo.length) {
      const at = todo.pop()!;
      group.push(at);
      for (const [a, b] of links) {
        const next = a === at ? b : b === at ? a : null;
        if (next && sites.includes(next) && !seen.has(next)) { seen.add(next); todo.push(next); }
      }
    }
    out.push(group);
  }
  return out.sort((a, b) => b.length - a.length);
}
export const without = (links: Link[], down: string | null) => ({
  sites: SITES.filter((s) => s !== down),
  links: links.filter((l) => key(l) !== down && l[0] !== down && l[1] !== down),
});
export const after = (links: Link[], down: string | null) => { const w = without(links, down); return groups(w.sites, w.links); };
/** Every site and link whose loss leaves more groups than there are now. */
export const weakSpots = (links: Link[]): string[] =>
  [...SITES, ...links.map(key)].filter((x) => after(links, x).length > groups(SITES, links).length);
export const degree = (links: Link[], s: Site) => links.filter((l) => l.includes(s)).length;
/** Pairs of working sites that cannot reach each other. */
export function cutPairs(gs: Site[][]): number {
  const n = gs.reduce((x, g) => x + g.length, 0);
  return (n * n - gs.reduce((x, g) => x + g.length * g.length, 0)) / 2;
}

/* ---------------- the drawing ---------------- */

export const W = 340, H = 280;
/** Sites sit on an oval, so no line between two of them passes behind a third. */
const ORDER: Site[] = ["NYC", "LON", "AMS", "FRA", "PAR", "ATL", "DAL", "CHI"];
export const POS = Object.fromEntries(ORDER.map((s, i) => {
  const a = ((67.5 + i * 45) * Math.PI) / 180;
  return [s, { x: Math.round(W / 2 + 145 * Math.cos(a)), y: Math.round(H / 2 - 118 * Math.sin(a)) }];
})) as Record<Site, { x: number; y: number }>;
/** Where the button that cuts a link sits: on the link, clear of the other buttons. */
export function spots(links: Link[]): { x: number; y: number }[] {
  const taken: { x: number; y: number }[] = [];
  for (const [a, b] of links) {
    const at = [0.5, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7].map((t) => ({ x: POS[a].x + (POS[b].x - POS[a].x) * t, y: POS[a].y + (POS[b].y - POS[a].y) * t }));
    const room = (p: { x: number; y: number }) => Math.min(...taken.map((q) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))), 99);
    taken.push(at.find((p) => room(p) >= 28) ?? at.reduce((p, q) => (room(q) > room(p) ? q : p)));
  }
  return taken;
}

/* ---------------- the session ---------------- */

export interface State {
  guess: "none" | "three" | "all" | null;
  links: Link[];
  mode: "break" | "lay";
  down: string | null;
  /** First end of a cable that is being laid. */
  from: Site | null;
  /** Everything taken down so far, and what the full check found, or null when it was not run. */
  tried: string[];
  checked: string[] | null;
  note: string | null;
}
export const init = (): State => ({ guess: null, links: START, mode: "break", down: null, from: null, tried: [], checked: null, note: null });

export type Action =
  | { type: "guess"; value: State["guess"] }
  | { type: "mode"; value: State["mode"] }
  | { type: "tap"; id: string }
  | { type: "check" }
  | { type: "undo" }
  | { type: "reset" };

export const laid = (s: State) => s.links.slice(START.length);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return { ...s, guess: a.value };
    case "mode": return { ...s, mode: a.value, down: null, from: null, note: null };
    case "check": return { ...s, checked: weakSpots(s.links), down: null, from: null, note: null };
    case "undo": return laid(s).length ? { ...s, links: s.links.slice(0, -1), checked: null, down: null, from: null, note: null } : s;
    case "tap": {
      if (s.mode === "break" || a.id.includes("-")) {
        const down = s.down === a.id ? null : a.id;
        return { ...s, mode: "break", from: null, note: null, down, tried: down && !s.tried.includes(down) ? [...s.tried, down] : s.tried };
      }
      const site = a.id as Site;
      if (!s.from) return laid(s).length >= MAX_CABLES ? { ...s, note: "Four new cables is the budget. Take one back first." } : { ...s, from: site, note: null };
      if (s.from === site) return { ...s, from: null };
      const link: Link = [s.from, site];
      if (s.links.some((l) => key(l) === key(link))) return { ...s, from: null, note: `${CITY[link[0]]} and ${CITY[link[1]]} already have a link.` };
      return { ...s, links: [...s.links, link], from: null, checked: null, down: null, note: null };
    }
  }
}
