// Patterns-with-functions playground: a new rule is written. Does the shop know it?
//
// Purpose. After this, the reader can answer: "The rule is right and its test is green. Why does
// the shop not use it?"
// A registration decorator runs when its module is imported. The test file imports the module,
// so the rule is registered in the test process even when nothing in the shop imports it.
//
// Both processes are modelled as: which modules are imported, and what is in the list then.
// Plain state + a pure step function, so it can be tested without a browser.

export type Way = "list" | "decorator" | "loader";
export const WAYS: Way[] = ["list", "decorator", "loader"];

/** The one thing a person has to remember for each way. */
export const LINE: Record<Way, { file: string; code: string; done: string; missing: string }> = {
  list: { file: "checkout.py", code: "PROMOTIONS = [loyalty, bulk, black_friday]", done: "The name is in the list", missing: "The name is not in the list" },
  decorator: { file: "main.py", code: "import promotions.black_friday", done: "main.py imports the file", missing: "Nobody in the shop imports the file" },
  loader: { file: "promotions/", code: "promotions/black_friday.py", done: "The file is in promotions/", missing: "The file is in campaigns/" },
};

export interface Order { who: string; cents: number; items: number; points: number }
export const ORDERS: Order[] = [
  { who: "Ana", cents: 20000, items: 2, points: 0 },
  { who: "Ben", cents: 8000, items: 12, points: 0 },
  { who: "Cleo", cents: 30000, items: 3, points: 1500 },
];

export type Rule = "loyalty" | "bulk" | "black_friday";
const RULES: Record<Rule, (o: Order) => number> = {
  loyalty: (o) => (o.points >= 1000 ? Math.floor((o.cents * 5) / 100) : 0),
  bulk: (o) => (o.items >= 10 ? Math.floor((o.cents * 10) / 100) : 0),
  black_friday: (o) => Math.floor((o.cents * 20) / 100),
};
export const best = (rules: Rule[], o: Order) => Math.max(0, ...rules.map((r) => RULES[r](o)));
export const euro = (cents: number) => `€${(cents / 100).toFixed(2)}`;

export interface Process { imported: boolean; rules: Rule[]; discounts: number[] }
export interface Deploy {
  key: string;
  way: Way;
  wired: boolean;
  /** the process in which test_black_friday.py runs */
  test: Process;
  green: boolean;
  shop: Process;
  /** cents that customers paid too much */
  overcharged: number;
}

const process = (imported: boolean, known: boolean): Process => {
  const rules: Rule[] = known ? ["loyalty", "bulk", "black_friday"] : ["loyalty", "bulk"];
  return { imported, rules, discounts: ORDERS.map((o) => best(rules, o)) };
};

export function deploy(way: Way, wired: boolean): Deploy {
  // The test imports black_friday.py by its path. That runs the decorator, if there is one.
  // With a list written by hand, an import adds nothing.
  const test = process(true, way === "list" ? wired : true);
  const shop = process(wired, wired);
  const right = process(true, true).discounts;
  return {
    key: `${way}|${wired}`, way, wired, test, shop,
    green: test.discounts[0] === right[0],
    overcharged: shop.discounts.reduce((n, d, i) => n + right[i] - d, 0),
  };
}

export type Guess = "full" | "none" | "error";
export interface State {
  way: Way;
  wired: boolean;
  guess: Guess | null;
  revealed: boolean;
  last: Deploy | null;
  runs: Deploy[];
}
export type Action =
  | { type: "way"; way: Way }
  | { type: "wire" }
  | { type: "deploy" }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export const init = (): State => ({ way: "decorator", wired: false, guess: null, revealed: false, last: null, runs: [] });

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return st.guess || st.revealed ? st : { ...st, guess: a.guess };
    case "way": return a.way === st.way ? st : { ...st, way: a.way, wired: false, last: null };
    case "wire": return { ...st, wired: !st.wired, last: null };
    case "deploy": {
      const last = deploy(st.way, st.wired);
      return {
        ...st, last,
        runs: st.runs.some((r) => r.key === last.key) ? st.runs : [...st.runs, last],
        revealed: st.revealed || (last.way === "decorator" && !last.wired),
      };
    }
  }
}

export const silent = (d: Deploy) => d.green && d.overcharged > 0;

export interface Challenge { id: string; text: string; met: (st: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "silent", text: "Get a green test and customers who pay too much.", met: (st) => st.runs.some(silent) },
  { id: "red", text: "Make the test find the missing line.", met: (st) => st.runs.some((r) => !r.green) },
  { id: "right", text: "Get the rule into effect for all three orders.", met: (st) => st.runs.some((r) => r.overcharged === 0) },
];

export interface Summary { deploys: number; silent: number; cents: number }
/** Needs one silent failure and one that the test caught. */
export function summary(st: State): Summary | null {
  const quiet = st.runs.filter(silent);
  if (!quiet.length || !st.runs.some((r) => !r.green)) return null;
  return { deploys: st.runs.length, silent: quiet.length, cents: quiet.reduce((n, r) => n + r.overcharged, 0) };
}
