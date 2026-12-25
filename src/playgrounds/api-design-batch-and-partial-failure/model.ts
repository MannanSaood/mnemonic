// After this, the reader can answer: what must a batch reply say so that a client can finish the
// job, and how large may one batch be?
export type Rule = "stop" | "atomic" | "each";
/** ms for one call on the way, and for each row */
export const TRIP = 115;
export const ROW = 5;
export const LIMIT = 10_000;
export const SIZES = [1, 10, 50, 100, 250, 500, 1000, 2500];

export interface State { rule: Rule; rows: number; size: number; bad: number; rounds: number; prediction: string | null; sawStop: boolean }
export type Action =
  | { type: "predict"; value: string }
  | { type: "rule"; value: Rule }
  | { type: "rows"; value: number }
  | { type: "size"; index: number }
  | { type: "bad"; value: number }
  | { type: "send" }
  | { type: "reset" };
export const init = (): State => ({ rule: "stop", rows: 100, size: 100, bad: 3, rounds: 0, prediction: null, sawStop: false });

/** Positions of the wrong rows. The first one is always row 42. */
export const badRows = (rows: number, bad: number): number[] =>
  [41, ...[0.66, 0.9, 0.95, 0.98].map((f) => Math.floor(rows * f))].slice(0, bad);

export interface Round { calls: number; sent: number; ms: number; saved: number; wrong: number; old: number; doubt: number; failedCalls: number; reply: string; repaired: number }
export interface Result { rounds: Round[]; cells: ("saved" | "wrong" | "old" | "doubt" | "idle")[]; done: boolean; calls: number; sent: number; ms: number; last: Round | null }

export function simulate(rule: Rule, rows: number, size: number, bad: number, rounds: number): Result {
  const wrong = new Set(badRows(rows, bad)), saved = new Uint8Array(rows), doubt = new Uint8Array(rows);
  let open: number[][] = [];
  for (let i = 0; i < rows; i += size) open.push(Array.from({ length: Math.min(size, rows - i) }, (_, k) => i + k));
  const log: Round[] = [];
  for (let n = 0; n < rounds && open.length; n++) {
    let sent = 0, ms = 0, failedCalls = 0, late = 0;
    const again: number[][] = [], repair: number[] = [];
    for (const batch of open) {
      sent += batch.length;
      const first = batch.findIndex((r) => wrong.has(r));
      const work = rule === "stop" && first >= 0 ? first + 1 : batch.length;
      if (TRIP + ROW * work > LIMIT) { ms += LIMIT; late++; failedCalls++; batch.forEach((r) => { doubt[r] = 1; }); again.push(batch); continue; }
      ms += TRIP + ROW * work;
      if (first < 0) { batch.forEach((r) => { saved[r] = 1; }); continue; }
      if (rule === "each") {
        const left = batch.filter((r) => wrong.has(r));
        batch.forEach((r) => { if (!wrong.has(r)) saved[r] = 1; });
        repair.push(...left); again.push(left);
      } else {
        failedCalls++;
        if (rule === "stop") batch.slice(0, first).forEach((r) => { saved[r] = 1; });
        repair.push(batch[first]); again.push(batch);
      }
    }
    let s = 0, w = 0, o = 0, d = 0;
    for (let r = 0; r < rows; r++) { if (doubt[r]) d++; else if (saved[r]) s++; else if (wrong.has(r)) w++; else o++; }
    const reply = late ? "no reply within 10 seconds" : !again.length ? "200, all saved"
      : rule === "each" ? `200, failed: ${repair.length}, each with its number and reason`
        : `422, "price must be above zero" (${failedCalls} ${failedCalls === 1 ? "call" : "calls"})`;
    log.push({ calls: open.length, sent, ms, saved: s, wrong: w, old: o, doubt: d, failedCalls, reply, repaired: repair.length });
    if (n < rounds - 1) repair.forEach((r) => wrong.delete(r)); // corrected before the next round
    open = again;
  }
  const last = log.at(-1) ?? null, per = rows / 100;
  const cells = Array.from({ length: 100 }, (_, c): Result["cells"][number] => {
    if (!last) return "idle";
    let k: Result["cells"][number] = "saved";
    for (let r = Math.floor(c * per); r < Math.floor((c + 1) * per); r++) {
      if (doubt[r]) return "doubt";
      if (!saved[r]) { if (wrong.has(r)) return "wrong"; k = "old"; }
    }
    return k;
  });
  const sum = (f: (r: Round) => number) => log.reduce((a, r) => a + f(r), 0);
  return { rounds: log, cells, done: log.length > 0 && !open.length, calls: sum((r) => r.calls), sent: sum((r) => r.sent), ms: sum((r) => r.ms), last };
}
export const result = (s: State) => simulate(s.rule, s.rows, s.size, s.bad, s.rounds);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "rule": return { ...s, rule: a.value, rounds: 0 };
    case "rows": return { ...s, rows: a.value, size: Math.min(s.size, a.value), rounds: 0 };
    case "size": return { ...s, size: Math.min(s.rows, SIZES[Math.max(0, Math.min(SIZES.length - 1, a.index))]), rounds: 0 };
    case "bad": return { ...s, bad: Math.max(0, Math.min(5, a.value)), rounds: 0 };
    case "send": return result(s).done ? s : { ...s, rounds: s.rounds + 1, sawStop: s.sawStop || (s.rule === "stop" && s.bad > 0) };
    case "reset": return init();
  }
}
