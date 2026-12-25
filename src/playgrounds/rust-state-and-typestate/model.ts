// Typestate playground: a payout run that finance must approve before the bank gets it.
//
// Purpose. After this, the reader can answer: "What do I gain when each state has its own type,
// and what do I give up?" A call at the wrong time stops compiling, before anything runs, and a
// step uses up the old value. A state that is known only at run time needs an enum and a match.
//
// The reader writes a small program, line by line. The same calls go through two designs: one
// struct with a status field, and one type per state. The error codes and texts are those of
// rustc 1.90 for these programs. rustc looks for unknown names first, then for missing methods,
// and checks moves only when the rest is right; so does firstError.

export type Name = "draft" | "approved" | "sent";
export type Method = "add" | "approve" | "send";
export interface Call { on: Name; m: Method }
export type Guess = "copy" | "same" | "refused";
export const ANSWER: Guess = "refused";
export const EUROS = 400;
export const MAX_CALLS = 8;
export const TYPE: Record<Name, string> = { draft: "PayoutRun<Draft>", approved: "PayoutRun<Approved>", sent: "PayoutRun<Sent>" };
export const HAS: Record<Name, Method[]> = { draft: ["add", "approve"], approved: ["send"], sent: [] };
export const BUTTONS: Call[] = [
  { on: "draft", m: "add" }, { on: "draft", m: "approve" }, { on: "draft", m: "send" },
  { on: "approved", m: "add" }, { on: "approved", m: "send" }, { on: "sent", m: "add" }, { on: "sent", m: "send" },
];

const ARGS: Record<Method, string> = { add: "line_400", approve: "ana", send: "&mut bank" };
export const code = (c: Call): string => {
  const call = `${c.on}.${c.m}(${ARGS[c.m]})`;
  return c.m === "approve" ? `let approved = ${call};` : c.m === "send" ? `let sent = ${call}?;` : `${call};`;
};

export interface CompileError { line: number; code: "E0425" | "E0599" | "E0382"; text: string; why: string }

/** The first error rustc reports for the typestate program, or null. Lines count from 0. */
export function firstError(calls: Call[]): CompileError | null {
  const known = new Set<Name>(["draft"]);
  for (const [line, c] of calls.entries()) {
    if (!known.has(c.on)) return { line, code: "E0425", text: `cannot find value \`${c.on}\` in this scope`, why: c.on === "approved" ? "Only approve gives you an approved run, and it has not been called yet." : "Only send gives you a sent run, and it has not been called yet." };
    if (c.m === "approve") known.add("approved");
    if (c.m === "send") known.add("sent");
  }
  for (const [line, c] of calls.entries())
    if (!HAS[c.on].includes(c.m)) return { line, code: "E0599", text: `no method named \`${c.m}\` found for struct \`${TYPE[c.on]}\` in the current scope`, why: `A run in this state has no ${c.m}. There is no check to forget, because there is nothing to call.` };
  const moved = new Set<Name>();
  for (const [line, c] of calls.entries()) {
    if (moved.has(c.on)) return { line, code: "E0382", text: `${c.m === "add" ? "borrow" : "use"} of moved value: \`${c.on}\``, why: `${c.on === "draft" ? "approve" : "send"} took the run by value. The name is still there, and what it named has moved on.` };
    if (c.m === "approve") { moved.add("draft"); moved.delete("approved"); }
    if (c.m === "send") { moved.add(c.on); moved.delete("sent"); }
  }
  return null;
}

export type Status = "Draft" | "Approved" | "Sent";
export interface Outcome { status: Status; ran: number; total: number; approved: number; paid: number; unapproved: number; unpaid: number; stoppedAt: number | null }

/** The same calls on one struct with a status field. With `checks` off, add was forgotten. */
export function runStatus(calls: Call[], checks: boolean): Outcome {
  const o: Outcome = { status: "Draft", ran: 0, total: 0, approved: 0, paid: 0, unapproved: 0, unpaid: 0, stoppedAt: null };
  for (const [i, c] of calls.entries()) {
    const ok = c.m === "add" ? !checks || o.status === "Draft" : c.m === "approve" ? o.status === "Draft" : o.status === "Approved";
    if (!ok) { o.stoppedAt = i; return o; }
    o.ran++;
    if (c.m === "add") { o.total += EUROS; if (o.status === "Sent") o.unpaid += EUROS; }
    if (c.m === "approve") { o.status = "Approved"; o.approved = o.total; }
    if (c.m === "send") { o.status = "Sent"; o.paid = o.total; o.unapproved = o.total - o.approved; }
  }
  return o;
}

export type Loader = "direct" | "match";
/** What happens to a run that the nightly job loads from the database. */
export function load(row: Status, how: Loader): { compiles: boolean; sends: boolean; text: string } {
  if (how === "direct") return { compiles: false, sends: false, text: "error[E0599]: no method named `send` found for enum `AnyRun` in the current scope" };
  const text = { Draft: "The Draft arm runs: finance gets a reminder. Nothing is sent.", Approved: "The Approved arm runs. In it, run is a PayoutRun<Approved>, so send exists, and the bank gets the run.", Sent: "The Sent arm runs, and there is nothing to do." }[row];
  return { compiles: true, sends: row === "Approved", text };
}

export interface State { calls: Call[]; checks: boolean; row: Status; how: Loader; guess: Guess | null; revealed: boolean; done: string[] }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "call"; call: Call }
  | { type: "undo" } | { type: "clear" }
  | { type: "checks"; checks: boolean }
  | { type: "row"; row: Status }
  | { type: "how"; how: Loader }
  | { type: "reset" };

export const CHALLENGES = [
  { id: "leak", text: "In the status design, send money that nobody approved." },
  { id: "method", text: "Call something that this state does not have (E0599)." },
  { id: "moved", text: "Use a run after a step has used it up (E0382)." },
  { id: "half", text: "Put a check in every method, and still get a program that fails after part of it ran." },
  { id: "both", text: "Write a program that pays out in both designs." },
  { id: "load", text: "Send an approved run that came from the database." },
];

export const init = (): State => ({ calls: [{ on: "draft", m: "add" }], checks: false, row: "Draft", how: "direct", guess: null, revealed: false, done: [] });

function settle(s: State): State {
  const e = firstError(s.calls);
  const o = runStatus(s.calls, s.checks);
  const won = [
    o.unapproved > 0 && "leak",
    e?.code === "E0599" && "method",
    e?.code === "E0382" && "moved",
    s.checks && o.stoppedAt !== null && o.ran > 0 && "half",
    !e && o.stoppedAt === null && o.paid > 0 && o.unapproved === 0 && "both",
    load(s.row, s.how).sends && "load",
  ].filter((x): x is string => !!x);
  return { ...s, revealed: s.revealed || e?.code === "E0382", done: [...new Set([...s.done, ...won])] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "call": return s.calls.length >= MAX_CALLS ? s : settle({ ...s, calls: [...s.calls, a.call] });
    case "undo": return settle({ ...s, calls: s.calls.slice(0, -1) });
    case "clear": return settle({ ...s, calls: [] });
    case "checks": return settle({ ...s, checks: a.checks });
    case "row": return settle({ ...s, row: a.row });
    case "how": return settle({ ...s, how: a.how });
    case "reset": return init();
  }
}
