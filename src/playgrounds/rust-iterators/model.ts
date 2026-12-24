// Rust iterators playground: twelve invoices, a paid credit lookup, and a chain of adapters.
//
// Purpose. After this, the reader can answer: "When does this chain do its work, how much of it,
// and who owns the invoices afterwards?" A chain with no consumer does nothing. With one, each
// item goes through every step before the next is read, so take(2) also stops the paid lookups.
// A collect in the middle turns that round: it runs everything before it, at once.
//
// The order of work is not scripted. The steps are pull functions with the same rules as Rust's
// Filter and Take, and collect drains the step before it into an array.
//
// Plain state + a pure step function, so it can be tested without a browser.

export interface Invoice { id: number; daysLate: number; score: number }
const inv = (id: number, daysLate: number, score: number): Invoice => ({ id, daysLate, score });
export const INVOICES: Invoice[] = [
  inv(1, 45, 700), inv(2, 10, 720), inv(3, 60, 420), inv(4, 33, 640), inv(5, 5, 810), inv(6, 90, 310),
  inv(7, 41, 560), inv(8, 70, 480), inv(9, 12, 655), inv(10, 38, 690), inv(11, 55, 450), inv(12, 20, 730),
];
/** What one credit lookup costs, in cents. */
export const LOOKUP_CENTS = 40;

export type Form = "iter" | "iter_mut" | "into_iter";
export type Lane = "read" | "late" | "score" | "loop";
export const LANES: { id: Lane; label: string }[] = [
  { id: "read", label: "read" }, { id: "late", label: "late?" }, { id: "score", label: "lookup" }, { id: "loop", label: "loop" },
];
export interface Config {
  form: Form;
  /** collect after the days-late filter */
  collectLate: boolean;
  /** collect after the credit filter */
  collectScore: boolean;
  take: 0 | 1 | 2 | 3;
  loop: boolean;
  /** use `invoices` again after the loop */
  after: boolean;
}
export interface Event { lane: Lane; id: number; pass: boolean }
export interface Trace { events: Event[]; lookups: number; held: number[]; lists: number; ended: boolean }

type Next = () => Invoice | null;

/** Really runs the chain, and asks it for `pulls` items. */
export function run(c: Config, pulls: number): Trace {
  const events: Event[] = [];
  let lists = 0;
  let at = 0;
  const read: Next = () => {
    if (at >= INVOICES.length) return null;
    const x = INVOICES[at++];
    events.push({ lane: "read", id: x.id, pass: true });
    return x;
  };
  const filter = (up: Next, lane: Lane, ok: (x: Invoice) => boolean): Next => () => {
    for (let x = up(); x; x = up()) {
      const pass = ok(x);
      events.push({ lane, id: x.id, pass });
      if (pass) return x;
    }
    return null;
  };
  const collect = (up: Next): Next => {
    const list: Invoice[] = [];
    for (let x = up(); x; x = up()) list.push(x);
    lists++;
    return () => list.shift() ?? null;
  };
  const take = (up: Next, n: number): Next => () => (n > 0 ? (n--, up()) : null);

  let chain = filter(read, "late", (x) => x.daysLate > 30);
  if (c.collectLate) chain = collect(chain);
  chain = filter(chain, "score", (x) => x.score < 500);
  if (c.collectScore) chain = collect(chain);
  if (c.take > 0) chain = take(chain, c.take);

  const held: number[] = [];
  let ended = !c.loop;
  if (c.loop) {
    for (let i = 0; i < pulls; i++) {
      const x = chain();
      if (!x) { ended = true; break; }
      events.push({ lane: "loop", id: x.id, pass: true });
      held.push(x.id);
    }
  }
  return { events, lookups: events.filter((e) => e.lane === "score").length, held, lists, ended };
}
export const ALL = INVOICES.length + 1;

export interface CompileError { code: string; text: string; why: string }
/** The two mistakes the borrow checker stops here. Checked against rustc 1.90 for every setting. */
export function compile(c: Config): CompileError | null {
  if (c.form === "iter" && c.loop) return { code: "E0594", text: "cannot assign to `i.on_hold`, which is behind a `&` reference", why: "iter() lends each invoice for reading only. The loop wants to change it." };
  if (c.form === "into_iter" && c.after) return { code: "E0382", text: "borrow of moved value: `invoices`", why: "into_iter() took the whole Vec. The last line has nothing left to look at." };
  return null;
}

export type Guess = "none" | "some" | "all";
export const ANSWER: Guess = "none";

export interface State {
  config: Config;
  /** null before the first run */
  pulls: number | null;
  error: CompileError | null;
  guess: Guess | null;
  revealed: boolean;
  last: { config: Config; lookups: number; held: number } | null;
  done: string[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; patch: Partial<Config> }
  | { type: "ask" }
  | { type: "run" }
  | { type: "reset" };

export const CHALLENGES = [
  { id: "none", text: "Run a chain that buys no lookups." },
  { id: "four", text: "Put 2 invoices on hold for 4 lookups or fewer." },
  { id: "eight", text: "Buy all 8 lookups and still put only 2 on hold." },
  { id: "moved", text: "Get the compiler to say the Vec has moved." },
];

export const init = (): State => ({
  config: { form: "iter_mut", collectLate: false, collectScore: false, take: 2, loop: false, after: true },
  pulls: null, error: null, guess: null, revealed: false, last: null, done: [],
});

export const traceOf = (s: State): Trace | null => (s.pulls === null ? null : run(s.config, s.pulls));

function finish(s: State, pulls: number): State {
  const error = compile(s.config);
  if (error) return { ...s, pulls: null, error, done: error.code === "E0382" ? add(s.done, "moved") : s.done };
  const t = run(s.config, pulls);
  const next: State = { ...s, pulls, error: null };
  if (!t.ended) return next;
  const met: string[] = [];
  if (t.lookups === 0) met.push("none");
  if (t.held.length === 2 && t.lookups <= 4) met.push("four");
  if (t.held.length === 2 && t.lookups === 8) met.push("eight");
  return {
    ...next,
    revealed: s.revealed || (!s.config.loop && t.lookups === 0),
    last: { config: s.config, lookups: t.lookups, held: t.held.length },
    done: met.reduce(add, s.done),
  };
}
const add = (done: string[], id: string) => (done.includes(id) ? done : [...done, id]);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess":
      return s.revealed ? s : { ...s, guess: a.guess };
    case "set":
      return { ...s, config: { ...s.config, ...a.patch }, pulls: null, error: null };
    case "ask": {
      if (!s.config.loop || traceOf(s)?.ended) return s;
      return finish(s, (s.pulls ?? 0) + 1);
    }
    case "run":
      return finish(s, ALL);
    case "reset":
      return init();
  }
}
