// Rust threads and channels playground: two workers send rows to one writer, and you schedule them.
//
// Purpose. After this, the reader can answer: "Who can touch a row after it is sent, and what
// makes the receiving loop end?" Sending moves the row, so reusing it is a compile error. The
// loop ends when every sender is gone and the queue is empty. Main's own sender counts, so
// forgetting to drop it leaves the program waiting for ever.
//
// The fourth way of sending is not Rust. It shows what the compile error prevents: the channel
// carries a pointer to a buffer that the worker writes to again.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Way = "new" | "reuse" | "clone" | "shared";
export type DropAt = "never" | "before" | "after";
export type Thread = "main" | "A" | "B";
export type Guess = "ends" | "waits" | "error";
export const ANSWER: Guess = "waits";

export const ROWS: Record<"A" | "B", string[]> = { A: ["101,420.00", "102,35.50"], B: ["201,99.00", "202,310.25"] };
export const TOTAL = 4;

export interface Worker { id: "A" | "B"; pc: number; /** what the worker's own variable holds */ buf: string | null }
export interface Item { from: "A" | "B"; /** the row that was sent */ sent: string; /** true: the text is read from the worker's buffer */ live: boolean }
export interface Written { sent: string; got: string }

/** A worker's program: write, send, write, send, finish. */
export const WORKER_STEPS = ["write", "send", "write", "send", "finish"] as const;
export const DONE = WORKER_STEPS.length;

