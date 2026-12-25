// Purpose: after this, the reader can answer "who gets a broken page after a release, and which header prevents it?"
// Insight: files whose name changes with their content can be kept for ever, and the HTML must be asked about
// every time. Files of the last release must stay for a while, because some pages are still open.
//
// A small simulation. Version 1 went live at 9:00 and version 2 at 12:00. vendor.js is the same in both.

export type Html = "day" | "nocache" | "nostore";
export type Assets = "year" | "nocache" | "nostore";
export type Names = "hash" | "plain";
export type Who = "ana" | "ben" | "cem" | "dana";
export type Outcome = "new" | "old" | "mixed" | "broken";

export const WHO: Who[] = ["ana", "ben", "cem", "dana"];
export const KB = { html: 4, app: 300, vendor: 500, invoice: 80 };
type File = "app" | "vendor" | "invoice";
type Version = 1 | 2;

export interface Settings { html: Html; assets: Assets; names: Names; keepOld: boolean }
export interface Visit { who: Who; outcome: Outcome; kb: number; steps: string[] }
export interface Release { settings: Settings; visits: Visit[]; broken: number; kb: number }

const file = (f: File, v: Version, names: Names) => (names === "plain" ? `${f}.js` : f === "vendor" ? "vendor-9d2.js" : f === "app" ? `app-${v === 1 ? "7c1" : "e40"}.js` : `invoice-${v === 1 ? "1b8" : "55a"}.js`);

/** One person after the release. Each opens the page and then the list of invoices, which loads one more file. */
export function visit(who: Who, s: Settings): Visit {
  const steps: string[] = [];
  let kb = 0;
  const before = who === "ana" || who === "dana"; // has loaded version 1 earlier
  // Ana comes back after two hours, Dana after three days.
  let html: Version = 2;
  if (who === "cem") { html = 1; steps.push("The page is open since 11:00. It is not loaded again."); }
  else if (who === "ana" && s.html === "day") { html = 1; steps.push("The HTML is two hours old and may be used for a day. The browser does not ask."); }
  else {
    kb += KB.html;
    steps.push(who === "ben" ? "First visit: the HTML is loaded." : s.html === "day" ? "The day is over, so the HTML is loaded again." : s.html === "nocache" ? "The browser asks about the HTML and gets the new one." : "No copy was kept. The HTML is loaded.");
  }

  const versions = new Set<Version>();
  let broken = false;
  const load = (f: File) => {
    const name = file(f, html, s.names);
    // vendor.js is the same in both versions, so it exists on the server in any case
    const cached: Version | null = before && f !== "invoice" && (f === "vendor" || s.names === "plain" || html === 1) && s.assets !== "nostore" ? (f === "vendor" ? html : 1) : null;
    if (cached && s.assets === "year") { versions.add(cached); steps.push(`${name} comes from the cache${s.names === "plain" && f === "app" && html === 2 ? ", and it is the old one" : ""}.`); return; }
    const there: Version | null = f === "vendor" ? html : s.names === "plain" ? 2 : html === 2 || s.keepOld ? html : null;
    if (!there) { broken = true; steps.push(`${name} is not on the server any more: 404.`); return; }
    versions.add(there);
    if (cached === there || (cached && f === "vendor")) { steps.push(`${name}: the server says 304, the copy is right.`); return; }
    kb += KB[f];
    steps.push(`${name} is loaded, ${KB[f]} kB.`);
  };
  if (who === "cem") versions.add(1);
  else { load("app"); load("vendor"); }
  if (!broken) load("invoice");
  versions.add(html);
  const outcome: Outcome = broken ? "broken" : versions.size > 1 ? "mixed" : html === 2 ? "new" : "old";
  return { who, outcome, kb, steps };
}

export function release(settings: Settings): Release {
  const visits = WHO.map((w) => visit(w, settings));
  return { settings, visits, broken: visits.filter((v) => v.outcome === "broken" || v.outcome === "mixed").length, kb: visits.reduce((n, v) => n + v.kb, 0) };
}

export interface State { settings: Settings; runs: Release[]; prediction: "new" | "old" | "broken" | null; open: Who }
export type Action =
  | { type: "set"; change: Partial<Settings> }
  | { type: "release" }
  | { type: "open"; who: Who }
  | { type: "predict"; value: "new" | "old" | "broken" }
  | { type: "reset" };

export const init = (): State => ({ settings: { html: "day", assets: "year", names: "hash", keepOld: false }, runs: [], prediction: null, open: "ana" });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": return { ...s, settings: { ...s.settings, ...a.change } };
    case "release": return { ...s, runs: [...s.runs, release(s.settings)] };
    case "open": return { ...s, open: a.who };
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
