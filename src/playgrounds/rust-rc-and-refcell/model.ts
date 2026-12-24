// Rc, Weak and RefCell playground: one worker of a push gateway, its sessions and subscriptions.
//
// Purpose. After this, the reader can answer: "Why is this session still in memory, and why did
// this borrow_mut panic?" A session owns its subscriptions and each subscription points back at
// the session. If the way back is an Rc, dropping the table's handle leaves the strong count
// above zero for ever. If it is a Weak, the count reaches zero and everything is freed. And if
// publish holds borrow_mut while it calls out, a callback that borrows the same list panics.
//
// Counts come from a small reference-counted heap with the same rules as Rc: dropping a strong
// reference lowers the count, zero drops the value, and dropping a value drops what it owns.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Back = "rc" | "weak";
export type Scope = "held" | "short";
export type Guess = "0" | "1" | "2";
export const ANSWER: Guess = "2";
export const OUTBOX_KIB = 64;
export const MAX_SUBS = 3;
export const MAX_SESSIONS = 6;
const TOPICS = ["orders", "alerts", "prices"];

export interface Node { id: string; strong: number; weak: number; alive: boolean; owns: string[]; points: string[] }
export type Heap = Record<string, Node>;
export interface Session { id: string; /** the worker's table still holds its Rc */ open: boolean; subs: string[] }
export type Flag = "free" | "reading" | "writing" | "panic";
export interface TraceLine { code: string; flag: Flag; note: string }
export interface Tally { closed: number; leaked: number; slow: number; panics: number }

export interface State {
  back: Back;
  scope: Scope;
  heap: Heap;
  sessions: Session[];
  next: number;
  down: boolean;
  guess: Guess | null;
  revealed: boolean;
  log: string[];
  trace: TraceLine[];
  tally: { rc: Pick<Tally, "closed" | "leaked">; weak: Pick<Tally, "closed" | "leaked">; held: Pick<Tally, "slow" | "panics">; short: Pick<Tally, "slow" | "panics"> };
  done: string[];
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "connect" }
  | { type: "subscribe"; id: string }
  | { type: "disconnect"; id: string }
  | { type: "publish"; id: string; slow: boolean }
  | { type: "back"; back: Back }
  | { type: "scope"; scope: Scope }
  | { type: "restart" }
  | { type: "reset" };

const copy = (h: Heap): Heap => Object.fromEntries(Object.entries(h).map(([k, n]) => [k, { ...n, owns: [...n.owns], points: [...n.points] }]));
const subId = (session: string, topic: string) => `${session}/${topic}`;
export const topicOf = (sub: string) => sub.split("/")[1];

/** Drop one strong reference. At zero, drop the value and everything it holds. Mutates h. */
function release(h: Heap, id: string, log: string[]): void {
  const n = h[id];
  n.strong--;
  if (n.strong > 0) { log.push(`${id}: strong ${n.strong + 1} → ${n.strong}. Not zero, so it stays.`); return; }
  n.alive = false;
  log.push(`${id}: strong 1 → 0. Dropped.`);
  for (const t of n.points) h[t].weak--;
  for (const t of n.owns) release(h, t, log);
}

function addSession(h: Heap, id: string): Session {
  h[id] = { id, strong: 1, weak: 0, alive: true, owns: [], points: [] };
  return { id, open: true, subs: [] };
}
function addSub(h: Heap, s: Session, back: Back): Session {
  const topic = TOPICS.find((t) => !s.subs.includes(subId(s.id, t)))!;
  const id = subId(s.id, topic);
  h[id] = { id, strong: 1, weak: 0, alive: true, owns: back === "rc" ? [s.id] : [], points: back === "weak" ? [s.id] : [] };
  h[s.id].owns.push(id);
  if (back === "rc") h[s.id].strong++;
  else h[s.id].weak++;
  return { ...s, subs: [...s.subs, id] };
}
function removeSub(h: Heap, s: Session, sub: string, log: string[]): Session {
  h[s.id].owns = h[s.id].owns.filter((x) => x !== sub);
  release(h, sub, log);
  return { ...s, subs: s.subs.filter((x) => x !== sub) };
}

/** Closed sessions whose value was never dropped. */
export const leaked = (s: State) => s.sessions.filter((x) => !x.open && s.heap[x.id].alive);

export const CHALLENGES = [
  { id: "leak", text: "Disconnect a client and leave its session in memory." },
  { id: "norc", text: "With Rc back pointers, find a session that is freed anyway." },
  { id: "freed", text: "Free a session that still has subscriptions." },
  { id: "panic", text: "Crash the worker with one slow client." },
  { id: "survive", text: "Publish to a slow client and keep the worker up." },
];

function fresh(s: State): State {
  const heap: Heap = {};
  const id = `session ${s.next}`;
  let first = addSession(heap, id);
  first = addSub(heap, first, s.back);
  first = addSub(heap, first, s.back);
  return { ...s, heap, sessions: [first], next: s.next + 1, down: false, log: [], trace: [] };
}

