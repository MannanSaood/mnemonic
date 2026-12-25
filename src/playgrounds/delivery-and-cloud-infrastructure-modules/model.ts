// Twelve resources, and the borders between their states.
//
// After this, the reader can answer: what can a one-line change of a DNS record break? (Everything
// that shares its state.) And: why not one state for each resource? (Each link between two states
// is a value and an order that you keep by hand.)
//
// A small simulation. A run reads every resource of its state, and the time for one is the reader's
// own number. Pure state + step, tested in tests/delivery-and-cloud-infrastructure-modules.test.ts.

export type Team = "network" | "data" | "app";
export interface Res { id: string; name: string; team: Team; precious?: boolean; needs: string[] }
export const RES: Res[] = [
  { id: "net", name: "Network", team: "network", needs: [] },
  { id: "subnets", name: "Subnets", team: "network", needs: ["net"] },
  { id: "zone", name: "DNS zone", team: "network", needs: [] },
  { id: "record", name: "DNS record", team: "network", needs: ["zone", "balancer"] },
  { id: "orders", name: "Orders database", team: "data", precious: true, needs: ["subnets"] },
  { id: "refunds", name: "Refunds database", team: "data", precious: true, needs: ["subnets"] },
  { id: "files", name: "Invoice files", team: "data", precious: true, needs: [] },
  { id: "backup", name: "Backup store", team: "data", precious: true, needs: ["orders"] },
  { id: "balancer", name: "Load balancer", team: "app", needs: ["subnets"] },
  { id: "app", name: "Checkout app", team: "app", needs: ["orders", "queue", "balancer"] },
  { id: "queue", name: "Mail queue", team: "app", needs: [] },
  { id: "role", name: "Rights of the app", team: "app", needs: ["files"] },
];
export interface Change { id: string; name: string; touches: string; often: string; perYear: number }
export const CHANGES: Change[] = [
  { id: "dns", name: "Edit a DNS record", touches: "record", often: "every week", perYear: 50 },
  { id: "release", name: "Release the app", touches: "app", often: "twice a day", perYear: 500 },
  { id: "grow", name: "Make the orders database larger", touches: "orders", often: "once a year", perYear: 1 },
];
export type Border = Record<string, string>;
export type Preset = "one" | "pace" | "each";
export const STATES = ["A", "B", "C"];
export const preset = (p: Preset): Border => Object.fromEntries(RES.map((r) => [r.id,
  p === "one" ? "A" : p === "each" ? r.id : r.team === "network" ? "A" : r.team === "data" ? "B" : "C"]));

export interface Run { inReach: Res[]; precious: number; seconds: number; waiting: Team[] }
export function run(b: Border, c: Change, each: number): Run {
  const own = RES.find((r) => r.id === c.touches)!;
  const inReach = RES.filter((r) => b[r.id] === b[own.id]);
  const teams = [...new Set(inReach.map((r) => r.team))].filter((t) => t !== own.team);
  return { inReach, precious: inReach.filter((r) => r.precious).length, seconds: inReach.length * each, waiting: teams };
}
/** Values that have to be passed from one state to another. */
export const links = (b: Border) => RES.flatMap((r) => r.needs.map((n) => [n, r.id] as const)).filter(([x, y]) => b[x] !== b[y]).length;
export const states = (b: Border) => new Set(Object.values(b)).size;
/** Runs in a year that have the data in reach, although they do not concern it. */
export const riskyRuns = (b: Border) => CHANGES.filter((c) => c.id !== "grow" && run(b, c, 1).precious > 0).reduce((n, c) => n + c.perYear, 0);
export const goal = (b: Border) => riskyRuns(b) === 0 && links(b) <= 5;

export interface State { border: Border; preset: Preset | null; each: number; done: string[]; change: string | null; seenOne: boolean }
export type Action = { type: "preset"; value: Preset } | { type: "move"; id: string; to: string } | { type: "each"; value: number } | { type: "change"; id: string } | { type: "reset" };
export const init = (): State => ({ border: preset("one"), preset: "one", each: 5, done: [], change: null, seenOne: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "preset": return { ...s, border: preset(a.value), preset: a.value, done: [], change: null };
    case "move": {
      // from "one state each", the first move puts the rest into the split by pace
      const base = s.preset === "each" ? preset("pace") : s.border;
      return { ...s, border: { ...base, [a.id]: a.to }, preset: null };
    }
    case "each": return Number.isFinite(a.value) ? { ...s, each: Math.min(60, Math.max(1, Math.round(a.value))) } : s;
    case "change": return { ...s, change: a.id, done: [...new Set([...s.done, a.id])], seenOne: s.seenOne || states(s.border) === 1 };
  }
}
