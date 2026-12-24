// Purpose. After this, the reader can answer: "If the process dies between any two of these lines,
// is the event lost, invented, sent twice or fine?" One order is saved in a database and announced
// on a broker, and a billing consumer writes an invoice for each message. The reader puts one
// crash into any gap between two steps, for three designs, and reads what is left afterwards.
// Simplified: one order, one crash, the broker and billing stay up, and the restart is instant.

export type Design = "commitFirst" | "publishFirst" | "outbox";
export type Op = "insert" | "event" | "commit" | "publish" | "reply" | "mark";
export type Outcome = "fine" | "lost" | "invented" | "repeated";
export type Goal = "lost" | "invented" | "repeated" | "proof";

export const DESIGNS: Record<Design, { label: string; steps: Op[] }> = {
  commitFirst: { label: "Commit, then publish", steps: ["insert", "commit", "publish", "reply"] },
  publishFirst: { label: "Publish, then commit", steps: ["insert", "publish", "commit", "reply"] },
  outbox: { label: "Outbox table", steps: ["insert", "event", "commit", "reply", "publish", "mark"] },
};
export const DESIGN_IDS = Object.keys(DESIGNS) as Design[];
export const OPS: Record<Op, { who: string; text: string }> = {
  insert: { who: "service", text: "Insert the order row" },
  event: { who: "service", text: "Insert the event into the outbox table" },
  commit: { who: "service", text: "Commit the transaction" },
  publish: { who: "service", text: "Publish OrderPlaced to the broker" },
  reply: { who: "service", text: "Answer the customer" },
  mark: { who: "relay", text: "Mark the outbox row as sent" },
};
export const whoRuns = (d: Design, op: Op) => (d === "outbox" && op === "publish" ? "relay" : OPS[op].who);
export const opText = (d: Design, op: Op) => (d === "outbox" && op === "publish" ? "Read the row and publish OrderPlaced" : OPS[op].text);

export interface World {
  order: boolean;
  /** the outbox row, once committed */
  row: "none" | "waiting" | "sent";
  messages: number;
  invoices: number;
  replied: boolean;
}
export interface Result {
  design: Design;
  /** the crash comes after this many steps; null means no crash */
  gap: number | null;
  dedupe: boolean;
  world: World;
  outcome: Outcome;
  /** steps the relay ran again after the restart */
  again: Op[];
}

/** Run one order through a design, with at most one crash. */
export function play(design: Design, gap: number | null, dedupe: boolean): Result {
  const w: World = { order: false, row: "none", messages: 0, invoices: 0, replied: false };
  // what the open transaction holds; a crash throws it away
  let tx = { order: false, event: false };
  const run = (op: Op) => {
    if (op === "insert") tx.order = true;
    if (op === "event") tx.event = true;
    if (op === "commit") { w.order = tx.order; if (tx.event) w.row = "waiting"; tx = { order: false, event: false }; }
    if (op === "publish") { w.messages++; if (!dedupe || w.invoices === 0) w.invoices++; }
    if (op === "mark") w.row = "sent";
    if (op === "reply") w.replied = true;
  };
  const steps = DESIGNS[design].steps, again: Op[] = [];
  steps.slice(0, gap ?? steps.length).forEach(run);
  // after the restart only the table remembers anything
  if (gap !== null && w.row === "waiting") for (const op of ["publish", "mark"] as Op[]) { run(op); again.push(op); }
  const outcome: Outcome = w.order ? (w.invoices === 0 ? "lost" : w.invoices > 1 ? "repeated" : "fine") : w.invoices ? "invented" : "fine";
  return { design, gap, dedupe, world: w, outcome, again };
}
/** The gaps between two steps, as the number of finished steps. */
export const gaps = (d: Design) => DESIGNS[d].steps.slice(1).map((_, i) => i + 1);

export interface State {
  design: Design;
  dedupe: boolean;
  last: Result | null;
  seen: Partial<Record<string, Result>>;
  runs: number;
  done: Goal[];
}
export type Action =
  | { type: "design"; design: Design }
  | { type: "dedupe" }
  | { type: "run"; gap: number | null }
  | { type: "all" }
  | { type: "reset" };
export const keyOf = (d: Design, dedupe: boolean, gap: number | null) => `${d}:${dedupe}:${gap}`;
export const init = (): State => ({ design: "commitFirst", dedupe: false, last: null, seen: {}, runs: 0, done: [] });

function run(s: State, gap: number | null): State {
  const r = play(s.design, gap, s.dedupe);
  const n = { ...s, last: r, runs: s.runs + 1, seen: { ...s.seen, [keyOf(s.design, s.dedupe, gap)]: r } };
  const done = [...s.done], add = (g: Goal) => { if (!done.includes(g)) done.push(g); };
  if (r.outcome === "lost" || r.outcome === "invented") add(r.outcome);
  if (r.outcome === "repeated" && s.design === "outbox") add("repeated");
  if (gaps("outbox").every((g) => n.seen[keyOf("outbox", true, g)])) add("proof");
  return { ...n, done };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "design": return { ...s, design: a.design, last: null };
    case "dedupe": return { ...s, dedupe: !s.dedupe, last: null };
    case "run": return run(s, a.gap);
    case "all": {
      const n = gaps(s.design).reduce((x, g) => run(x, g), s);
      const bad = gaps(s.design).map((g) => n.seen[keyOf(s.design, s.dedupe, g)]!).find((r) => r.outcome !== "fine");
      return bad ? { ...n, last: bad } : n;
    }
  }
}

export function explain(r: Result): string {
  const w = r.world;
  if (r.gap === null) return "Nothing went wrong, so there is one order and one invoice. All three designs pass this test.";
  if (r.outcome === "lost") return "The order is in the database and nobody announced it. After the restart no code knows that a message is owed, so billing never writes an invoice.";
  if (r.outcome === "invented") return "The message went out, and then the transaction was lost with the crash. Billing has an invoice for an order that does not exist.";
  if (r.outcome === "repeated") return "The relay published and died before it could write that down. After the restart it sees a waiting row and publishes again. Billing writes a second invoice.";
  if (!w.order) return "The crash came before the commit, so there is no order and no message. The customer gets an error and can try again.";
  if (w.messages > 1) return "The message arrived twice, because the relay died before marking the row. Billing had already stored its ID and skipped the second copy.";
  if (r.again.length) return "The order and its event were committed together. After the restart the relay finds the waiting row and publishes it.";
  return "The order is saved and announced. Only the answer to the customer was lost, so the customer may try again, and that needs an idempotency key on the request.";
}
