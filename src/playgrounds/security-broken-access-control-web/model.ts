// Broken access control: audit an expenses app you own, with one ordinary account.
//
// After this, the reader can answer: every page works and the buttons are right, so which
// endpoints would still hand me a colleague's record? (The ones whose handler never asks. You
// find them by sending your own session with somebody else's id.) And: which fix also covers
// the endpoints written next month? (One gate that every route passes, which refuses a route
// that has no rule. Checks added by hand cover the handlers you found.)
//
// The reader is Nia, an employee. Expense 311 is hers. Expense 312 is Omar's. Priya approves both.
// Each answer is computed from the check its handler really has. Pure state + step, tested in
// tests/security-broken-access-control-web.test.ts.

export type Id = 311 | 312;
export const IDS: Id[] = [311, 312];
/** What a handler asks before it answers. */
export type Check =
  | "owner"     // is this user the owner or the approver?
  | "approver"  // is this user the approver?
  | "signedin"  // is anybody signed in?
  | "client"    // does the owner_id that the browser sent match the user?
  | "none-set"; // the gate knows no rule for this route
export type EndpointId = "view" | "receipt" | "edit" | "approve" | "remove" | "comment" | "copy" | "history";
export interface Endpoint {
  id: EndpointId; method: "GET" | "POST" | "PATCH" | "DELETE"; tail: string;
  /** what comes back when it works */
  gives: string;
  /** the check in the handler as it was written */
  wrote: Check;
  /** the rule this endpoint needs */
  needs: "owner" | "approver";
  later?: boolean;
}
export const ENDPOINTS: Endpoint[] = [
  { id: "view", method: "GET", tail: "", gives: "the expense", wrote: "owner", needs: "owner" },
  { id: "receipt", method: "GET", tail: "/receipt", gives: "the photo of the receipt", wrote: "signedin", needs: "owner" },
  { id: "edit", method: "PATCH", tail: "", gives: "the amount changed", wrote: "client", needs: "owner" },
  { id: "approve", method: "POST", tail: "/approve", gives: "the expense approved for payment", wrote: "signedin", needs: "approver" },
  { id: "remove", method: "DELETE", tail: "", gives: "the expense deleted", wrote: "owner", needs: "owner" },
  { id: "comment", method: "POST", tail: "/comments", gives: "a comment added", wrote: "owner", needs: "owner", later: true },
  { id: "copy", method: "POST", tail: "/copy", gives: "a copy, with the notes and bank details", wrote: "signedin", needs: "owner", later: true },
  { id: "history", method: "GET", tail: "/history", gives: "every earlier version", wrote: "signedin", needs: "owner", later: true },
];
export const endpoint = (id: EndpointId) => ENDPOINTS.find((e) => e.id === id)!;

export type Fix = "none" | "random" | "each" | "gate";
export type NewRule = "owner" | "signedin";
export interface Send { n: number; endpoint: EndpointId; id: Id; fix: Fix; allowed: boolean; should: boolean; why: string }
export interface State {
  id: Id;
  fix: Fix;
  /** has Omar pasted a link to his expense into the team chat? */
  pasted: boolean;
  /** has next month's work shipped? */
  shipped: boolean;
  /** endpoints whose handler got the right check by hand */
  patched: EndpointId[];
  /** rules given to next month's routes, under the gate */
  rules: Partial<Record<EndpointId, NewRule>>;
  sends: Send[];
}
export type Action =
  | { type: "id"; id: Id }
  | { type: "fix"; fix: Fix }
  | { type: "send"; endpoint: EndpointId }
  | { type: "sweep" }
  | { type: "patch" }
  | { type: "paste" }
  | { type: "ship" }
  | { type: "rule"; endpoint: EndpointId; rule: NewRule }
  | { type: "reset" };

export const init = (): State => ({ id: 311, fix: "none", pasted: false, shipped: false, patched: [], rules: {}, sends: [] });

