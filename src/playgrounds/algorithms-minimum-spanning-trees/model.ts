// Any split will do: connect eight sites with as little fibre as possible.
//
// After this, the reader can answer: why is the cheapest link across any split always safe to buy,
// why do two different methods reach the same total, and what does the cheapest network not give
// you?
//
// The reader splits the sites into two sides and buys a link that crosses the split. Sites that are
// connected already stay together, so no bought link ever crosses a split.
// Plain state + a pure step function, so it can be tested without a browser.

export const SITES = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export type Site = (typeof SITES)[number];
/** Position on the map in percent. The map is a sketch, only the numbers count. */
export const AT: Record<Site, { x: number; y: number }> = {
  A: { x: 10, y: 10 }, B: { x: 50, y: 7 }, C: { x: 90, y: 14 },
  D: { x: 10, y: 52 }, E: { x: 50, y: 45 }, F: { x: 90, y: 52 },
  G: { x: 26, y: 92 }, H: { x: 74, y: 92 },
};
export interface Link { id: string; a: Site; b: Site; km: number }
const l = (id: string, km: number): Link => ({ id, a: id[0] as Site, b: id[1] as Site, km });
export const LINKS: readonly Link[] = [
  l("AB", 7), l("BC", 9), l("AD", 4), l("AE", 12), l("BE", 10), l("CE", 13), l("DE", 8),
  l("EF", 6), l("CF", 5), l("DG", 11), l("EG", 14), l("EH", 15), l("FH", 3), l("GH", 16),
];
export const linkOf = (id: string) => LINKS.find((x) => x.id === id)!;

