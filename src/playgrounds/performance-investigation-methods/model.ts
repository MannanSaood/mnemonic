// Investigation methods: three slow requests, and two ways to look for the time.
//
// After this, the reader can answer: a request got slower and no dashboard is red. Where do I
// look next, and how do I know I am getting closer?
//
// A request is a tree of timed layers with a normal and a slow mean. Opening a layer shows its
// parts. Checking a familiar tool shows a reading, and explains no milliseconds unless the tool
// happens to measure the slow part. All times are made up for the exercise. Pure functions, tested.

export interface Layer { id: string; name: string; normal: number; slow: number; parts?: Layer[]; cause?: string }
export type ToolId = "cpu" | "memory" | "disk" | "errors";
export const TOOLS: { id: ToolId; name: string }[] = [
  { id: "cpu", name: "CPU" }, { id: "memory", name: "Memory and GC" }, { id: "disk", name: "App server disk" }, { id: "errors", name: "Error log" },
];
export type CaseId = "invoices" | "checkout" | "statement";
export interface Case {
  id: CaseId; name: string; what: string; who: string; since: string;
  share: number;                       // share of all requests that are in the slow group
  root: Layer; answer: string;         // id of the layer where the added time is
  tools: Record<ToolId, string>; hit?: ToolId;
  ask: string; options: { value: string; label: string }[]; explain: string;
}

const leaf = (id: string, name: string, normal: number, slow: number, cause?: string): Layer => ({ id, name, normal, slow, cause });
/** A layer's own time is the sum of its parts, so the numbers always add up. */
const layer = (id: string, name: string, parts: Layer[]): Layer => ({
  id, name, parts, normal: parts.reduce((a, p) => a + p.normal, 0), slow: parts.reduce((a, p) => a + p.slow, 0),
});

export const CASES: Case[] = [
  {
    id: "invoices", name: "Invoice list", what: "The invoice list takes over a second.", who: "customers with more than 10,000 invoices", since: "Tuesday's release", share: 0.05,
    root: layer("request", "Request", [
      leaf("net", "Network and gateway", 40, 40),
      layer("app", "App server", [
        leaf("own", "App's own code", 40, 50),
        leaf("tax", "Call to tax service", 100, 100),
        layer("db", "Database", [
          leaf("pool", "Wait for a connection", 2, 3),
          layer("query", "The invoice query", [
            leaf("plan", "Plan, sort, send", 8, 17),
            leaf("rows", "Read rows from disk", 50, 930, "Tuesday's release sorts by due date. No index has that order, so the query reads all 40,000 of the customer's invoices to show 20."),
          ]),
        ]),
      ]),
    ]),
    answer: "rows",
    tools: { cpu: "72% on the app servers. It was 71% last week.", memory: "61% used. GC pauses under 2 ms.", disk: "4% busy. The app servers hardly use their disks.", errors: "No new errors. Slow requests still succeed." },
    ask: "App server CPU is at 72% and nothing is red. Where are the extra 900 ms?",
    options: [{ value: "own", label: "In the app's own code" }, { value: "pool", label: "Waiting for a database connection" }, { value: "rows", label: "Reading rows inside one query" }],
    explain: "The query reads far more rows than before. The app server only waits for it, so none of the app's own graphs move.",
  },
  {
    id: "checkout", name: "Checkout", what: "Paying takes 900 ms.", who: "everyone in the EU region", since: "Monday 09:00", share: 0.3,
    root: layer("request", "Request", [
      leaf("net", "Network and gateway", 20, 20),
      layer("app", "App server", [
        leaf("own", "App's own code", 30, 30),
        leaf("card", "Call to card provider", 480, 480, "The card provider has always taken 480 ms. It is the widest layer, and it did not change."),
        leaf("db", "Database", 50, 50),
        layer("pricing", "Call to pricing service", [
          leaf("wait", "Wait for a free worker", 2, 284, "A config change on Monday halved the pricing service's workers in the EU. Requests queue for one."),
          leaf("work", "Work out the price", 30, 28),
          leaf("cache", "Read its cache", 8, 8),
        ]),
      ]),
    ]),
    answer: "wait",
    tools: { cpu: "38% on the app servers, 30% on pricing.", memory: "55% used, flat for a week.", disk: "2% busy.", errors: "No new errors." },
    ask: "The card provider takes 480 of the 900 ms. Where did checkout get slower?",
    options: [{ value: "card", label: "In the card provider" }, { value: "wait", label: "In a queue inside another service" }, { value: "db", label: "In the database" }],
    explain: "The widest layer is not always the one that changed. The provider took 480 ms last week as well. The added time is a queue in the pricing service.",
  },
  {
    id: "statement", name: "PDF statement", what: "A yearly statement takes 2.6 s.", who: "business accounts", since: "Thursday's release", share: 0.02,
    root: layer("request", "Request", [
      leaf("net", "Network and gateway", 20, 20),
      layer("app", "App server", [
        leaf("db", "Database", 100, 100),
        leaf("store", "Write to storage", 80, 80),
        layer("own", "App's own code", [
          leaf("tmpl", "Load the template", 100, 100),
          leaf("layout", "Lay out the table", 500, 2200, "The new layout code measures every earlier row again for each row it adds."),
          leaf("bytes", "Write the PDF bytes", 100, 100),
        ]),
      ]),
    ]),
    answer: "layout",
    tools: { cpu: "One core at 100% for as long as a statement renders. It started on Thursday.", memory: "64% used. GC pauses under 3 ms.", disk: "3% busy.", errors: "No new errors." },
    hit: "cpu",
    ask: "Business accounts wait 2.6 s for a PDF. Would the CPU graph help this time?",
    options: [{ value: "store", label: "No, the wait is in storage" }, { value: "db", label: "No, the wait is in the database" }, { value: "layout", label: "Yes, code is burning CPU" }],
    explain: "This time the slow part is code running on the CPU, which is what the CPU graph measures. A familiar tool is quick when the problem happens to be under it.",
  },
];
export const caseOf = (id: CaseId) => CASES.find((c) => c.id === id)!;

