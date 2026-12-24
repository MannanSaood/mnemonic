// Replication and sharding playground: the usage store of a billing product.
//
// After this, the reader can answer: "Writes are too many for one machine. Do I add replicas or
// shards, and what makes the shards share the work?"
// Core insight: every replica repeats every write of its shard, so replicas divide reads only.
// Shards divide writes, but only as evenly as the shard key does. Rows with the same key value
// cannot be split, so one popular value makes one hot shard that no number of shards cools.
//
// Pure and deterministic. One operation costs the same whether it is a read or a write.

export const CAPACITY = 1_000; // operations/s one machine can do
export const ACCOUNTS = 40;
export const REGIONS = ["us", "eu", "ap"] as const;
export const SHARDS = [1, 2, 4, 8] as const;
export const MAX_REPLICAS = 4;

export type Traffic = "reads" | "writes" | "whale";
export const TRAFFIC: Record<Traffic, { label: string; reads: number; writes: number; whale: number; text: string }> = {
  reads: { label: "Many dashboards", reads: 3_000, writes: 400, whale: 0.05, text: "Customers refresh their usage dashboards. Few events come in." },
  writes: { label: "Metering is live", reads: 1_500, writes: 2_400, whale: 0.05, text: "Every API call now writes a usage event." },
  whale: { label: "One huge account", reads: 1_500, writes: 2_400, whale: 0.4, text: "The same totals, but one account makes 40% of them." },
};

export type Key = "region" | "day" | "account" | "split";
export const KEYS: Record<Key, { label: string; text: string }> = {
  region: { label: "region", text: "3 values. An account's reads go to its region's shard." },
  day: { label: "day", text: "All of today's events share one value. A monthly total reads every shard." },
  account: { label: "account_id", text: "Many values. An account's reads go to one shard." },
  split: { label: "account_id, biggest one split", text: "The biggest account's events are spread over all shards, so its reads must ask all of them." },
};

/** Share of the traffic for each account; account 0 is the biggest. */
export function shares(whale: number): number[] {
  const raw = Array.from({ length: ACCOUNTS - 1 }, (_, i) => 1 + (i % 3) * 0.25);
  const sum = raw.reduce((a, b) => a + b, 0);
  return [whale, ...raw.map((r) => ((1 - whale) * r) / sum)];
}

/** 6 in 10 accounts are in the first region, 3 in the second, 1 in the third. */
export const regionOf = (account: number) => (account % 10 < 6 ? 0 : account % 10 < 9 ? 1 : 2);

export function hash32(x: number): number {
  let h = Math.imul(x + 1, 0x9e3779b1);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export interface Config { shards: number; replicas: number; key: Key }
export interface ShardLoad { writes: number; reads: number; /** per machine */ readsEach: number; load: number }

/** Work per shard. `readsEach` is what each copy serves; every copy does all of `writes`. */
export function shardLoads(c: Config, t: Traffic): ShardLoad[] {
  const { reads, writes, whale } = TRAFFIC[t];
  const w = Array<number>(c.shards).fill(0), r = Array<number>(c.shards).fill(0);
  shares(whale).forEach((share, acct) => {
    const all = c.key === "split" && acct === 0;
    const home = c.key === "region" ? regionOf(acct) % c.shards : hash32(acct) % c.shards;
    for (let i = 0; i < c.shards; i++) {
      if (all) { w[i] += (share * writes) / c.shards; r[i] += share * reads; }
      else if (c.key === "day") { w[i] += i === c.shards - 1 ? share * writes : 0; r[i] += share * reads; }
      else if (i === home) { w[i] += share * writes; r[i] += share * reads; }
    }
  });
  return w.map((x, i) => {
    const readsEach = r[i] / (1 + c.replicas);
    return { writes: Math.round(x), reads: Math.round(r[i]), readsEach: Math.round(readsEach), load: Math.round(x + readsEach) };
  });
}

export const machines = (c: Config) => c.shards * (1 + c.replicas);
export const hottest = (l: ShardLoad[]) => l.reduce((best, x, i) => (x.load > l[best].load ? i : best), 0);
export const fits = (c: Config, t: Traffic) => shardLoads(c, t).every((l) => l.load <= CAPACITY);

export type Verdict = "fits" | "writes" | "hot" | "reads";
/** Why the hottest machine is over: writes alone are too many, the key is uneven, or reads are. */
export function verdict(c: Config, t: Traffic): Verdict {
  const l = shardLoads(c, t), h = l[hottest(l)];
  if (h.load <= CAPACITY) return "fits";
  if (h.writes > CAPACITY * 0.9) return c.shards > 1 && h.writes > (1.5 * TRAFFIC[t].writes) / c.shards ? "hot" : "writes";
  return "reads";
}

export interface State extends Config {
  traffic: Traffic;
  prediction: string | null;
  /** A replica was added while writes were the problem. */
  sawReplica: boolean;
  solved: Partial<Record<Traffic, number>>; // fewest machines that fitted
}
export type Action =
  | { type: "traffic"; value: Traffic }
  | { type: "replicas"; by: 1 | -1 }
  | { type: "shards"; value: number }
  | { type: "key"; value: Key }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({
  shards: 1, replicas: 0, key: "account", traffic: "writes", prediction: null, sawReplica: false, solved: {},
});

function settle(s: State): State {
  if (!fits(s, s.traffic)) return s;
  const best = Math.min(s.solved[s.traffic] ?? Infinity, machines(s));
  return { ...s, solved: { ...s.solved, [s.traffic]: best } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction || s.sawReplica ? s : { ...s, prediction: a.value };
    case "traffic": return settle({ ...s, traffic: a.value });
    case "shards": return settle({ ...s, shards: a.value });
    case "key": return settle({ ...s, key: a.value });
    case "replicas": {
      const replicas = Math.max(0, Math.min(MAX_REPLICAS, s.replicas + a.by));
      return settle({ ...s, replicas, sawReplica: s.sawReplica || (a.by === 1 && s.traffic !== "reads") });
    }
  }
}
