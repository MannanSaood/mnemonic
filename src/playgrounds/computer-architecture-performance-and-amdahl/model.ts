// Time-breakdown playground: four steps, one total, and a factor for each step.
//
// Purpose. After this, the reader can answer: "How much will this optimisation bring?" The total
// minus the step, plus the step's new time. The share of a step limits what it can bring.
//
// The steps run one after another. The reader can replace the times by those of a request of
// their own, and the goals that name 140 ms then turn into "30% less".

export const STEPS = ["price", "stock", "tax", "render"] as const;
export type Step = (typeof STEPS)[number];
export const NAMES: Record<Step, string> = { price: "work out prices", stock: "check the stock", tax: "call the tax service", render: "render the page" };
export const START: Record<Step, number> = { price: 10, stock: 40, tax: 90, render: 60 };
/** 0 stands for a step that is gone. */
export const FACTORS = [1, 1.5, 2, 3, 10, 0] as const;
export type Factor = (typeof FACTORS)[number];

export type Times = Record<Step, number>;
export type Factors = Record<Step, Factor>;
export const sum = (t: Times) => STEPS.reduce((n, s) => n + t[s], 0);
export const improved = (t: Times, f: Factors): Times => Object.fromEntries(STEPS.map((s) => [s, f[s] === 0 ? 0 : t[s] / f[s]])) as Times;
export const largest = (t: Times): Step => STEPS.reduce((a, b) => (t[b] > t[a] ? b : a));
/** The best total this step alone can give. */
export const limit = (t: Times, s: Step) => sum(t) - t[s];
export const speedup = (share: number, factor: number) => 1 / (1 - share + share / factor);

export type GoalId = "small" | "one" | "limit" | "twice" | "own";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "small", text: "Make the smallest step 10 times faster and look at the total." },
  { id: "one", text: "Take 30% off the total by changing one step." },
  { id: "limit", text: "Remove the largest step and see what is left." },
  { id: "twice", text: "Make the whole twice as fast." },
  { id: "own", text: "Type in the times of a request of your own." },
];
export interface State { times: Times; factors: Factors; goals: Record<GoalId, boolean> }
export type Action = { type: "factor"; step: Step; factor: Factor } | { type: "time"; step: Step; ms: number } | { type: "clear" } | { type: "reset" };
const none = (): Factors => ({ price: 1, stock: 1, tax: 1, render: 1 });
export const init = (): State => ({ times: START, factors: none(), goals: { small: false, one: false, limit: false, twice: false, own: false } });

function judge(s: State): State {
  const before = sum(s.times), after = sum(improved(s.times, s.factors)), changed = STEPS.filter((x) => s.factors[x] !== 1), goals = { ...s.goals };
  if (before <= 0) return s;
  const smallest = STEPS.reduce((a, b) => (s.times[b] < s.times[a] ? b : a));
  if (s.factors[smallest] === 10) goals.small = true;
  if (changed.length === 1 && after <= before * 0.7 + 1e-9) goals.one = true;
  if (s.factors[largest(s.times)] === 0) goals.limit = true;
  if (after <= before / 2) goals.twice = true;
  return { ...s, goals };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "factor": return judge({ ...s, factors: { ...s.factors, [a.step]: a.factor } });
    case "time": {
      const ms = Number.isFinite(a.ms) ? Math.min(100000, Math.max(0, Math.round(a.ms))) : 0;
      return { ...s, times: { ...s.times, [a.step]: ms }, factors: none(), goals: { ...s.goals, own: true } };
    }
    case "clear": return { ...s, factors: none() };
    case "reset": return init();
  }
}
