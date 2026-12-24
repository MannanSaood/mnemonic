// Purpose: after this, the reader can answer: "What does a brand stop, what does it let through,
// and what has to happen where the brand is made?"
//
// One insight: a brand is a claim that the compiler compares and never checks. It stops mix-ups
// between values that were labelled correctly, and it forces raw strings through a door. Whether
// the label is true depends on what the door checks. `as` checks nothing.
//
// The tests build every combination as real source. The TypeScript compiler decides which calls
// compile, and the others are executed to see what lands in the table.

export interface Setup { brand: boolean; parse: boolean; prefix: boolean }
export type AttemptId = "swap" | "raw" | "junk" | "columns" | "same";
export type Outcome = "compile" | "stopped" | "wrong";

export const ATTEMPTS: { id: AttemptId; title: string; code: string }[] = [
  { id: "swap", title: "Swap two ids in a call", code: "addMember(workspace.id, user.id)" },
  { id: "raw", title: "Pass text from a URL straight in", code: "addMember(params.user, workspace.id)" },
  { id: "junk", title: "Take \"guest\" from a URL through toUserId", code: "addMember(toUserId(params.user), workspace.id)" },
  { id: "columns", title: "Import a file with its columns the other way round", code: "addMember(toUserId(row[0]), toWorkspaceId(row[1]))" },
  { id: "same", title: "Swap two ids of the same kind", code: "transferOwnership(newOwner.id, oldOwner.id)" },
];

export function outcome(id: AttemptId, s: Setup): { result: Outcome; why: string } {
  const r = (result: Outcome, why: string) => ({ result, why });
  switch (id) {
    case "swap":
      return s.brand ? r("compile", "A WorkspaceId lacks the property that UserId has.") : r("wrong", "Both are strings, so the call fits.");
    case "raw":
      return s.brand ? r("compile", "A plain string has no brand. The value has to go through toUserId.") : r("wrong", "Nothing says that this string was never checked.");
    case "junk":
      return s.parse ? r("stopped", "toUserId looks at the text and refuses it.") : r("wrong", s.brand ? "as UserId puts the label on any string." : "toUserId hands back what it was given.");
    case "columns":
      if (!s.parse) return r("wrong", s.brand ? "Each value got the label of its column. Both labels are false, and the types agree." : "Nobody looks at the values.");
      return s.prefix ? r("stopped", "toUserId expects usr_ and finds wsp_.") : r("wrong", "Both columns hold a valid UUID. The text does not say what it belongs to.");
    case "same":
      return r("wrong", "Both are true user ids. The types are equal, so their order is not checked.");
  }
}

const UUID = ["3f0c1a52-9d1e-4b7a-8c55-0f6d2b1e7a90", "b81d7c3e-52a4-4f0b-9a6d-7e1c4d2f8b36", "0a9e6f14-7c2b-4d83-b1f7-92c5e8d3a641"];
export const ids = (prefix: boolean) => (prefix ? { user: "usr_7", other: "usr_9", workspace: "wsp_2" } : { user: UUID[0], other: UUID[2], workspace: UUID[1] });

/** The two functions that turn text into an id, as TypeScript. */
export function doorText(s: Setup): string {
  const cast = s.brand ? " as UserId" : "";
  if (!s.parse) return `const toUserId = (raw: string) => raw${cast};`;
  const re = s.prefix ? "/^usr_[a-z0-9]+$/" : "/^[0-9a-f-]{36}$/";
  return `function toUserId(raw: string) {\n  if (!${re}.test(raw)) throw new Error("not a user id: " + raw);\n  return raw${cast};\n}`;
}
/** The same door after the compiler removed the types. */
export const doorJs = (s: Setup): string => doorText(s).replace("raw: string", "raw").replace(" as UserId", "");

/** Real source for one attempt. `rows` is what the table holds, `want` what it should hold. */
export function program(id: AttemptId, s: Setup): string {
  const v = ids(s.prefix);
  const door = doorText(s);
  return [
    s.brand
      ? "declare const u: unique symbol; declare const w: unique symbol; type UserId = string & { readonly [u]: true }; type WorkspaceId = string & { readonly [w]: true };"
      : "type UserId = string; type WorkspaceId = string;",
    door,
    door.replaceAll("UserId", "WorkspaceId").replaceAll("usr_", "wsp_").replaceAll("user id", "workspace id"),
    `const user = { id: toUserId("${v.user}") }, workspace = { id: toWorkspaceId("${v.workspace}") };`,
    `const oldOwner = user, newOwner = { id: toUserId("${v.other}") };`,
    `const params: { user: string } = { user: "guest" }; const row: string[] = ["${v.workspace}", "${v.user}"];`,
    "const rows: string[] = [];",
    'function addMember(a: UserId, b: WorkspaceId) { rows.push(a + " in " + b); }',
    'function transferOwnership(from: UserId, to: UserId) { rows.push(from + " to " + to); }',
    `${ATTEMPTS.find((a) => a.id === id)!.code};`,
    `const want = ${JSON.stringify(id === "same" ? `${v.user} to ${v.other}` : `${v.user} in ${v.workspace}`)};`,
  ].join("\n");
}

/* ---------------- playground state ---------------- */

export type Predict = "compile" | "stopped" | "wrong";
export const PREDICT_ANSWER: Predict = "wrong";
export type ChallengeId = "claim" | "best" | "limit" | "split";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "claim", text: "Get a wrong row into the table although the ids are branded." },
  { id: "best", text: "Try all five and leave only one wrong row." },
  { id: "limit", text: "Get swapped columns past a door that checks." },
  { id: "split", text: "Use a door that checks, without brands, and still get a wrong row." },
];

export interface State extends Setup { tried: AttemptId[]; predict: Predict | null; revealed: boolean; done: ChallengeId[] }
export type Action =
  | { type: "set"; part: Partial<Setup> }
  | { type: "try"; id: AttemptId }
  | { type: "tryAll" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ brand: true, parse: false, prefix: true, tried: [], predict: null, revealed: false, done: [] });

export const count = (s: State, r: Outcome): number => s.tried.filter((id) => outcome(id, s).result === r).length;

function reached(s: State): ChallengeId[] {
  const wrong = (id: AttemptId) => s.tried.includes(id) && outcome(id, s).result === "wrong";
  const out: ChallengeId[] = [];
  if (s.brand && !s.parse && (wrong("junk") || wrong("columns"))) out.push("claim");
  if (s.tried.length === ATTEMPTS.length && count(s, "wrong") === 1) out.push("best");
  if (s.parse && wrong("columns")) out.push("limit");
  if (s.parse && !s.brand && (wrong("swap") || wrong("raw"))) out.push("split");
  return out;
}

export function step(s: State, a: Action): State {
  let n = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "set": n = { ...s, ...a.part }; break;
    case "try": n = s.tried.includes(a.id) ? s : { ...s, tried: [...s.tried, a.id] }; break;
    case "tryAll": n = { ...s, tried: ATTEMPTS.map((x) => x.id) }; break;
  }
  const revealed = n.revealed || (n.brand && !n.parse && n.tried.includes("columns"));
  return { ...n, revealed, done: [...new Set([...n.done, ...reached(n)])] };
}
