// Purpose: after this, the reader can answer: "My function gets a new way to fail. Who tells the
// callers, and which failures should not reach them as a value?"
//
// One insight: a throw is not part of a function's type, so a new one changes no caller. A failure
// in the return type stops the callers that use the result and forgot about it. A catch around the
// call also swallows bugs. A caller that ignores the result gets no error in either design.
//
// The tests build every combination as real source. The TypeScript compiler decides which callers
// build, and the others are executed to see what they answer.

export type Style = "throw" | "null" | "result";
export type CallerId = "checkout" | "support" | "renewal";
export type EventId = "good" | "expired" | "used" | "bug";

export interface Setup { style: Style; added: boolean; handled: boolean; texted: boolean }

export const CALLERS: { id: CallerId; title: string; note: string }[] = [
  { id: "checkout", title: "Checkout page", note: "handles a refused code" },
  { id: "support", title: "Support tool", note: "forgot that a code can be refused" },
  { id: "renewal", title: "Renewal job", note: "ignores what comes back" },
];
export const EVENTS: { id: EventId; label: string; code: string }[] = [
  { id: "good", label: "Valid code", code: "SAVE10" },
  { id: "expired", label: "Expired code", code: "SPRING" },
  { id: "used", label: "Code already used", code: "WELCOME" },
  { id: "bug", label: "A bug in redeem", code: "BUG" },
];

export function signature(s: Setup): string {
  const reasons = s.added ? '"expired" | "used"' : '"expired"';
  return s.style === "throw" ? "Discount" : s.style === "null" ? "Discount | null" : `{ ok: true; discount: Discount } | { ok: false; reason: ${reasons} }`;
}

export function functionText(s: Setup): string {
  const fail = (r: string) => (s.style === "throw" ? `throw new Error("${r}")` : s.style === "null" ? "return null" : `return { ok: false, reason: "${r}" }`);
  return [
    `function redeem(code: string): ${signature(s)} {`,
    "  const row = find(code);",
    `  if (row.expired) ${fail("expired")};`,
    ...(s.added ? [`  if (row.used) ${fail("used")};`] : []),
    `  return ${s.style === "result" ? "{ ok: true, discount: row.discount }" : "row.discount"};`,
    "}",
  ].join("\n");
}

export function callerText(id: CallerId, s: Setup): string {
  if (id === "renewal") return 'redeem(code);\nreturn "Renewed.";';
  if (id === "checkout") {
    if (s.style === "throw") return 'try {\n  return redeem(code).percent + "% off";\n} catch {\n  return "This code is not valid.";\n}';
    if (s.style === "null") return 'const d = redeem(code);\nreturn d ? d.percent + "% off" : "This code is not valid.";';
    return `const TEXT: Record<Reason, string> = {\n  expired: "This code has expired.",\n${s.texted ? '  used: "You have used this code already.",\n' : ""}};\nconst r = redeem(code);\nreturn r.ok ? r.discount.percent + "% off" : TEXT[r.reason];`;
  }
  if (s.style === "result") return s.handled ? 'const r = redeem(code);\nreturn r.ok ? r.discount.percent + "% off" : "Refused: " + r.reason;' : 'return redeem(code).discount.percent + "% off";';
  if (s.style === "null" && s.handled) return 'const d = redeem(code);\nreturn d ? d.percent + "% off" : "Refused.";';
  return 'return redeem(code).percent + "% off";';
}

/** What the compiler says about a caller, or null when it builds. */
export function compileError(id: CallerId, s: Setup): string | null {
  if (id === "support" && !s.handled) {
    if (s.style === "null") return "Object is possibly 'null'.";
    if (s.style === "result") return "Property 'discount' does not exist on type '{ ok: false; … }'.";
  }
  if (id === "checkout" && s.style === "result" && s.added && !s.texted) return "Property 'used' is missing in type '{ expired: string; }' but required in type 'Record<Reason, string>'.";
  return null;
}

export type Tone = "right" | "vague" | "hidden" | "crash" | "lost" | "reported" | "unbuilt";
export interface Seen { tone: Tone; answer: string | null; why: string }

