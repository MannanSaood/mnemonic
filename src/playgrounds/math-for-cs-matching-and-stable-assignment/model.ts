// After this, the reader can answer: when does an assignment stay put, and who gains from the way it is made?
// Insight: an assignment is stable when no two parties would both rather have each other. If one side asks
// and the other side holds its best offer so far, the result is always stable, and the side that asks does best.

export const TENANTS = ["acme", "birch", "cedar", "delta"];
export const CLUSTERS = ["Paris", "Tokyo", "Ohio", "Delhi"];
/** Best first. */
export const TENANT_LISTS = [[3, 2, 1, 0], [0, 1, 3, 2], [0, 2, 1, 3], [2, 1, 3, 0]];
export const CLUSTER_LISTS = [[3, 0, 2, 1], [3, 0, 2, 1], [1, 0, 2, 3], [2, 1, 3, 0]];

export type Side = "tenants" | "clusters";
export type Prediction = "same" | "askers" | "asked";
export type Pair = [tenant: number, cluster: number];
export interface Question { asker: number; asked: number; answer: "holds" | "refuses" | "swaps"; dropped: number | null }

const place = (list: number[], x: number) => list.indexOf(x) + 1;
export const tenantPlace = (t: number, c: number) => place(TENANT_LISTS[t], c);
export const clusterPlace = (c: number, t: number) => place(CLUSTER_LISTS[c], t);

/** Pairs that are not together and would both gain by moving. match[t] is the cluster of tenant t. */
export function wouldMove(match: number[]): Pair[] {
  const out: Pair[] = [];
  match.forEach((mine, t) => CLUSTERS.forEach((_, c) => {
    if (tenantPlace(t, c) < tenantPlace(t, mine) && clusterPlace(c, t) < clusterPlace(c, match.indexOf(c))) out.push([t, c]);
  }));
  return out;
}

/** The pair gets together, and the two that were left take each other. */
export function move(match: number[], [t, c]: Pair): number[] {
  const other = match.indexOf(c), mine = match[t];
  return match.map((x, i) => (i === t ? c : i === other ? mine : x));
}

/** In order of arrival, each tenant takes the best cluster that is still free. */
export function firstCome(): number[] {
  const taken: number[] = [];
  for (const list of TENANT_LISTS) taken.push(list.find((c) => !taken.includes(c))!);
  return taken;
}

/** One side asks down its lists. The other side keeps the best offer it has had. */
export function ask(side: Side): { questions: Question[]; match: number[] } {
  const [askers, asked] = side === "tenants" ? [TENANT_LISTS, CLUSTER_LISTS] : [CLUSTER_LISTS, TENANT_LISTS];
  const next = askers.map(() => 0), holds: (number | null)[] = asked.map(() => null), questions: Question[] = [];
  const waiting = askers.map((_, i) => i);
  while (waiting.length) {
    const a = waiting.shift()!, b = askers[a][next[a]++], now = holds[b];
    if (now === null) { holds[b] = a; questions.push({ asker: a, asked: b, answer: "holds", dropped: null }); }
    else if (place(asked[b], a) < place(asked[b], now)) { holds[b] = a; waiting.push(now); questions.push({ asker: a, asked: b, answer: "swaps", dropped: now }); }
    else { waiting.push(a); questions.push({ asker: a, asked: b, answer: "refuses", dropped: null }); }
  }
  const match = side === "tenants" ? TENANTS.map((_, t) => holds.indexOf(t)) : (holds as number[]);
  return { questions, match };
}

/** The average place on their own list that each side got. 1 is the best. */
export function averages(match: number[]): { tenants: number; clusters: number } {
  const n = match.length;
  return { tenants: match.reduce((s, c, t) => s + tenantPlace(t, c), 0) / n, clusters: match.reduce((s, c, t) => s + clusterPlace(c, t), 0) / n };
}

export interface State {
  match: number[]; moves: number; how: "first" | "hand" | Side;
  asking: { side: Side; done: number } | null; seen: Partial<Record<Side, { tenants: number; clusters: number }>>;
  prediction: Prediction | null; revealed: boolean;
}
export type Action =
  | { type: "predict"; value: Prediction } | { type: "move"; pair: Pair } | { type: "ask"; side: Side }
  | { type: "next" } | { type: "finish" } | { type: "first" } | { type: "reset" };
export const init = (): State => ({ match: firstCome(), moves: 0, how: "first", asking: null, seen: {}, prediction: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "move": return s.asking ? s : { ...s, match: move(s.match, a.pair), moves: s.moves + 1, how: "hand" };
    case "ask": return { ...s, asking: { side: a.side, done: 1 } };
    case "next": case "finish": {
      if (!s.asking) return s;
      const { side } = s.asking, { questions, match } = ask(side);
      const done = a.type === "next" ? s.asking.done + 1 : questions.length + 1;
      if (done <= questions.length) return { ...s, asking: { side, done } };
      const seen = { ...s.seen, [side]: averages(match) };
      return { ...s, match, moves: 0, how: side, asking: null, seen, revealed: s.revealed || Boolean(seen.tenants && seen.clusters) };
    }
    case "first": return { ...s, match: firstCome(), moves: 0, how: "first", asking: null };
    case "reset": return init();
  }
}
