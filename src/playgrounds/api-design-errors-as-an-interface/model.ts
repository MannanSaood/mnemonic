// After this, the reader can answer: which parts of an error reply does a program act on, and
// what must be in them so that it does the right thing?
export type FailId = "declined" | "month" | "restart" | "limit" | "shipped" | "missing" | "token" | "bug";
export type Act = "success" | "another-card" | "mark-field" | "wait" | "hammer" | "refresh" | "give-up" | "sign-in" | "report" | "shrug";
export const ACT: Record<Act, string> = {
  success: "Shows \"Done!\" and goes on",
  "another-card": "Asks for another card",
  "mark-field": "Marks the wrong field",
  wait: "Waits the given time, then tries once",
  hammer: "Tries three more times at once, then shows \"Something went wrong\"",
  refresh: "Loads the order again and explains",
  "give-up": "Says that it does not exist",
  "sign-in": "Signs in again and repeats the call",
  report: "Says that we failed, and shows an id for support",
  shrug: "Shows \"Something went wrong\"",
};
export interface Reply { status: number; code: boolean; details: boolean }
export const FAILS: { id: FailId; name: string; statuses: number[]; code: string; details: [key: string, value: string, kind: "field" | "wait" | "request" | "none"]; right: Act; text: string; start: Reply }[] = [
  { id: "declined", name: "The bank declines the card", statuses: [200, 422, 500], code: "card_declined", details: ["reason", "\"insufficient_funds\"", "none"], right: "another-card", text: "Card declined", start: { status: 200, code: false, details: false } },
  { id: "month", name: "The card expires in month 13", statuses: [200, 422, 500], code: "invalid_input", details: ["errors", "[{ \"pointer\": \"/card/exp_month\" }]", "field"], right: "mark-field", text: "Bad input", start: { status: 422, code: false, details: false } },
  { id: "restart", name: "The database restarts", statuses: [400, 500, 503], code: "busy", details: ["Retry-After", "5", "wait"], right: "wait", text: "connection refused: db-2", start: { status: 500, code: false, details: false } },
  { id: "limit", name: "Too many calls", statuses: [403, 429, 500], code: "rate_limited", details: ["Retry-After", "20", "wait"], right: "wait", text: "Slow down please", start: { status: 403, code: false, details: false } },
  { id: "shipped", name: "Cancel an order that has left", statuses: [400, 409, 500], code: "order_shipped", details: ["shipped_at", "\"09:14\"", "none"], right: "refresh", text: "Cannot cancel", start: { status: 400, code: false, details: false } },
  { id: "missing", name: "The order does not exist", statuses: [200, 404, 500], code: "order_not_found", details: ["order", "\"ord_9x\"", "none"], right: "give-up", text: "null pointer", start: { status: 500, code: false, details: false } },
  { id: "token", name: "The sign-in has expired", statuses: [401, 403, 500], code: "token_expired", details: ["expired_at", "\"08:00\"", "none"], right: "sign-in", text: "Not allowed", start: { status: 401, code: false, details: false } },
  { id: "bug", name: "A bug in your code", statuses: [200, 400, 500], code: "internal", details: ["request_id", "\"req_81f0\"", "request"], right: "report", text: "index out of range [3]", start: { status: 500, code: false, details: false } },
];

/** The client library. It sees status, code and details, and never the text. */
export function act(id: FailId, r: Reply): Act {
  const f = FAILS.find((x) => x.id === id)!, kind = r.details ? f.details[2] : "none";
  if (r.status < 300) return "success";
  if (r.status === 401) return "sign-in";
  if (r.status === 404) return "give-up";
  if (r.status === 429 || r.status === 503) return kind === "wait" ? "wait" : "hammer";
  if (r.status >= 500) return kind === "request" ? "report" : "hammer";
  if (kind === "field") return "mark-field";
  if (r.code && f.code === "card_declined") return "another-card";
  if (r.code && f.code === "order_shipped") return "refresh";
  return "shrug";
}
/** Why this reply leads the client there, in one line. */
export function why(id: FailId, r: Reply): string {
  const f = FAILS.find((x) => x.id === id)!, a = act(id, r);
  if (a === f.right) return "Right. It needed nothing from the text.";
  if (a === "success") return "The status says that all went well, so nobody looks at the body.";
  if (a === "hammer") return r.status === 429 || r.status === 503 ? "It knows that it should come back, and not when. So it guesses." : "A 5xx says that the server failed, so it tries again.";
  if (a === "shrug") return "The status says that the client must change something, and nothing says what.";
  return "The status points at another problem.";
}

export interface State { replies: Record<FailId, Reply>; picked: FailId; ran: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "pick"; id: FailId }
  | { type: "status"; value: number }
  | { type: "part"; part: "code" | "details" }
  | { type: "run" }
  | { type: "reset" };
export const init = (): State => ({ replies: Object.fromEntries(FAILS.map((f) => [f.id, f.start])) as Record<FailId, Reply>, picked: "declined", ran: false, prediction: null });

export const result = (s: State) => {
  const acts = FAILS.map((f) => ({ id: f.id, act: act(f.id, s.replies[f.id]), ok: act(f.id, s.replies[f.id]) === f.right }));
  return { acts, right: acts.filter((a) => a.ok).length, wasted: acts.filter((a) => a.act === "hammer").length * 3, falseSales: acts.filter((a) => a.act === "success").length };
};
export function step(s: State, a: Action): State {
  const edit = (p: Partial<Reply>): State => ({ ...s, replies: { ...s.replies, [s.picked]: { ...s.replies[s.picked], ...p } } });
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "pick": return { ...s, picked: a.id };
    case "status": return FAILS.find((f) => f.id === s.picked)!.statuses.includes(a.value) ? edit({ status: a.value }) : s;
    case "part": return edit({ [a.part]: !s.replies[s.picked][a.part] });
    case "run": return { ...s, ran: true };
    case "reset": return init();
  }
}
