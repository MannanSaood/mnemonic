// Purpose: after this, the reader can answer "did my request arrive, and who is allowed to read the reply?"
// Insight: CORS only decides about reading. A simple request runs on the server before the browser looks at
// the headers, and a program that is not a browser never looks.
//
// A small simulation of the browser's rules. In it, the login cookie has SameSite=None and the browser
// sends cookies to other sites, so that CORS is the only thing left that decides.

export type From = "app" | "other" | "script";
export const ORIGIN: Record<From, string> = { app: "https://app.shop.test", other: "https://unknown.test", script: "" };
export type Method = "GET" | "POST" | "PUT";
export type Body = "form" | "json";
export type Allow = "none" | "star" | "echo" | "list";

export interface Request { from: From; method: Method; body: Body; cookies: boolean }
export interface Policy { allow: Allow; credentials: boolean; loginFirst: boolean }
export interface Result {
  preflight: "none" | "ok" | "refused";
  /** did the handler run */
  ran: boolean;
  /** did the handler find a login */
  login: boolean;
  read: boolean;
  why: string;
}

/** Would a plain form have been able to send this? */
export const simple = (r: Request) => r.method === "GET" || (r.method === "POST" && r.body === "form");

/** What the server puts into Access-Control-Allow-Origin. */
export function allowOrigin(p: Policy, origin: string): string | null {
  if (p.allow === "none") return null;
  if (p.allow === "star") return "*";
  if (p.allow === "echo") return origin;
  return origin === ORIGIN.app ? origin : null;
}

/** The browser's comparison, for a preflight and for the reply. Returns what is wrong, or null. */
export function blocked(r: Request, p: Policy): string | null {
  const origin = ORIGIN[r.from], got = allowOrigin(p, origin);
  if (!got) return "The reply does not name this origin.";
  if (r.cookies && got === "*") return "With cookies, the browser does not accept the wildcard.";
  if (r.cookies && !p.credentials) return "The reply does not allow credentials.";
  return null;
}

export function send(r: Request, p: Policy): Result {
  if (r.from === "script") return { preflight: "none", ran: true, login: r.cookies, read: true, why: "A script on a server has no same-origin policy. It sends what it likes and reads what comes back. Only the login check in the handler can stop it." };
  const wrong = blocked(r, p);
  if (!simple(r)) {
    if (p.loginFirst) return { preflight: "refused", ran: false, login: false, read: false, why: "The question came without cookies, and the login check answered it with 401. So the real request was never sent." };
    if (wrong) return { preflight: "refused", ran: false, login: false, read: false, why: `The browser asked first and was not satisfied. ${wrong} The real request was never sent.` };
  }
  const preflight = simple(r) ? "none" : "ok";
  if (wrong) return { preflight, ran: true, login: r.cookies, read: false, why: `A form could have sent this, so the browser did not ask first. ${wrong} The page gets an error, and the server has done its work already.` };
  return { preflight, ran: true, login: r.cookies, read: true, why: `${simple(r) ? "The request went out at once." : "The browser asked and got a yes."} The reply allows this origin, so the page can read it.` };
}

export interface State {
  req: Request;
  pol: Policy;
  last: { req: Request; pol: Policy; result: Result } | null;
  sent: number;
  /** orders made while the page saw an error */
  hidden: number;
  /** requests that the browser stopped before they were sent */
  stopped: number;
  /** did the unknown site read a page with the customer's login */
  leaked: boolean;
  script: boolean;
  prediction: "nothing" | "made" | "refused" | null;
}
export const init = (): State => ({
  req: { from: "app", method: "POST", body: "form", cookies: true }, pol: { allow: "none", credentials: false, loginFirst: false },
  last: null, sent: 0, hidden: 0, stopped: 0, leaked: false, script: false, prediction: null,
});
export type Action =
  | { type: "req"; change: Partial<Request> }
  | { type: "pol"; change: Partial<Policy> }
  | { type: "send" }
  | { type: "predict"; value: "nothing" | "made" | "refused" }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "req": return { ...s, req: { ...s.req, ...a.change } };
    case "pol": return { ...s, pol: { ...s.pol, ...a.change } };
    case "send": {
      const result = send(s.req, s.pol);
      return {
        ...s, last: { req: s.req, pol: s.pol, result }, sent: s.sent + 1,
        hidden: s.hidden + (result.ran && !result.read && s.req.method !== "GET" && result.login ? 1 : 0),
        stopped: s.stopped + (result.ran ? 0 : 1),
        leaked: s.leaked || (s.req.from === "other" && result.read && result.login),
        script: s.script || s.req.from === "script",
      };
    }
    case "predict": return s.sent ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** What went over the wire, for the view. */
export function wire(r: Request, p: Policy, res: Result): string[] {
  const origin = ORIGIN[r.from], got = allowOrigin(p, origin);
  const headers = got && r.from !== "script" ? [`< Access-Control-Allow-Origin: ${got}`, ...(p.credentials ? ["< Access-Control-Allow-Credentials: true"] : []), ...(p.allow === "list" || p.allow === "echo" ? ["< Vary: Origin"] : [])] : [];
  const out: string[] = [];
  if (res.preflight !== "none") {
    out.push("> OPTIONS /orders", `> Origin: ${origin}`, `> Access-Control-Request-Method: ${r.method}`, ...(r.method !== "GET" && r.body === "json" ? ["> Access-Control-Request-Headers: content-type"] : []));
    out.push(p.loginFirst ? "< 401" : "< 204", ...(p.loginFirst ? [] : headers));
    if (!p.loginFirst && got) out.push("< Access-Control-Allow-Methods: GET, POST, PUT", "< Access-Control-Allow-Headers: content-type");
  }
  if (res.ran) {
    if (out.length) out.push("");
    out.push(`> ${r.method} /orders`, ...(origin ? [`> Origin: ${origin}`] : []), ...(r.cookies ? ["> Cookie: session=..."] : []), res.login ? "< 200" : "< 401", ...headers);
  }
  return out;
}
