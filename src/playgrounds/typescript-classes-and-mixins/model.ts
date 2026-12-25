// Purpose: after this, the reader can answer: "The token is private. Can the log still show it?"
// Core insight: private is a rule for the compiler and is gone when the program runs. #private is
// part of the running object. The compiler stops the direct way to the token in both cases. What
// looks at the object as a whole is stopped by # only. The price of # is that wrapping can fail.
//
// The three classes below are real and the probes run on them in the reader's browser. The answers
// of the compiler were recorded with TypeScript 5.9 in strict mode.

export type Keyword = "public" | "private" | "hash";
export type ProbeId = "dot" | "log" | "bracket" | "any" | "proxy";
export const KEYWORDS: Keyword[] = ["public", "private", "hash"];
export const PROBES: ProbeId[] = ["dot", "log", "bracket", "any", "proxy"];
export const KEYWORD_LABEL: Record<Keyword, string> = { public: "token", private: "private token", hash: "#token" };
export const TOKEN = "tok_live_9f2c";
const URL_ = "https://billing.internal";

// What is left of `private token` after compilation is the same class as with a public token.
class Plain {
  url: string;
  token: string;
  constructor(url: string, token: string) { this.url = url; this.token = token; }
  auth() { return `Bearer ${this.token}`; }
}
class Hidden {
  url: string;
  #token: string;
  constructor(url: string, token: string) { this.url = url; this.#token = token; }
  auth() { return `Bearer ${this.#token}`; }
}
const make = (k: Keyword) => (k === "hash" ? new Hidden(URL_, TOKEN) : new Plain(URL_, TOKEN));

export const SOURCE: Record<Keyword, string> = {
  public: "class ApiClient {\n  url: string;\n  token: string;\n  …\n}",
  private: "class ApiClient {\n  url: string;\n  private token: string;\n  …\n}",
  hash: "class ApiClient {\n  url: string;\n  #token: string;\n  …\n}",
};
export const EMITTED: Record<Keyword, string> = {
  public: "class ApiClient {\n  url;\n  token;\n  …\n}",
  private: "class ApiClient {\n  url;\n  token;\n  …\n}",
  hash: "class ApiClient {\n  url;\n  #token;\n  …\n}",
};

interface ProbeInfo { label: string; code: string; compiler: Record<Keyword, string | null>; run: (k: Keyword) => string }
const loose = (k: Keyword) => make(k) as unknown as Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" ? v : String(v));

export const PROBE: Record<ProbeId, ProbeInfo> = {
  dot: {
    label: "Read it from another file", code: "client.token",
    compiler: { public: null, private: "TS2341: Property 'token' is private.", hash: "TS2339: Property 'token' does not exist." },
    run: (k) => text(loose(k).token),
  },
  log: {
    label: "Log the client as JSON", code: "JSON.stringify(client)",
    compiler: { public: null, private: null, hash: null },
    run: (k) => JSON.stringify(make(k)),
  },
  bracket: {
    label: "Use brackets", code: 'client["token"]',
    compiler: { public: null, private: null, hash: "TS2551: Property 'token' does not exist." },
    run: (k) => text(loose(k)["token"]),
  },
  any: {
    label: "Go through any", code: "(client as any).token",
    compiler: { public: null, private: null, hash: null },
    run: (k) => text(loose(k).token),
  },
  proxy: {
    label: "Wrap it to time calls", code: "new Proxy(client, {}).auth()",
    compiler: { public: null, private: null, hash: null },
    run: (k) => {
      try { return `works: ${new Proxy(make(k), {}).auth().replace(TOKEN, "…")}`; } catch { return "TypeError: the wrapper has no #token"; }
    },
  },
};

export interface Outcome { compiler: string | null; prints: string; leaked: boolean; broke: boolean }
/** Runs the probe on a real object. A compile error does not stop plain JavaScript from doing it. */
export function probe(k: Keyword, id: ProbeId): Outcome {
  const p = PROBE[id], prints = p.run(k);
  return { compiler: p.compiler[k], prints, leaked: prints.includes(TOKEN), broke: prints.startsWith("TypeError") };
}
/** The code compiles and shows the token: nobody would notice before production. */
export const silentLeak = (k: Keyword, id: ProbeId) => { const o = probe(k, id); return o.leaked && o.compiler === null; };

/* ---------------- state ---------------- */

export interface State { keyword: Keyword; tried: ProbeId[]; last: ProbeId | null; seen: string[]; predict: string | null; revealed: boolean }
export type Action =
  | { type: "keyword"; keyword: Keyword } | { type: "probe"; probe: ProbeId }
  | { type: "predict"; value: string } | { type: "reset" };

export const PREDICT_ANSWER = "token";
export const init = (): State => ({ keyword: "private", tried: [], last: null, seen: [], predict: null, revealed: false });

const note = (s: State): State => (s.last ? { ...s, seen: [...new Set([...s.seen, `${s.keyword}:${s.last}`])], revealed: s.revealed || (s.keyword === "private" && s.last === "log") } : s);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "keyword": return note({ ...s, keyword: a.keyword });
    case "probe": return note({ ...s, last: a.probe, tried: s.tried.includes(a.probe) ? s.tried : [...s.tried, a.probe] });
  }
}
export const CHALLENGES = [
  { id: "leak", text: "Find all three ways to print a private token that the compiler lets through." },
  { id: "safe", text: "Log the client without showing the token." },
  { id: "cost", text: "Find what stops working with #token." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  const did = (k: Keyword, p: ProbeId) => s.seen.includes(`${k}:${p}`);
  return id === "leak" ? PROBES.filter((p) => silentLeak("private", p)).every((p) => did("private", p)) : id === "safe" ? did("hash", "log") : did("hash", "proxy");
}
