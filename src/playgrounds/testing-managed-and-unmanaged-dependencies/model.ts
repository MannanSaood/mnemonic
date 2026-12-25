// Purpose. After this, the reader can answer: "My service writes to a database and sends a message.
// In the test, which one do I check by its rows at the end, which one by exactly what was sent,
// and what changes when another team starts to read my table?"
//
// The model: a service that cancels a subscription. It saves the cancellation in a table and sends
// a message that Billing reads. Each of the two goes through three places where a test can look:
//   - "call":  the call our service makes on our own class (a double stands behind the service)
//   - "wire":  what leaves our program, the SQL text or the JSON (a double stands at the edge)
//   - "end":   the real thing. For the table, the rows read back through our own code. For the
//              broker, the only state it has for us: a message arrived
// If Finance reads the table too, a fourth place appears for the table:
//   - "reader": the rows as before, and also Finance's own query
//
// Everything is executed. A change is switched on in the code below, the test looks at the place the
// reader picked, and it is red only if what it sees differs from what it saw on today's code.
// Whether a change is a bug is also computed: do the customer, Billing or Finance get anything else?
//
// Plain state + a pure step function, so it can be tested without a browser.

export type TableSpot = "call" | "wire" | "end" | "reader";
export type TopicSpot = "call" | "wire" | "end";
export interface Setup { table: TableSpot; topic: TopicSpot; finance: boolean }

export type ChangeId = "merge" | "rename" | "migration" | "where" | "method" | "field" | "twice";
export const CHANGES: { id: ChangeId; on: "table" | "topic"; title: string; what: string }[] = [
  { id: "merge", on: "table", title: "One UPDATE instead of two", what: "The status and the end date are now saved together." },
  { id: "rename", on: "table", title: "Rename a column", what: "ends_on becomes access_until, in the migration and in our queries." },
  { id: "migration", on: "table", title: "Forget the migration", what: "The code writes to ends_on. No migration ever added that column." },
  { id: "where", on: "table", title: "Lose the WHERE", what: "The UPDATE no longer names one subscription, so it changes them all." },
  { id: "method", on: "topic", title: "Rename our own method", what: "publishCancelled is now called planCancelled. It sends the same message." },
  { id: "field", on: "topic", title: "Rename a field in the message", what: "The JSON says accessUntil. Billing still looks for endsOn." },
  { id: "twice", on: "topic", title: "Send the message twice", what: "A retry was added, and it runs even after a success." },
];

// ---------------------------------------------------------------- the code under test

type Row = Record<string, string>;
class Db {
  columns = new Set(["id", "status", "ends_on"]);
  rows: Row[] = [
    { id: "sub_7", status: "active", ends_on: "" },
    { id: "sub_8", status: "active", ends_on: "" },
  ];
}

/** One run of "cancel sub_7 on 30 April", with one change switched on. */
export interface Trace {
  tableCalls: string[]; sql: string[]; db: Db; dbError: string | null;
  topicCalls: string[]; json: string[];
}
const ID = "sub_7", DATE = "2027-04-30";

export function cancel(change: ChangeId | null): Trace {
  const db = new Db();
  const t: Trace = { tableCalls: [], sql: [], db, dbError: null, topicCalls: [], json: [] };
  const col = change === "rename" ? "access_until" : "ends_on";
  if (change === "rename") {
    db.columns.delete("ends_on"); db.columns.add(col);
    db.rows = db.rows.map(({ ends_on, ...r }) => ({ ...r, [col]: ends_on }));
  }
  if (change === "migration") {
    db.columns.delete("ends_on");
    db.rows = db.rows.map(({ ends_on: _gone, ...r }) => r as Row);
  }
  const update = (set: Row) => {
    const all = change === "where";
    t.sql.push(`UPDATE plans SET ${Object.entries(set).map(([k, v]) => `${k} = '${v}'`).join(", ")}${all ? "" : ` WHERE id = '${ID}'`}`);
    const missing = Object.keys(set).find((k) => !db.columns.has(k));
    if (missing) { t.dbError ??= `column "${missing}" does not exist`; return; }
    for (const r of db.rows) if (all || r.id === ID) Object.assign(r, set);
  };
  if (change === "merge") {
    t.tableCalls.push(`cancel(${ID}, ${DATE})`);
    update({ status: "cancelled", [col]: DATE });
  } else {
    t.tableCalls.push(`setStatus(${ID}, cancelled)`);
    update({ status: "cancelled" });
    t.tableCalls.push(`setEnd(${ID}, ${DATE})`);
    update({ [col]: DATE });
  }

  const send = () => t.json.push(JSON.stringify({ id: ID, [change === "field" ? "accessUntil" : "endsOn"]: DATE }));
  t.topicCalls.push(`${change === "method" ? "planCancelled" : "publishCancelled"}(${ID}, ${DATE})`);
  send();
  if (change === "twice") { t.topicCalls.push(t.topicCalls[0]); send(); }
  return t;
}

