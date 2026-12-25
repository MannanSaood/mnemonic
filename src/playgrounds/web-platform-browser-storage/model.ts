// Purpose: after this, the reader can answer "who can read this value, and what happens when the store is empty?"
// Insight: a store in the browser is readable by every script on the page and can vanish as a whole. The login
// belongs where scripts cannot read it, and the only copy of somebody's work belongs on the server.
//
// A small simulation of the rules that browsers follow. Sizes are those of the example.

export type Item = "login" | "size" | "text" | "photos" | "parts" | "filter";
export type Home = "local" | "session" | "idb" | "cookie" | "memory";
export type Mishap = "script" | "disk" | "reload" | "tab";

export const ITEMS: Item[] = ["login", "size", "text", "photos", "parts", "filter"];
export const HOMES: Home[] = ["local", "session", "idb", "cookie", "memory"];
export const MISHAPS: Mishap[] = ["script", "disk", "reload", "tab"];
export const KB: Record<Item, number> = { login: 0.1, size: 0.1, text: 4, photos: 6000, parts: 3000, filter: 0.1 };
/** Web storage holds about 5 MB for one origin, a cookie about 4 kB. */
export const WEB_KB = 5000, COOKIE_KB = 4;

export interface Loss { item: Item; text: string }
export interface State {
  home: Record<Item, Home>;
  /** drafts go to the server when there is a network */
  send: boolean;
  saved: Item[] | null;
  refused: Loss[];
  results: Partial<Record<Mishap, Loss[]>>;
  last: Mishap | null;
  prediction: "ask" | "all" | "old" | null;
  runs: number;
}
export type Action =
  | { type: "home"; item: Item; home: Home }
  | { type: "send" }
  | { type: "save" }
  | { type: "mishap"; what: Mishap }
  | { type: "predict"; value: "ask" | "all" | "old" }
  | { type: "reset" };

export const init = (): State => ({
  home: { login: "local", size: "local", text: "local", photos: "local", parts: "local", filter: "local" },
  send: false, saved: null, refused: [], results: {}, last: null, prediction: null, runs: 0,
});

/** Which items fit where the reader wants them. They are saved in the order of the list. */
export function save(home: Record<Item, Home>): { saved: Item[]; refused: Loss[] } {
  const used: Record<Home, number> = { local: 0, session: 0, idb: 0, cookie: 0, memory: 0 };
  const saved: Item[] = [], refused: Loss[] = [];
  for (const item of ITEMS) {
    const h = home[item], kb = KB[item];
    if ((h === "local" || h === "session") && used[h] + kb > WEB_KB) refused.push({ item, text: "setItem throws an error, because the store holds about 5 MB." });
    else if (h === "cookie" && kb >= COOKIE_KB) refused.push({ item, text: "Too large for a cookie, which holds about 4 kB. The browser drops it." });
    else { used[h] += kb; saved.push(item); }
  }
  return { saved, refused };
}

/** What a mishap costs. An empty list means that nothing bad happened. */
export function mishap(s: Pick<State, "home" | "send">, saved: Item[], what: Mishap): Loss[] {
  const out: Loss[] = [];
  const at = (i: Item) => (saved.includes(i) ? s.home[i] : null);
  const add = (item: Item, text: string) => out.push({ item, text });
  const own = (["text", "photos"] as Item[]).filter((i) => at(i));
  if (what === "script") {
    const h = at("login");
    if (h === "local" || h === "session" || h === "idb") add("login", "The script reads it with one line and sends it away. Whoever has it is logged in.");
    if (h === "memory") add("login", "Harder to find, but the script runs beside your code and can listen to its requests.");
  }
  if (what === "disk") {
    for (const i of own) if (!s.send && (at(i) === "local" || at(i) === "idb")) add(i, "The browser has cleared the stores of this site. This was the only copy.");
  }
  if (what === "reload") {
    for (const i of ITEMS) if (at(i) === "memory" && !(own.includes(i) && s.send)) {
      add(i, i === "text" || i === "photos" ? "Gone, and it was the only copy." : i === "login" ? "The technician has to sign in again." : i === "parts" ? "3 MB are loaded again." : "Back to the default.");
    }
  }
  if (what === "tab") {
    const f = at("filter");
    if (f === "local" || f === "idb" || f === "cookie") add("filter", "Both tabs write to the same place. The second tab changes what the first one shows after a reload.");
    for (const i of ["login", "size"] as Item[]) if (at(i) === "session" || at(i) === "memory") add(i, i === "login" ? "The new tab knows no login and shows the sign-in page." : "The new tab has the normal text size again.");
  }
  return out;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "home": return { ...s, home: { ...s.home, [a.item]: a.home }, saved: null, refused: [], results: {}, last: null };
    case "send": return { ...s, send: !s.send, results: {}, last: null };
    case "save": return { ...s, ...save(s.home), results: {}, last: null, runs: s.runs + 1 };
    case "mishap": return s.saved ? { ...s, results: { ...s.results, [a.what]: mishap(s, s.saved, a.what) }, last: a.what } : s;
    case "predict": return s.results.disk ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}

export const tried = (s: State) => MISHAPS.filter((m) => s.results[m]);
/** Everything saved, all four mishaps tried, and nothing lost. */
export const solved = (s: State) => s.saved !== null && s.refused.length === 0 && tried(s).length === 4 && MISHAPS.every((m) => s.results[m]!.length === 0);
