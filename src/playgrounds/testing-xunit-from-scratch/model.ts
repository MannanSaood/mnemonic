// After this, the reader can answer: what does a test runner do around each test, and which wrong
// results appear when a part is missing? The five tests really run against a tiny queue with one
// real bug: pop returns the newest job and not the oldest.

export type Part = "catch" | "cleanup" | "fresh";
export const PARTS: Record<Part, { name: string; note: string }> = {
  catch: { name: "Catch each failure", note: "write it down and go on" },
  cleanup: { name: "Clean up in every case", note: "also after a failure" },
  fresh: { name: "A fresh object per test", note: "no queue is shared" },
};
export type On = Record<Part, boolean>;

/** The code under test, bug included. */
class Queue { jobs: string[] = []; push(j: string) { this.jobs.push(j); } pop() { return this.jobs.pop(); } get size() { return this.jobs.length; } }
interface World { folder: boolean; queue: Queue; events: string[] }

function equal(got: unknown, want: unknown, what: string) { if (got !== want) throw new Error(`${what} is ${got}, expected ${want}`); }
const setUp = (w: World) => { if (w.folder) throw new Error("the folder already exists"); w.folder = true; };
const tearDown = (w: World) => { w.folder = false; };

export interface TestCase { name: string; run: (w: World) => void }
/** Each test leaves the queue as its own steps leave it. */
export const TESTS: TestCase[] = [
  { name: "a new queue is empty", run: (w) => equal(w.queue.size, 0, "the size") },
  { name: "push adds one job", run: (w) => { w.queue.push("a"); equal(w.queue.size, 1, "the size"); w.queue.pop(); } },
  { name: "pop returns the oldest job", run: (w) => { w.queue.push("a"); w.queue.push("b"); equal(w.queue.pop(), "a", "the job"); } },
  { name: "two jobs make size two", run: (w) => { w.queue.push("a"); w.queue.push("b"); equal(w.queue.size, 2, "the size"); w.queue.pop(); w.queue.pop(); } },
  { name: "pop on an empty queue gives nothing", run: (w) => equal(w.queue.pop(), undefined, "the job") },
];
/** What each test says when it runs alone: the truth to compare with. */
export const TRUTH: Record<string, boolean> = Object.fromEntries(TESTS.map((t) => { try { t.run({ folder: false, queue: new Queue(), events: [] }); return [t.name, true]; } catch { return [t.name, false]; } }));

export type Verdict = "ok" | "bug" | "false" | "skipped";
export interface Line { name: string; verdict: Verdict; message: string }
export interface Report { lines: Line[]; folderLeft: boolean }

export function run(on: On, backwards = false): Report {
  const order = backwards ? [...TESTS].reverse() : TESTS;
  const w: World = { folder: false, queue: new Queue(), events: [] };
  const lines: Line[] = [];
  let stopped = false;
  for (const t of order) {
    if (stopped) { lines.push({ name: t.name, verdict: "skipped", message: "never ran" }); continue; }
    if (on.fresh) w.queue = new Queue();
    let problem: string | null = null, ready = false;
    try { setUp(w); ready = true; t.run(w); if (!on.cleanup) tearDown(w); } catch (e) { problem = (e as Error).message; }
    if (on.cleanup && ready) tearDown(w);
    lines.push(problem === null ? { name: t.name, verdict: "ok", message: "" } : { name: t.name, verdict: TRUTH[t.name] ? "false" : ready ? "bug" : "false", message: problem });
    if (problem !== null && !on.catch) stopped = true;
  }
  return { lines, folderLeft: w.folder };
}
export const count = (r: Report, v: Verdict) => r.lines.filter((l) => l.verdict === v).length;
/** The report equals the truth: only the real bug is red, and everything ran. */
export const honest = (r: Report) => count(r, "bug") === 1 && count(r, "false") === 0 && count(r, "skipped") === 0;

export interface State { on: On; backwards: boolean; ran: boolean; prediction: string | null; seen: { on: On; backwards: boolean }[] }
export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "toggle"; part: Part } | { type: "order" } | { type: "reset" };
export const init = (): State => ({ on: { catch: false, cleanup: false, fresh: false }, backwards: false, ran: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  const to = (x: State): State => (x.ran ? { ...x, seen: [...x.seen, { on: x.on, backwards: x.backwards }] } : x);
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return to({ ...s, ran: true });
    case "toggle": return to({ ...s, on: { ...s.on, [a.part]: !s.on[a.part] } });
    case "order": return to({ ...s, backwards: !s.backwards });
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "honest", text: "Get a report with exactly one failure, the real one, and all five tests run." },
  { id: "order", text: "Get the same report in both orders." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  const good = s.seen.filter((x) => honest(run(x.on, x.backwards)));
  return id === "honest" ? good.length > 0 : good.some((x) => x.backwards) && good.some((x) => !x.backwards);
}
