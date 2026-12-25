// Purpose: after this, the reader can answer: "When I pass a function to someone else, what will it
// receive?"
//
// One insight: the caller decides. map calls every callback with the item, its index and the whole
// list, and with no this. A function that asks for less is accepted, and the rest is dropped. The
// day it gets a second parameter, it starts to receive the index. The reader changes the function,
// passes it directly or in an arrow, and reads which invoices reach the customers.
//
// The tests compile every program and run the emitted code.

export type Fn = "id" | "back" | "flag" | "options" | "method";
export type Pass = "direct" | "arrow";
export const FNS: Fn[] = ["id", "back", "flag", "options", "method"];
export const PASSES: Pass[] = ["direct", "arrow"];

/** Totals in dollars, oldest first. The draft is not approved yet. */
export const INVOICES = [
  { id: "A", versions: [100, 120, 140], draft: 150 },
  { id: "B", versions: [80, 95], draft: 99 },
  { id: "C", versions: [60, 75, 90, 105], draft: 110 },
] as const;

export const FN: Record<Fn, { label: string; name: string; second: string | null; lines: string[] }> = {
  id: { label: "Takes the id", name: "load", second: null, lines: [
    "function load(id: string) {",
    "  return pick(id, 0);",
    "}"] },
  back: { label: "Adds versionsBack", name: "load", second: "versionsBack", lines: [
    "function load(id: string, versionsBack = 0) {",
    "  return pick(id, versionsBack);",
    "}"] },
  flag: { label: "Adds a yes/no flag", name: "load", second: "drafts", lines: [
    "function load(id: string, drafts = false) {",
    "  return drafts ? draft(id) : pick(id, 0);",
    "}"] },
  options: { label: "Adds an options object", name: "load", second: "{ versionsBack }", lines: [
    "function load(id: string, { versionsBack = 0 }: { versionsBack?: number } = {}) {",
    "  return pick(id, versionsBack);",
    "}"] },
  method: { label: "Is a method", name: "archive.load", second: null, lines: [
    "class Archive {",
    "  back = 0;",
    "  load(id: string) { return pick(id, this.back); }",
    "}",
    "const archive = new Archive();"] },
};

export const callLine = (f: Fn, p: Pass) =>
  p === "direct" ? `const totals = ids.map(${FN[f].name});` : `const totals = ids.map((id) => ${FN[f].name}(id));`;

export const PRELUDE = [
  `const data = ${JSON.stringify(INVOICES)};`,
  "const row = (id: string) => data.find((d) => d.id === id)!;",
  "const pick = (id: string, back: number): number => { const v = row(id).versions; return v[Math.max(0, v.length - 1 - back)]; };",
  "const draft = (id: string): number => row(id).draft;",
  "const ids = data.map((d) => d.id);",
];
export const source = (f: Fn, p: Pass) => [...PRELUDE, ...FN[f].lines, callLine(f, p)].join("\n") + "\n";

/** The compiler's message for passing the function directly, or null. An arrow always fits here. */
export function message(f: Fn, p: Pass): string | null {
  if (p === "arrow") return null;
  if (f === "flag") return "Types of parameters 'drafts' and 'index' are incompatible.";
  if (f === "options") return "Types of parameters '__1' and 'index' are incompatible.";
  return null;
}

export interface Case { fn: Fn; pass: Pass; count: 1 | 3 }

/** What reaches the function in the call for item i. */
export function received({ fn, pass }: Pick<Case, "fn" | "pass">, i: number): { name: string; value: string; used: boolean }[] {
  const id = INVOICES[i].id;
  const second = FN[fn].second;
  const self = fn === "method" ? [{ name: "this", value: pass === "direct" ? "undefined" : "archive", used: true }] : [];
  if (pass === "arrow") return [...self, { name: "id", value: `"${id}"`, used: true }];
  return [...self,
    { name: "id", value: `"${id}"`, used: true },
    { name: second ?? "dropped", value: String(i), used: second !== null },
    { name: "dropped", value: "the list", used: false },
  ];
}

