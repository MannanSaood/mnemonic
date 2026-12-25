// Where the bugs get through: 100 bugs of five kinds pass the checks that the reader pays for.
//
// After this, the reader can answer: reviews and unit tests are in place and bugs still get through.
// Is it better to do more of the same or to add another kind of check?
//
// Every check has a rate for each kind of bug (made-up numbers, see the note in the view). For a kind
// with n bugs it finds the round(rate × n) bugs that come first in its own fixed order, so two checks
// overlap by chance and not by plan. "More" of a check raises its rates a little, because the same
// people and the same method look in the same places. The reader can pay for FOUR checks.
// Plain state + a pure step function, so it can be tested without a browser.

export const KINDS = [
  { id: "edge", name: "Edge cases", n: 30, eg: "100 split into 3" },
  { id: "misuse", name: "Wrong use", n: 20, eg: "euros passed as cents" },
  { id: "intent", name: "Misunderstood", n: 20, eg: "fee taken twice" },
  { id: "race", name: "Timing", n: 10, eg: "two clicks, two payments" },
  { id: "world", name: "Real conditions", n: 20, eg: "slow with real data" },
] as const;
export type Kind = (typeof KINDS)[number]["id"];
export const TOTAL = KINDS.reduce((s, k) => s + k.n, 0);

export const CHECKS = {
  review: { name: "Review", what: "a colleague reads the change", rate: { edge: 0.3, misuse: 0.3, intent: 0.6, race: 0.2, world: 0.1 } },
  review2: { name: "Second reviewer", what: "another colleague reads it too", rate: { edge: 0.2, misuse: 0.2, intent: 0.3, race: 0.1, world: 0.05 } },
  unit: { name: "Unit tests", what: "examples that the author thought of", rate: { edge: 0.5, misuse: 0.3, intent: 0.1, race: 0, world: 0 } },
  unit2: { name: "Twice as many unit tests", what: "more examples by the same author", rate: { edge: 0.2, misuse: 0.1, intent: 0.05, race: 0, world: 0 } },
  types: { name: "Types and analysers", what: "a tool reads all of the code", rate: { edge: 0.1, misuse: 0.85, intent: 0, race: 0.3, world: 0 } },
  random: { name: "Random inputs", what: "a rule checked on thousands of inputs", rate: { edge: 0.85, misuse: 0.1, intent: 0, race: 0.1, world: 0 } },
  canary: { name: "A small share of real traffic", what: "1% of the users get it first", rate: { edge: 0.2, misuse: 0.2, intent: 0.3, race: 0.3, world: 0.8 } },
} as const satisfies Record<string, { name: string; what: string; rate: Record<Kind, number> }>;
export type Check = keyof typeof CHECKS;
export const ALL = Object.keys(CHECKS) as Check[];
export const START: Check[] = ["review", "unit"];
export const MAX = 4;
export type Prediction = "tests" | "reviewer" | "other";

/** The bugs of a kind in the order in which a check would find them. Fixed for each pair. */
function orderOf(check: Check, kind: number): number[] {
  let seed = (ALL.indexOf(check) + 1) * 7919 + (kind + 1) * 104729;
  const next = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 2 ** 24;
  const list = Array.from({ length: KINDS[kind].n }, (_, i) => i);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
export const finds = (check: Check, kind: number): number[] => orderOf(check, kind).slice(0, Math.round(CHECKS[check].rate[KINDS[kind].id] * KINDS[kind].n));

/** For each kind, for each bug: the first check that finds it, or null when it reaches the users. */
export function run(checks: Check[]): (Check | null)[][] {
  return KINDS.map((k, kind) => {
    const by: (Check | null)[] = Array(k.n).fill(null);
    for (const c of ALL.filter((x) => checks.includes(x))) for (const i of finds(c, kind)) by[i] ??= c;
    return by;
  });
}
export const escaped = (checks: Check[]) => run(checks).flat().filter((x) => x === null).length;
/** How many more bugs a check would find on top of the others. */
export const gain = (checks: Check[], c: Check) => escaped(checks.filter((x) => x !== c)) - escaped([...checks, c]);
export const BEST = ((): Check[] => {
  let best: Check[] = [];
  for (let m = 0; m < 2 ** ALL.length; m++) { const set = ALL.filter((_, i) => (m >> i) & 1); if (set.length <= MAX && escaped(set) < (best.length ? escaped(best) : 1e9)) best = set; }
  return best;
})();

export interface State { on: Check[]; changed: boolean; prediction: Prediction | null }
export const init = (): State => ({ on: [...START], changed: false, prediction: null });
export type Action = { type: "predict"; value: Prediction } | { type: "toggle"; check: Check } | { type: "reset" };
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.changed ? s : { ...s, prediction: a.value };
    case "toggle":
      if (s.on.includes(a.check)) return { ...s, on: s.on.filter((x) => x !== a.check), changed: true };
      return s.on.length >= MAX ? s : { ...s, on: [...s.on, a.check], changed: true };
    case "reset": return init();
  }
}

export function summary(s: State): string {
  if (!s.changed) return "";
  const left = escaped(s.on), by = run(s.on);
  if (!s.on.length) return `Without checks all ${TOTAL} bugs reach your users.`;
  const worst = KINDS.map((k, i) => ({ name: k.name.toLowerCase(), n: by[i].filter((x) => x === null).length })).reduce((a, b) => (b.n > a.n ? b : a));
  const least = s.on.map((c) => ({ c, g: gain(s.on, c) })).reduce((a, b) => (b.g < a.g ? b : a));
  const head = `Your ${s.on.length === 1 ? "check lets" : `${s.on.length} checks let`} ${left} of ${TOTAL} bugs through. Most of them are of the kind "${worst.name}" (${worst.n}). `;
  if (s.on.length < 3) return `${head}Add a check that looks where the others do not.`;
  return left <= escaped(BEST)
    ? `${head}No other ${MAX} do better. Each of yours looks at something that the others miss.`
    : `${head}"${CHECKS[least.c].name}" finds only ${least.g} that nothing else finds. Trade it for a check that is good at your most common kind.`;
}
