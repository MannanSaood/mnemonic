// Closures playground: three callbacks are made in a loop and run a minute later, when the
// function that made them has returned and its part of the stack belongs to another call.
//
// Purpose. After this, the reader can answer: "What does a callback made in a loop see when it
// finally runs?" It depends on what the closure kept. A stack position shows whatever is there
// now. A copy of the value never changes. The variable itself shows the last value written to it,
// so it matters whether the loop has one variable or a new one for each turn.
//
// The model runs the script on a stack and a heap of cells: capture opens a cell, leaving a scope
// closes it. Plain state + a pure step function, so everything is tested without a browser.

export type Keep = "slot" | "value" | "variable";
export type Loop = "one" | "each";
export const JOBS = ["inv-101", "inv-102", "inv-103"];
export interface Config { keep: Keep; loop: Loop }

export interface Slot { name: string; value: number; owner: string }
export interface Cell { id: number; name: string; slot: number; closed: boolean; value: number }
export type Held = { kind: "slot"; at: number } | { kind: "value"; value: number } | { kind: "cell"; id: number };
export interface Closure { id: number; i: Held; sent: Held }
export interface Send { job: string | null; index: number; count: number }
export interface Moment { line: LineKey; note: string; stack: Slot[]; cells: Cell[]; closures: Closure[]; sends: Send[]; reads?: number }

export type LineKey = "sent" | "loop" | "after" | "return" | "export" | "later";
export const SCRIPT: { key: LineKey | "plain"; text: string; indent: number }[] = [
  { key: "plain", text: "fn retryAll() {", indent: 0 },
  { key: "sent", text: "let sent = 0", indent: 1 },
  { key: "loop", text: "for let i = 0; i < 3; i += 1 {", indent: 1 },
  { key: "after", text: "after(60, fn() { sent += 1; resend(jobs[i], sent) })", indent: 2 },
  { key: "plain", text: "}", indent: 1 },
  { key: "return", text: "}", indent: 0 },
  { key: "export", text: "retryAll(); exportReport()", indent: 0 },
  { key: "later", text: "// 60 seconds later, the three callbacks run", indent: 0 },
];

/** exportReport's locals. They land where retryAll's were. */
const REPORT: Slot[] = [{ name: "rows", value: 512, owner: "exportReport" }, { name: "format", value: 7, owner: "exportReport" }];

