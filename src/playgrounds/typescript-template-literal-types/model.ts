// Purpose: after this, the reader can answer: "The compiler sees the text of my route. What can it
// check with that, when does it stop working, and what does it cost?"
//
// One insight: a string type can have a shape, and the compiler can take the parts out. So a handler
// that reads a parameter the route does not have is an error. It needs the text while compiling. For
// text from a file it knows no parts. Joined lists multiply, up to a limit of 100,000 members.
//
// The tests compile these programs with the TypeScript compiler and compare every error shown.

export type Source = "literal" | "file";
export const READS = ["id", "invoiceId", "refundId"];
export const PRESETS = ["/invoices/:id", "/invoices/:invoiceId", "/invoices/:invoiceId/refunds/:refundId"];
export const MAX_PATTERN = 60;

export const TYPES = [
  "export type Names<P extends string> =",
  "  P extends `${infer Head}/${infer Rest}` ? Names<Head> | Names<Rest>",
  "  : P extends `:${infer Name}` ? Name : never;",
  "export type Params<P extends string> = { [K in Names<P>]: string };",
].join("\n");

/** Only characters that need no escape in a string literal. */
export const clean = (text: string): string => text.replace(/[^A-Za-z0-9_\-/:.]/g, "").slice(0, MAX_PATTERN);

export interface Part { text: string; name: string | null }
/** What the type does: cut at each slash, and keep what follows a colon at the start of a part. */
export const parts = (pattern: string): Part[] => pattern.split("/").map((text) => ({ text, name: text.startsWith(":") ? text.slice(1) : null }));
export const names = (pattern: string): string[] => [...new Set(parts(pattern).flatMap((p) => (p.name === null ? [] : [p.name])))];

/** The names the compiler knows. For text it cannot see there are none. */
export const known = (pattern: string, source: Source): string[] => (source === "literal" ? names(pattern) : []);
/** null: the read compiles. tsc adds "Did you mean" when a known name is close, which is left out here. */
export function error(pattern: string, source: Source, read: string): string | null {
  if (known(pattern, source).includes(read)) return null;
  return `Property '${read}' does not exist on type 'Params<${source === "literal" ? JSON.stringify(pattern) : "string"}>'.`;
}

const VALUE: Record<string, string> = { id: "204", invoiceId: "204", refundId: "7" };
export const valueOf = (name: string): string => VALUE[name] ?? "x";
/** An address that fits the pattern, and what a router finds in it. */
export const address = (pattern: string): string => parts(pattern).map((p) => (p.name === null ? p.text : valueOf(p.name))).join("/");
export function match(pattern: string, url: string): Record<string, string> | null {
  const a = parts(pattern), b = url.split("/");
  if (a.length !== b.length || a.some((p, i) => p.name === null && p.text !== b[i])) return null;
  return Object.fromEntries(a.flatMap((p, i) => (p.name === null ? [] : [[p.name, b[i]]])));
}
/** What params.<read> is when a request arrives. */
export const received = (pattern: string, read: string): string | undefined => match(pattern, address(pattern))?.[read];

/* ---------------- lists that multiply ---------------- */

export type ListId = "events" | "channels" | "languages";
export const LISTS: { id: ListId; label: string; max: number }[] = [
  { id: "events", label: "Events", max: 80 },
  { id: "channels", label: "Channels", max: 60 },
  { id: "languages", label: "Languages", max: 60 },
];
export type Counts = Record<ListId, number>;
export const LIMIT = 100_000;
export const total = (c: Counts): number => c.events * c.channels * c.languages;
export const tooBig = (c: Counts): boolean => total(c) >= LIMIT;
export const LIMIT_ERROR = "TS2590: Expression produces a union type that is too complex to represent.";

/* ---------------- playground state ---------------- */

export type Predict = "compiler" | "log" | "nobody";
export const PREDICT_ANSWER: Predict = "nobody";
export type ChallengeId = "rename" | "second" | "file" | "limit";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "rename", text: "Rename the parameter so that the loose handler reads undefined." },
  { id: "second", text: "Read the second parameter of a route in both handlers without an error." },
  { id: "file", text: "Get an error for a read that would have worked." },
  { id: "limit", text: "Make the key type too big for the compiler." },
];

export interface State {
  pattern: string; source: Source; read: string; counts: Counts;
  predict: Predict | null; revealed: boolean; done: ChallengeId[];
}
export type Action =
  | { type: "pattern"; value: string }
  | { type: "source"; value: Source }
  | { type: "read"; value: string }
  | { type: "count"; id: ListId; value: number }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({
  pattern: PRESETS[0], source: "literal", read: "id", counts: { events: 12, channels: 4, languages: 6 },
  predict: null, revealed: false, done: [],
});

function reached(s: State): ChallengeId[] {
  const out: ChallengeId[] = [];
  const all = names(s.pattern), err = error(s.pattern, s.source, s.read);
  if (all.length > 0 && !all.includes(s.read)) out.push("rename");
  if (all.length > 1 && all.indexOf(s.read) > 0 && !err) out.push("second");
  if (err && all.includes(s.read)) out.push("file");
  if (tooBig(s.counts)) out.push("limit");
  return out;
}

export function step(s: State, a: Action): State {
  let n: State = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "pattern": n = { ...s, pattern: clean(a.value) }; break;
    case "source": n = { ...s, source: a.value }; break;
    case "read": n = { ...s, read: a.value }; break;
    case "count": {
      const max = LISTS.find((l) => l.id === a.id)!.max;
      n = { ...s, counts: { ...s.counts, [a.id]: Math.min(max, Math.max(1, Math.round(a.value) || 1)) } };
    }
  }
  const done = [...new Set([...n.done, ...reached(n)])];
  return { ...n, done, revealed: n.revealed || done.includes("rename") };
}
