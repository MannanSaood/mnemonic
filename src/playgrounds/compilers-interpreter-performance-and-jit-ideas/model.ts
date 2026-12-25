// Interpreter-speed playground: one add instruction, run for many payments by four versions of
// the same machine.
//
// Purpose. After this, the reader can answer: "How can an interpreter skip a question and still be
// right?" It acts on the last answer and checks it with one comparison. A failed check costs a few
// extra steps. Leaving the check out gives a wrong total without an error.
//
// Every payment is simulated. The costs are made up and kept in one table: the order of the
// versions depends on their size, and the correct results do not.

export type Version = "general" | "guess" | "blind" | "compiled";
export const VERSIONS: { id: Version; name: string; how: string }[] = [
  { id: "general", name: "General add", how: "asks for both kinds every time" },
  { id: "guess", name: "Guess and check", how: "expects two numbers, checks, can go back" },
  { id: "blind", name: "Guess, no check", how: "takes everything for a number" },
  { id: "compiled", name: "Compiled when hot", how: "guess and check, as machine code after 100 runs" },
];
export const COST = { dispatch: 2, questions: 5, check: 1, add: 1, compile: 1000, leave: 200 } as const;
export const HOT = 100;
export type TextMix = "none" | "one" | "half";
export const SIZES = [10, 200, 1000, 100000] as const;
export type Size = (typeof SIZES)[number];

export interface Setup { size: Size; text: TextMix }
export const isText = (s: Setup, i: number) => (s.text === "half" ? i % 2 === 1 : s.text === "one" && i === Math.floor(s.size / 2));
/** Every payment adds this many cents. */
export const AMOUNT = 100;

export interface Outcome { version: Version; total: number; right: boolean; cost: number; parts: { dispatch: number; questions: number; add: number; compile: number }; failed: number; compiledAt: number | null }

export function run(version: Version, s: Setup): Outcome {
  const parts = { dispatch: 0, questions: 0, add: 0, compile: 0 };
  let total = 0, failed = 0, fast = false, count = 0, machine = false, compiledAt: number | null = null;
  const general = () => { parts.dispatch += COST.dispatch; parts.questions += COST.questions; parts.add += COST.add; };
  for (let i = 0; i < s.size; i++) {
    const text = isText(s, i);
    total += version === "blind" && text ? 0 : AMOUNT;
    if (version === "general") { general(); continue; }
    if (version === "blind") { parts.dispatch += COST.dispatch; parts.add += COST.add; continue; }
    if (version === "compiled" && fast && !machine && ++count >= HOT) { machine = true; compiledAt ??= i; parts.compile += COST.compile; }
    if (!fast) { general(); fast = !text; continue; }
    if (!machine) parts.dispatch += COST.dispatch;
    parts.questions += COST.check;
    if (!text) { parts.add += COST.add; continue; }
    failed++;
    if (machine) { parts.compile += COST.leave; machine = false; }
    fast = false; count = 0;
    general();
  }
  return { version, total, right: total === s.size * AMOUNT, cost: parts.dispatch + parts.questions + parts.add + parts.compile, parts, failed, compiledAt };
}
export const runAll = (s: Setup) => Object.fromEntries(VERSIONS.map((v) => [v.id, run(v.id, s)])) as Record<Version, Outcome>;

export type GoalId = "small" | "wrong" | "slower" | "early" | "late";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "small", text: "Send one text amount and see what the failed guess costs." },
  { id: "wrong", text: "Get a wrong total." },
  { id: "slower", text: "Find data for which guessing is slower than asking every time." },
  { id: "early", text: "Find a number of payments for which compiling does not pay." },
  { id: "late", text: "Find one for which it pays best." },
];
export interface State extends Setup { ran: Record<Version, Outcome> | null; goals: Record<GoalId, boolean> }
export type Action = { type: "size"; size: Size } | { type: "text"; text: TextMix } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ size: 1000, text: "none", ran: null, goals: { small: false, wrong: false, slower: false, early: false, late: false } });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "size": return { ...s, size: a.size, ran: null };
    case "text": return { ...s, text: a.text, ran: null };
    case "reset": return init();
    case "run": {
      const ran = runAll(s), goals = { ...s.goals };
      if (s.text === "one" && ran.guess.failed === 1) goals.small = true;
      if (!ran.blind.right) goals.wrong = true;
      if (ran.guess.cost > ran.general.cost) goals.slower = true;
      if (ran.compiled.compiledAt !== null && ran.compiled.cost > ran.guess.cost) goals.early = true;
      if (ran.compiled.cost < 0.6 * ran.guess.cost) goals.late = true;
      return { ...s, ran, goals };
    }
  }
}
