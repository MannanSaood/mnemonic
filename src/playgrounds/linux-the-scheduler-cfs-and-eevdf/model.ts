// Purpose: after this, the reader can answer "A short request and a long computation share a CPU.
// Which setting decides how much each gets, and which decides how soon the request runs?"
// Insight: the weight sets the share. The length of a turn sets the deadline, and with it who goes
// first. A task that asks for short turns gets in early without getting more CPU.
//
// The model: one CPU, two report workers that always want it, and an API thread that wakes now and
// then with a request. It follows the rules of the kernel's fair scheduler since Linux 6.12: every
// task has a virtual runtime (CPU time divided by weight), the average of these is what a fair share
// would be, only tasks at or behind it may be picked, and the earliest virtual deadline wins. A
// running task keeps the CPU until its turn is over, unless a task with shorter turns wakes up.
// Simplified: no other CPUs, no cgroups, no cost for a switch, no timer tick, and the API thread
// carries nothing over from its last request.

export const WEIGHT: Record<number, number> = { 0: 1024, 5: 335, 10: 110, 19: 15 };
export const NICES = [0, 5, 10, 19] as const;
/** What the API thread asks for per turn. 3 ms is the default on 8 CPUs. */
export const TURNS = [3, 1] as const;
export const REQUESTS = [1, 8] as const;
export const WORKER_TURN = 3;
export const WORKERS = 3;
/** Every 97 ms, so that the requests hit the workers at different points of their turns. */
export const GAP = 97.3;
export const COUNT = 24;

export type Rule = "line" | "fair";
export type Guess = "sooner" | "same" | "later";
export interface Settings { nice: number; turn: number; request: number; rule: Rule }
export interface State extends Settings { prediction: Guess | null; ran: boolean }
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "run" }
  | { type: "nice"; value: number }
  | { type: "turn"; value: number }
  | { type: "request"; value: number }
  | { type: "rule"; value: Rule }
  | { type: "reset" };

export const init = (): State => ({ nice: 0, turn: 3, request: 1, rule: "fair", prediction: null, ran: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true, turn: 1 };
    case "nice": return { ...s, nice: a.value };
    case "turn": return { ...s, turn: a.value };
    case "request": return { ...s, request: a.value };
    case "rule": return { ...s, rule: a.value };
  }
}

interface Task { id: number; w: number; turn: number; v: number; deadline: number; ready: boolean; left: number }
export interface Slice { task: number; from: number; to: number }
export interface Served { at: number; started: number; done: number }
export interface Result { slices: Slice[]; served: Served[]; wait: number; finish: number; switches: number }
const EPS = 1e-6;

/** Task 0 is the API thread, the others are the workers. */
export function simulate(x: Settings): Result {
  const tasks: Task[] = [{ id: 0, w: 1024, turn: x.turn, v: 0, deadline: 0, ready: false, left: 0 }];
  for (let i = 1; i <= WORKERS; i++) tasks.push({ id: i, w: WEIGHT[x.nice], turn: WORKER_TURN, v: 0, deadline: 0, ready: true, left: Infinity });
  const v = (t: Task, ms: number) => (ms * 1024) / t.w;
  for (const t of tasks) t.deadline = v(t, t.turn);
  const average = () => { const r = tasks.filter((t) => t.ready); return r.reduce((n, t) => n + t.w * t.v, 0) / r.reduce((n, t) => n + t.w, 0); };
  const owed = (t: Task) => t.v <= average() + EPS;

  const slices: Slice[] = [], served: Served[] = [];
  const line: Task[] = tasks.slice(1);
  const api = tasks[0];
  let now = 0, next = 50, cur = null as Task | null, turnLeft = 0, protectedTurn = false;

  const pick = (): Task => {
    if (x.rule === "line") return line[0];
    if (cur?.ready && protectedTurn && owed(cur)) return cur;
    return tasks.filter((t) => t.ready && owed(t)).reduce((a, b) => (b.deadline < a.deadline - EPS ? b : a));
  };
  const run = (t: Task) => { if (t !== cur) { cur = t; turnLeft = t.turn; protectedTurn = true; } };

  while (served.length < COUNT || served.at(-1)!.done < 0) {
    if (now >= next - EPS && !api.ready) {
      served.push({ at: now, started: -1, done: -1 });
      api.v = average(); api.deadline = api.v + v(api, api.turn); api.ready = true; api.left = x.request;
      line.push(api);
      if (x.rule === "fair" && cur && cur !== api) {
        // A task with shorter turns may end the running turn: earlier deadline, or the other is ahead.
        if (api.turn < cur.turn && (api.deadline < cur.deadline || !owed(cur))) protectedTurn = false;
        run(pick());
      }
      continue;
    }
    if (!cur) run(pick());
    const t: Task = cur!;
    if (t === api && served.at(-1)!.started < 0) served.at(-1)!.started = now;
    let ms = x.rule === "line" ? Math.min(turnLeft, t.left) : Math.min(((t.deadline - t.v) * t.w) / 1024, t.left);
    if (!api.ready) ms = Math.min(ms, next - now);
    const last = slices.at(-1);
    if (last && last.task === t.id && Math.abs(last.to - now) < EPS) last.to = now + ms; else if (ms > EPS) slices.push({ task: t.id, from: now, to: now + ms });
    now += ms; turnLeft -= ms; t.left -= ms; t.v += v(t, ms);

    if (t === api && t.left <= EPS) {
      served.at(-1)!.done = now;
      api.ready = false; next = served.at(-1)!.at + GAP * Math.ceil((now - served.at(-1)!.at + 1) / GAP);
      line.splice(line.indexOf(api), 1);
      cur = null;
    } else if (x.rule === "line" ? turnLeft <= EPS : t.v >= t.deadline - EPS) {
      t.deadline = t.v + v(t, t.turn); protectedTurn = false;
      line.push(line.shift()!);
      const n = pick();
      if (n === t) { turnLeft = t.turn; protectedTurn = true; } else run(n);
    }
  }
  const tail = served.slice(4), start = tail[0].at, end = tail.at(-1)!.done;
  return {
    slices, served,
    wait: Math.max(...tail.map((s) => s.started - s.at)),
    finish: Math.max(...tail.map((s) => s.done - s.at)),
    switches: (1000 * slices.filter((s) => s.from >= start && s.from < end).length) / (end - start),
  };
}

export const WINDOW = 40;
/** The slowest request, with a few milliseconds before it. */
export function window(r: Result): { from: number; request: Served; slices: Slice[] } {
  const request = r.served.slice(4).reduce((a, b) => (b.done - b.at > a.done - a.at + EPS ? b : a));
  const from = request.at - 6;
  return { from, request, slices: r.slices.filter((s) => s.to > from && s.from < from + WINDOW).map((s) => ({ ...s, from: Math.max(s.from, from), to: Math.min(s.to, from + WINDOW) })) };
}
/** The API thread's share of the CPU while everyone wants it. */
export const share = (nice: number) => 1024 / (1024 + WORKERS * WEIGHT[nice]);
export const ms = (n: number) => `${n < 10 && Math.abs(n - Math.round(n)) > 0.05 ? n.toFixed(1) : Math.round(n)} ms`;
