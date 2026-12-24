// The append bill: two growable buffers take the same appends and grow by different rules.
//
// After this, the reader can answer: why are a million appends cheap when a full buffer doubles,
// although one of them copies half a million items, and why does growing by a fixed number of
// slots, however large, never get there?
//
// Both buffers start with 8 slots. An append into a free slot writes one item. An append into a
// full buffer first moves every item to a larger block. The fixed buffer adds `chunk` slots, the
// other multiplies its capacity by `factor` (rounded up).
// Cost is counted in items copied, which is exact; no time is claimed.
// The bank is the accounting method: every append pays a flat price, one unit covers its own
// write, the rest is saved, and a copy withdraws one unit per item moved.
// Plain state + a pure step function, so it can be tested without a browser.

export const START_CAP = 8;
export const MAX_N = 1_000_000;
export const TARGETS = [1_000, 10_000, 100_000, 1_000_000] as const;
export const CHUNKS = [8, 1_000, 10_000] as const;
export const FACTORS = [2, 1.5, 1.25] as const;
export const PRICES = [2, 3, 4, 6] as const;

export type Policy = { kind: "add"; chunk: number } | { kind: "mul"; factor: number };
export interface Grow { at: number; copied: number; cap: number } // `at` is the append that found it full

export interface Run {
  cap: number;
  grows: Grow[];
  copied: number;
  average: number; // items copied per append
  worst: number; // most items copied by one append
  spare: number;
  last: number; // items copied by the latest append
}

const nextCap = (cap: number, p: Policy) => (p.kind === "add" ? cap + p.chunk : Math.ceil(cap * p.factor));

const memo = new Map<string, Run>();
export function run(p: Policy, n: number, reserve = 0): Run {
  const key = `${p.kind}:${p.kind === "add" ? p.chunk : p.factor}:${n}:${reserve}`;
  const hit = memo.get(key);
  if (hit) return hit;
  let cap = Math.max(START_CAP, reserve), copied = 0, worst = 0;
  const grows: Grow[] = [];
  while (cap < n) {
    const from = cap;
    cap = nextCap(cap, p);
    copied += from;
    worst = Math.max(worst, from);
    grows.push({ at: from + 1, copied: from, cap });
  }
  const tail = grows[grows.length - 1];
  const r = { cap, grows, copied, average: n ? copied / n : 0, worst, spare: cap - n, last: tail && tail.at === n ? tail.copied : 0 };
  if (memo.size > 300) memo.clear();
  memo.set(key, r);
  return r;
}

/** Balance after n appends at a flat price, and the lowest balance on the way there. */
export function bank(r: Run, n: number, price: number): { balance: number; lowest: number; brokeAt: number | null } {
  let copied = 0, lowest = 0, brokeAt: number | null = null;
  for (const g of r.grows) {
    copied += g.copied;
    const b = (price - 1) * g.at - copied;
    if (b < 0 && brokeAt === null) brokeAt = g.at;
    lowest = Math.min(lowest, b);
  }
  return { balance: (price - 1) * n - copied, lowest, brokeAt };
}

export type Prediction = "1" | "50" | "500";
export type ChallengeId = "spike" | "bigger" | "none" | "price";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "spike", text: "Find a single append that copies more than 500,000 items while the average stays near 1." },
  { id: "bigger", text: "Give the fixed buffer steps of 10,000 and check at 1,000,000 whether its average has settled." },
  { id: "price", text: "Set growth to 1.5× and find the lowest flat price that never overdraws its bank up to 1,000,000." },
  { id: "none", text: "Reach 1,000,000 appends with no copies at all." },
];

export interface State {
  n: number;
  chunk: number;
  factor: number;
  price: number;
  reserve: boolean;
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<ChallengeId, boolean>;
}

