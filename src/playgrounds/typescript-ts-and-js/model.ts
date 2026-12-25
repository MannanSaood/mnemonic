// Purpose: after this, the reader can answer: "What is left of my types when the program runs, and
// what can the running program still ask?"
//
// One insight: checking and running are two separate jobs. The checker reads the types and prints
// messages. The program that runs has the types cut out, so a question at run time needs something
// that is still there: a class, a property, a value. The reader picks a way to recognise a rate
// limit, cuts the types out, and retries five times.
//
// The tests compile every program with TypeScript, strip it with Node, and run both results.

export type Way = "cast" | "interface" | "property" | "class" | "short";
export type Runner = "tsc" | "strip";
export type Failure = "limited" | "reset";
export const WAYS: Way[] = ["cast", "interface", "property", "class", "short"];
export const RUNNERS: Runner[] = ["tsc", "strip"];
export const FAILURES: Failure[] = ["limited", "reset"];

export const ASKED_MS = 3000;
export const TRIES = 5;

/** A piece of source. "type" pieces are cut out before the program runs. "extra" ones need code written for them. */
export interface Piece { text: string; kind: "code" | "type" | "extra" }
const c = (text: string): Piece => ({ text, kind: "code" });
const t = (text: string): Piece => ({ text, kind: "type" });
const x = (text: string): Piece => ({ text, kind: "extra" });

const INTERFACE = [[t("interface RateLimited extends Error { retryAfterMs: number }")]];
const HEAD = [c("function waitMs(err"), t(": Error"), c(", attempt"), t(": number"), c(")"), t(": number"), c(" {")];
const BACKOFF = [c("  return attempt * 1000;")];
const ASK = [c("  if (err instanceof RateLimited) return err.retryAfterMs;")];

export const WAY: Record<Way, { label: string; lines: Piece[][] }> = {
  cast: { label: "Cast to the interface", lines: [
    ...INTERFACE, HEAD,
    [c("  return (err"), t(" as RateLimited"), c(").retryAfterMs;")],
    [c("}")]] },
  interface: { label: "instanceof the interface", lines: [...INTERFACE, HEAD, ASK, BACKOFF, [c("}")]] },
  property: { label: "Look for the property", lines: [
    HEAD, [c('  if ("retryAfterMs" in err) return Number(err.retryAfterMs);')], BACKOFF, [c("}")]] },
  class: { label: "instanceof a class", lines: [
    [c("class RateLimited extends Error {")],
    [c("  retryAfterMs"), t(": number"), c(";")],
    [c("  constructor(ms"), t(": number"), c(') { super("429"); this.retryAfterMs = ms; }')],
    [c("}")], HEAD, ASK, BACKOFF, [c("}")]] },
  short: { label: "instanceof a class, short form", lines: [
    [c("class RateLimited extends Error {")],
    [c("  constructor("), x("readonly retryAfterMs"), t(": number"), c(') { super("429"); }')],
    [c("}")], HEAD, ASK, BACKOFF, [c("}")]] },
};

export const source = (w: Way): string => WAY[w].lines.map((l) => l.map((p) => p.text).join("")).join("\n") + "\n";

/** What is left when every type is cut out. For the short form, that alone would not be enough. */
export const erased = (w: Way): string[] =>
  WAY[w].lines.map((l) => l.filter((p) => p.kind !== "type").map((p) => p.text).join("")).filter((l) => l.trim());

/** What the running program is made of: the short form has its field written out by the compiler. */
export function output(w: Way, r: Runner): string[] | null {
  // tsc also drops the parentheses that only the cast needed.
  if (w !== "short") return r === "tsc" ? erased(w).map((l) => l.replace("(err).", "err.")) : erased(w);
  if (r === "strip") return null;
  return erased(w).flatMap((l) => (l.includes("constructor(")
    ? ["  retryAfterMs;", '  constructor(retryAfterMs) { super("429"); this.retryAfterMs = retryAfterMs; }'] : [l]));
}

/** The messages of the checker with strict on. */
export const checker = (w: Way): string[] => (w === "interface"
  ? ["'RateLimited' only refers to a type, but is being used as a value here.", "Property 'retryAfterMs' does not exist on type 'Error'."]
  : []);

/** The line that creates the error in this design. */
export const thrown = (w: Way, f: Failure): string =>
  f === "reset" ? 'new Error("connection reset")'
    : w === "class" || w === "short" ? `new RateLimited(${ASKED_MS})`
      : `Object.assign(new Error("429"), { retryAfterMs: ${ASKED_MS} })`;

