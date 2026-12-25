// eBPF for packets: where to drop.
//
// After this, the reader can answer: why does the place where a packet is dropped decide whether a
// host survives a flood, and why do 5,000 firewall rules make it worse?
//
// A host with four cores. Every packet costs CPU time according to how far it gets and how many
// rules it is compared with. When the demand is larger than the four cores, everybody gets the same
// share. The costs per packet are round numbers chosen for the model, in the order that real hosts show.

export type Place = "app" | "rules" | "set" | "generic" | "xdp";
export type Count = 10 | 5000;
export type Flood = 0 | 2 | 8; // million packets a second
export interface Setup { place: Place; count: Count; flood: Flood }

export const CORES = 4, GOOD = 200_000; // customers' packets per second
/** Microseconds of CPU per packet. */
export const COST = { driver: 0.1, build: 0.9, rule: 0.02, lookup: 0.1, app: 4 };

export const PLACES: Record<Place, { name: string; note: string }> = {
  app: { name: "The service", note: "reads it, then ignores it" },
  rules: { name: "Firewall, a rule each", note: "one comparison after another" },
  set: { name: "Firewall, one set", note: "one lookup" },
  generic: { name: "XDP, generic mode", note: "any driver, after the sk_buff" },
  xdp: { name: "XDP in the driver", note: "before the sk_buff" },
};
export const PLACE_IDS = Object.keys(PLACES) as Place[];

/** Stations of a packet with their cost. A bad one stops where it is dropped. */
export function stations(s: Setup, bad: boolean): { name: string; us: number }[] {
  const { driver, build, rule, lookup, app } = COST;
  const out = [{ name: "driver", us: driver }];
  if (s.place === "xdp") { out.push({ name: "map lookup", us: lookup }); if (bad) return out; }
  out.push({ name: "sk_buff", us: build });
  if (s.place === "generic") { out.push({ name: "map lookup", us: lookup }); if (bad) return out; }
  if (s.place === "set") { out.push({ name: "map lookup", us: lookup }); if (bad) return out; }
  // A bad packet stops at the rule that fits, on average in the middle of the list.
  if (s.place === "rules") { out.push({ name: `${bad ? s.count / 2 : s.count} rules`, us: rule * (bad ? s.count / 2 : s.count) }); if (bad) return out; }
  out.push({ name: "service", us: app });
  return out;
}
export const cost = (s: Setup, bad: boolean) => stations(s, bad).reduce((sum, x) => sum + x.us, 0);

export interface Result { flood: number; good: number; demand: number; served: number }
/** CPU demand in cores, and the share of customers' packets that get through. */
export function run(s: Setup): Result {
  const flood = s.flood * cost(s, true), good = (GOOD * cost(s, false)) / 1e6;
  const demand = flood + good;
  return { flood, good, demand, served: Math.min(1, CORES / demand) };
}

export type Guess = "helps" | "same" | "worse";
export interface State { guess: Guess | null; setup: Setup; tried: string[] }
export type Action = { type: "guess"; value: Guess } | { type: "set"; value: Partial<Setup> } | { type: "reset" };
export const START: Setup = { place: "rules", count: 10, flood: 2 };
export const key = (s: Setup) => `${s.place}-${s.count}-${s.flood}`;
export const init = (): State => ({ guess: null, setup: START, tried: [] });
export const revealed = (s: State) => s.tried.some((k) => k.startsWith("rules-5000") && !k.endsWith("-0"));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "set": {
      const setup = { ...s.setup, ...a.value }, k = key(setup);
      return { ...s, setup, tried: s.tried.includes(k) ? s.tried : [...s.tried, k] };
    }
    case "reset": return init();
  }
}

export function explain(s: Setup): string {
  const r = run(s);
  if (s.flood === 0) return r.demand > CORES ? `Without any flood the ${s.count.toLocaleString("en-US")} rules alone need ${r.demand.toFixed(1)} cores.` : "No flood. The host is calm.";
  if (s.place === "rules" && s.count === 5000) return "Every packet is compared with thousands of rules. The firewall is now the load.";
  if (s.place === "app") return "Every bad packet makes the whole way up. Ignoring it at the end saves nothing.";
  if (s.place === "generic") return "The kernel builds its structure for every packet, and only then asks the program. Most of the cost is spent by then.";
  if (s.place === "xdp") return "A bad packet costs a short look in the driver. Nothing was built for it.";
  return r.served < 1 ? "The lookup is quick. Building a structure for every packet is not, and that comes first." : "The bad packets get as far as the firewall. The host can afford that at this rate.";
}