export type Group = "slow" | "all";
export interface State { case: CaseId; path: string[]; group: Group; baseline: boolean; tools: ToolId[]; opened: string[]; guess: string | null }
export type Action =
  | { type: "case"; value: CaseId } | { type: "open"; id: string } | { type: "up"; depth: number } | { type: "tool"; id: ToolId }
  | { type: "group"; value: Group } | { type: "baseline"; value: boolean } | { type: "guess"; value: string } | { type: "reset" };

const fresh = (id: CaseId): State => ({ case: id, path: ["request"], group: "slow", baseline: true, tools: [], opened: [], guess: null });
export const init = (): State => fresh("invoices");

/** The layers from the request down to the one on screen. */
export function trail(s: State): Layer[] {
  const out = [caseOf(s.case).root];
  for (const id of s.path.slice(1)) out.push(out[out.length - 1].parts!.find((p) => p.id === id)!);
  return out;
}
export const current = (s: State) => trail(s)[s.path.length - 1];

/** The mean the reader sees. Averaging over everyone hides a problem that few requests have. */
export const seen = (s: State, l: Layer) => s.group === "slow" ? l.slow : l.normal + caseOf(s.case).share * (l.slow - l.normal);
export const grew = (l: Layer) => l.slow - l.normal;
export const widest = (l: Layer) => [...(l.parts ?? [])].sort((a, b) => b.slow - a.slow)[0];
export const grewMost = (l: Layer) => [...(l.parts ?? [])].sort((a, b) => grew(b) - grew(a))[0];

export const looks = (s: State) => s.tools.length + s.opened.length;
export const found = (s: State) => current(s).id === caseOf(s.case).answer;
/** Added milliseconds inside the layer on screen. At the request this is all of it, located nowhere yet. */
export const located = (s: State) => (s.path.length > 1 ? grew(current(s)) : 0);
export const total = (s: State) => grew(caseOf(s.case).root);

/** One line about the layer the reader just opened. */
export function verdict(s: State): { ok: boolean; text: string } {
  const l = current(s), all = total(s);
  if (s.path.length === 1) return { ok: true, text: `The slow requests take ${all} ms longer than normal. Open the layer that holds those ${all} ms.` };
  if (found(s)) return { ok: true, text: `${grew(l)} of the ${all} added ms are here. ${l.cause}` };
  if (grew(l) < all / 2) return { ok: false, text: l.cause ?? `This layer added ${Math.max(0, grew(l))} ms of ${all}. The time is somewhere else, so go back up.` };
  return { ok: true, text: `${grew(l)} of the ${all} added ms are inside this layer. Keep going down.` };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "case": return fresh(a.value);
    case "reset": return init();
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "group": return { ...s, group: a.value };
    case "baseline": return { ...s, baseline: a.value };
    case "tool": return s.tools.includes(a.id) ? s : { ...s, tools: [...s.tools, a.id] };
    case "up": return { ...s, path: s.path.slice(0, a.depth + 1) };
    case "open": {
      if (!current(s).parts?.some((p) => p.id === a.id)) return s;
      return { ...s, path: [...s.path, a.id], opened: s.opened.includes(a.id) ? s.opened : [...s.opened, a.id] };
    }
  }
}
export const revealed = (s: State) => s.opened.includes(caseOf(s.case).answer);
