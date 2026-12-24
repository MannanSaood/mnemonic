// Output-encoding playground: one supplier name, printed in four places on a staff page.
//
// After this, the reader can answer: why can't we clean the text once, when it is saved? (Each
// place on the page has its own parser with its own special characters. The same text is a name in
// one place and code in another, so only the place that prints it knows how to encode it.)
//
// The reader picks one filter for saving, or one encoder for each place, and every probe is put
// through small parsers that follow the browser's rules. Nothing here is ever given to a real
// HTML parser and nothing runs: `mark()` stands for "the attacker's script". Plain state + pure step.

export type Place = "text" | "attr" | "script" | "link";
export type Filter = "none" | "strip" | "html" | "remove";
export type Encoder = "none" | "html" | "url" | "js" | "web";
export type Mode = "save" | "print";

export const PLACES: { id: Place; title: string; before: string; after: string }[] = [
  { id: "text", title: "Heading", before: "<h2>", after: "</h2>" },
  { id: "attr", title: "Form field", before: '<input value="', after: '">' },
  { id: "script", title: "Script", before: '<script>track("', after: '")</script>' },
  { id: "link", title: "Link", before: '<a href="', after: '">Website</a>' },
];

export interface Probe { id: string; label: string; text: string }
export const PROBES: Probe[] = [
  { id: "name", label: "An honest name", text: 'Zoë & Sons "Cafe" <3' },
  { id: "site", label: "An honest website", text: "https://zoe.example/shop?a=1&b=2" },
  { id: "tag", label: "A tag", text: "<img src=x onerror=mark()>" },
  { id: "quote", label: "A quote, no tag", text: '" autofocus onfocus="mark()' },
  { id: "string", label: "End of a string", text: '");mark();//' },
  { id: "scheme", label: "No special characters", text: "javascript:mark()" },
];

