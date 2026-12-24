// Checkouts that lock stock rows: make them deadlock, let the database end it, then prevent it.
//
// After this, the reader can answer: what does the database do when transactions wait for each
// other in a circle, what is left for my code to do, and why does one fixed order make the circle
// impossible? (After about a second it finds the circle and aborts one transaction, whose locks
// are released. The others finish. The aborted one must be run again by the application. If
// everyone takes rows in the same order, whoever waits only waits for someone further along.)
//
// The rules follow PostgreSQL at Read Committed: an UPDATE locks its row until the transaction
// ends; an UPDATE of a locked row waits; a transaction that has waited for deadlock_timeout, one
// second by default, looks for a circle and aborts itself if it finds one (SQLSTATE 40P01).
// Which one is aborted is not promised. Here it is the one that has waited longest. Each statement
// takes 10 ms. A released row goes to the transaction that waited for it first.

export type Row = "chair" | "desk" | "lamp";
export const ROWS: Row[] = ["chair", "desk", "lamp"];
export type Shop = "two" | "three";
export type Guess = "queue" | "forever" | "abort";
export const CARTS: Record<Shop, Row[][]> = {
  two: [["lamp", "desk"], ["desk", "lamp"]],
  three: [["lamp", "desk"], ["desk", "chair"], ["chair", "lamp"]],
};
export const STATEMENT = 10, DEADLOCK_TIMEOUT = 1000, MAX_TRIES = 3;

export interface Tx { rows: Row[]; at: number; status: "ready" | "waiting" | "placed" | "failed"; since: number; tries: number }
export interface Entry { id: number; ok: boolean; text: string; path: string[] }
export interface Run { shop: Shop; sorted: boolean; retry: boolean; placed: number; failed: number; aborts: number; ms: number }
export interface State {
  shop: Shop;
  sorted: boolean;
  retry: boolean;
  txs: Tx[];
  holder: Partial<Record<Row, number>>;
  ms: number;
  aborts: number;
  log: Entry[];
  runs: Run[];
  guess: Guess | null;
  revealed: boolean;
}

const start = (shop: Shop, sorted: boolean): Pick<State, "txs" | "holder" | "ms" | "aborts" | "log"> => ({
  txs: CARTS[shop].map((c) => ({ rows: sorted ? [...c].sort() : c, at: 0, status: "ready", since: 0, tries: 1 })),
  holder: {}, ms: 0, aborts: 0, log: [],
});
export const init = (): State => ({ shop: "two", sorted: false, retry: false, ...start("two", false), runs: [], guess: null, revealed: false });

export const name = (i: number) => `Checkout ${i + 1}`;
export const waitsFor = (s: State, i: number): number | null => (s.txs[i].status === "waiting" ? s.holder[s.txs[i].rows[s.txs[i].at]] ?? null : null);
export const queue = (s: State, row: Row) =>
  s.txs.map((t, i) => ({ t, i })).filter(({ t }) => t.status === "waiting" && t.rows[t.at] === row).sort((a, b) => a.t.since - b.t.since).map(({ i }) => i);

/** Transactions that wait for each other in a circle, or null. */
export function cycle(s: State): number[] | null {
  for (let i = 0; i < s.txs.length; i++) {
    const path = [i];
    for (let j = waitsFor(s, i); j !== null && path.length <= s.txs.length; j = waitsFor(s, j)) {
      if (j === i) return path;
      path.push(j);
    }
  }
  return null;
}
export const finished = (s: State) => s.txs.every((t) => t.status === "placed" || t.status === "failed");

const say = (s: State, ok: boolean, text: string, path: string[]) => { s.log = [{ id: (s.log[0]?.id ?? 0) + 1, ok, text, path }, ...s.log]; };

/** Give back every lock of one transaction and hand the rows to whoever waits first. */
function release(s: State, i: number) {
  for (const row of ROWS) {
    if (s.holder[row] !== i) continue;
    delete s.holder[row];
    const next = queue(s, row)[0];
    if (next === undefined) continue;
    s.holder[row] = next;
    s.txs[next].status = "ready";
    s.txs[next].at++;
  }
}

