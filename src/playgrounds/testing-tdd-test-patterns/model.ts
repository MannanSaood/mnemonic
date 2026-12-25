// Purpose. After this, the reader can answer: "Which test on my list do I write next, how do I tell
// that it is too big, and what do I do with the idea that comes up while I am busy with another one?"
//
// The model: a function that reads a backup setting such as "1w3d" and returns a number of days.
// Six tests are on the list. Each needs some parts of the code (NEEDS). The reader picks a test, and
// the step is as big as the number of parts that are still missing. While a test is red, new ideas
// come up. The reader puts each one on the list, starts it at once, or lets it go. In the end five
// settings from real customers are read by the code.
//
// Executed: read() below runs with the parts written so far. Red, green and the customers' results
// all come from it. The tests check that NEEDS is right and that nothing in it could be left out.
// Declared, not measured: LIMIT. In this model you are sure of a step with up to two missing parts.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Part = "call" | "digits" | "week" | "several" | "empty" | "unit" | "space" | "case" | "strict";
export const PART: Record<Part, string> = {
  call: "the function itself", digits: "reading a number", week: "w means 7 days", several: "adding up several parts",
  empty: "refusing an empty setting", unit: "refusing a number without a unit", space: "skipping spaces", case: "capital letters", strict: "refusing anything else",
};
export type Result = number | "error";
export type TestId = "zero" | "days" | "weeks" | "mixed" | "blank" | "bare" | "spaced" | "capital" | "minus";
export const TESTS: Record<TestId, { input: string; want: Result; needs: Part[] }> = {
  zero: { input: "0d", want: 0, needs: ["call"] },
  days: { input: "30d", want: 30, needs: ["call", "digits"] },
  weeks: { input: "2w", want: 14, needs: ["call", "digits", "week"] },
  mixed: { input: "1w3d", want: 10, needs: ["call", "digits", "week", "several"] },
  blank: { input: "", want: "error", needs: ["call", "empty"] },
  bare: { input: "30", want: "error", needs: ["call", "digits", "unit"] },
  spaced: { input: "1w 3d", want: 10, needs: ["call", "digits", "week", "several", "space"] },
  capital: { input: "2W", want: 14, needs: ["call", "digits", "week", "case"] },
  minus: { input: "-5d", want: "error", needs: ["call", "strict"] },
};
/** The list in the order somebody might write it down, with the real-life case on top. */
export const LIST: TestId[] = ["mixed", "blank", "days", "weeks", "zero", "bare"];
export const IDEAS: { id: TestId; text: string }[] = [
  { id: "spaced", text: "What if somebody writes a space, as in 1w 3d?" },
  { id: "capital", text: "People will type 2W with a capital letter." },
  { id: "minus", text: "And a minus sign? -5d must not mean anything." },
];
export const LIMIT = 2;

/** The code under test, with the parts written so far. null: the function does not exist. */
export function read(parts: ReadonlySet<Part>, input: string): Result | null {
  const has = (p: Part) => parts.has(p);
  if (!has("call")) return null;
  if (input === "" && has("empty")) return "error";
  if (has("strict") && !/^[0-9dw ]*$/i.test(input)) return "error";
  if (!has("digits")) return 0;
  let rest = has("case") ? input.toLowerCase() : input;
  if (has("space")) rest = rest.replaceAll(" ", "");
  let sum = 0;
  do {
    const m = /^(\d+)([a-z]?)/i.exec(rest);
    if (!m) break;
    if (!m[2] && has("unit")) return "error";
    sum += Number(m[1]) * (m[2] === "w" && has("week") ? 7 : 1);
    rest = rest.slice(m[0].length);
  } while (has("several"));
  return sum;
}
export const show = (r: Result | null) => (r === null ? "no such function" : r === "error" ? "refused" : `${r} day${r === 1 ? "" : "s"}`);

/** Settings found in real customer accounts. */
export const CUSTOMERS: TestId[] = ["days", "spaced", "capital", "minus", "blank"];

// ---------------------------------------------------------------- state

export type Phase = "pick" | "red" | "stuck" | "shipped";
export type Predict = "mixed" | "blank" | "zero";
export const PREDICT_ANSWER: Predict = "zero";
export interface State {
  list: TestId[]; open: TestId[]; done: TestId[]; parts: Part[]; phase: Phase;
  /** How many ideas have come up, and whether the newest one still waits for an answer. */
  ideas: number; asking: boolean; reds: number;
  lost: TestId[]; largest: number; first: { id: TestId; size: number } | null; setAside: number; mostRed: number; dropped: number; atOnce: number;
  note: string; predict: Predict | null;
}
export type Action =
  | { type: "write"; id: TestId } | { type: "code" } | { type: "aside" }
  | { type: "idea"; what: "list" | "now" | "forget" } | { type: "ship" } | { type: "predict"; value: Predict } | { type: "reset" };

export const init = (): State => ({
  list: LIST, open: [], done: [], parts: [], phase: "pick", ideas: 0, asking: false, reds: 0, lost: [], largest: 0, first: null,
  setAside: 0, mostRed: 0, dropped: 0, atOnce: 0, note: "The list is written and there is no code yet. Which test do you write first?", predict: null,
});