export type Prediction = "cheapest" | "depends" | "short";
export type How = "split" | "sort" | "grow";
export interface Buy { id: string; how: How; cheapest: string } // cheapest: the best link across that split
export interface State {
  side: Site[]; // the marked side of the split
  bought: Buy[];
  cut: string | null; // a bought link the reader cuts at the end
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "site"; site: Site }
  | { type: "link"; id: string }
  | { type: "cheapest" }
  | { type: "rest"; how: "sort" | "grow" }
  | { type: "again" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const fresh = () => ({ side: [] as Site[], bought: [] as Buy[], cut: null, note: "Press a site, or several, to mark one side of a split. The dashed links lead across." });
export const init = (): State => ({ ...fresh(), prediction: null, revealed: false });

/** All sites reachable from one site over the given links. */
export function island(from: Site, ids: readonly string[]): Site[] {
  const seen: Site[] = [from], links = ids.map(linkOf);
  for (const s of seen) for (const x of links) {
    const other = x.a === s ? x.b : x.b === s ? x.a : null;
    if (other && !seen.includes(other)) seen.push(other);
  }
  return [...seen].sort();
}
const ids = (s: Pick<State, "bought">) => s.bought.map((b) => b.id);
export const done = (s: State) => s.bought.length === SITES.length - 1;
export const total = (list: readonly string[]) => list.reduce((n, id) => n + linkOf(id).km, 0);
/** The links that lead from the marked side to the other, cheapest first. */
export const crossing = (side: readonly Site[]) => LINKS.filter((x) => side.includes(x.a) !== side.includes(x.b)).sort((x, y) => x.km - y.km);

/** The cheapest first, skipping every link that closes a loop. */
export function kruskal(start: readonly string[] = []): string[] {
  const got = [...start];
  for (const x of [...LINKS].sort((p, q) => p.km - q.km)) if (!island(x.a, got).includes(x.b)) got.push(x.id);
  return got.slice(start.length);
}
/** Grow one island: always the cheapest link that leads out of it. */
export function prim(from: Site, start: readonly string[] = []): string[] {
  const got = [...start];
  for (let side = island(from, got); side.length < SITES.length; side = island(from, got)) got.push(crossing(side)[0].id);
  return got.slice(start.length);
}
export const BEST = total(kruskal());

function buy(s: State, id: string, how: How): State {
  const x = linkOf(id), cheapest = how === "split" ? crossing(s.side)[0].id : id;
  const bought = [...s.bought, { id, how, cheapest }], all = bought.length === SITES.length - 1;
  const merged = [...new Set([...s.side, ...island(x.a, bought.map((b) => b.id))])].sort() as Site[];
  const side = all || merged.length === SITES.length ? [] : merged;
  const why = id === cheapest
    ? `${id} costs ${x.km} km and is the cheapest link across your split. Whatever else you buy, the two sides need a link, and none is cheaper.`
    : `${id} costs ${x.km} km, and ${cheapest} would have joined the same two sides for ${linkOf(cheapest).km}.`;
  const next = all ? " All eight sites are connected." : side.length ? "" : " Now mark a new split.";
  return { ...s, bought, side, note: why + next, revealed: true };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "site": {
      if (done(s)) return s;
      const group = island(a.site, ids(s)), on = !s.side.includes(a.site);
      const side = on ? ([...s.side, ...group].sort() as Site[]) : s.side.filter((x) => !group.includes(x));
      const n = crossing(side).length, name = group.length > 1 ? `${group.join(", ")} are connected, so they stay on one side. ` : "";
      const note = side.length === SITES.length ? "All sites are on one side, so there is no split. Press one to move it to the other side."
        : side.length ? `${name}${n} ${n === 1 ? "link leads" : "links lead"} across. Buy one of them.` : fresh().note;
      return { ...s, side, note };
    }
    case "link": {
      const x = linkOf(a.id);
      if (ids(s).includes(a.id)) {
        if (!done(s)) return { ...s, note: `${a.id} is yours already.` };
        const rest = ids(s).filter((id) => id !== a.id), one = island(x.a, rest), two = island(x.b, rest);
        return { ...s, cut: a.id, note: `Without ${a.id}, ${one.join(", ")} and ${two.join(", ")} cannot reach each other. Every pair of sites has exactly one route, so every link is the only one.` };
      }
      if (island(x.a, ids(s)).includes(x.b)) return { ...s, note: `${x.a} and ${x.b} are connected already. ${a.id} would add ${x.km} km and close a loop.` };
      if (!s.side.includes(x.a) === !s.side.includes(x.b)) return { ...s, note: `${x.a} and ${x.b} are on the same side of your split. Mark one of them without the other to use ${a.id}.` };
      return buy(s, a.id, "split");
    }
    case "cheapest": {
      const best = crossing(s.side)[0];
      return best ? buy(s, best.id, "split") : s;
    }
    case "rest": {
      if (done(s)) return s;
      const more = a.how === "sort" ? kruskal(ids(s)) : prim("A", ids(s));
      const t = more.reduce((x, id) => buy(x, id, a.how), s);
      const text = a.how === "sort" ? "Went through all links from cheap to expensive, and skipped each one that would close a loop." : "Started at A, and always bought the cheapest link that leads out of the part already connected.";
      return { ...t, note: `${text} Bought ${more.join(", ")}.` };
    }
    case "again": return { ...s, ...fresh() };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** Length of the best route between two sites over the given links. */
export function route(from: Site, to: Site, list: readonly string[]): number {
  const best = Object.fromEntries(SITES.map((x) => [x, x === from ? 0 : Infinity])) as Record<Site, number>;
  for (let i = 1; i < SITES.length; i++) for (const id of list) {
    const x = linkOf(id);
    best[x.b] = Math.min(best[x.b], best[x.a] + x.km);
    best[x.a] = Math.min(best[x.a], best[x.b] + x.km);
  }
  return best[to];
}
/** The pair of sites that loses most against the shortest route over all links. */
export function detour(list: readonly string[]) {
  const every = LINKS.map((x) => x.id);
  let worst = { a: "A" as Site, b: "B" as Site, here: 0, direct: 0 };
  for (const a of SITES) for (const b of SITES) if (a < b) {
    const here = route(a, b, list), direct = route(a, b, every);
    if (here - direct > worst.here - worst.direct) worst = { a, b, here, direct };
  }
  return worst;
}

/** The last sentence, from the reader's own network. */
export function summary(s: State): string {
  const sum = total(ids(s)), own = s.bought.filter((b) => b.how === "split").length, d = detour(ids(s));
  // The first purchase after which the best total is out of reach.
  const slip = s.bought.find((_, i) => { const got = ids(s).slice(0, i + 1); return total(got) + total(kruskal(got)) > BEST; });
  const who = own ? `You bought across ${own} ${own === 1 ? "split" : "splits"} of your own and connected` : "You connected";
  const result = !slip
    ? `That is the least possible. Sorting the links and growing from A both end at ${BEST} as well, because every purchase in either method is the cheapest link across some split.`
    : `The least possible is ${BEST}. The difference began when you bought ${slip.id} for ${linkOf(slip.id).km} km with ${slip.cheapest} on offer for ${linkOf(slip.cheapest).km}.`;
  return `${who} 8 sites with 7 links and ${sum} km. ${result} It is not a network of short routes: from ${d.a} to ${d.b} it takes ${d.here} km, and the shortest route over all links takes ${d.direct}.`;
}