function statement(s: State, i: number) {
  const t = s.txs[i];
  s.ms += STATEMENT;
  if (t.at === t.rows.length) {
    t.status = "placed";
    say(s, true, `${name(i)} commits and gives back its rows. Order placed.`, [name(i), "COMMIT"]);
    release(s, i);
    return;
  }
  const row = t.rows[t.at], h = s.holder[row];
  if (h === undefined) {
    s.holder[row] = i;
    t.at++;
    say(s, true, `${name(i)} updates the ${row} and keeps its row locked until it commits.`, [name(i), `UPDATE ${row}`, "locked"]);
  } else {
    t.status = "waiting";
    t.since = s.ms;
    const c = cycle(s);
    say(s, !c, c ? `${name(i)} waits for the ${row}, and now nobody in the circle can move.` : `${name(i)} waits for the ${row}. ${name(h)} has it.`, [name(i), `UPDATE ${row}`, "waits"]);
  }
}

/** Time passes until the first waiter of the circle has waited for deadlock_timeout. */
function detect(s: State) {
  const c = cycle(s);
  if (!c) return;
  const v = c.reduce((a, b) => (s.txs[b].since < s.txs[a].since ? b : a)), t = s.txs[v];
  s.ms = Math.max(s.ms, t.since + DEADLOCK_TIMEOUT);
  s.aborts++;
  s.revealed = true;
  const again = s.retry && t.tries < MAX_TRIES;
  s.txs[v] = { ...t, at: 0, since: 0, status: again ? "ready" : "failed", tries: again ? t.tries + 1 : t.tries };
  say(s, false, `ERROR 40P01, deadlock detected. The database rolls ${name(v)} back. ${again ? "The application runs it again from the start." : "The customer sees an error."}`, [name(v), "ROLLBACK", again ? "retry" : "error"]);
  release(s, v);
}

export type Action =
  | { type: "guess"; guess: Guess } | { type: "next"; tx: number } | { type: "wait" } | { type: "all" }
  | { type: "shop"; shop: Shop } | { type: "sorted"; on: boolean } | { type: "retry"; on: boolean }
  | { type: "again" } | { type: "reset" };

function settle(s: State): State {
  if (!finished(s)) return s;
  const placed = s.txs.filter((t) => t.status === "placed").length;
  return { ...s, runs: [...s.runs, { shop: s.shop, sorted: s.sorted, retry: s.retry, placed, failed: s.txs.length - placed, aborts: s.aborts, ms: s.ms }] };
}

export function step(s: State, a: Action): State {
  if (a.type === "next" || a.type === "wait" || a.type === "all") {
    if (finished(s)) return s;
    if (a.type === "next" && s.txs[a.tx]?.status !== "ready") return s;
    if (a.type === "wait" && !cycle(s)) return s;
    const n: State = { ...s, txs: s.txs.map((t) => ({ ...t })), holder: { ...s.holder } };
    if (a.type === "next") statement(n, a.tx);
    else if (a.type === "wait") detect(n);
    else while (!finished(n)) {
      let moved = false;
      for (let i = 0; i < n.txs.length; i++) if (n.txs[i].status === "ready") { statement(n, i); moved = true; }
      if (!moved) detect(n);
    }
    return settle(n);
  }
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "shop": return a.shop === s.shop ? s : { ...s, shop: a.shop, ...start(a.shop, s.sorted) };
    case "sorted": return a.on === s.sorted ? s : { ...s, sorted: a.on, ...start(s.shop, a.on) };
    case "retry": return a.on === s.retry ? s : { ...s, retry: a.on, ...start(s.shop, s.sorted) };
    case "again": return { ...s, ...start(s.shop, s.sorted) };
    case "reset": return init();
  }
}

export const label = (r: Run) => `${r.sorted ? "Sorted" : "Cart order"}, ${r.retry ? "with retry" : "no retry"}`;
const sec = (ms: number) => (ms / 1000).toFixed(2);
export function summary(s: State): string | null {
  const r = s.runs[s.runs.length - 1];
  if (!r) return null;
  const orders = r.placed + r.failed;
  if (r.aborts && r.failed) return `${r.placed} of your ${orders} orders were placed, and ${r.failed} customer got an error, after ${sec(r.ms)} seconds. The database did its part. Nobody ran the order again.`;
  if (r.aborts) return `All ${orders} orders were placed, and it took ${sec(r.ms)} seconds, because the database waits a second before it looks for a deadlock. The retry saved the order.`;
  const bad = s.runs.find((x) => x.shop === r.shop && x.aborts > 0);
  const why = r.sorted ? "Everyone took the rows in the same order, so nobody could wait in a circle." : "This time the statements fell in a lucky order. The code can still deadlock.";
  return `All ${orders} orders were placed in ${sec(r.ms)} seconds${bad ? `, against ${sec(bad.ms)} with a deadlock` : ""}. ${why}`;
}