export function run({ keep, loop }: Config): Moment[] {
  const out: Moment[] = [];
  let stack: Slot[] = [];
  const cells: Cell[] = [], closures: Closure[] = [], sends: Send[] = [];
  const snap = (line: LineKey, note: string, reads?: number) => out.push(structuredClone({ line, note, stack, cells, closures, sends, reads }));

  const capture = (at: number): Held => {
    if (keep === "slot") return { kind: "slot", at };
    if (keep === "value") return { kind: "value", value: stack[at].value };
    let c = cells.find((x) => !x.closed && x.slot === at);
    if (!c) cells.push((c = { id: cells.length, name: stack[at].name, slot: at, closed: false, value: 0 }));
    return { kind: "cell", id: c.id };
  };
  /** The locals from `from` up go away. Captured ones move to the heap first. */
  const leave = (from: number): Cell[] => {
    const moved = cells.filter((c) => !c.closed && c.slot >= from);
    for (const c of moved) { c.value = stack[c.slot].value; c.closed = true; }
    stack = stack.slice(0, from);
    return moved;
  };
  const read = (h: Held): number => {
    if (h.kind === "value") return h.value;
    if (h.kind === "slot") return stack[h.at].value;
    const c = cells[h.id];
    return c.closed ? c.value : stack[c.slot].value;
  };
  const write = (h: Held, v: number) => {
    if (h.kind === "value") h.value = v;
    else if (h.kind === "slot") stack[h.at].value = v;
    else if (cells[h.id].closed) cells[h.id].value = v;
    else stack[cells[h.id].slot].value = v;
  };

  stack.push({ name: "sent", value: 0, owner: "retryAll" });
  snap("sent", "sent is a local of retryAll, so it sits on the stack.");
  stack.push({ name: "i", value: 0, owner: "retryAll" });
  for (let i = 0; i < 3; i++) {
    closures.push({ id: i, i: capture(1), sent: capture(0) });
    snap("after", `Callback ${i + 1} is made while i is ${i}. ${keep === "slot" ? "It notes two stack positions."
      : keep === "value" ? `It copies the values: i is ${i}, sent is 0.`
      : i > 0 && loop === "one" ? "It gets the same two cells as the one before." : i > 0 ? "It shares sent, and gets a cell of its own for i." : "Each variable gets a cell that points at its place on the stack."}`);
    // A loop with a fresh variable per turn ends the old one here, then counts up in the new one.
    if (loop === "each") {
      const moved = leave(1);
      if (moved.length) snap("loop", `The turn ends. Its i moves into the cell with the value ${i}, and the next turn gets a new i.`);
      stack.push({ name: "i", value: i, owner: "retryAll" });
    }
    stack[1].value = i + 1;
  }
  snap("loop", "i is now 3, and the loop ends.");
  const moved = leave(0);
  snap("return", keep === "variable" ? `retryAll returns. ${moved.map((c) => `${c.name} = ${c.value}`).join(" and ")} ${moved.length === 1 ? "moves" : "move"} to the heap, because callbacks still use ${moved.length === 1 ? "it" : "them"}.`
    : keep === "slot" ? "retryAll returns, and its locals are gone. The callbacks still hold the positions." : "retryAll returns, and its locals are gone. The callbacks have their copies.");
  stack = REPORT.map((s) => ({ ...s }));
  snap("export", "exportReport runs, and its locals take the same places on the stack.");
  for (const c of closures) {
    const count = read(c.sent) + 1;
    write(c.sent, count);
    const index = read(c.i);
    sends.push({ index, count, job: JOBS[index] ?? null });
    snap("later", `Callback ${c.id + 1} reads i = ${index} and counts sent up to ${count}. ${JOBS[index] ? `It resends ${JOBS[index]}.` : `There is no jobs[${index}], so nothing is resent.`}`, c.id);
  }
  return out;
}

/* ---------------- playground state ---------------- */

export interface Outcome { sends: Send[]; rightJobs: boolean; rightCount: boolean; damaged: boolean }
export function outcome(cfg: Config): Outcome {
  const last = run(cfg).at(-1)!;
  return {
    sends: last.sends,
    rightJobs: last.sends.every((s, i) => s.job === JOBS[i]),
    rightCount: last.sends.every((s, i) => s.count === i + 1),
    damaged: last.stack.some((s, i) => s.value !== REPORT[i].value),
  };
}

export type GoalId = "none" | "stomp" | "copy" | "right";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "none", text: "Let all three callbacks run past the end of the list." },
  { id: "stomp", text: "Let a callback write into the memory of another function." },
  { id: "copy", text: "Resend the right three webhooks, with a counter that is wrong." },
  { id: "right", text: "Get both the webhooks and the counter right." },
];

export interface State extends Config { at: number; finished: boolean; goals: Record<GoalId, boolean>; tried: Record<string, Outcome> }
export type Action = { type: "keep"; keep: Keep } | { type: "loop"; loop: Loop } | { type: "step" } | { type: "run" } | { type: "reset" };
export const keyOf = (c: Config) => `${c.keep}/${c.loop}`;

export const init = (): State => ({ keep: "variable", loop: "one", at: 0, finished: false, goals: { none: false, stomp: false, copy: false, right: false }, tried: {} });

function finish(s: State): State {
  const o = outcome(s);
  const goals = {
    none: s.goals.none || (s.keep === "variable" && o.sends.every((x) => x.job === null)),
    stomp: s.goals.stomp || o.damaged,
    copy: s.goals.copy || (o.rightJobs && !o.rightCount),
    right: s.goals.right || (o.rightJobs && o.rightCount),
  };
  return { ...s, at: run(s).length, finished: true, goals, tried: { ...s.tried, [keyOf(s)]: o } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "keep": return { ...s, keep: a.keep, at: 0, finished: false };
    case "loop": return { ...s, loop: a.loop, at: 0, finished: false };
    case "step": return s.finished ? s : s.at + 1 >= run(s).length ? finish(s) : { ...s, at: s.at + 1 };
    case "run": return finish(s);
    case "reset": return init();
  }
}
