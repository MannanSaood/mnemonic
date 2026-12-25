// Purpose: after this, the reader can answer: "What reaches the browser when I write 'use client'
// at the top of this file: which code, and which data?"
//
// One insight: the line is a network call. Behind it goes the code of the module with all that it
// imports, and through it go the props, every field of them.
//
// A small simulation of a product page. The sizes are invented. The rules are those of React:
// imports of a client module are client code, and props to a client component are sent as data.

export type Id = "shop" | "about" | "reviews" | "buy" | "account";
export interface Part { name: string; does: string; own: number; lib?: { name: string; size: number }; clicks?: string }
export const PARTS: Record<Id, Part> = {
  shop: { name: "Layout", does: "frame of the page, with a dark mode button", own: 3, clicks: "dark mode" },
  about: { name: "Description", does: "turns Markdown into HTML", own: 2, lib: { name: "markdown library", size: 60 } },
  reviews: { name: "Reviews", does: "shows two reviews with dates", own: 3, lib: { name: "date library", size: 18 } },
  buy: { name: "BuyBox", does: "price and quantity", own: 4, clicks: "quantity" },
  account: { name: "AccountMenu", does: "shows a name and opens a menu", own: 3, clicks: "account menu" },
};
export const IDS = Object.keys(PARTS) as Id[];
export const INNER = IDS.filter((i) => i !== "shop");

export const USER = { name: "Amara Obi", phone: "+44 20 7946 0123", riskScore: 71, note: "asked for two refunds" };
export const PRODUCT = { id: "p_88", price: 49, text: "A **quiet** desk lamp.", reviews: [{ stars: 5, on: "2026-11-02" }, { stars: 3, on: "2026-12-01" }] };
export const SECRET = ["phone", "riskScore", "note"] as const;

export interface Setup {
  /** The files that begin with 'use client'. */
  marked: Id[];
  /** true: the page hands the parts to the layout as children. false: the layout imports them. */
  children: boolean;
  /** What the page passes on about the user. */
  user: "record" | "name";
}
/** Runs in the browser: marked itself, or imported by a layout that is. */
export const inBrowser = (s: Setup, id: Id) => s.marked.includes(id) || (id !== "shop" && !s.children && s.marked.includes("shop"));
export const code = (s: Setup): { name: string; size: number }[] => IDS.filter((i) => inBrowser(s, i)).flatMap((i) => {
  const p = PARTS[i];
  return [{ name: p.name, size: p.own }, ...(p.lib ? [p.lib] : [])];
});
export const bundle = (s: Setup) => code(s).reduce((n, c) => n + c.size, 0);

const user = (s: Setup): Record<string, unknown> => (s.user === "record" ? USER : { name: USER.name });
/** The props that go from a component on the server to one in the browser. */
export function crossing(s: Setup): { to: string; props: Record<string, unknown> }[] {
  const props: Record<Id, Record<string, unknown>> = {
    shop: s.children ? {} : { product: PRODUCT, user: user(s) },
    about: { text: PRODUCT.text }, reviews: { reviews: PRODUCT.reviews }, buy: { id: PRODUCT.id, price: PRODUCT.price },
    account: s.user === "record" ? { user: USER } : { name: USER.name },
  };
  const out: Id[] = s.marked.includes("shop") && !s.children ? ["shop"] : IDS.filter((i) => s.marked.includes(i));
  return out.map((i) => ({ to: PARTS[i].name, props: props[i] }));
}
export const sentText = (s: Setup) => crossing(s).map((c) => `${c.to} ${JSON.stringify(c.props)}`).join("\n");
export const leaked = (s: Setup) => SECRET.filter((f) => sentText(s).includes(`"${f}"`));
export const responds = (s: Setup) => IDS.filter((i) => PARTS[i].clicks && inBrowser(s, i));

export type Goal = "leak" | "all" | "small" | "good";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "leak", text: "Send the phone number of the user to the browser." },
  { id: "all", text: "Pull all five components into the browser with one line." },
  { id: "small", text: "Make the account menu open with less than 10 KB of code." },
  { id: "good", text: "All three buttons work, at most 15 KB of code, and no private field." },
];
export type Predict = "server" | "browser" | "removed";
export const PREDICT_ANSWER: Predict = "browser";
export interface State { setup: Setup; moves: number; done: Goal[]; predict: Predict | null }
export type Action =
  | { type: "mark"; id: Id }
  | { type: "children"; value: boolean }
  | { type: "user"; value: Setup["user"] }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ setup: { marked: [], children: false, user: "record" }, moves: 0, done: [], predict: null });
export const revealed = (s: State) => s.done.includes("leak");

export function step(s: State, a: Action): State {
  const to = (change: Partial<Setup>): State => {
    const setup = { ...s.setup, ...change }, now: Goal[] = [], kb = bundle(setup), on = responds(setup);
    if (leaked(setup).length) now.push("leak");
    if (setup.marked.length === 1 && IDS.every((i) => inBrowser(setup, i))) now.push("all");
    if (on.includes("account") && kb < 10) now.push("small");
    if (on.length === 3 && kb <= 15 && leaked(setup).length === 0) now.push("good");
    return { ...s, setup, moves: s.moves + 1, done: [...new Set([...s.done, ...now])] };
  };
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "mark": return to({ marked: s.setup.marked.includes(a.id) ? s.setup.marked.filter((i) => i !== a.id) : [...s.setup.marked, a.id] });
    case "children": return a.value === s.setup.children ? s : to({ children: a.value });
    case "user": return a.value === s.setup.user ? s : to({ user: a.value });
  }
}