export interface State {
  way: Way;
  dropAt: DropAt;
  workers: Worker[];
  queue: Item[];
  /** main still holds the tx it cloned for the workers */
  mainTx: boolean;
  main: "start" | "loop" | "waiting" | "ended";
  written: Written[];
  error: boolean;
  copies: number;
  note: string;
  guess: Guess | null;
  revealed: boolean;
  ends: { hung: number; ended: number };
  done: string[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "way"; way: Way }
  | { type: "dropAt"; dropAt: DropAt }
  | { type: "step"; thread: Thread }
  | { type: "finish" }
  | { type: "restart" }
  | { type: "reset" };

export const CHALLENGES = [
  { id: "hang", text: "Write all four rows and still never finish." },
  { id: "exit", text: "Make the loop end by itself." },
  { id: "early", text: "Drop main's sender while both workers are still running, and lose no row." },
  { id: "corrupt", text: "Leave Rust, and get a wrong row into the file." },
];

const fresh = () => ({
  workers: [{ id: "A", pc: 0, buf: null }, { id: "B", pc: 0, buf: null }] as Worker[],
  queue: [] as Item[], mainTx: true, main: "start" as State["main"], written: [] as Written[], error: false, copies: 0, note: "",
});
export const init = (): State => ({ way: "new", dropAt: "never", ...fresh(), guess: null, revealed: false, ends: { hung: 0, ended: 0 }, done: [] });

export const workerOf = (s: State, id: "A" | "B") => s.workers.find((w) => w.id === id)!;
/** Threads that still hold a sender. */
export const senders = (s: State): Thread[] => [...(s.mainTx ? (["main"] as Thread[]) : []), ...s.workers.filter((w) => w.pc < DONE).map((w) => w.id)];
/** What the writer would read from a queued item right now. */
export const textOf = (s: State, q: Item) => (q.live ? workerOf(s, q.from).buf! : q.sent);
/** Main waits for a row that nobody is left to send. */
export const hung = (s: State) => s.main === "waiting" && s.queue.length === 0 && s.workers.every((w) => w.pc === DONE) && s.mainTx;
export const wrong = (s: State) => s.written.filter((w) => w.got !== w.sent).length;

const add = (done: string[], id: string) => (done.includes(id) ? done : [...done, id]);
export const canStep = (s: State, t: Thread): boolean => {
  if (s.error) return false;
  if (t !== "main") return workerOf(s, t).pc < DONE;
  return s.main !== "ended" && !(s.main === "waiting" && s.queue.length === 0 && senders(s).length > 0);
};

function stepWorker(s: State, id: "A" | "B"): State {
  const w = workerOf(s, id);
  const op = WORKER_STEPS[w.pc];
  const put = (x: Worker, rest: Partial<State>): State => ({ ...s, workers: s.workers.map((y) => (y.id === id ? x : y)), ...rest });
  const next = { ...w, pc: w.pc + 1 };
  if (op === "write") {
    const row = ROWS[id][w.pc / 2];
    const over = s.queue.some((q) => q.live && q.from === id);
    return put({ ...next, buf: row }, { note: over ? `Worker ${id} writes ${row} into its buffer. A queued item points at the same buffer, so it changed too.` : `Worker ${id} builds the row ${row}.` });
  }
  if (op === "send") {
    const row = w.buf!;
    const item: Item = { from: id, sent: row, live: s.way === "shared" };
    const note = {
      new: `Worker ${id} sends ${row}. The row moved into the channel, and the worker's variable is dead.`,
      clone: `Worker ${id} sends a copy of ${row} and keeps its own.`,
      shared: `Worker ${id} sends a pointer to its buffer and keeps using the buffer.`,
      reuse: "",
    }[s.way];
    return put({ ...next, buf: s.way === "new" ? null : row }, { queue: [...s.queue, item], copies: s.copies + (s.way === "clone" ? 1 : 0), note });
  }
  // A thread's end does not free a buffer that a queued pointer still uses: a garbage collector keeps it.
  const left = senders(s).length - 1;
  return put(next, { note: `Worker ${id} is finished, and its sender is dropped. ${left} left.` });
}

function stepMain(s: State): State {
  if (s.main === "start" && s.dropAt === "before") {
    const running = s.workers.every((w) => w.pc < DONE);
    return { ...s, main: "loop", mainTx: false, note: `Main drops its own sender. ${senders(s).length - 1} left.`, done: running && s.way === "new" ? add(s.done, "early:try") : s.done };
  }
  if (s.queue.length > 0) {
    const [q, ...queue] = s.queue;
    const got = textOf(s, q);
    return { ...s, main: "loop", queue, written: [...s.written, { sent: q.sent, got }], note: got === q.sent ? `Main writes ${got} to the file.` : `Main writes ${got}. The worker sent ${q.sent}.` };
  }
  if (senders(s).length === 0) return { ...s, main: "ended", note: "The queue is empty and no sender is left, so the loop ends." };
  return { ...s, main: "waiting", note: "The queue is empty and a sender still exists, so main waits." };
}

function settle(before: State, s: State): State {
  const isHung = hung(s) && !hung(before);
  const ended = s.main === "ended" && before.main !== "ended";
  let done = s.done;
  if (isHung && s.written.length === TOTAL) done = add(done, "hang");
  if (ended) {
    done = add(done, "exit");
    if (done.includes("early:try") && s.written.length === TOTAL) done = add(done, "early");
  }
  if (wrong(s) > 0) done = add(done, "corrupt");
  if (isHung || ended) done = done.filter((d) => d !== "early:try");
  return { ...s, done, revealed: s.revealed || isHung, ends: { hung: s.ends.hung + (isHung ? 1 : 0), ended: s.ends.ended + (ended ? 1 : 0) } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess":
      return s.revealed ? s : { ...s, guess: a.guess };
    case "way":
      return a.way === s.way ? s : { ...s, ...fresh(), way: a.way, done: s.done.filter((d) => d !== "early:try") };
    case "dropAt":
      return a.dropAt === s.dropAt ? s : { ...s, ...fresh(), dropAt: a.dropAt, done: s.done.filter((d) => d !== "early:try") };
    case "step": {
      if (s.way === "reuse") return { ...s, error: true };
      if (!canStep(s, a.thread)) return s;
      return settle(s, a.thread === "main" ? stepMain(s) : stepWorker(s, a.thread));
    }
    case "finish": {
      if (s.way === "reuse") return { ...s, error: true };
      let x = s;
      for (let round = 0; round < 40 && x.main !== "ended" && !hung(x); round++)
        for (const thread of ["A", "B", "main"] as Thread[]) x = step(x, { type: "step", thread });
      return x;
    }
    case "restart":
      return { ...s, ...fresh(), done: s.done.filter((d) => d !== "early:try") };
    case "reset":
      return init();
  }
}