export function init(): State {
  return fresh({
    back: "rc", scope: "held", heap: {}, sessions: [], next: 1, down: false, guess: null, revealed: false, log: [], trace: [],
    tally: { rc: { closed: 0, leaked: 0 }, weak: { closed: 0, leaked: 0 }, held: { slow: 0, panics: 0 }, short: { slow: 0, panics: 0 } },
    done: [],
  });
}

const award = (s: State, ...ids: (string | false)[]): State => ({ ...s, done: [...new Set([...s.done, ...ids.filter((x): x is string => !!x)])] });

function publish(s: State, id: string, slow: boolean): State {
  const i = s.sessions.findIndex((x) => x.id === id);
  if (s.down || i < 0 || !s.sessions[i].open) return s;
  const heap = copy(s.heap);
  const log: string[] = [];
  const t: TraceLine[] = [];
  let sess = s.sessions[i];
  const during: Flag = s.scope === "held" ? "writing" : "free";
  let panicked = false;
  if (s.scope === "held") t.push({ code: "for sub in self.subs.borrow_mut().iter()", flag: "writing", note: "The guard lives until the loop ends." });
  else {
    t.push({ code: "let subs = self.subs.borrow().clone();", flag: "reading", note: "Copies the Rcs, not the subscriptions." });
    t.push({ code: "for sub in subs", flag: "free", note: "The guard ended with the statement above." });
  }
  for (const sub of sess.subs) {
    t.push({ code: `${topicOf(sub)}.deliver(msg)`, flag: during, note: slow ? "The outbox is full, so it calls unsubscribe." : "Queued." });
    if (!slow) continue;
    if (s.scope === "held") {
      t.push({ code: "self.subs.borrow_mut().retain(..)", flag: "panic", note: "Already borrowed. RefCell panics." });
      panicked = true;
      break;
    }
    t.push({ code: "self.subs.borrow_mut().retain(..)", flag: "writing", note: `Nobody else is borrowing. ${topicOf(sub)} is removed.` });
    sess = removeSub(heap, sess, sub, log);
  }
  if (!panicked) t.push({ code: "}", flag: "free", note: slow ? "The worker carries on." : "Every subscription got the message." });
  const key = s.scope;
  const tally = slow ? { ...s.tally, [key]: { slow: s.tally[key].slow + 1, panics: s.tally[key].panics + (panicked ? 1 : 0) } } : s.tally;
  const next = { ...s, heap, sessions: s.sessions.map((x, j) => (j === i ? sess : x)), trace: t, log, down: panicked, tally };
  return award(next, panicked && "panic", slow && !panicked && s.sessions[i].subs.length > 0 && "survive");
}

export function step(s: State, a: Action): State {
  const at = "id" in a ? s.sessions.findIndex((x) => x.id === a.id) : -1;
  switch (a.type) {
    case "guess":
      return s.revealed ? s : { ...s, guess: a.guess };
    case "connect": {
      if (s.down || s.sessions.length >= MAX_SESSIONS) return s;
      const heap = copy(s.heap);
      const id = `session ${s.next}`;
      return { ...s, heap, sessions: [...s.sessions, addSession(heap, id)], next: s.next + 1, log: [`${id}: strong 1. The worker's table owns it.`], trace: [] };
    }
    case "subscribe": {
      if (s.down || at < 0 || !s.sessions[at].open || s.sessions[at].subs.length >= MAX_SUBS) return s;
      const heap = copy(s.heap);
      const sess = addSub(heap, s.sessions[at], s.back);
      const n = heap[a.id];
      return { ...s, heap, sessions: s.sessions.map((x, i) => (i === at ? sess : x)), trace: [], log: [s.back === "rc" ? `${a.id}: Rc::clone, strong is now ${n.strong}.` : `${a.id}: Rc::downgrade, weak is now ${n.weak}. Strong stays ${n.strong}.`] };
    }
    case "disconnect": {
      if (s.down || at < 0 || !s.sessions[at].open) return s;
      const heap = copy(s.heap);
      const log: string[] = ["The table drops its Rc."];
      release(heap, a.id, log);
      const stuck = heap[a.id].alive;
      const old = s.tally[s.back];
      const next: State = {
        ...s, heap, log, trace: [], revealed: s.revealed || s.back === "rc",
        sessions: s.sessions.map((x, i) => (i === at ? { ...x, open: false } : x)),
        tally: { ...s.tally, [s.back]: { closed: old.closed + 1, leaked: old.leaked + (stuck ? 1 : 0) } },
      };
      return award(next, stuck && "leak", !stuck && s.back === "rc" && "norc", !stuck && s.sessions[at].subs.length > 0 && "freed");
    }
    case "publish":
      return publish(s, a.id, a.slow);
    case "back":
      return a.back === s.back ? s : fresh({ ...s, back: a.back });
    case "scope":
      return a.scope === s.scope ? s : fresh({ ...s, scope: a.scope });
    case "restart":
      return fresh(s);
    case "reset":
      return init();
  }
}
