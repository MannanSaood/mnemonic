// Generics playground: one retry helper, the places that call it, and what the compiler makes of it.
//
// Purpose. After this, the reader can answer: "How many times is my generic function compiled, and
// what does one more line in it cost?" There is one copy per set of types, however often it is
// called. Every closure is a type of its own, so a helper that takes closures gets a copy per call
// site. Code that does not mention the type parameters can move into a plain function and exist once.
//
// Sizes are lines of unoptimised LLVM IR, measured with rustc 1.90 for each design, with and
// without the two log lines. The optimiser runs after that and may inline or drop some of it.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Site = "order" | "renewal" | "batch" | "invoice" | "token" | "health" | "startup";
export const SITES: Site[] = ["order", "renewal", "batch", "invoice", "token", "health", "startup"];
export type Result = "Receipt" | "()" | "Token";
export interface SiteInfo { file: string; code: string; result: Result; /** the type of the argument, as the reader sees it */ op: string }
export const INFO: Record<Site, SiteInfo> = {
  order: { file: "checkout.rs", code: "retry(|| bank.charge(&order))", result: "Receipt", op: "closure in checkout.rs" },
  renewal: { file: "renew.rs", code: "retry(|| bank.charge(&renewal))", result: "Receipt", op: "closure in renew.rs" },
  batch: { file: "batch.rs", code: "for o in &orders {  // 500 of them\n    retry(|| bank.charge(o))\n}", result: "Receipt", op: "closure in batch.rs" },
  invoice: { file: "invoice.rs", code: "retry(|| mail.send(&invoice))", result: "()", op: "closure in invoice.rs" },
  token: { file: "login.rs", code: "retry(|| vault.token())", result: "Token", op: "closure in login.rs" },
  health: { file: "health.rs", code: "retry(ping)", result: "()", op: "fn ping" },
  startup: { file: "startup.rs", code: "retry(ping)", result: "()", op: "fn ping" },
};
export const CHARGES: Site[] = ["order", "renewal", "batch"];

export type Design = "generic" | "core" | "dyn";
export const DESIGNS: Design[] = ["generic", "core", "dyn"];

const EXTRA: Record<string, number> = { Receipt: 0, "()": 15, Token: 5 };
/** Measured lines of IR for the copy that serves this site. */
export function lines(design: Design, logged: boolean, s: Site): number {
  const { result, op } = INFO[s];
  if (design === "dyn") return 145 + (result === "()" ? 15 : result === "Token" ? 7 : 0) + (logged ? 64 : 0);
  const extra = op === "fn ping" ? 12 : EXTRA[result];
  return design === "core" ? 99 + extra : 158 + extra + (logged ? 64 : 0);
}
export const CORE = { plain: 58, logged: 106 };

export interface Fn { name: string; lines: number; sites: Site[] }
/** Every function the compiler has to produce for these calls. */
export function compiled(design: Design, logged: boolean, sites: Site[]): Fn[] {
  const out = new Map<string, Fn>();
  for (const s of SITES.filter((x) => sites.includes(x))) {
    const { result, op } = INFO[s];
    const name = design === "dyn" ? `retry::<${result}>` : `retry::<${result}, ${op}>`;
    const known = out.get(name);
    if (known) known.sites.push(s);
    else out.set(name, { name, lines: lines(design, logged, s), sites: [s] });
  }
  const list = [...out.values()];
  if (design === "core" && list.length) list.push({ name: "Tries::pause", lines: logged ? CORE.logged : CORE.plain, sites: SITES.filter((x) => sites.includes(x)) });
  return list;
}
export const copies = (design: Design, sites: Site[]) => compiled(design, false, sites).filter((f) => f.name.startsWith("retry")).length;
export const total = (fns: Fn[]) => fns.reduce((n, f) => n + f.lines, 0);
/** What the two log lines add to the build. */
export const logCost = (design: Design, sites: Site[]) => total(compiled(design, true, sites)) - total(compiled(design, false, sites));

/* ---------------- the playground ---------------- */

export type Guess = "1" | "3" | "502";
export const ANSWER: Guess = "3";
export interface State {
  sites: Site[];
  design: Design;
  logged: boolean;
  guess: Guess | null;
  /** all three charge sites were on with the generic design */
  revealed: boolean;
  /** designs tried with the log lines in and at least three sites on */
  priced: Design[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "site"; site: Site }
  | { type: "all" }
  | { type: "design"; design: Design }
  | { type: "log" }
  | { type: "reset" };

export const init = (): State => ({ sites: [], design: "generic", logged: false, guess: null, revealed: false, priced: [] });

const look = (s: State): State => ({
  ...s,
  revealed: s.revealed || (s.design === "generic" && CHARGES.every((c) => s.sites.includes(c))),
  priced: s.logged && s.sites.length >= 3 && !s.priced.includes(s.design) ? [...s.priced, s.design] : s.priced,
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "site": return look({ ...s, sites: s.sites.includes(a.site) ? s.sites.filter((x) => x !== a.site) : [...s.sites, a.site] });
    case "all": return look({ ...s, sites: [...SITES] });
    case "design": return look({ ...s, design: a.design });
    case "log": return look({ ...s, logged: !s.logged });
    case "reset": return init();
  }
}
