// After this, the reader can answer: how many machines does this design need, which resource decides
// that, and are there still enough when a zone is gone?
// A payment status store. Every zone holds a full copy, so a write goes to every zone and a read to one.
// Each resource gives its own machine count. The largest one is the answer.

export type Resource = "requests" | "ops" | "space" | "network";
export type Moment = "peak" | "zone" | "cold"; // the evening peak, the same with one zone gone, the same with empty caches
export interface Design { zones: 2 | 3 | 4; perZone: number; cache: boolean; days: 30 | 90 }

export const PEAK_READS = 60_000, PEAK_WRITES = 4_000, AVG_WRITES = 1_500, RECORD_KB = 2;
export const HIT = 0.9; // share of reads answered from memory once the cache is warm
export const MACHINE = { requests: 10_000, ops: 4_000, spaceTb: 4, networkMb: 1_250 };
export const RESOURCES: Resource[] = ["ops", "space", "requests", "network"];
export const MAX_PER_ZONE = 20;

export const storedTb = (days: number) => (AVG_WRITES * 86_400 * days * RECORD_KB) / 1e9;

/** What one zone has to carry, in machines, for each resource. */
export function needs(d: Design, m: Moment): Record<Resource, number> {
  const zones = m === "zone" ? d.zones - 1 : d.zones;
  const reads = PEAK_READS / zones;
  const fromDisk = d.cache && m !== "cold" ? reads * (1 - HIT) : reads;
  return {
    requests: (reads + PEAK_WRITES) / MACHINE.requests,
    ops: (fromDisk + PEAK_WRITES) / MACHINE.ops,
    space: storedTb(d.days) / MACHINE.spaceTb,
    network: ((reads + PEAK_WRITES) * RECORD_KB) / 1_000 / MACHINE.networkMb,
  };
}

export interface Load { load: Record<Resource, number>; worst: Resource; max: number; ok: boolean }
export function check(d: Design, m: Moment): Load {
  const n = needs(d, m);
  const load = Object.fromEntries(RESOURCES.map((r) => [r, n[r] / d.perZone])) as Record<Resource, number>;
  const worst = RESOURCES.reduce((a, b) => (load[b] > load[a] ? b : a));
  return { load, worst, max: load[worst], ok: load[worst] <= 1 + 1e-9 };
}

export const machines = (d: Design) => d.zones * d.perZone;
/** The fewest machines per zone that hold in this moment. */
export const smallest = (d: Design, m: Moment) => Math.ceil(Math.max(...Object.values(needs(d, m))) - 1e-9);

export interface Tried { zones: number; perZone: number; cache: boolean; days: number; total: number; limit: Resource }
export interface State { design: Design; moment: Moment; prediction: string | null; tested: boolean; survived: Tried[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "design"; set: Partial<Design> }
  | { type: "moment"; value: Moment }
  | { type: "reset" };
export const init = (): State => ({ design: { zones: 3, perZone: 7, cache: false, days: 90 }, moment: "peak", prediction: null, tested: false, survived: [] });

const sameTry = (a: Tried, b: Tried) => a.zones === b.zones && a.perZone === b.perZone && a.cache === b.cache && a.days === b.days;
function note(s: State): State {
  if (s.moment !== "zone") return s;
  const c = check(s.design, "zone");
  if (!c.ok) return s;
  const t: Tried = { ...s.design, total: machines(s.design), limit: c.worst };
  return s.survived.some((x) => sameTry(x, t)) ? s : { ...s, survived: [...s.survived, t].sort((a, b) => a.total - b.total).slice(0, 5) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.tested ? s : { ...s, prediction: a.value };
    case "design": {
      const design = { ...s.design, ...a.set };
      design.perZone = Math.min(MAX_PER_ZONE, Math.max(1, design.perZone));
      return note({ ...s, design });
    }
    case "moment": return note({ ...s, moment: a.value, tested: s.tested || a.value === "zone" });
    case "reset": return init();
  }
}
