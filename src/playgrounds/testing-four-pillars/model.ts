// Purpose. After this, the reader can answer: "Is this test worth keeping, and if not, which one
// thing would I have to fix?"
//
// The model: six tests of one feature, applying a coupon at checkout. Each comes with evidence: which
// of four bugs it caught, which of four refactorings it survived, how long it takes to report, and
// what it takes to set up. The reader scores each test from 0 to 4 on the four pillars, then sees the
// score the evidence gives. A test's value is the product of the four scores, as fractions; the
// average is shown beside it, because the average hides a zero. A repair bench lets the reader spend
// two afternoons raising pillars, so they find out that only the zero matters.
//
// The evidence is a worked example, not a measurement, and the scoring bands below are ours. The
// product is a way to reason about a test, not a number to report.

export type Pillar = "protect" | "resist" | "fast" | "upkeep";
export const PILLARS: Pillar[] = ["protect", "resist", "fast", "upkeep"];
export const PILLAR_NAME: Record<Pillar, string> = {
  protect: "Protection against regressions",
  resist: "Resistance to refactoring",
  fast: "Fast feedback",
  upkeep: "Maintainability",
};
export const SHORT: Record<Pillar, string> = { protect: "Protects", resist: "Resists", fast: "Fast", upkeep: "Upkeep" };
export type Level = 0 | 1 | 2 | 3 | 4;
export const LEVELS: Level[] = [0, 1, 2, 3, 4];
export type Scores = Record<Pillar, Level>;

export const BUGS = ["percent rounds the wrong way", "coupon bigger than the cart", "expired coupon accepted", "coupon not saved on the order"] as const;
export const REFACTORINGS = ["rename a helper", "move the discount into Cart", "swap the database query", "restyle the checkout page"] as const;

export type TestId = "rules" | "calls" | "getter" | "http" | "browser" | "staging";
export interface TestCase {
  id: TestId; name: string; what: string;
  caught: number[]; // indexes into BUGS
  survived: number[]; // indexes into REFACTORINGS
  /** Seconds until this test reports, from the moment the code is pushed. */
  seconds: number;
  time: string;
  /** Lines of setup code. */
  setupLines: number;
  setup: string;
  verdict: string;
}

export const TESTS: TestCase[] = [
  {
    id: "calls", name: "Call-order test", what: "Mocks the repository, the clock and the discount helper, and checks which were called, in which order.",
    caught: [0, 1, 3], survived: [], seconds: 0.005, time: "5 ms", setupLines: 45, setup: "45 lines of mock setup",
    verdict: "It catches bugs and it is fast, but every refactoring turns it red. After a few false alarms people edit it until it passes, and then it catches nothing.",
  },
  {
    id: "getter", name: "Getter test", what: "Creates a coupon with code SPRING10 and checks that coupon.code is SPRING10.",
    caught: [], survived: [0, 1, 2, 3], seconds: 0.001, time: "1 ms", setupLines: 1, setup: "1 line",
    verdict: "Perfect on three pillars, and no bug could make it fail. There is no rule behind it to protect, so delete it.",
  },
  {
    id: "rules", name: "Discount rules table", what: "Calls discount(cart, coupon) with a table of carts and coupons and checks the amounts.",
    caught: [0, 1, 2], survived: [0, 1, 2, 3], seconds: 0.005, time: "5 ms", setupLines: 6, setup: "6 lines, one row per rule",
    verdict: "Strong on all four. It cannot see whether the coupon was saved, so it needs one test above it that can.",
  },
  {
    id: "http", name: "Checkout through the API", what: "Posts a checkout with a coupon to the service, with a real database, and reads the order back.",
    caught: [0, 1, 2, 3], survived: [0, 1, 2, 3], seconds: 3, time: "3 s", setupLines: 20, setup: "20 lines",
    verdict: "Slower, and it gives up nothing else. Worth having for the main path, too slow for every rounding case.",
  },
  {
    id: "browser", name: "Browser checkout", what: "Opens the shop in a browser, fills a cart, types the coupon and pays.",
    caught: [0, 1, 2, 3], survived: [0, 1, 2, 3], seconds: 45, time: "45 s", setupLines: 140, setup: "140 lines of page steps",
    verdict: "Low, but above zero. Keep one or two for paths only a browser can check, and do not write one per coupon rule.",
  },
  {
    id: "staging", name: "Nightly staging check", what: "Runs at 02:00 against staging, with a coupon that someone created by hand, and reads the order total.",
    caught: [0, 1, 2, 3], survived: [0, 1, 2, 3], seconds: 36_000, time: "next morning", setupLines: 120, setup: "a 120-line script and a wiki page",
    verdict: "It catches everything, the day after the merge. By then the change is live or buried under other changes, so nobody can act on it in time.",
  },
];
export const testById = (id: TestId) => TESTS.find((t) => t.id === id)!;