export const init = (): State => ({
  n: 0, chunk: 1_000, factor: 2, price: 3, reserve: false, prediction: null, revealed: false,
  done: { spike: false, bigger: false, none: false, price: false },
});

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "append" }
  | { type: "full" } // append until the multiplying buffer has just grown
  | { type: "goto"; n: number }
  | { type: "chunk"; chunk: number }
  | { type: "factor"; factor: number }
  | { type: "price"; price: number }
  | { type: "reserve"; on: boolean }
  | { type: "reset" };

export const fixed = (s: State) => run({ kind: "add", chunk: s.chunk }, s.n, s.reserve ? MAX_N : 0);
export const scaled = (s: State) => run({ kind: "mul", factor: s.factor }, s.n, s.reserve ? MAX_N : 0);

function judge(s: State): State {
  const done = { ...s.done }, b = scaled(s);
  if (b.worst > 500_000 && b.average < 1.5) done.spike = true;
  if (s.n === MAX_N && !s.reserve && s.chunk === 10_000) done.bigger = true;
  if (s.n === MAX_N && s.reserve) done.none = true;
  if (s.n === MAX_N && !s.reserve && s.factor === 1.5 && s.price === 4) done.price = true;
  return { ...s, done, revealed: s.revealed || (s.n === MAX_N && !s.reserve) };
}

const has = (xs: readonly number[], x: number) => xs.includes(x);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "append": return judge({ ...s, n: Math.min(MAX_N, s.n + 1) });
    // The buffer next grows on the append after its last free slot.
    case "full": return judge({ ...s, n: Math.min(MAX_N, scaled(s).cap + 1) });
    case "goto": return a.n >= 0 && a.n <= MAX_N ? judge({ ...s, n: Math.floor(a.n) }) : s;
    case "chunk": return has(CHUNKS, a.chunk) ? judge({ ...s, chunk: a.chunk }) : s;
    case "factor": return has(FACTORS, a.factor) ? judge({ ...s, factor: a.factor }) : s;
    case "price": return has(PRICES, a.price) ? judge({ ...s, price: a.price }) : s;
    case "reserve": return judge({ ...s, reserve: a.on });
    case "reset": return init();
  }
}

const n0 = (x: number) => x.toLocaleString("en");
export function big(x: number): string {
  if (x < 1e6) return n0(Math.round(x));
  return x < 1e9 ? `${(x / 1e6).toPrecision(3)} million` : `${(x / 1e9).toPrecision(3)} billion`;
}
export const avg = (x: number) => (x === 0 ? "0" : x < 10 ? x.toFixed(2) : n0(Math.round(x)));

/** What the latest append did, in both buffers. */
export function latest(s: State): string {
  if (!s.n) return "Nothing appended yet. Both buffers have 8 free slots.";
  const one = (r: Run) => (r.last ? `found its buffer full and copied ${n0(r.last)} items first` : "wrote one item into a free slot");
  return `Append number ${n0(s.n)}: the fixed buffer ${one(fixed(s))}; the ${s.factor}× buffer ${one(scaled(s))}.`;
}

/** The closing sentence, from the reader's own settings. */
export function summary(s: State): string {
  const f = fixed(s), m = scaled(s);
  if (s.reserve) return `You reserved ${n0(MAX_N)} slots first, so ${n0(s.n)} appends copied nothing in either buffer. When you know the count, there is no growth to pay for.`;
  const tail = s.n >= 10_000
    ? ` Ten times more appends would take the fixed buffer to about ${avg(run({ kind: "add", chunk: s.chunk }, s.n * 10).average)} copies each and leave the other near ${avg(run({ kind: "mul", factor: s.factor }, s.n * 10).average)}.`
    : "";
  return `Over ${n0(s.n)} appends, growing by ${n0(s.chunk)} slots copied ${big(f.copied)} items, ${avg(f.average)} per append. Growing by ${s.factor}× copied ${big(m.copied)}, ${avg(m.average)} per append, although one single append copied ${n0(m.worst)}.${tail}`;
}