/** What our own code reads back. It knows the current column name. */
const ownRead = (t: Trace) => t.dbError ?? JSON.stringify(t.db.rows.map((r) => [r.id, r.status, r.ends_on ?? r.access_until]));
/** Finance's query names the column it was told about. */
const financeRead = (t: Trace) => (t.db.columns.has("ends_on") ? JSON.stringify(t.db.rows.map((r) => [r.id, r.ends_on])) : 'column "ends_on" does not exist');
/** Billing stops charging once per message, on the date in endsOn. */
const billingReads = (t: Trace) => JSON.stringify(t.json.map((j) => (JSON.parse(j) as Record<string, string>).endsOn ?? null));

function sees(t: Trace, on: "table" | "topic", s: Setup): string {
  if (on === "table") {
    if (s.table === "call") return t.tableCalls.join("; ");
    if (s.table === "wire") return t.sql.join("; ");
    return ownRead(t) + (s.table === "reader" ? financeRead(t) : "");
  }
  if (s.topic === "call") return t.topicCalls.join("; ");
  if (s.topic === "wire") return t.json.join("; ");
  return t.json.length > 0 ? "a message arrived" : "nothing arrived";
}

const today = cancel(null);
/** Does anyone outside the code get something else? */
export function isBug(id: ChangeId, finance: boolean): boolean {
  const t = cancel(id);
  return ownRead(t) !== ownRead(today) || billingReads(t) !== billingReads(today) || (finance && financeRead(t) !== financeRead(today));
}

// ---------------------------------------------------------------- running the test

export type Verdict = "caught" | "missed" | "alarm" | "quiet";
export interface Line { id: ChangeId; bug: boolean; red: boolean; verdict: Verdict }
export interface Run { setup: Setup; lines: Line[]; bugs: number; caught: number; alarms: number }

export function run(setup: Setup): Run {
  const lines = CHANGES.map(({ id, on }): Line => {
    const red = sees(cancel(id), on, setup) !== sees(today, on, setup);
    const bug = isBug(id, setup.finance);
    return { id, bug, red, verdict: bug ? (red ? "caught" : "missed") : red ? "alarm" : "quiet" };
  });
  const n = (v: Verdict) => lines.filter((l) => l.verdict === v).length;
  return { setup, lines, bugs: lines.filter((l) => l.bug).length, caught: n("caught"), alarms: n("alarm") };
}

const SPOT: Record<string, string> = {
  "table-call": "the calls on our own class", "table-wire": "the SQL text", "table-end": "the rows at the end", "table-reader": "the rows and Finance's query",
  "topic-call": "the calls on our own class", "topic-wire": "the JSON that was sent", "topic-end": "whether a message arrived",
};
export const spotName = (on: "table" | "topic", spot: string) => SPOT[`${on}-${spot}`];

