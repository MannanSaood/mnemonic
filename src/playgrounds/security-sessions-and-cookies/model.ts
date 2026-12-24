// Session playground: ana logs in to a billing portal, you copy her credential, she logs out.
//
// After this, the reader can answer: someone copied my session cookie. What stops them, and
// when? (Whoever holds the credential is the user. A cookie flag closes one way of getting it.
// Once it is copied, only the server can end it: by deleting the session it points to. A signed
// token points to nothing, so it works until it expires.)
//
// The reader picks how the server remembers logins and which cookie flags are set, takes ana's
// credential by one of several routes, logs her out, moves the clock and uses the copy.
// Everything here is simulated. Plain state + a pure step function.

export type Design = "session" | "token" | "denylist";
export type Flag = "secure" | "httpOnly" | "sameSite" | "rotate";
export type Route = "script" | "wifi" | "plant" | "disk" | "ride" | "xsite";

export const DESIGN_NAME: Record<Design, string> = { session: "Server session", token: "Signed token", denylist: "Signed token + deny list" };
export const FLAG_NAME: Record<Flag, string> = { secure: "Secure", httpOnly: "HttpOnly", sameSite: "SameSite=Lax", rotate: "New id at login" };

/** Minutes a server session lasts at most. */
export const SESSION_LIFE = 480;
export const LIVES = [15, 60, 1440] as const;

export interface RouteInfo { id: Route; title: string; how: string; steals: boolean; stoppedBy: Flag | null }
export const ROUTES: RouteInfo[] = [
  { id: "script", title: "Script reads the cookie", how: "Injected script on the page reads document.cookie.", steals: true, stoppedBy: "httpOnly" },
  { id: "wifi", title: "Listen on café wifi", how: "One link on the page still uses http://.", steals: true, stoppedBy: "secure" },
  { id: "plant", title: "Plant an id before login", how: "You set an id you know in her browser, and she logs in with it.", steals: true, stoppedBy: "rotate" },
  { id: "disk", title: "Copy it from her laptop", how: "Malware reads the browser's cookie file.", steals: true, stoppedBy: null },
  { id: "xsite", title: "Post from another site", how: "Your page submits a form to the portal. You never see the cookie.", steals: false, stoppedBy: "sameSite" },
  { id: "ride", title: "Script acts from her page", how: "Injected script calls the portal. The browser adds the cookie.", steals: false, stoppedBy: null },
];
export const routeOf = (id: Route) => ROUTES.find((r) => r.id === id)!;

export interface Cred { id: number; issued: number; expires: number }

export interface Settings { design: Design; life: number; flags: Record<Flag, boolean> }

export interface Entry {
  n: number;
  at: number;
  kind: "login" | "logout" | "take" | "use" | "act" | "wait";
  who: "ana" | "you";
  /** Did the thing the person tried work? */
  ok: boolean;
  route?: Route;
  design: Design;
  life: number;
  flags: Record<Flag, boolean>;
  /** For use: minutes since ana logged out, or null if she had not. */
  afterLogout: number | null;
  text: string;
}

export interface State extends Settings {
  /** Minutes since 10:00. */
  now: number;
  nextId: number;
  /** The credential in ana's browser, or null when logged out. */
  browser: Cred | null;
  /** Session ids the server knows (server sessions only). */
  live: number[];
  /** Token ids the server refuses (deny list only). */
  denied: number[];
  /** Your copy. */
  copy: Cred | null;
  logoutAt: number | null;
  log: Entry[];
}

export type Action =
  | { type: "design"; value: Design }
  | { type: "life"; value: number }
  | { type: "flag"; flag: Flag }
  | { type: "take"; route: Route }
  | { type: "use" }
  | { type: "logout" }
  | { type: "wait"; minutes: number }
  | { type: "relogin" }
  | { type: "reset" };

const isToken = (d: Design) => d !== "session";
const add = (s: State, e: Pick<Entry, "kind" | "who" | "ok" | "text"> & Partial<Entry>): State => ({
  ...s,
  log: [...s.log, { n: s.log.length + 1, at: s.now, design: s.design, life: s.life, flags: { ...s.flags }, afterLogout: null, ...e }],
});

/** Ana logs in. `known` keeps an id the browser already had (a server that does not change ids). */
function login(s: State, known?: number): State {
  const id = known ?? s.nextId;
  const cred: Cred = { id, issued: s.now, expires: s.now + (isToken(s.design) ? s.life : SESSION_LIFE) };
  return { ...s, browser: cred, nextId: Math.max(s.nextId, id + 1), live: s.design === "session" ? [...s.live, id] : s.live, logoutAt: null };
}

/** A fresh story with the same settings and log: 10:00, ana logged in, nothing copied. */
function restart(s: State): State {
  return login({ ...s, now: 0, browser: null, live: [], denied: [], copy: null, logoutAt: null });
}

export function init(): State {
  return restart({
    design: "token", life: 60, flags: { secure: false, httpOnly: false, sameSite: false, rotate: false },
    now: 0, nextId: 1, browser: null, live: [], denied: [], copy: null, logoutAt: null, log: [],
  });
}

