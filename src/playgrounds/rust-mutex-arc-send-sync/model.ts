// Rust Mutex, Arc, Send and Sync playground: four request threads and one token cache.
//
// Purpose. After this, the reader can answer: "Which wrapper lets threads share this map, and how
// long does the lock stay taken?" The compiler refuses every pair except Arc and Mutex, each for
// a reason you can name: may it cross to another thread, may it be shared, may it be changed.
// Then the guard decides. While it lives, everyone waits, even for data that is already there.
//
// The timeline is simulated: each thread asks for the lock at a time, waits its turn, and holds
// it for as long as its guard lives. Waiting threads are served in order of arrival. The real
// Mutex makes no such promise, and the view says so.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Handle = "Rc" | "Arc";
export type Cell = "plain" | "RefCell" | "Mutex";
export type Guard = "held" | "short";
export type Partner = "acme" | "birch" | "cedar";
export type Guess = "none" | "login" | "error";
export const ANSWER: Guess = "login";
export const LOGINS = [200, 600, 1500] as const;
export type LoginMs = (typeof LOGINS)[number];
/** Reading or writing the map under the lock. */
export const TOUCH = 1;

export interface Verdict { ok: boolean; code?: string; error?: string; why: string }
const MAP = "HashMap<..>";
export const typeName = (h: Handle, c: Cell) => `${h}<${c === "plain" ? MAP : `${c}<${MAP}>`}>`;

/** What rustc says when a thread takes this type and inserts into the map. Checked with 1.90. */
export function verdict(h: Handle, c: Cell): Verdict {
  if (h === "Rc") return {
    ok: false, code: "E0277", error: `\`${typeName(h, c)}\` cannot be sent between threads safely`,
    why: "Rc is not Send. Its count is a plain number, and two threads changing it at once could lose an update. What is inside makes no difference.",
  };
  if (c === "RefCell") return {
    ok: false, code: "E0277", error: `\`RefCell<${MAP}>\` cannot be shared between threads safely`,
    why: "The Arc could cross, but it would share the RefCell, and RefCell is not Sync. Its borrow flag is a plain number too.",
  };
  if (c === "plain") return {
    ok: false, code: "E0596", error: "cannot borrow data in an `Arc` as mutable",
    why: "Threads may share this map and read it. An Arc hands out shared references only, so nobody may insert.",
  };
  return { ok: true, why: "Arc is safe to count from any thread. Mutex lets one thread at a time change the map, and lock() is the only way in." };
}

export interface Request { id: number; partner: Partner; at: number }
export const REQUESTS: Request[] = [
  { id: 1, partner: "acme", at: 0 }, { id: 2, partner: "birch", at: 50 }, { id: 3, partner: "cedar", at: 100 }, { id: 4, partner: "acme", at: 150 },
];
export interface Segment { kind: "wait" | "hold" | "login"; from: number; to: number; /** the guard is alive during this login */ locked?: boolean }
export interface Lane { id: number; partner: Partner; at: number; segments: Segment[]; end: number; waited: number }
export interface Run { lanes: Lane[]; logins: number; end: number; locked: number; worst: number }
export type Cached = Record<Partner, boolean>;

/** Runs the four requests against one lock. */
export function simulate(guard: Guard, cached: Cached, loginMs: number): Run {
  const fresh: Cached = { ...cached };
  const lanes: Lane[] = REQUESTS.map((r) => ({ id: r.id, partner: r.partner, at: r.at, segments: [], end: r.at, waited: 0 }));
  const asks: { t: number; lane: Lane; op: "look" | "store" }[] = lanes.map((lane) => ({ t: lane.at, lane, op: "look" }));
  let free = 0;
  let logins = 0;
  let locked = 0;
  while (asks.length) {
    asks.sort((a, b) => a.t - b.t || a.lane.id - b.lane.id);
    const { t, lane, op } = asks.shift()!;
    const start = Math.max(t, free);
    if (start > t) { lane.segments.push({ kind: "wait", from: t, to: start }); lane.waited += start - t; }
    let now = start + TOUCH;
    lane.segments.push({ kind: "hold", from: start, to: now });
    if (op === "store") fresh[lane.partner] = true;
    else if (!fresh[lane.partner]) {
      logins++;
      lane.segments.push({ kind: "login", from: now, to: now + loginMs, locked: guard === "held" });
      if (guard === "held") {
        now += loginMs;
        lane.segments.push({ kind: "hold", from: now, to: now + TOUCH });
        now += TOUCH;
        fresh[lane.partner] = true;
      } else asks.push({ t: now + loginMs, lane, op: "store" });
    }
    locked += now - start;
    free = now;
    lane.end = Math.max(now, lane.end);
  }
  for (const l of lanes) l.end = l.segments[l.segments.length - 1].to;
  return { lanes, logins, end: Math.max(...lanes.map((l) => l.end)), locked, worst: Math.max(...lanes.map((l) => l.waited)) };
}

export interface State {
  handle: Handle;
  cell: Cell;
  tried: string[];
  guard: Guard;
  cached: Cached;
  loginMs: LoginMs;
  ran: boolean;
  guess: Guess | null;
  revealed: boolean;
  done: string[];
}
export type Action =
  | { type: "handle"; handle: Handle }
  | { type: "cell"; cell: Cell }
  | { type: "guard"; guard: Guard }
  | { type: "token"; partner: Partner }
  | { type: "loginMs"; ms: LoginMs }
  | { type: "guess"; guess: Guess }
  | { type: "run" }
  | { type: "reset" };

export const CHALLENGES = [
  { id: "types", text: "Find the pair of types that compiles." },
  { id: "stall", text: "Make a request wait although its token is in the cache." },
  { id: "free", text: "Let a login run and have nobody wait." },
  { id: "twice", text: "Log in to one partner twice, and work out why." },
];
export const init = (): State => ({
  handle: "Rc", cell: "RefCell", tried: [typeName("Rc", "RefCell")], guard: "held", cached: { acme: false, birch: true, cedar: true },
  loginMs: 600, ran: false, guess: null, revealed: false, done: [],
});
export const compiles = (s: State) => verdict(s.handle, s.cell).ok;
export const runOf = (s: State): Run => simulate(s.guard, s.cached, s.loginMs);

const add = (done: string[], id: string) => (done.includes(id) ? done : [...done, id]);
function typed(s: State): State {
  const name = typeName(s.handle, s.cell);
  return { ...s, ran: false, tried: s.tried.includes(name) ? s.tried : [...s.tried, name], done: compiles(s) ? add(s.done, "types") : s.done };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "handle":
      return typed({ ...s, handle: a.handle });
    case "cell":
      return typed({ ...s, cell: a.cell });
    case "guess":
      return s.revealed ? s : { ...s, guess: a.guess };
    case "guard":
      return { ...s, guard: a.guard, ran: false };
    case "token":
      return { ...s, cached: { ...s.cached, [a.partner]: !s.cached[a.partner] }, ran: false };
    case "loginMs":
      return { ...s, loginMs: a.ms, ran: false };
    case "run": {
      if (!compiles(s)) return s;
      const r = runOf(s);
      let done = s.done;
      if (r.lanes.some((l) => s.cached[l.partner] && l.waited > 100)) done = add(done, "stall");
      if (r.logins > 0 && r.worst === 0) done = add(done, "free");
      if (r.lanes.filter((l) => l.partner === "acme" && l.segments.some((x) => x.kind === "login")).length === 2) done = add(done, "twice");
      const answers = s.guard === "held" && !s.cached.acme && s.cached.birch;
      return { ...s, ran: true, done, revealed: s.revealed || answers };
    }
    case "reset":
      return init();
  }
}
