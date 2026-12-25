// After this, the reader can answer: why does traffic between networks take this path, and who can pull it away?
// Insight: between networks a path exists only if every network on it agrees to offer it. Each one
// follows its own interest, so the shortest line on the map may be closed, and a wrong claim is believed.

export type As = "shop" | "north" | "alpha" | "beta" | "south" | "pay" | "office" | "lab";
export type Rel = "customer" | "peer" | "provider";
export type Rules = "policy" | "map";
export type Claim = "none" | "same" | "specific";
export type Prediction = "short" | "long" | "none";
export type Prefix = "/22" | "/24";

export const NODES: Record<As, { x: number; y: number; name: string }> = {
  lab: { x: 60, y: 34, name: "lab" },
  alpha: { x: 210, y: 34, name: "alpha" },
  beta: { x: 420, y: 34, name: "beta" },
  north: { x: 120, y: 130, name: "north" },
  south: { x: 500, y: 130, name: "south" },
  office: { x: 310, y: 180, name: "office" },
  shop: { x: 60, y: 226, name: "shop" },
  pay: { x: 540, y: 226, name: "pay" },
};
export const ALL = Object.keys(NODES) as As[];

/** [a, b, "up"]: a is a customer of b. [a, b, "peer"]: they exchange traffic as equals. */
export const LINKS: [As, As, "up" | "peer"][] = [
  ["shop", "north", "up"], ["north", "alpha", "up"], ["alpha", "beta", "peer"], ["south", "beta", "up"],
  ["pay", "south", "up"], ["office", "north", "up"], ["office", "south", "up"], ["lab", "alpha", "up"],
];

export interface Config { rules: Rules; peering: boolean; leak: boolean; claim: Claim; checked: boolean }
export interface Route { path: As[]; from: "own" | Rel; prefix: Prefix }
export interface Outcome { path: As[]; end: "pay" | "lab" | "lost"; why: Route | null; reach: Record<As, "pay" | "lab" | "lost"> }
export interface State { config: Config; prediction: Prediction | null; revealed: boolean }
export type Action =
  | { type: "rules"; value: Rules } | { type: "peering" } | { type: "leak" } | { type: "claim"; value: Claim }
  | { type: "checked" } | { type: "predict"; value: Prediction } | { type: "reset" };

/** What `other` is to `me`. */
export function relation(me: As, other: As): Rel | null {
  for (const [a, b, k] of LINKS) {
    if ((a === me && b === other) || (b === me && a === other)) return k === "peer" ? "peer" : a === me ? "provider" : "customer";
  }
  return null;
}

const neighbours = (u: As, c: Config) => ALL.filter((v) => relation(u, v) !== null
  && (c.peering || !((u === "alpha" && v === "beta") || (u === "beta" && v === "alpha"))));

const PREFERENCE = { own: 3, customer: 2, peer: 1, provider: 0 } as const;

/** Every network's chosen route to one prefix, found by letting them tell each other until nothing changes. */
export function routes(prefix: Prefix, c: Config): Partial<Record<As, Route>> {
  const best: Partial<Record<As, Route>> = {};
  if (prefix === "/22") best.pay = { path: ["pay"], from: "own", prefix };
  const claimed = (prefix === "/22" && c.claim === "same") || (prefix === "/24" && c.claim === "specific");
  if (claimed) best.lab = { path: ["lab"], from: "own", prefix };

  for (let round = 0, changed = true; changed && round < 30; round++) {
    changed = false;
    for (const u of ALL) {
      if (best[u]?.from === "own") continue;
      let pick: Route | undefined;
      for (const v of neighbours(u, c)) {
        const r = best[v];
        if (!r || r.path.includes(u)) continue; // its own name in the path would be a loop
        const from = relation(u, v)!;
        if (c.rules === "policy") {
          // Offered to customers always, to others only what my customers and I bring.
          const offered = from === "provider" || r.from === "own" || r.from === "customer" || (c.leak && v === "office");
          if (!offered) continue;
        }
        if (c.checked && r.path.at(-1) === "lab") continue; // the origin may not announce this prefix
        const next: Route = { path: [u, ...r.path], from, prefix };
        if (!pick || better(next, pick, c.rules)) pick = next;
      }
      if (pick?.path.join() !== best[u]?.path.join()) { if (pick) best[u] = pick; else delete best[u]; changed = true; }
    }
  }
  return best;
}

function better(a: Route, b: Route, rules: Rules): boolean {
  if (rules === "policy" && PREFERENCE[a.from] !== PREFERENCE[b.from]) return PREFERENCE[a.from] > PREFERENCE[b.from];
  if (a.path.length !== b.path.length) return a.path.length < b.path.length;
  return a.path.join() < b.path.join();
}

/** Forward a packet for one address, network by network. Each uses its most specific route. */
export function outcome(c: Config): Outcome {
  const wide = routes("/22", c), narrow = routes("/24", c);
  const walk = (start: As): { path: As[]; end: "pay" | "lab" | "lost" } => {
    const path: As[] = [start];
    for (;;) {
      const at = path[path.length - 1], r = narrow[at] ?? wide[at];
      if (!r) return { path, end: "lost" };
      if (r.from === "own") return { path, end: at === "lab" ? "lab" : "pay" };
      const next = r.path[1];
      if (path.includes(next)) return { path, end: "lost" };
      path.push(next);
    }
  };
  const reach = Object.fromEntries(ALL.map((a) => [a, walk(a).end])) as Outcome["reach"];
  return { ...walk("shop"), why: narrow.shop ?? wide.shop ?? null, reach };
}

export const init = (): State => ({
  config: { rules: "policy", peering: true, leak: false, claim: "none", checked: false },
  prediction: null, revealed: false,
});

export function step(s: State, a: Action): State {
  const set = (c: Partial<Config>): State => {
    const config = { ...s.config, ...c };
    return { ...s, config, revealed: s.revealed || (!config.peering && config.rules === "policy") };
  };
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "rules": return set({ rules: a.value });
    case "peering": return set({ peering: !s.config.peering });
    case "leak": return set({ leak: !s.config.leak });
    case "claim": return set({ claim: a.value });
    case "checked": return set({ checked: !s.config.checked });
    case "reset": return init();
  }
}