export interface Case { way: Way; runner: Runner; failure: Failure }
export type Outcome =
  | { kind: "refused" } // the file never starts
  | { kind: "throws"; message: string }
  | { kind: "waits"; ms: (number | undefined)[] };

export function run({ way, runner, failure }: Case): Outcome {
  if (!output(way, runner)) return { kind: "refused" };
  if (way === "interface") return { kind: "throws", message: "RateLimited is not defined" };
  const ms = Array.from({ length: TRIES }, (_, i) =>
    failure === "limited" ? ASKED_MS : way === "cast" ? undefined : (i + 1) * 1000);
  return { kind: "waits", ms };
}

export const right = (k: Case): boolean => {
  const o = run(k);
  return o.kind === "waits" && o.ms.every((m) => m !== undefined);
};
export const totalSeconds = (o: Outcome): number =>
  o.kind === "waits" ? o.ms.reduce<number>((s, m) => s + (m ?? 0), 0) / 1000 : 0;

export const why = (k: Case): string => {
  if (k.way === "short" && k.runner === "strip") return "readonly in a constructor asks for a field and an assignment. Cutting types out cannot write code, so Node refuses the file.";
  if (k.way === "interface") return "The interface was cut out, so there is no RateLimited to compare with.";
  if (k.way === "cast") return k.failure === "reset"
    ? "as RateLimited was cut out. What runs is err.retryAfterMs, and this error has no such field. A timer with undefined fires at once."
    : "It works because this error happens to have the field. Nothing checked that.";
  if (k.way === "property") return "The property is part of the object, so the program can look for it.";
  return "A class is real code. It is still there when the program asks.";
};

/* ---------------- playground state ---------------- */

export type Predict = "throws" | "backoff" | "none";
export const PREDICT_ANSWER: Predict = "none";
export type ChallengeId = "silent" | "anyway" | "one" | "both";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "silent", text: "Find a file the checker accepts that retries five times without waiting." },
  { id: "anyway", text: "Run a file although the checker reports an error." },
  { id: "one", text: "Find a file that works through tsc and that Node refuses to start directly." },
  { id: "both", text: "Find a way that is right for both errors and starts both ways." },
];

export interface State extends Case { cut: boolean; ran: string[]; predict: Predict | null; done: ChallengeId[] }
export type Action =
  | { type: "way"; value: Way }
  | { type: "runner"; value: Runner }
  | { type: "failure"; value: Failure }
  | { type: "cut" }
  | { type: "run" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const keyOf = (k: Case) => `${k.way}/${k.runner}/${k.failure}`;
export const hasRun = (s: State) => s.ran.includes(keyOf(s));
export const init = (): State => ({ way: "cast", runner: "tsc", failure: "reset", cut: false, ran: [], predict: null, done: [] });
export const revealed = (s: State) => s.ran.some((k) => k.startsWith("cast/") && k.endsWith("/reset"));

export const casesOf = (s: State): Case[] => s.ran.map((k) => {
  const [way, runner, failure] = k.split("/") as [Way, Runner, Failure];
  return { way, runner, failure };
});

function reached(s: State): ChallengeId[] {
  const out: ChallengeId[] = [];
  const has = (w: Way, r?: Runner, f?: Failure) => casesOf(s).some((k) => k.way === w && (!r || k.runner === r) && (!f || k.failure === f));
  if (revealed(s)) out.push("silent");
  if (has("interface")) out.push("anyway");
  if (has("short", "tsc") && has("short", "strip")) out.push("one");
  if (WAYS.some((w) => FAILURES.every((f) => has(w, undefined, f)) && RUNNERS.every((r) => has(w, r)) && RUNNERS.every((r) => FAILURES.every((f) => right({ way: w, runner: r, failure: f }))))) out.push("both");
  return out;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "way": return { ...s, way: a.value, cut: false };
    case "runner": return { ...s, runner: a.value };
    case "failure": return { ...s, failure: a.value };
    case "cut": return { ...s, cut: !s.cut };
    case "run": {
      if (hasRun(s)) return s.cut ? s : { ...s, cut: true };
      const n = { ...s, cut: true, ran: [...s.ran, keyOf(s)] };
      return { ...n, done: [...new Set([...s.done, ...reached(n)])] };
    }
  }
}