export const missing = (st: State, ids: TestId[]): Part[] => [...new Set(ids.flatMap((id) => TESTS[id].needs))].filter((p) => !st.parts.includes(p));
export const passes = (st: State, id: TestId) => read(new Set(st.parts), TESTS[id].input) === TESTS[id].want;
const names = (ps: Part[]) => ps.map((p) => PART[p]).join(", ");
const quoted = (id: TestId) => `"${TESTS[id].input}"`;
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return st.first ? st : { ...st, predict: a.value };
    case "write": {
      if (st.phase !== "pick" || !st.list.includes(a.id)) return st;
      const list = st.list.filter((x) => x !== a.id), size = missing(st, [a.id]).length, first = st.first ?? { id: a.id, size };
      if (passes(st, a.id)) return { ...st, list, first, done: [...st.done, a.id], atOnce: st.atOnce + 1, note: `${quoted(a.id)} is green at once. The code could do it already, so this test taught you nothing new.` };
      const reds = st.reds + 1, idea = reds > 1 && st.ideas < IDEAS.length;
      return {
        ...st, list, first, open: [a.id], phase: "red", reds, ideas: st.ideas + (idea ? 1 : 0), asking: idea, mostRed: Math.max(st.mostRed, 1),
        note: `${quoted(a.id)} is red, as it should be. The code lacks ${n(size, "part")}: ${names(missing(st, [a.id]))}.`,
      };
    }
    case "idea": {
      if (!st.asking) return st;
      const id = IDEAS[st.ideas - 1].id;
      if (a.what === "list") return { ...st, asking: false, list: [...st.list, id], note: `${quoted(id)} is on the list. You can forget about it and go on with ${st.open.map(quoted).join(" and ")}.` };
      if (a.what === "forget") return { ...st, asking: false, lost: [...st.lost, id], dropped: st.dropped + 1, note: `The idea is gone, and nothing is written down. Back to ${st.open.map(quoted).join(" and ")}.` };
      const open = [...st.open, id];
      return { ...st, asking: false, open, mostRed: Math.max(st.mostRed, open.length), note: `Now ${open.length} tests are red at the same time, and together they need ${n(missing(st, open).length, "part")}.` };
    }
    case "code": {
      if (st.phase !== "red" || st.asking) return st;
      const need = missing(st, st.open);
      const largest = Math.max(st.largest, need.length);
      if (need.length > LIMIT) return { ...st, largest, phase: "stuck", note: `Still red. You changed ${need.length} things at once, and you cannot tell which of them is wrong. Put this back on the list and write a smaller test first.` };
      const next: State = { ...st, parts: [...st.parts, ...need], done: [...st.done, ...st.open], open: [], phase: "pick", largest };
      return { ...next, note: `Green, after a step of ${n(need.length, "part")}. ${next.list.length ? "Cross it off and pick the next one." : "The list is empty. Ship it."}` };
    }
    case "aside": return st.phase !== "stuck" ? st : { ...st, list: [...st.open, ...st.list], open: [], phase: "pick", setAside: st.setAside + 1, note: "Nothing is red any more, and the big test is back on the list. Which smaller test covers a piece of it?" };
    case "ship": return st.phase === "pick" && st.done.length > 0 ? { ...st, phase: "shipped", note: st.list.length ? `Shipped with ${n(st.list.length, "test")} still on the list.` : "Shipped with an empty list." } : st;
  }
}

export const customers = (st: State) => CUSTOMERS.map((id) => ({ id, input: TESTS[id].input, got: read(new Set(st.parts), TESTS[id].input), want: TESTS[id].want, ok: passes(st, id) }));
export function challenges(st: State) {
  const good = st.phase === "shipped" && customers(st).every((c) => c.ok);
  return [
    { text: "Never have more than one test red, and never get stuck.", done: good && st.mostRed === 1 && st.setAside === 0 },
    { text: "Ship with all five customers served correctly.", done: good },
  ];
}
export function takeaway(st: State): string {
  const wrong = customers(st).filter((c) => !c.ok).length;
  const start = `You started with ${quoted(st.first!.id)}, a step of ${n(st.first!.size, "part")}. ${st.setAside ? `You had to put a test back ${st.setAside === 1 ? "once" : `${st.setAside} times`}. ` : ""}`;
  if (wrong && st.lost.length) return `${start}You let ${n(st.lost.length, "idea")} go, and ${wrong} of 5 customers get the wrong result. A line on the list costs nothing, and it brings the idea back when you have time for it.`;
  if (wrong) return `${start}${wrong} of 5 customers get the wrong result, and the tests for them are still on your list. The list knew. Finish it before you ship.`;
  if (st.setAside) return `${start}All five customers are served. A test that needs too much is a sign to write a smaller one first, and the list keeps the big one safe.`;
  if (st.mostRed > 1) return `${start}At one point ${st.mostRed} tests were red together. It worked, but with the idea on the list you would have had one thing to think about.`;
  return `${start}Three ideas came up on the way, all of them went on the list, and no step was bigger than ${n(st.largest, "part")}. All five customers are served.`;
}
