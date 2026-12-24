// Whom to page: walk the call graph outward from a failed service and write a hop count on each
// service the first time you reach it.
//
// After this, the reader can answer: why does a search that always continues from the service it
// found first write the smallest hop count on every service, what goes wrong when it continues
// from the newest one, and what do the two ways of storing the graph pay for?
//
// The reader is the search. Each found service waits until the reader expands it, which finds its
// callers. A caller that already has a hop count keeps it, right or wrong. Taking the oldest
// waiting service is breadth-first search with a queue; taking the newest is a stack.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Service { id: string; x: number; y: number; callers: string[] }
/** callers: the services that call this one, so they feel its failure. x and y are percentages. */
export const SERVICES: readonly Service[] = [
  { id: "ledger", x: 50, y: 8, callers: ["invoices", "payouts", "payments"] },
  { id: "invoices", x: 20, y: 35, callers: ["reports", "email"] },
  { id: "payouts", x: 60, y: 35, callers: ["admin", "seller-api"] },
  { id: "payments", x: 90, y: 35, callers: ["checkout"] },
  { id: "email", x: 10, y: 64, callers: [] },
  { id: "reports", x: 30, y: 64, callers: ["dashboards"] },
  { id: "admin", x: 50, y: 64, callers: ["reports"] },
  { id: "seller-api", x: 70, y: 64, callers: ["seller-app"] },
  { id: "checkout", x: 90, y: 64, callers: ["web-api"] },
  { id: "dashboards", x: 30, y: 92, callers: [] },
  { id: "seller-app", x: 66, y: 92, callers: [] },
  { id: "web-api", x: 90, y: 92, callers: ["admin"] },
];
export const START = "ledger", LIMIT = 2;
const byId = new Map(SERVICES.map((s) => [s.id, s]));
export const LINKS = SERVICES.flatMap((s) => s.callers.map((c) => ({ from: s.id, to: c })));

/** The true smallest hop counts, by relaxing every link until nothing improves (no queue involved). */
export function trueHops(): Record<string, number> {
  const d: Record<string, number> = Object.fromEntries(SERVICES.map((s) => [s.id, Infinity]));
  d[START] = 0;
  for (let changed = true; changed;) {
    changed = false;
    for (const { from, to } of LINKS) if (d[from] + 1 < d[to]) { d[to] = d[from] + 1; changed = true; }
  }
  return d;
}
export const TRUE = trueHops();

export interface Found { id: string; hops: number; via: string | null }
export type Prediction = "old" | "new" | "either";
export type Fleet = "here" | "large" | "mesh";
export interface State {
  found: Found[]; // in the order found
  expanded: string[]; // in the order expanded
  skipped: number; // times a service was expanded while a nearer one waited
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
  fleet: Fleet;
}

const fresh = () => ({
  found: [{ id: START, hops: 0, via: null }] as Found[], expanded: [] as string[], skipped: 0,
  note: "The ledger is down. Expand it to find the services that call it.",
});
export const init = (): State => ({ ...fresh(), prediction: null, revealed: false, fleet: "here" });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "expand"; id: string }
  | { type: "next"; rule: "oldest" | "newest" }
  | { type: "finish"; rule: "oldest" | "newest" }
  | { type: "restart" } // same settings, search again
  | { type: "fleet"; fleet: Fleet }
  | { type: "reset" };

export const waiting = (s: State) => s.found.filter((f) => !s.expanded.includes(f.id));
export const done = (s: State) => waiting(s).length === 0;
export const hopsOf = (s: State, id: string) => s.found.find((f) => f.id === id)?.hops;
export const wrongOnes = (s: State) => s.found.filter((f) => f.hops > TRUE[f.id]);
/** Services within the limit that the written hop counts leave out. */
export const missed = (s: State) => wrongOnes(s).filter((f) => TRUE[f.id] <= LIMIT && f.hops > LIMIT);
export const shouldPage = () => SERVICES.filter((x) => x.id !== START && TRUE[x.id] <= LIMIT).length;

