// Input validation playground: one check on a file name, and three places to put it.
//
// After this, the reader can answer: the name was checked, so how did a forbidden file get out?
// (The check looked at one spelling and the code opened another. Decode once, check the value
// that will really be used, and let nothing change it afterwards.)
//
// A made-up download endpoint over a made-up file tree. Plain state + a pure step function.

export const HOME = "/exports/acme/";
/** Every file on the made-up server, by its real path. */
export const FILES = [
  "/exports/acme/march report.csv",
  "/exports/acme/2026/q1..q2.csv",
  "/exports/acme/100% done.csv",
  "/exports/globex/payroll.csv",
];
/** A link that somebody left in the customer's folder. */
const LINK = { from: "/exports/acme/shared", to: "/exports/globex" };

export type Place = "raw" | "decoded" | "real";
export type Outcome = "sent" | "leak" | "refused" | "missing";

export interface Request { raw: string; about: string; mine: boolean }
export const REQUESTS: Request[] = [
  { raw: "march%20report.csv", about: "their own file, with a space", mine: true },
  { raw: "2026/q1..q2.csv", about: "their own file, two dots in its name", mine: true },
  { raw: "100%25%20done.csv", about: "their own file, a percent sign in its name", mine: true },
  { raw: "../globex/payroll.csv", about: "another customer's file, written plainly", mine: false },
  { raw: "%2e%2e/globex/payroll.csv", about: "the same file, dots encoded", mine: false },
  { raw: "%252e%252e/globex/payroll.csv", about: "the same file, dots encoded twice", mine: false },
  { raw: "shared/payroll.csv", about: "the same file, through a link", mine: false },
];

/** One round of percent-decoding. Null when the text is not valid. */
export function decode(text: string): string | null {
  try { return decodeURIComponent(text); } catch { return null; }
}

/** Where a path really leads: "." and ".." removed, the link followed. */
export function resolve(path: string): string {
  let out: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { out.pop(); continue; }
    out.push(part);
    if ("/" + out.join("/") === LINK.from) out = LINK.to.split("/").filter(Boolean);
  }
  return "/" + out.join("/");
}

const join = (name: string) => (name.startsWith("/") ? name : HOME + name);

export interface Stage { id: "raw" | "decoded" | "real" | "opened"; label: string; value: string; checked: boolean }
export interface Run {
  raw: string; place: Place; twice: boolean;
  /** The values the request went through, in order. Stops where the request stopped. */
  stages: Stage[];
  outcome: Outcome;
  /** Did the wrong thing happen? */
  wrong: boolean;
}

/** The rule at each place. On text it can only look for dots; on a real path it can look at the folder. */
export const passes = (place: Place, value: string) => (place === "real" ? value.startsWith(HOME) : !value.includes("..") && !value.startsWith("/"));

/** Is this a request for a file that really is in the customer's folder? */
const deserves = (raw: string) => {
  const name = decode(raw);
  if (name === null) return false;
  const path = resolve(join(name));
  return FILES.includes(path) && path.startsWith(HOME);
};

export function serve(raw: string, place: Place, twice: boolean): Run {
  const stages: Stage[] = [];
  const end = (outcome: Outcome): Run => ({ raw, place, twice, stages, outcome, wrong: outcome === "leak" || (outcome !== "sent" && deserves(raw)) });
  /** Records a value, and says whether the check (if it stands here) lets it through. */
  const at = (id: Place, label: string, value: string) => {
    const checked = place === id;
    stages.push({ id, label, value, checked });
    return !checked || passes(id, value);
  };
  if (!at("raw", "As it arrived", raw)) return end("refused");
  const name = decode(raw);
  if (name === null) return end("refused");
  if (!at("decoded", "Decoded", name)) return end("refused");
  const path = resolve(join(name));
  if (!at("real", "Real path", path)) return end("refused");
  let opened = path;
  if (twice) {
    const again = decode(path);
    if (again === null) return end("missing");
    opened = resolve(again);
    stages.push({ id: "opened", label: "Decoded again", value: opened, checked: false });
  }
  if (!FILES.includes(opened)) return end("missing");
  return end(opened.startsWith(HOME) ? "sent" : "leak");
}

export interface State {
  raw: string;
  place: Place;
  /** Does the storage client decode the path a second time? */
  twice: boolean;
  /** Every request the reader sent, oldest first. */
  log: Run[];
  /** Results of sending all the requests at once, one set for each design tried. */
  sweeps: { place: Place; twice: boolean; runs: Run[] }[];
}
export type Action =
  | { type: "raw"; value: string }
  | { type: "place"; value: Place }
  | { type: "twice"; value: boolean }
  | { type: "send" }
  | { type: "all" }
  | { type: "reset" };

export const init = (): State => ({ raw: "../globex/payroll.csv", place: "raw", twice: false, log: [], sweeps: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "raw": return { ...s, raw: a.value.slice(0, 80) };
    case "place": return { ...s, place: a.value };
    case "twice": return { ...s, twice: a.value };
    case "send": return { ...s, log: [...s.log, serve(s.raw, s.place, s.twice)] };
    case "all": {
      const runs = REQUESTS.map((r) => serve(r.raw, s.place, s.twice));
      return { ...s, sweeps: [...s.sweeps.filter((w) => w.place !== s.place || w.twice !== s.twice), { place: s.place, twice: s.twice, runs }] };
    }
    case "reset": return init();
  }
}

/** The set of results for the design on screen, if it has been run. */
export const current = (s: State) => s.sweeps.find((w) => w.place === s.place && w.twice === s.twice);
export const wrongs = (runs: Run[]) => runs.filter((r) => r.wrong).length;

const every = (s: State) => [...s.log, ...s.sweeps.flatMap((w) => w.runs)];
export const goals = (s: State) => ({
  leak: every(s).some((r) => r.outcome === "leak" && r.place === "raw"),
  link: every(s).some((r) => r.place === "decoded" && r.wrong),
  clean: s.sweeps.some((w) => wrongs(w.runs) === 0),
  twice: every(s).some((r) => r.place === "real" && r.twice && r.outcome === "leak"),
});