/** One line that explains the verdict, from what the test looked at. */
export function why(l: Line, s: Setup): string {
  const on = CHANGES.find((c) => c.id === l.id)!.on;
  const looked = spotName(on, on === "table" ? s.table : s.topic);
  if (l.verdict === "caught") return `Red, and rightly so. It shows in ${looked}.`;
  if (l.verdict === "quiet") return `Green. Nobody outside notices, and the test looked at ${looked}.`;
  if (l.verdict === "alarm") return `Red, although nobody outside notices. The test looked at ${looked}, which we are free to change.`;
  switch (l.id) {
    case "migration": return "Green. No real database was asked, so nobody said that the column is missing.";
    case "where": return "Green. The call names one subscription. The SQL behind it was never run.";
    case "field": return s.topic === "call" ? "Green. The call is right. The JSON is built after the place you looked at." : "Green. The broker takes any bytes. It never tells you that Billing cannot read them.";
    case "twice": return "Green. A message arrived. The test never counted them.";
    case "rename": return s.table === "call" ? "Green. The column name is behind the place you looked at." : "Green. Our own query uses the new name. Finance's query still uses the old one, and breaks.";
    default: return "Green, and somebody outside gets something else.";
  }
}

// ---------------------------------------------------------------- state

export type Predict = "one" | "two" | "four";
export const PREDICT_ANSWER: Predict = "one";
export interface State { setup: Setup; last: Run | null; history: Run[]; predict: Predict | null }
export type Action =
  | { type: "table"; spot: TableSpot }
  | { type: "topic"; spot: TopicSpot }
  | { type: "finance"; on: boolean }
  | { type: "run" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ setup: { table: "call", topic: "call", finance: false }, last: null, history: [], predict: null });
export const same = (a: Setup, b: Setup) => a.table === b.table && a.topic === b.topic && a.finance === b.finance;

export function step(st: State, a: Action): State {
  const to = (setup: Setup): State => (same(setup, st.setup) ? st : { ...st, setup, last: null });
  switch (a.type) {
    case "table": return a.spot === "reader" && !st.setup.finance ? st : to({ ...st.setup, table: a.spot });
    case "topic": return to({ ...st.setup, topic: a.spot });
    case "finance": return to({ ...st.setup, finance: a.on, table: !a.on && st.setup.table === "reader" ? "end" : st.setup.table });
    case "run": {
      const r = run(st.setup);
      return { ...st, last: r, history: [...st.history.filter((h) => !same(h.setup, r.setup)), r] };
    }
    case "predict": return st.history.length ? st : { ...st, predict: a.value };
    case "reset": return init();
  }
}

export const perfect = (r: Run) => r.caught === r.bugs && r.alarms === 0;
/** The best run so far: most bugs caught, then fewest false alarms. */
export const best = (st: State): Run | null =>
  st.history.reduce<Run | null>((b, r) => (!b || r.caught / r.bugs > b.caught / b.bugs || (r.caught / r.bugs === b.caught / b.bugs && r.alarms < b.alarms) ? r : b), null);

export function hint(r: Run): string {
  if (perfect(r)) return r.setup.finance
    ? "Nothing gets through and nothing cries wolf. The table is still yours, except for the part Finance reads."
    : "Nothing gets through and nothing cries wolf. Can you keep it that way when Finance starts to read the table?";
  const s = r.setup;
  const table = r.lines.filter((l) => CHANGES.find((c) => c.id === l.id)!.on === "table");
  if (table.some((l) => l.verdict === "missed" || l.verdict === "alarm")) {
    if (s.finance && s.table === "end") return "Finance's query broke and your test stayed green. Look where Finance looks.";
    return s.table === "wire" ? "The SQL text changes in every clean-up, and it cannot say whether a column exists. Look further along the top lane." : "Look further along the top lane, past the point where only your own code is involved.";
  }
  return s.topic === "call" ? "Billing never sees your method calls. Move the lower check to what Billing does see." : "An arrival says nothing about the content. Move the lower check to what was sent.";
}
export function challenges(st: State) {
  return [
    { text: "Catch every bug with no false alarm.", done: st.history.some((r) => !r.setup.finance && perfect(r)) },
    { text: "Let Finance read the table, and do it again.", done: st.history.some((r) => r.setup.finance && perfect(r)) },
  ];
}