/** What happens when an event reaches a caller. answer is null when an exception leaves it. */
export function outcome(id: CallerId, s: Setup, e: EventId): Seen {
  if (compileError(id, s)) return { tone: "unbuilt", answer: null, why: "This caller does not build, so the mistake never ships." };
  if (e === "bug") {
    if (id === "checkout" && s.style === "throw") return { tone: "hidden", answer: "This code is not valid.", why: "The catch took a TypeError for a refused code. The customer is told something false, and nobody is alerted." };
    return { tone: "reported", answer: null, why: "The TypeError goes up to the handler for unexpected errors. That is where a bug belongs." };
  }
  if (e === "good") return { tone: "right", answer: id === "renewal" ? "Renewed." : "10% off", why: "Nothing failed." };
  if (id === "renewal") return s.style === "throw"
    ? { tone: "crash", answer: null, why: "Nobody expected this throw, so the renewal stops because of a discount." }
    : { tone: "lost", answer: "Renewed.", why: "The refusal came back and was dropped. Unused results are not an error in TypeScript." };
  if (id === "support") {
    if (s.style === "throw") return { tone: "crash", answer: null, why: "An expected refusal shows up as an internal error. The type gave no hint." };
    return s.style === "null"
      ? { tone: "vague", answer: "Refused.", why: "null says that it failed, and it does not say why." }
      : { tone: "right", answer: `Refused: ${e}`, why: "The reason is part of the result." };
  }
  if (s.style === "result") return { tone: "right", answer: e === "used" ? "You have used this code already." : "This code has expired.", why: "The reason picks the text." };
  return { tone: "vague", answer: "This code is not valid.", why: s.style === "null" ? "null says that it failed, and it does not say why." : "The catch does not know which errors to expect, so it says the same for all." };
}

/** Real source: each caller is one function on one known line range. */
export function program(s: Setup): { head: string; callers: Record<CallerId, string> } {
  return {
    head: [
      "type Discount = { percent: number };",
      `type Reason = ${s.added ? '"expired" | "used"' : '"expired"'};`,
      "type Row = { expired: boolean; used: boolean; discount: Discount };",
      "const TABLE: Record<string, Row | undefined> = { SAVE10: { expired: false, used: false, discount: { percent: 10 } }, SPRING: { expired: true, used: false, discount: { percent: 5 } }, WELCOME: { expired: false, used: true, discount: { percent: 20 } } };",
      "const find = (code: string): Row => TABLE[code]!;",
      functionText(s),
    ].join("\n"),
    callers: Object.fromEntries(CALLERS.map((c) => [c.id, `function ${c.id}(code: string): string {\n${callerText(c.id, s)}\n}`])) as Record<CallerId, string>,
  };
}

/* ---------------- playground state ---------------- */

export type Predict = "0" | "1" | "3";
export const PREDICT_ANSWER: Predict = "0";
export type ChallengeId = "quiet" | "list" | "mask" | "ignored";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "quiet", text: "Add a failure that no caller is told about." },
  { id: "list", text: "Get the compiler to name two callers at once." },
  { id: "mask", text: "Make a bug look like a refused code." },
  { id: "ignored", text: "Return results, fix every error, and still lose a refusal." },
];

export interface State extends Setup { event: EventId; predict: Predict | null; revealed: boolean; done: ChallengeId[] }
export type Action =
  | { type: "style"; value: Style }
  | { type: "add"; value: boolean }
  | { type: "fix" }
  | { type: "event"; value: EventId }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ style: "throw", added: false, handled: false, texted: false, event: "expired", predict: null, revealed: false, done: [] });

export const errorsIn = (s: Setup): CallerId[] => CALLERS.filter((c) => compileError(c.id, s)).map((c) => c.id);

function reached(s: State): ChallengeId[] {
  const out: ChallengeId[] = [];
  const errs = errorsIn(s).length;
  if (s.style === "throw" && s.added) out.push("quiet");
  if (errs === 2) out.push("list");
  if (outcome("checkout", s, s.event).tone === "hidden") out.push("mask");
  if (s.style === "result" && errs === 0 && outcome("renewal", s, s.event).tone === "lost") out.push("ignored");
  return out;
}

export function step(s: State, a: Action): State {
  let n = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "style": n = { ...s, style: a.value, handled: false, texted: false }; break;
    case "add": n = { ...s, added: a.value, texted: false, event: a.value ? "used" : s.event === "used" ? "expired" : s.event }; break;
    case "fix": n = { ...s, handled: true, texted: s.added }; break;
    case "event": n = a.value === "used" && !s.added ? s : { ...s, event: a.value }; break;
  }
  const revealed = n.revealed || (n.style === "throw" && n.added);
  return { ...n, revealed, done: [...new Set([...n.done, ...reached(n)])] };
}