const hop = (n: number) => `${n} ${n === 1 ? "hop" : "hops"}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

function expand(s: State, id: string): State {
  const wait = waiting(s), me = wait.find((f) => f.id === id);
  if (!me) return s;
  const older = wait.some((w) => w.hops < me.hops);
  const callers = byId.get(id)!.callers;
  const fresh = callers.filter((c) => hopsOf(s, c) === undefined);
  const known = callers.filter((c) => !fresh.includes(c));
  const parts = [
    fresh.length ? `Expanded ${id}. Found ${list(fresh)} at ${hop(me.hops + 1)}.` : `Expanded ${id}. ${callers.length ? "Nothing new." : "Nothing calls it."}`,
    ...known.map((c) => {
      const has = hopsOf(s, c)!;
      return has > me.hops + 1
        ? `${c} already says ${has}, although this way is only ${hop(me.hops + 1)}. It was reached too early by a longer way.`
        : `${c} already says ${has}, and this way is no shorter.`;
    }),
  ];
  const next: State = {
    ...s, found: [...s.found, ...fresh.map((c) => ({ id: c, hops: me.hops + 1, via: id }))],
    expanded: [...s.expanded, id], skipped: s.skipped + (older ? 1 : 0), note: parts.join(" "),
  };
  return done(next) ? { ...next, revealed: true } : next;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "expand": return expand(s, a.id);
    case "next": {
      const w = waiting(s);
      return w.length ? expand(s, (a.rule === "oldest" ? w[0] : w[w.length - 1]).id) : s;
    }
    case "finish": {
      let t = s;
      while (!done(t)) t = step(t, { type: "next", rule: a.rule });
      return t;
    }
    case "restart": return { ...s, ...fresh() };
    case "fleet": return { ...s, fleet: a.fleet };
    case "reset": return init();
  }
}

/** The closing sentence, from the reader's own search. */
export function summary(s: State): string {
  if (!done(s)) return "";
  const wrong = wrongOnes(s), gone = missed(s), all = shouldPage();
  const skips = `You went on from a deeper service while a nearer one was waiting ${s.skipped === 1 ? "once" : `${s.skipped} times`}`;
  if (wrong.length) {
    const worst = [...wrong].sort((a, b) => b.hops - TRUE[b.id] - (a.hops - TRUE[a.id]))[0];
    return `${skips}, and ${wrong.length} ${wrong.length === 1 ? "service has" : "services have"} the wrong hop count. ${worst.id} says ${worst.hops} and is really ${hop(TRUE[worst.id])} away. Paging everyone within ${LIMIT} hops reaches ${all - gone.length} of ${all} owners${gone.length ? ` and misses ${list(gone.map((g) => g.id))}` : ""}. Take the service that has waited longest, and the first count is always the smallest.`;
  }
  if (s.skipped) return `${skips}, and every hop count came out right anyway. That was luck with this graph. Only the oldest-first order guarantees it.`;
  return `You expanded ${s.expanded.length} services, never a deeper one while a nearer one waited, and every first hop count is the smallest one. Paging within ${LIMIT} hops reaches all ${all} owners. The search finished everything at 1 hop before it touched 2, so no shorter way could turn up later.`;
}

export const FLEETS: Record<Fleet, { label: string; services: number; links: number; about: string }> = {
  here: { label: "This graph", services: SERVICES.length, links: LINKS.length, about: "12 services and 13 links." },
  large: { label: "4,000 services", services: 4_000, links: 20_000, about: "Each service has about 5 callers." },
  mesh: { label: "200 hosts, all linked", services: 200, links: 200 * 199, about: "Every host probes every other host." },
};
/** Bytes for each representation: 4 per list entry (one offset per service, one per link), 1 per matrix cell. */
export function storage(f: Fleet) {
  const { services: v, links: e } = FLEETS[f];
  return { list: 4 * (v + e), matrix: v * v, cells: v * v, used: e / (v * v) };
}
export const bytes = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(0)} MB` : b >= 1e3 ? `${(b / 1e3).toFixed(0)} KB` : `${b} bytes`);
