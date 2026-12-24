// Closures playground: build a closure, see the struct the compiler makes, hand it to a caller.
//
// Purpose. After this, the reader can answer: "How often may this closure be called, and does
// `move` change that?" What the body does with each captured value (reads, changes, consumes)
// decides the traits. `move` decides only whether the values go in as references or as values.
//
// The rules below were compared with rustc 1.90 for every combination of the controls.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type BodyUse = "none" | "read" | "change" | "consume";
export type TriesUse = "none" | "read" | "change";
export type Caller = "once" | "retry" | "fan" | "spawn";
export type Trait = "FnOnce" | "FnMut" | "Fn";
export type Guess = "once" | "many";
export const ANSWER: Guess = "many";
export const BODY_BYTES = 42;
export const CALLS: Record<Caller, number> = { once: 1, retry: 3, fan: 4, spawn: 1 };
export const NEEDS: Record<Caller, Trait> = { once: "FnOnce", retry: "FnMut", fan: "Fn", spawn: "FnOnce" };

export interface Shape { body: BodyUse; tries: TriesUse; move: boolean }
export interface Field { name: "body" | "tries"; type: string; borrowed: boolean; size: number; align: number }
export interface CallRow { n: number; ok: boolean; text: string }
export interface Result {
  caller: Caller;
  code: "E0525" | "E0373" | null;
  message: string;
  why: string;
  calls: CallRow[];
  /** What the function that made the closure can still see. */
  outer: { body: string; tries: string } | null;
}
export interface State extends Shape {
  caller: Caller;
  guess: Guess | null;
  revealed: boolean;
  result: Result | null;
  accepted: number;
  rejected: number;
  calls: number;
  moveMany: number;
  done: string[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "body"; use: BodyUse }
  | { type: "tries"; use: TriesUse }
  | { type: "move"; on: boolean }
  | { type: "caller"; caller: Caller }
  | { type: "run" }
  | { type: "reset" };

/** The struct behind the closure: one field per variable the body mentions. */
export function fields(s: Shape): Field[] {
  const out: Field[] = [];
  if (s.body !== "none") {
    const owned = s.move || s.body === "consume";
    out.push({ name: "body", type: owned ? "Vec<u8>" : s.body === "change" ? "&mut Vec<u8>" : "&Vec<u8>", borrowed: !owned, size: owned ? 24 : 8, align: 8 });
  }
  if (s.tries !== "none")
    out.push({ name: "tries", type: s.move ? "u32" : s.tries === "change" ? "&mut u32" : "&u32", borrowed: !s.move, size: s.move ? 4 : 8, align: s.move ? 4 : 8 });
  return out;
}

/** Size of that struct on a 64-bit machine. */
export function sizeOf(s: Shape): number {
  const f = fields(s);
  const align = Math.max(1, ...f.map((x) => x.align));
  return Math.ceil(f.reduce((n, x) => n + x.size, 0) / align) * align;
}

/** Decided by what the body does. `move` is not consulted. */
export function traits(s: Shape): Trait[] {
  if (s.body === "consume") return ["FnOnce"];
  if (s.body === "change" || s.tries === "change") return ["FnOnce", "FnMut"];
  return ["FnOnce", "FnMut", "Fn"];
}

export function code(s: Shape): string[] {
  const lines = [`let call = ${s.move ? "move " : ""}|| {`];
  if (s.tries === "read") lines.push(`    log::info!("tries: {tries}");`);
  if (s.tries === "change") lines.push("    tries += 1;");
  if (s.body === "read") lines.push("    http.post(&body);");
  if (s.body === "change") lines.push("    body.push(b'\\n');");
  if (s.body === "consume") lines.push("    http.post_owned(body);");
  return [...lines, "};"];
}

export function judge(s: Shape, caller: Caller): Result {
  const has = traits(s);
  const need = NEEDS[caller];
  const calls: CallRow[] = [];
  if (!has.includes(need)) {
    const best = has[has.length - 1];
    if (s.body === "consume") {
      calls.push({ n: 1, ok: true, text: `would take body, ${BODY_BYTES} bytes, out of the closure` });
      calls.push({ n: 2, ok: false, text: "would find no body to send" });
    } else calls.push({ n: 1, ok: false, text: `${CALLS.fan} threads would write the same field at once` });
    return {
      caller, code: "E0525", calls, outer: null,
      message: `expected a closure that implements the \`${need}\` trait, but this closure only implements \`${best}\``,
      why: s.body === "consume" ? "The body gives body away, so there is nothing left for a second call."
        : `The closure changes ${s.body === "change" ? "body" : "tries"}, so each call needs it alone.`,
    };
  }
  const lent = fields(s).filter((f) => f.borrowed).map((f) => f.name);
  if (caller === "spawn" && lent.length > 0)
    return {
      caller, code: "E0373", calls, outer: null,
      message: `closure may outlive the current function, but it borrows \`${lent[0]}\`, which is owned by the current function`,
      why: `The struct holds ${lent.length === 2 ? "references" : "a reference"} to ${lent.join(" and ")}. The thread may still run after this function has returned.`,
    };
  const n = CALLS[caller];
  for (let i = 1; i <= n; i++) {
    const t: string[] = [];
    if (s.tries === "read") t.push("reads tries = 0");
    if (s.tries === "change") t.push(`tries becomes ${i}`);
    if (s.body === "read") t.push(`sends ${BODY_BYTES} bytes`);
    if (s.body === "change") t.push(`body grows to ${BODY_BYTES + i} bytes`);
    if (s.body === "consume") t.push(`sends ${BODY_BYTES} bytes and body is gone`);
    calls.push({ n: i, ok: true, text: t.join(", ") || "captures nothing, does nothing" });
  }
  const bodyIn = s.body === "consume" || (s.move && s.body !== "none");
  return {
    caller, code: null, message: "compiles", calls,
    why: s.move && has.includes("FnMut") && n > 1 ? "The values moved in once, when the closure was made. Each call only uses them where they are."
      : n > 1 ? "Every call leaves the captured values in place for the next one." : "One call is allowed for every closure.",
    outer: {
      body: bodyIn ? "moved into the closure" : `${BODY_BYTES + (s.body === "change" ? n : 0)} bytes, still yours`,
      tries: String(s.tries === "change" && !s.move ? n : 0),
    },
  };
}

export const CHALLENGES = [
  { id: "move", text: "Get a move closure called 3 times." },
  { id: "once", text: "Build a closure that retry turns down." },
  { id: "fan", text: "Run one closure on 4 threads at once." },
  { id: "spawn", text: "Send body from a background thread." },
  { id: "copy", text: "Count 3 tries and find your own counter still at 0." },
];

export const init = (): State => ({
  body: "read", tries: "none", move: true, caller: "retry", guess: null, revealed: false,
  result: null, accepted: 0, rejected: 0, calls: 0, moveMany: 0, done: [],
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "body": return { ...s, body: a.use, result: null };
    case "tries": return { ...s, tries: a.use, result: null };
    case "move": return { ...s, move: a.on, result: null };
    case "caller": return { ...s, caller: a.caller, result: null };
    case "run": {
      const result = judge(s, s.caller);
      const ok = result.code === null;
      const captured = fields(s).length > 0;
      const many = ok && s.move && captured && s.caller === "retry";
      const won = [
        many && "move",
        !ok && s.caller === "retry" && "once",
        ok && captured && s.caller === "fan" && "fan",
        ok && s.caller === "spawn" && (s.body === "read" || s.body === "consume") && "spawn",
        many && s.tries === "change" && "copy",
      ].filter((x): x is string => !!x);
      return {
        ...s, result, revealed: s.revealed || (many && s.body === "read"),
        accepted: s.accepted + (ok ? 1 : 0), rejected: s.rejected + (ok ? 0 : 1),
        calls: s.calls + (ok ? CALLS[s.caller] : 0), moveMany: s.moveMany + (many ? CALLS.retry : 0),
        done: [...new Set([...s.done, ...won])],
      };
    }
    case "reset": return init();
  }
}