export const live = (s: State) => ENDPOINTS.filter((e) => s.shipped || !e.later);

/** What the company wants Nia to be able to do. */
export const should = (e: Endpoint, id: Id) => id === 311 && e.needs === "owner";

/** The check that runs for this endpoint under the chosen fix. */
export function checkOf(s: State, e: Endpoint): Check {
  if (s.fix === "gate") return e.later ? s.rules[e.id] ?? "none-set" : e.needs;
  if (s.fix === "each" && s.patched.includes(e.id)) return e.needs;
  return e.wrote;
}

export function decide(s: State, e: Endpoint, id: Id): { allowed: boolean; why: string } {
  // A long random id keeps her out only while she has not seen it.
  if (s.fix === "random" && id === 312 && !s.pasted) return { allowed: false, why: "you do not know the address of Omar's expense" };
  const mine = id === 311;
  switch (checkOf(s, e)) {
    case "owner": return { allowed: mine, why: mine ? "you own this expense" : "you are neither its owner nor its approver" };
    case "approver": return { allowed: false, why: "only the approver may do this, and that is Priya" };
    case "signedin": return { allowed: true, why: "the handler asks whether you are signed in, and nothing else" };
    case "client": return { allowed: true, why: "the handler compares you with the owner_id in the request body, and you wrote that body" };
    case "none-set": return { allowed: false, why: "this route has no rule yet, so the gate refuses everybody" };
  }
}

export interface Cell { endpoint: Endpoint; id: Id; allowed: boolean; should: boolean }
export const cells = (s: State): Cell[] =>
  live(s).flatMap((e) => IDS.map((id) => ({ endpoint: e, id, allowed: decide(s, e, id).allowed, should: should(e, id) })));

export const openEndpoints = (s: State) => live(s).filter((e) => IDS.some((id) => decide(s, e, id).allowed && !should(e, id)));
export const blockedEndpoints = (s: State) => live(s).filter((e) => IDS.some((id) => !decide(s, e, id).allowed && should(e, id)));

const isLeak = (x: Send) => x.allowed && !x.should;
/** Endpoints the reader has caught answering when it should not. */
export const found = (s: State) => ENDPOINTS.filter((e) => s.sends.some((x) => x.endpoint === e.id && isLeak(x)));
export const unpatched = (s: State) => found(s).filter((e) => !s.patched.includes(e.id));

const send = (s: State, e: Endpoint, id: Id): State => ({
  ...s,
  sends: [...s.sends, { n: s.sends.length + 1, endpoint: e.id, id, fix: s.fix, should: should(e, id), ...decide(s, e, id) }],
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "id": return { ...s, id: a.id };
    case "fix": return { ...s, fix: a.fix };
    case "send": {
      const e = endpoint(a.endpoint);
      return live(s).includes(e) ? send(s, e, s.id) : s;
    }
    case "sweep": return cells(s).reduce((t, c) => send(t, c.endpoint, c.id), s);
    case "patch": return { ...s, fix: "each", patched: found(s).map((e) => e.id) };
    case "paste": return { ...s, pasted: true };
    case "ship": return { ...s, shipped: true };
    case "rule": return endpoint(a.endpoint).later ? { ...s, rules: { ...s.rules, [a.endpoint]: a.rule } } : s;
    case "reset": return init();
  }
}

export function goals(s: State) {
  const leak = (f: (x: Send) => boolean) => s.sends.some((x) => isLeak(x) && f(x));
  return {
    other: leak((x) => x.id === 312),
    self: leak((x) => x.endpoint === "approve" && x.id === 311),
    link: leak((x) => x.fix === "random" && x.id === 312),
    month: leak((x) => x.fix === "each" && !!endpoint(x.endpoint).later),
    gate: s.fix === "gate" && s.shipped && openEndpoints(s).length === 0 && blockedEndpoints(s).length === 0,
  };
}
