// A million payout records need a check number. The Go version does it in place, the C version is
// three times as fast and has to be reached through a crossing. The reader picks the check and the
// number of records per call.
//
// Purpose. After this, the reader can answer: "When does calling a faster C function pay off?"
// When each trip carries enough work, because the crossing has a fixed price.
//
// Round figures chosen for the model: 40 ns for a crossing, 1 ns to put a record into a batch.

export const RECORDS = 1_000_000;
export const CROSS = 40;
export const PACK = 1;
export type Check = "sum" | "heavy";
export const CHECKS: Record<Check, { name: string; c: number; go: number }> = {
  sum: { name: "check digit", c: 5, go: 15 },
  heavy: { name: "signature", c: 2000, go: 6000 },
};
export const BATCHES = [1, 2, 5, 10, 100, 1000] as const;
export type Batch = (typeof BATCHES)[number];

export interface Setting { check: Check; batch: Batch }
/** All times in ns. `each` is for one record, the others for all of them. */
export interface Cost { calls: number; cross: number; pack: number; work: number; total: number; each: number; go: number }

export function cost({ check, batch }: Setting): Cost {
  const calls = RECORDS / batch, { c, go } = CHECKS[check];
  const cross = calls * CROSS, pack = batch === 1 ? 0 : RECORDS * PACK, work = RECORDS * c;
  const total = cross + pack + work;
  return { calls, cross, pack, work, total, each: total / RECORDS, go: RECORDS * go };
}
export const cWins = (s: Setting) => { const k = cost(s); return k.total < k.go; };
/** Smallest offered batch with which C beats Go. */
export const breakEven = (check: Check): Batch => BATCHES.find((batch) => cWins({ check, batch }))!;

export type Guess = "c" | "same" | "go";
export const ANSWER: Guess = "go";
export interface State extends Setting { guess: Guess | null; tried: Setting[] }
export type Action =
  | { type: "guess"; guess: Guess } | { type: "check"; check: Check } | { type: "batch"; batch: Batch }
  | { type: "run" } | { type: "reset" };
export const init = (): State => ({ check: "sum", batch: 1, guess: null, tried: [] });
export const same = (a: Setting, b: Setting) => a.check === b.check && a.batch === b.batch;
export const isRun = (s: State) => s.tried.some((t) => same(t, s));
export const revealed = (s: State) => s.tried.some((t) => t.check === "sum" && t.batch === 1);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "check": return { ...s, check: a.check };
    case "batch": return { ...s, batch: a.batch };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { check: s.check, batch: s.batch }].slice(-8) };
    case "reset": return init();
  }
}

export const fmt = (ns: number) => {
  const [v, u] = ns >= 1e9 ? [ns / 1e9, "s"] : ns >= 1e6 ? [ns / 1e6, "ms"] : ns >= 1e3 ? [ns / 1e3, "µs"] : [ns, "ns"];
  return `${v >= 100 ? Math.round(v) : Number(v.toFixed(2))} ${u}`;
};

export function verdict(s: Setting): { good: boolean; text: string } {
  const k = cost(s), share = Math.round((k.cross / k.total) * 100);
  if (!cWins(s)) return { good: false, text: `Go wins, ${fmt(k.go)} against ${fmt(k.total)}. ${share}% of the C version's time goes into crossings.` };
  if (s.batch === 1) return { good: true, text: `C wins without batching, ${fmt(k.total)} against ${fmt(k.go)}. A crossing of ${CROSS} ns hardly shows next to ${fmt(CHECKS[s.check].c)} of work.` };
  return { good: true, text: `C wins, ${fmt(k.total)} against ${fmt(k.go)}. ${s.batch} records share one crossing, so each of them pays ${fmt(CROSS / s.batch)} for it.` };
}