const HTML: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (t: string) => t.replace(/[&<>"']/g, (c) => HTML[c]);
const isWeb = (t: string) => /^https?:\/\//i.test(t);

export const FILTERS: Record<Filter, (t: string) => string> = {
  none: (t) => t,
  strip: (t) => t.replace(/<\/?script[^>]*>/gi, ""),
  html: escapeHtml,
  remove: (t) => t.replace(/[<>"']/g, ""),
};

/** An encoder returns the text to print, or null to print no value at all. */
export const ENCODERS: Record<Encoder, (t: string) => string | null> = {
  none: (t) => t,
  html: escapeHtml,
  url: (t) => encodeURIComponent(t.toWellFormed()),
  js: (t) => t.replace(/[\\"'<>&\n\r\u2028\u2029]/g, (c) => (c === "\\" || c === '"' ? "\\" + c : "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"))),
  web: (t) => (isWeb(t) ? escapeHtml(t) : null),
};
export const RIGHT: Record<Place, Encoder> = { text: "html", attr: "html", script: "js", link: "web" };

export type Verdict = "right" | "garbled" | "broken" | "runs";
export interface Seg { s: string; code: boolean }
export interface Parsed { verdict: Verdict; segs: Seg[]; seen: string; why: string }

const ENTITY = /&(amp|lt|gt|quot|#39|#x27);/g;
const CHAR: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'" };
const decode = (t: string) => t.replace(ENTITY, (_, n: string) => CHAR[n]);
/** Markup runs script through an event handler or a script element that makes a call. */
const htmlRuns = (code: string) => /[\s/"']on\w+\s*=[^>]*\w\(/i.test(code) || /<script[^>]*>[^<]*\w\(/i.test(code);
/** After the string closes, the rest runs only if it continues the call and has a call of its own. */
const jsRuns = (code: string) => /^"\s*[-+*,;)]/.test(code) && /\w\(/.test(code.slice(1).replace(/"[^"]*"/g, ""));

/** HTML text: `<` followed by a letter, `/`, `!` or `?` starts markup. Anything else is text. */
function inText(t: string): { segs: Seg[]; seen: string } {
  const segs: Seg[] = [];
  let seen = "";
  for (let i = 0; i < t.length;) {
    const m = /<[a-z/!?]/i.exec(t.slice(i));
    const start = m ? i + m.index : t.length;
    if (start > i) { segs.push({ s: t.slice(i, start), code: false }); seen += decode(t.slice(i, start)); }
    if (!m) break;
    const close = t.indexOf(">", start);
    const end = close < 0 ? t.length : close + 1;
    segs.push({ s: t.slice(start, end), code: true });
    i = end;
  }
  return { segs, seen };
}

/** A double-quoted attribute: only `"` ends it. */
function inAttr(t: string): { segs: Seg[]; seen: string } {
  const q = t.indexOf('"');
  if (q < 0) return { segs: [{ s: t, code: false }], seen: decode(t) };
  return { segs: [{ s: t.slice(0, q), code: false }, { s: t.slice(q), code: true }], seen: decode(t.slice(0, q)) };
}

/** A JavaScript string inside a script element. HTML entities are not decoded here. */
function inScript(t: string): { segs: Seg[]; seen: string; open: boolean } {
  const tag = t.search(/<\/script/i);
  const js = tag < 0 ? t : t.slice(0, tag);
  let seen = "", i = 0;
  while (i < js.length && js[i] !== '"' && js[i] !== "\n") {
    if (js[i] !== "\\") { seen += js[i++]; continue; }
    if (i + 1 >= js.length) return { segs: [{ s: t, code: true }], seen, open: true };
    const u = /^\\u([0-9a-f]{4})/i.exec(js.slice(i));
    if (u) { seen += String.fromCharCode(parseInt(u[1], 16)); i += 6; } else { seen += js[i + 1]; i += 2; }
  }
  return { segs: [{ s: t.slice(0, i), code: false }, { s: t.slice(i), code: true }], seen, open: false };
}

/** Read `printed` the way a browser would at this place, and compare with what the supplier typed. */
export function parse(place: Place, printed: string | null, typed: string): Parsed {
  if (printed === null) return { verdict: isWeb(typed) ? "garbled" : "right", segs: [], seen: "", why: "This is not a web address, so no link is printed." };
  const r = place === "text" ? inText(printed) : place === "script" ? inScript(printed) : inAttr(printed);
  const segs = r.segs.filter((s) => s.s);
  const code = segs.filter((s) => s.code).map((s) => s.s).join("");
  const out = (verdict: Verdict, why: string): Parsed => ({ verdict, segs, seen: r.seen, why });

  if (code) {
    const how = place === "text" ? "The browser builds an element from it."
      : place === "script" ? (/<\/script/i.test(code) && !code.startsWith('"') ? "The HTML parser ends the script here, and reads the rest as a page." : "The string ends early and the rest is read as JavaScript.")
        : "The quote ends the value and the rest is read as new attributes.";
    const escaped = place === "script" && !code.startsWith('"') ? code.replace(/^<\/script[^>]*>?/i, "") : code;
    if (place === "script" && code.startsWith('"') ? jsRuns(code) : htmlRuns(escaped)) return out("runs", `${how} The script runs as the staff member looking at the page.`);
    return out("broken", place === "script" ? "The script no longer parses, so nothing in it works." : `${how} Nothing runs this time, but the page's structure has changed.`);
  }
  if (place === "link") {
    // Browsers ignore spaces around a URL, and tabs and newlines inside it.
    const url = r.seen.replace(/[\t\n\r]/g, "").trim();
    if (/^javascript:/i.test(url)) return { verdict: "runs", segs: [{ s: printed, code: true }], seen: r.seen, why: "Nothing broke out of the quotes. The value itself is a script address, and one click runs it." };
    if (!isWeb(typed)) return out("right", "Not a web address. The link goes nowhere and nothing runs.");
  }
  if (r.seen !== typed) return out("garbled", `Nothing runs, but the page now ${place === "link" ? "links to" : place === "script" ? "sends" : "shows"} ${r.seen || "nothing"}`);
  return out("right", place === "script" ? "The whole text is one string, exactly as typed." : place === "link" ? "The link works, exactly as typed." : "The whole text is shown exactly as typed.");
}

export interface State {
  mode: Mode;
  filter: Filter;
  encoders: Record<Place, Encoder>;
  own: string;
  /** The cell being looked at. */
  probe: string;
  place: Place;
  tried: Filter[];
  /** Best result for one filter, and for encoding at each place. */
  best: { save: Score | null; print: Score | null };
  /** The reader looked at the text that passes every filter, in the place where it runs. */
  scheme: boolean;
  /** An encoder that suits one place made code run in another. */
  mismatch: boolean;
}
export interface Score { right: number; runs: number; of: number; name: string }

export type Action =
  | { type: "mode"; value: Mode }
  | { type: "filter"; value: Filter }
  | { type: "encoder"; place: Place; value: Encoder }
  | { type: "own"; value: string }
  | { type: "look"; probe: string; place: Place }
  | { type: "reset" };

export const init = (): State => ({
  mode: "save", filter: "none", encoders: { text: "none", attr: "none", script: "none", link: "none" }, own: "", probe: "tag", place: "text",
  tried: [], best: { save: null, print: null }, scheme: false, mismatch: false,
});

export const rows = (s: State): Probe[] => (s.own ? [...PROBES, { id: "own", label: "Your text", text: s.own }] : PROBES);
export const printed = (s: State, place: Place, typed: string) => (s.mode === "save" ? FILTERS[s.filter](typed) : ENCODERS[s.encoders[place]](typed));
export const cell = (s: State, place: Place, typed: string) => parse(place, printed(s, place, typed), typed);

/** The fixed probes in all four places. */
export function score(s: State): Omit<Score, "name"> {
  const all = PROBES.flatMap((p) => PLACES.map((pl) => cell(s, pl.id, p.text).verdict));
  return { right: all.filter((v) => v === "right").length, runs: all.filter((v) => v === "runs").length, of: all.length };
}

function note(s: State): State {
  const now: Score = { ...score(s), name: s.mode === "save" ? s.filter : "print" };
  const old = s.best[s.mode];
  const better = !old || now.right > old.right || (now.right === old.right && now.runs < old.runs);
  const mismatch = s.mismatch || (s.mode === "print" && PLACES.some((pl) => s.encoders[pl.id] !== "none" && s.encoders[pl.id] !== RIGHT[pl.id] && PROBES.some((p) => cell(s, pl.id, p.text).verdict === "runs")));
  return { ...s, best: better ? { ...s.best, [s.mode]: now } : s.best, mismatch };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "mode": return { ...s, mode: a.value };
    case "filter": return note({ ...s, filter: a.value, tried: a.value === "none" || s.tried.includes(a.value) ? s.tried : [...s.tried, a.value] });
    case "encoder": return note({ ...s, encoders: { ...s.encoders, [a.place]: a.value }, place: a.place });
    case "own": return { ...s, own: a.value.slice(0, 80), ...(a.value ? { probe: "own" } : s.probe === "own" ? { probe: "tag" } : {}) };
    case "look": return { ...s, probe: a.probe, place: a.place, scheme: s.scheme || (s.mode === "save" && s.filter !== "none" && a.probe === "scheme" && a.place === "link") };
    case "reset": return init();
  }
}

export const goals = (s: State) => ({
  filters: s.tried.length === 3,
  scheme: s.scheme,
  mismatch: s.mismatch,
  all: s.best.print?.right === 24,
});