/** The server's decision about a credential, whoever sends it. */
export function check(s: State, c: Cred): { ok: boolean; why: string } {
  if (s.now >= c.expires) return { ok: false, why: isToken(s.design) ? "the token has expired" : "the session has reached its time limit" };
  if (s.design === "session") return s.live.includes(c.id) ? { ok: true, why: "the id is in the session table, and that is all the server checks" } : { ok: false, why: "the server deleted that session, so the id points to nothing" };
  if (s.design === "denylist" && s.denied.includes(c.id)) return { ok: false, why: "the token's id is on the deny list" };
  return { ok: true, why: "the signature is valid and the token has not expired, and nothing records that she logged out" };
}

export const lookupsPerRequest = (d: Design) => (d === "token" ? 0 : 1);

export function clock(min: number) {
  const t = 600 + min;
  const day = Math.floor(t / 1440);
  return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}${day ? ` +${day}d` : ""}`;
}

export function span(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function take(s: State, route: Route): State {
  const r = routeOf(route);
  const e = { kind: (r.steals ? "take" : "act") as Entry["kind"], who: "you" as const, route };
  if (route === "plant") {
    // This route replays the login, so it starts from a logged-out browser.
    const at = { ...s, browser: null, live: s.browser ? s.live.filter((i) => i !== s.browser!.id) : s.live, copy: null };
    if (isToken(s.design)) return add(login(at), { ...e, ok: false, text: "The server signs a new token at login and ignores anything you planted." });
    if (s.flags.rotate) return add(login(at), { ...e, ok: false, text: "The server gave her a new id at login. Yours belongs to nobody." });
    const after = login(at, at.nextId);
    return add({ ...after, copy: after.browser }, { ...e, ok: true, text: "She logged in and the server kept your id. You both hold it." });
  }
  if (!s.browser) return add(s, { ...e, ok: false, text: "Ana is logged out. Her browser has no cookie." });
  if (r.stoppedBy && s.flags[r.stoppedBy]) {
    const why: Partial<Record<Flag, string>> = {
      httpOnly: "HttpOnly hides the cookie from scripts, so document.cookie does not contain it.",
      secure: "Secure keeps the cookie off http:// requests, so nothing useful crossed the wifi.",
      sameSite: "SameSite=Lax left the cookie off a form post that another site started. The portal saw a stranger.",
    };
    return add(s, { ...e, ok: false, text: why[r.stoppedBy]! });
  }
  if (r.steals) return add({ ...s, copy: s.browser }, { ...e, ok: true, text: route === "disk" ? "You have her cookie. No flag protects the file on her machine." : "You have her cookie." });
  const c = check(s, s.browser);
  const text = !c.ok ? `The portal refused: ${c.why}.`
    : route === "ride" ? "The portal accepted the request. The script never read the cookie and did not need to."
    : "The portal accepted the form. The browser attached her cookie to it.";
  return add(s, { ...e, ok: c.ok, text });
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    // A changed setting applies from the next login, so the story starts again.
    case "design": return restart({ ...s, design: a.value });
    case "life": return restart({ ...s, life: a.value });
    case "flag": return restart({ ...s, flags: { ...s.flags, [a.flag]: !s.flags[a.flag] } });
    case "relogin": return restart(s);
    case "take": return take(s, a.route);
    case "use": {
      if (!s.copy) return s;
      const c = check(s, s.copy);
      const afterLogout = s.logoutAt === null ? null : s.now - s.logoutAt;
      return add(s, { kind: "use", who: "you", ok: c.ok, afterLogout, text: c.ok ? `The portal shows you ana's invoices: ${c.why}.` : `401: ${c.why}.` });
    }
    case "logout": {
      if (!s.browser) return s;
      const id = s.browser.id;
      const next = { ...s, browser: null, logoutAt: s.now, live: s.live.filter((i) => i !== id), denied: s.design === "denylist" ? [...s.denied, id] : s.denied };
      const text = s.design === "session" ? "Her browser drops the cookie and the server deletes the session."
        : s.design === "token" ? "Her browser drops the cookie. The server has nothing to delete."
        : "Her browser drops the cookie and the server lists the token's id as refused.";
      return add(next, { kind: "logout", who: "ana", ok: true, text });
    }
    case "wait": return { ...s, now: s.now + a.minutes };
    case "reset": return init();
  }
}

/** Minutes a copy still works if nothing else happens. */
export function remaining(s: State): number {
  if (!s.copy || !check(s, s.copy).ok) return 0;
  return s.copy.expires - s.now;
}

export function goals(s: State) {
  const uses = s.log.filter((e) => e.kind === "use");
  return {
    ghost: uses.some((e) => e.design === "token" && e.ok && e.afterLogout !== null),
    killed: uses.some((e) => e.design === "session" && !e.ok && e.afterLogout !== null),
    stopped: (["script", "wifi", "plant"] as Route[]).every((r) => s.log.some((e) => e.kind === "take" && e.route === r && !e.ok && (r !== "plant" || (e.design === "session" && e.flags.rotate)) && (r === "plant" || e.flags[routeOf(r).stoppedBy!]))),
    ride: s.log.some((e) => e.route === "ride" && e.ok && e.flags.secure && e.flags.httpOnly && e.flags.sameSite),
  };
}