export type Outcome = { kind: "throws"; message: string } | { kind: "sent"; totals: number[] };
export function run({ fn, pass, count }: Case): Outcome {
  if (fn === "method" && pass === "direct") return { kind: "throws", message: "Cannot read properties of undefined (reading 'back')" };
  return { kind: "sent", totals: INVOICES.slice(0, count).map((inv, i) => {
    const last = inv.versions.length - 1;
    if (pass === "direct" && fn === "back") return inv.versions[Math.max(0, last - i)];
    if (pass === "direct" && fn === "flag" && i > 0) return inv.draft;
    return inv.versions[last];
  }) };
}
export const latest = (i: number): number => INVOICES[i].versions[INVOICES[i].versions.length - 1];
export const wrong = (k: Case): number => {
  const o = run(k);
  return o.kind === "throws" ? k.count : o.totals.filter((t, i) => t !== latest(i)).length;
};
/** Compiles without a message and still goes wrong. */
export const silent = (k: Case) => message(k.fn, k.pass) === null && wrong(k) > 0;

export const why = (k: Case): string => {
  if (k.pass === "arrow") return "The arrow passes the id and nothing else, so the function gets what its author had in mind.";
  switch (k.fn) {
    case "id": return "map passes three things. The function takes one, and the other two are dropped.";
    case "back": return k.count === 1
      ? "One invoice is right, because its index is 0. A test with one invoice would pass."
      : "The index landed in versionsBack. Both are numbers, so the compiler has nothing to say.";
    case "flag": return "The index is a number and the flag is a boolean, so the compiler refuses. In plain JavaScript every index above 0 counts as yes.";
    case "options": return "A number is no options object, so the compiler refuses. The program would be right here, since a number has no versionsBack.";
    case "method": return "map calls the function on its own, so nobody supplies this. The type of the callback does not mention it.";
  }
};

/* ---------------- playground state ---------------- */

export type Predict = "refused" | "ignored" | "old";
export const PREDICT_ANSWER: Predict = "old";
export type ChallengeId = "one" | "silent" | "refuse" | "arrow";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "silent", text: "Find both functions that compile when passed directly and go wrong." },
  { id: "one", text: "Make the versionsBack mistake invisible by changing the number of invoices." },
  { id: "refuse", text: "Add a setting in a form that makes the compiler refuse the direct call." },
  { id: "arrow", text: "Run a function that went wrong again in an arrow." },
];

export interface State extends Case { ran: string[]; predict: Predict | null; done: ChallengeId[] }
export type Action =
  | { type: "fn"; value: Fn }
  | { type: "pass"; value: Pass }
  | { type: "count"; value: 1 | 3 }
  | { type: "run" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const keyOf = (k: Case) => `${k.fn}/${k.pass}/${k.count}`;
export const hasRun = (s: State) => s.ran.includes(keyOf(s));
export const init = (): State => ({ fn: "id", pass: "direct", count: 3, ran: [], predict: null, done: [] });
export const revealed = (s: State) => s.ran.includes("back/direct/3");
export const casesOf = (s: State): Case[] => s.ran.map((k) => {
  const [fn, pass, count] = k.split("/") as [Fn, Pass, string];
  return { fn, pass, count: Number(count) as 1 | 3 };
});

function reached(s: State): ChallengeId[] {
  const out: ChallengeId[] = [];
  const all = casesOf(s);
  const bad = new Set(all.filter(silent).map((k) => k.fn));
  if (bad.size === 2) out.push("silent");
  if (s.ran.includes("back/direct/1")) out.push("one");
  if (all.some((k) => k.pass === "direct" && (k.fn === "options" || k.fn === "flag"))) out.push("refuse");
  if (all.some((k) => k.pass === "arrow" && bad.has(k.fn))) out.push("arrow");
  return out;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "fn": return { ...s, fn: a.value };
    case "pass": return { ...s, pass: a.value };
    case "count": return { ...s, count: a.value };
    case "run": {
      if (hasRun(s)) return s;
      const n = { ...s, ran: [...s.ran, keyOf(s)] };
      return { ...n, done: [...new Set([...s.done, ...reached(n)])] };
    }
  }
}
