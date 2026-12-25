// After this, the reader can answer: which answers can a box near the user give by itself, and to whom?
// Insight: a box can only act on what it reads. One that reads HTTP keeps each answer under a key.
// Everything in the key splits the copies, and everything left out of it is shared by all who ask.

export type Box = "l4" | "l7";
export type Part = "query" | "country" | "cookie";
export type Prediction = "ten" | "six" | "none";

export interface Req { visitor: string; country: "IN" | "DE"; path: string; query: string }

export const REQUESTS: Req[] = [
  { visitor: "ana", country: "IN", path: "/app.42.js", query: "" },
  { visitor: "ana", country: "IN", path: "/prices/77", query: "" },
  { visitor: "bo", country: "IN", path: "/app.42.js", query: "" },
  { visitor: "bo", country: "IN", path: "/prices/77", query: "utm=mail" },
  { visitor: "cem", country: "DE", path: "/app.42.js", query: "" },
  { visitor: "cem", country: "DE", path: "/prices/77", query: "" },
  { visitor: "dee", country: "DE", path: "/prices/77", query: "utm=ad" },
  { visitor: "ana", country: "IN", path: "/account", query: "" },
  { visitor: "bo", country: "IN", path: "/account", query: "" },
  { visitor: "dee", country: "DE", path: "/app.42.js", query: "" },
  { visitor: "eli", country: "IN", path: "/prices/77", query: "" },
  { visitor: "fay", country: "DE", path: "/prices/77", query: "" },
];

/** What the servers put on the page. Two requests may share an answer only when this is the same. */
export function pageFor(r: Req): string {
  if (r.path === "/account") return `account of ${r.visitor}`;
  if (r.path.startsWith("/prices")) return r.country === "IN" ? "price in ₹" : "price in €";
  return "script v42";
}

export interface Config { box: Box; parts: Record<Part, boolean>; obeyPrivate: boolean }
export interface Row { req: Req; key: string | null; from: "edge" | "servers"; got: string; wrong: boolean }
export interface Run { id: number; config: Config; rows: Row[]; edge: number; wrong: number }
export interface State { config: Config; run: Run | null; past: Run[]; prediction: Prediction | null; revealed: boolean }
export type Action =
  | { type: "send" } | { type: "reset" } | { type: "predict"; value: Prediction }
  | { type: "box"; value: Box } | { type: "part"; part: Part } | { type: "private" };

export const init = (): State => ({
  config: { box: "l7", parts: { query: true, country: false, cookie: true }, obeyPrivate: true },
  run: null, past: [], prediction: null, revealed: false,
});

export function keyOf(r: Req, c: Config): string | null {
  if (c.box === "l4") return null; // sees addresses and ports, the rest is encrypted
  if (c.obeyPrivate && r.path === "/account") return null; // Cache-Control: private
  return [r.path, c.parts.query && r.query ? `?${r.query}` : "", c.parts.country ? ` ${r.country}` : "", c.parts.cookie ? ` ${r.visitor}` : ""].join("");
}

export function simulate(config: Config, id: number): Run {
  const store = new Map<string, string>();
  const rows = REQUESTS.map((req): Row => {
    const key = keyOf(req, config), right = pageFor(req);
    const kept = key === null ? undefined : store.get(key);
    if (kept !== undefined) return { req, key, from: "edge", got: kept, wrong: kept !== right };
    if (key !== null) store.set(key, right);
    return { req, key, from: "servers", got: right, wrong: false };
  });
  return { id, config, rows, edge: rows.filter((r) => r.from === "edge").length, wrong: rows.filter((r) => r.wrong).length };
}

export function describe(c: Config): string {
  if (c.box === "l4") return "forwards TCP";
  const on = (["query", "country", "cookie"] as const).filter((p) => c.parts[p]);
  return `path${on.map((p) => ` + ${p}`).join("")}${c.obeyPrivate ? "" : ", keeps private"}`;
}

export function step(s: State, a: Action): State {
  const set = (c: Partial<Config>): State => ({ ...s, config: { ...s.config, ...c }, run: null });
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "box": return set({ box: a.value });
    case "part": return set({ parts: { ...s.config.parts, [a.part]: !s.config.parts[a.part] } });
    case "private": return set({ obeyPrivate: !s.config.obeyPrivate });
    case "reset": return init();
    case "send": {
      const run = simulate(s.config, (s.past[0]?.id ?? 0) + 1);
      const past = [run, ...s.past.filter((p) => describe(p.config) !== describe(run.config))].slice(0, 6);
      return { ...s, run, past, revealed: true };
    }
  }
}