/** The scoring bands. */
export function scoresFor(t: TestCase): Scores {
  const fast: Level = t.seconds <= 0.1 ? 4 : t.seconds <= 1 ? 3 : t.seconds <= 10 ? 2 : t.seconds <= 600 ? 1 : 0;
  const upkeep: Level = t.setupLines <= 10 ? 4 : t.setupLines <= 25 ? 3 : t.setupLines <= 60 ? 2 : t.setupLines <= 200 ? 1 : 0;
  return { protect: t.caught.length as Level, resist: t.survived.length as Level, fast, upkeep };
}

export const average = (s: Scores) => PILLARS.reduce((n, p) => n + s[p], 0) / 4;
/** Product of the four scores as fractions of 4, in percent. */
export const value = (s: Scores) => (100 * PILLARS.reduce((n, p) => n * s[p], 1)) / 256;
export const pct = (v: number) => (v === 0 ? "0%" : v < 10 ? `${v.toFixed(1)}%` : `${Math.round(v)}%`);

// ---------------------------------------------------------------- state

export const AFTERNOONS = 2;
export type Rank = "average" | "value";
export type Predict = Pillar;
export const PREDICT_ANSWER: Predict = "resist";

export interface State {
  selected: TestId;
  guesses: Partial<Record<TestId, Partial<Scores>>>;
  /** Tests whose real scores are shown, in the order they were revealed. */
  revealed: TestId[];
  /** Tests the reader scored themselves (all four dials) before the reveal. */
  scored: TestId[];
  /** Pillars raised by one level on the repair bench. */
  bench: Partial<Record<TestId, Pillar[]>>;
  rank: Rank;
  predict: Predict | null;
}

export type Action =
  | { type: "select"; test: TestId }
  | { type: "score"; pillar: Pillar; level: Level }
  | { type: "reveal" }
  | { type: "revealAll" }
  | { type: "improve"; pillar: Pillar }
  | { type: "undo" }
  | { type: "rank"; by: Rank }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ selected: "calls", guesses: {}, revealed: [], scored: [], bench: {}, rank: "average", predict: null });

export const guessDone = (st: State, id = st.selected) => PILLARS.every((p) => st.guesses[id]?.[p] !== undefined);

/** A test's scores after the reader's repairs. */
export function repaired(st: State, id: TestId): Scores {
  const s = { ...scoresFor(testById(id)) };
  for (const p of st.bench[id] ?? []) s[p] = Math.min(4, s[p] + 1) as Level;
  return s;
}

export function step(st: State, a: Action): State {
  const id = st.selected;
  switch (a.type) {
    case "reset": return init();
    case "predict": return { ...st, predict: a.value };
    case "select": return { ...st, selected: a.test };
    case "rank": return { ...st, rank: a.by };
    case "score":
      if (st.revealed.includes(id)) return st;
      return { ...st, guesses: { ...st.guesses, [id]: { ...st.guesses[id], [a.pillar]: a.level } } };
    case "reveal":
      if (st.revealed.includes(id)) return st;
      return { ...st, revealed: [...st.revealed, id], scored: guessDone(st) ? [...st.scored, id] : st.scored };
    case "revealAll":
      return { ...st, revealed: [...st.revealed, ...TESTS.map((t) => t.id).filter((t) => !st.revealed.includes(t))] };
    case "improve": {
      const done = st.bench[id] ?? [];
      if (!st.revealed.includes(id) || done.length >= AFTERNOONS || repaired(st, id)[a.pillar] === 4) return st;
      return { ...st, bench: { ...st.bench, [id]: [...done, a.pillar] } };
    }
    case "undo": return { ...st, bench: { ...st.bench, [id]: [] } };
  }
}

/** The best value two afternoons can buy, and how. */
export function bestRepair(id: TestId): { pillars: Pillar[]; value: number } {
  let best = { pillars: [] as Pillar[], value: -1 };
  const start = scoresFor(testById(id));
  for (const p of PILLARS) for (const q of PILLARS) {
    const s = { ...start };
    if (s[p] === 4) continue;
    s[p]++;
    if (s[q] === 4) continue;
    s[q]++;
    if (value(s) > best.value) best = { pillars: [p, q], value: value(s) };
  }
  return best;
}

export function ranking(st: State): { id: TestId; average: number; value: number }[] {
  const rows = st.revealed.map((id) => ({ id, average: average(scoresFor(testById(id))), value: value(scoresFor(testById(id))) }));
  const order = TESTS.map((t) => t.id);
  return rows.sort((a, b) => b[st.rank] - a[st.rank] || order.indexOf(a.id) - order.indexOf(b.id));
}

/** Of the dials the reader set, how many matched the evidence exactly. */
export function accuracy(st: State): { exact: number; of: number } {
  let exact = 0;
  for (const id of st.scored) for (const p of PILLARS) if (st.guesses[id]![p] === scoresFor(testById(id))[p]) exact++;
  return { exact, of: st.scored.length * 4 };
}

export const predictRevealed = (st: State) => (st.bench.calls ?? []).length === AFTERNOONS;
