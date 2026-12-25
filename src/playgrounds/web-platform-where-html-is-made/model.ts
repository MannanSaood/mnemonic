// Purpose: after this, the reader can answer "where should the HTML of this page be made?"
// Insight: the answer belongs to the page and not to the site. How fresh and how personal it is decides, and
// early content is not the same as a page that reacts.
//
// A small simulation. One shop with five pages, a slow phone, and times made up for the example.

export type Place = "build" | "kept" | "server" | "browser";
export type Page = "help" | "product" | "search" | "orders" | "mug";
export const PLACES: Place[] = ["build", "kept", "server", "browser"];
export const PAGES: Page[] = ["help", "product", "search", "orders", "mug"];

interface Need {
  /** kB of script for this page alone, before the framework */ js: number;
  /** minutes the page may be old */ old: number;
  /** content must be there after so many ms */ content: number;
  /** and react after so many */ usable: number;
  personal?: boolean; open?: boolean; /** no data from the server */ alone?: boolean;
  /** pages the server still makes per 1000 views, when copies are kept */ misses: number;
}
export const NEED: Record<Page, Need> = {
  help: { js: 0, old: 2 * 1440, content: 1000, usable: 2000, misses: 5 },
  product: { js: 60, old: 10, content: 1000, usable: 2000, misses: 20 },
  search: { js: 80, old: 60, content: 1000, usable: 2000, misses: 900, open: true },
  orders: { js: 60, old: 0, content: 1500, usable: 2000, misses: 0, personal: true },
  mug: { js: 400, old: 2 * 1440, content: 2000, usable: 2000, misses: 5, alone: true },
};
const NEAR = 200, MAKE = 400, DRAW = 300, FRAMEWORK = 140, PER_KB = 2.5;

export type Verdict = "good" | "costly" | "bad";
export interface Result { content: number; usable: number; work: number; old: number; verdict: Verdict; why: string }

export function open(page: Page, place: Place): Result {
  const n = NEED[page], script = (n.js || place === "browser" ? n.js + FRAMEWORK : 0) * PER_KB;
  const html = NEAR + DRAW + (place === "server" ? MAKE : 0);
  const content = place === "browser" ? NEAR + script + (n.alone ? 0 : MAKE) + 100 : html;
  const usable = place === "browser" ? content : html + script;
  const work = place === "build" ? 0 : place === "kept" ? n.misses : place === "browser" && n.alone ? 0 : 1000;
  const old = place === "build" ? 1440 : place === "kept" ? 5 : 0;
  const r = { content, usable, work, old };
  const bad = (why: string): Result => ({ ...r, verdict: "bad", why });
  if (n.personal && place === "build") return bad("Nobody knows at build time who will look.");
  if (n.personal && place === "kept") return bad("The copy of one customer is shown to the next one.");
  if (n.open && place === "build") return bad("There are endless searches. You cannot build them all before.");
  if (old > n.old) return bad("The price can be a day old.");
  if (content > n.content) return bad(`The content comes after ${content} ms. This page allows ${n.content}.`);
  if (usable > n.usable) return bad(`It looks ready after ${content} ms and reacts after ${usable}.`);
  if (work >= 1000 && !n.personal && n.misses < 100) return { ...r, verdict: "costly", why: "It works. The server makes the same page again and again." };
  return { ...r, verdict: "good", why: page === "mug" && place === "build" ? "It works. The frame is there early, and the tool a little later." : page === "search" && place === "kept" ? "It works. Few searches come twice, so the copies save little." : "It fits." };
}

export type Plan = Record<Page, Place>;
export const all = (place: Place): Plan => ({ help: place, product: place, search: place, orders: place, mug: place });
export interface Score { good: number; work: number }
export const score = (p: Plan): Score => {
  const r = PAGES.map((x) => open(x, p[x]));
  return { good: r.filter((x) => x.verdict === "good").length, work: r.reduce((n, x) => n + x.work, 0) };
};

export interface State { plan: Plan; seen: boolean; tries: { plan: Plan; score: Score }[]; prediction: "0" | "2" | "5" | null }
export type Action =
  | { type: "place"; page: Page; place: Place }
  | { type: "all"; place: Place }
  | { type: "open" }
  | { type: "predict"; value: "0" | "2" | "5" }
  | { type: "reset" };
export const init = (): State => ({ plan: all("browser"), seen: false, tries: [], prediction: null });
const same = (a: Plan, b: Plan) => PAGES.every((p) => a[p] === b[p]);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "place": return { ...s, plan: { ...s.plan, [a.page]: a.place }, seen: false };
    case "all": return { ...s, plan: all(a.place), seen: false };
    case "open": return { ...s, seen: true, tries: s.tries.some((t) => same(t.plan, s.plan)) ? s.tries : [...s.tries, { plan: s.plan, score: score(s.plan) }] };
    case "predict": return s.tries.length ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
