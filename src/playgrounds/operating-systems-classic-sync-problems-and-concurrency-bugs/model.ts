// Purpose: after this, the reader can answer "I put a lock round it and it still goes wrong. Why?"
// Insight: a lock says "not at the same time". It never says "this one first". A bug that needs
// two steps to stay together wants a lock. A bug that needs one step to come first wants the
// steps in that order, or a wait.

export type Bug = "export" | "credit";
export type Tool = "none" | "lock" | "wait";
export type Guess = "zero" | "some" | "all";
export const BUGS: Bug[] = ["export", "credit"];
export const TOOLS: Tool[] = ["none", "lock", "wait"];
export const TOOL_LABEL: Record<Tool, string> = { none: "Nothing", lock: "A lock round each side", wait: "A wait" };

export interface Side { name: string; steps: [string, string] }
export const SIDES: Record<Bug, [Side, Side]> = {
  export: [
    { name: "Starter", steps: ["write a log line", "add the row: running"] },
    { name: "Worker", steps: ["make the file", "if the row is there: ready"] },
  ],
  credit: [
    { name: "Request 1", steps: ["read the credits", "write credits - 1"] },
    { name: "Request 2", steps: ["read the credits", "write credits - 1"] },
  ],
};
/** What the wait makes the second side do. */
export const WAIT_NOTE: Record<Bug, string> = {
  export: "The worker sets ready only after the row is there.",
  credit: "Request 2 begins only after request 1 is done.",
};

/** One order of steps: which side ran, 0 or 1. */
export type Order = (0 | 1)[];

/** May this side run its next step now, with this tool? */
export function allowed(bug: Bug, tool: Tool, done: Order, who: 0 | 1): boolean {
  const n = [done.filter((d) => d === 0).length, done.filter((d) => d === 1).length];
  if (n[who] === 2) return false;
  if (tool === "lock") return n[1 - who] !== 1; // the other side is inside
  if (tool === "wait" && who === 1) return bug === "export" ? n[1] === 0 || n[0] === 2 : n[0] === 2;
  return true;
}

export interface World { row: "none" | "running" | "ready"; file: boolean; credits: number; seen: [number, number] }
/** Plays an order and returns what is in memory afterwards. */
export function world(bug: Bug, done: Order): World {
  const w: World = { row: "none", file: false, credits: 5, seen: [0, 0] };
  const n = [0, 0];
  for (const who of done) {
    const step = n[who]++;
    if (bug === "export") {
      if (who === 0 && step === 1) w.row = "running";
      if (who === 1 && step === 0) w.file = true;
      if (who === 1 && step === 1 && w.row !== "none") w.row = "ready";
    } else if (step === 0) w.seen[who] = w.credits;
    else w.credits = w.seen[who] - 1;
  }
  return w;
}
export const over = (done: Order) => done.length === 4;
export function wrong(bug: Bug, done: Order): boolean {
  const w = world(bug, done);
  return over(done) && (bug === "export" ? w.row !== "ready" : w.credits !== 3);
}

/** All orders that this tool still lets happen. */
export function orders(bug: Bug, tool: Tool): Order[] {
  const out: Order[] = [];
  const go = (done: Order) => {
    if (over(done)) { out.push(done); return; }
    for (const who of [0, 1] as const) if (allowed(bug, tool, done, who)) go([...done, who]);
  };
  go([]);
  return out;
}
export const count = (bug: Bug, tool: Tool) => { const all = orders(bug, tool); return { all: all.length, bad: all.filter((o) => wrong(bug, o)).length }; };

export interface State {
  bug: Bug;
  tool: Tool;
  done: Order;
  guess: Guess | null;
  /** The combinations for which the reader has asked for all orders. */
  tried: string[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "bug"; bug: Bug }
  | { type: "tool"; tool: Tool }
  | { type: "step"; who: 0 | 1 }
  | { type: "all" }
  | { type: "show"; order: Order }
  | { type: "again" }
  | { type: "reset" };
export const init = (): State => ({ bug: "export", tool: "none", done: [], guess: null, tried: [] });
export const key = (bug: Bug, tool: Tool) => `${bug}/${tool}`;
export const hasTried = (s: State, bug: Bug, tool: Tool) => s.tried.includes(key(bug, tool));
/** The tool that leaves no bad order and forces nothing that the bug does not need. */
export const RIGHT: Record<Bug, Tool> = { export: "wait", credit: "lock" };
export const solved = (s: State) => BUGS.every((b) => hasTried(s, b, RIGHT[b]));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "bug": return { ...s, bug: a.bug, tool: "none", done: [] };
    case "tool": return { ...s, tool: a.tool, done: [] };
    case "step": return allowed(s.bug, s.tool, s.done, a.who) ? { ...s, done: [...s.done, a.who] } : s;
    case "all": return { ...s, tried: [...new Set([...s.tried, key(s.bug, s.tool)])] };
    case "show": return { ...s, done: a.order };
    case "again": return { ...s, done: [] };
    case "reset": return init();
  }
}
