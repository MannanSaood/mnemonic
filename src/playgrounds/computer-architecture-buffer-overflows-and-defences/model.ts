// Overflow playground: one buffer, its neighbours, a write that goes wrong, and three defences.
//
// Purpose. After this, the reader can answer: "Who notices a bad write, and when?" A check before
// the write notices it first and nothing changes. A guard value and a shadow stack look when the
// function returns, and each sees only its own cells.
//
// The cells are a model of a stack frame. Real sizes and orders differ between compilers.

export interface Zone { id: "buffer" | "amount" | "guard" | "return" | "caller"; name: string; from: number; to: number }
export const ZONES: Zone[] = [
  { id: "buffer", name: "name, 16 bytes", from: 0, to: 16 },
  { id: "amount", name: "amount", from: 16, to: 24 },
  { id: "guard", name: "guard", from: 24, to: 32 },
  { id: "return", name: "return address", from: 32, to: 40 },
  { id: "caller", name: "caller's data", from: 40, to: 48 },
];
export const END = 48, SPACE = 16;
export type Kind = "copy" | "index";
export interface Setup { kind: Kind; length: number; index: number; bounds: boolean; guard: boolean; shadow: boolean }
export type Noticed = "nothing-wrong" | "before" | "guard" | "shadow" | "wrong-return" | "never";
export interface Result { touched: number[]; hit: Zone["id"][]; noticed: Noticed }

export function run(s: Setup): Result {
  const want = s.kind === "copy" ? Array.from({ length: s.length }, (_, i) => i) : [s.index];
  if (!want.some((i) => i >= SPACE)) return { touched: want, hit: [], noticed: "nothing-wrong" };
  if (s.bounds) return { touched: [], hit: [], noticed: "before" };
  const hit = ZONES.filter((z) => z.id !== "buffer" && want.some((i) => i >= z.from && i < z.to)).map((z) => z.id);
  // At the return, the guard is compared first and the return address after it.
  const noticed: Noticed = s.guard && hit.includes("guard") ? "guard" : hit.includes("return") ? (s.shadow ? "shadow" : "wrong-return") : "never";
  return { touched: want, hit, noticed };
}

export type GoalId = "silent" | "guard" | "behind" | "shadow" | "bounds";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "silent", text: "Change the amount with the guard on, without anybody noticing." },
  { id: "guard", text: "Let the guard stop the program." },
  { id: "behind", text: "Change the return address without touching the guard." },
  { id: "shadow", text: "Let the shadow stack notice that." },
  { id: "bounds", text: "Stop a bad write before anything has changed." },
];
export interface State extends Setup { ran: Result | null; tried: number; damaged: number; goals: Record<GoalId, boolean> }
export type Action = { type: "set"; setup: Partial<Setup> } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ kind: "copy", length: 12, index: 34, bounds: false, guard: true, shadow: false, ran: null, tried: 0, damaged: 0, goals: { silent: false, guard: false, behind: false, shadow: false, bounds: false } });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": return { ...s, ...a.setup, ran: null };
    case "reset": return init();
    case "run": {
      const ran = run(s), goals = { ...s.goals };
      if (s.guard && ran.noticed === "never" && ran.hit.includes("amount")) goals.silent = true;
      if (ran.noticed === "guard") goals.guard = true;
      if (s.guard && ran.hit.includes("return") && !ran.hit.includes("guard")) goals.behind = true;
      if (ran.noticed === "shadow") goals.shadow = true;
      if (ran.noticed === "before") goals.bounds = true;
      const bad = ran.noticed !== "nothing-wrong";
      return { ...s, ran, goals, tried: s.tried + (bad ? 1 : 0), damaged: s.damaged + (ran.hit.length ? 1 : 0) };
    }
  }
}
