// Purpose: after this, the reader can answer: "We may split this system one day. What do we build now?"
// Core insight: a border that nothing checks disappears one sensible shortcut at a time, and nobody
// sees it until the split comes. A small check keeps it, for little more work. A full split from the
// start is worth its price only if the split really comes.
//
// Eight requests arrive. Each can be done the quick way, with an import from inside billing, or the
// proper way, through billing's front door. The hours are made up. The check is a real rule that
// runs over the import lines. Plain state + pure functions, tested without a browser.

export interface Request { text: string; file: string; inside: string; quick: number; proper: number }
export const REQUESTS: Request[] = [
  { text: "Show the last invoice on the account page.", file: "account/page.ts", inside: "billing/db", quick: 1, proper: 3 },
  { text: "Put the customer's VAT number in the mail.", file: "mail/receipt.ts", inside: "billing/customer", quick: 1, proper: 2 },
  { text: "Export the invoices as CSV.", file: "admin/export.ts", inside: "billing/db", quick: 1, proper: 3 },
  { text: "Warn people before their card expires.", file: "mail/warning.ts", inside: "billing/cards", quick: 1, proper: 3 },
  { text: "Show the tax on the order page.", file: "shop/order.ts", inside: "billing/tax", quick: 1, proper: 2 },
  { text: "Count paid invoices on the dashboard.", file: "admin/dashboard.ts", inside: "billing/db", quick: 1, proper: 2 },
  { text: "Let support retry a failed payment.", file: "support/retry.ts", inside: "billing/payments", quick: 2, proper: 4 },
  { text: "Let the shop cancel an unpaid invoice.", file: "shop/cancel.ts", inside: "billing/db", quick: 1, proper: 3 },
];
export const CHECK_HOURS = 1; // to write the check
export const SPLIT_HOURS = 24; // to move billing out behind its front door
export const CROSSING_HOURS = 10; // to find and untie one import from inside
export const SERVICE_UPFRONT = 60; // to start with a service of its own
export const SERVICE_EACH = 5; // for each request, across two services

export type Way = "quick" | "proper";
export interface Import { file: string; from: string }
export const importFor = (r: Request, way: Way): Import => ({ file: r.file, from: way === "quick" ? r.inside : "billing" });

/** The fitness function: files outside billing may import "billing" and nothing below it. */
export const violations = (imports: Import[]): Import[] => imports.filter((i) => !i.file.startsWith("billing/") && i.from.startsWith("billing/"));

export interface Bill { work: number; split: number; total: number }
export function bill(ways: Way[], check: boolean, split: boolean): Bill {
  const work = ways.reduce((n, w, i) => n + REQUESTS[i][w], 0) + (check ? CHECK_HOURS : 0);
  const crossings = violations(ways.map((w, i) => importFor(REQUESTS[i], w))).length;
  const cost = split ? SPLIT_HOURS + crossings * CROSSING_HOURS : 0;
  return { work, split: cost, total: work + cost };
}
const every = (w: Way): Way[] => REQUESTS.map(() => w);
/** The three plans to compare with, for all eight requests. */
export function plans(split: boolean) {
  return {
    quick: bill(every("quick"), false, split).total,
    guarded: bill(every("proper"), true, split).total,
    service: SERVICE_UPFRONT + SERVICE_EACH * REQUESTS.length,
  };
}
/** How likely the split must be for the guarded border to be cheaper than taking every shortcut. */
export function breakEven(): number {
  const now = plans(false), later = plans(true);
  return (now.guarded - now.quick) / (later.quick - now.quick - (later.guarded - now.guarded));
}

/* ---------------- state ---------------- */

export interface State { ways: Way[]; check: boolean; everChecked: boolean; blocked: Import | null; split: boolean | null; seen: string[]; predict: string | null; revealed: boolean }
export type Action = { type: "do"; way: Way } | { type: "rest"; way: Way } | { type: "check" } | { type: "split"; split: boolean } | { type: "again" } | { type: "predict"; value: string } | { type: "reset" };
export const PREDICT_ANSWER = "more";
export const init = (): State => ({ ways: [], check: false, everChecked: false, blocked: null, split: null, seen: [], predict: null, revealed: false });
export const done = (s: State) => s.ways.length === REQUESTS.length;
export const imports = (s: State) => s.ways.map((w, i) => importFor(REQUESTS[i], w));

function note(s: State): State {
  if (!done(s) || s.split === null) return s;
  const key = `${violations(imports(s)).length === 0 ? "clean" : s.ways.every((w) => w === "quick") ? "quick" : "mixed"}:${s.split}`;
  return { ...s, seen: s.seen.includes(key) ? s.seen : [...s.seen, key], revealed: s.revealed || (key === "quick:true") };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "again": return { ...s, ways: [], check: false, everChecked: false, blocked: null, split: null };
    case "check": return { ...s, check: !s.check, everChecked: true, blocked: null };
    case "split": return note({ ...s, split: a.split });
    case "do": {
      if (done(s)) return s;
      const next = importFor(REQUESTS[s.ways.length], a.way);
      if (s.check && violations([next]).length) return { ...s, blocked: next };
      return note({ ...s, ways: [...s.ways, a.way], blocked: null });
    }
    case "rest": {
      let t = s;
      while (!done(t)) { const n = step(t, { type: "do", way: a.way }); if (n.ways.length === t.ways.length) return n; t = n; }
      return t;
    }
  }
}
export const CHALLENGES = [
  { id: "quick", text: "Take every shortcut, then split." },
  { id: "clean", text: "Reach the split without a single shortcut in the code." },
  { id: "never", text: "Find the case where the shortcuts were the right choice." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) => s.seen.includes(id === "quick" ? "quick:true" : id === "clean" ? "clean:true" : "quick:false");
