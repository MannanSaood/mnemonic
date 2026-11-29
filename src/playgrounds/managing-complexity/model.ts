// Purpose. After this, the reader can answer: "Why does a codebase get slower to change even
// though every patch was reasonable?" Because each quick patch copies a piece of knowledge into
// one more place. The next change to that knowledge has to find and edit every copy (change
// amplification), the developer has to know where all of them are (cognitive load), and the
// copies nobody can see from where they stand turn into bugs (unknown unknowns). Paying a little
// extra to put the knowledge in one place costs more today and less on every later request.
//
// The model: a notification service of eight modules. Five pieces of knowledge (the channel
// list, the retry policy, consent rules, send-time rules, the message shape) each live in a set
// of places; some of those places are hidden, meaning a search from where you stand does not
// find them. Eight realistic change requests arrive in order. For each one the reader marks the
// places they think must change (their prediction), then ships it in one of two ways:
//   - patch: edit every place that holds the knowledge, right where it is. Places the reader did
//     not mark ship unchanged and become production bugs, fixed afterwards. Patches also copy
//     knowledge into new places (a new sender copies the retry loop), some of them hidden.
//   - one place: move the knowledge into the Notifier. This touches every old copy once (deleting
//     the copies makes the compiler and a search show all of them), costs extra lines, and leaves
//     one place for the next request to change.
// The model counts places touched, lines, places the developer must know about, and bugs, and
// replays the same requests always-patch and always-one-place as counterfactual curves.
//
// Plain data + pure functions, so it can be tested without a browser.

export type ModuleId =
  | "order" | "reset" | "digest" | "retry" | "email" | "push" | "prefs" | "settings"
  | "sms" | "whatsapp" | "notifier";
export type KnowId = "channels" | "retry" | "consent" | "timing" | "render";
export type Mode = "patch" | "central";

export interface ModuleInfo { id: ModuleId; name: string; file: string }
export const MODULES: ModuleInfo[] = [
  { id: "order", name: "Order shipped", file: "handlers/order_shipped" },
  { id: "reset", name: "Password reset", file: "handlers/password_reset" },
  { id: "digest", name: "Weekly digest", file: "jobs/digest" },
  { id: "retry", name: "Retry worker", file: "workers/retry" },
  { id: "email", name: "Email sender", file: "channels/email" },
  { id: "push", name: "Push sender", file: "channels/push" },
  { id: "prefs", name: "Preferences", file: "users/prefs" },
  { id: "settings", name: "Settings page", file: "web/settings" },
  { id: "sms", name: "SMS sender", file: "channels/sms" },
  { id: "whatsapp", name: "WhatsApp sender", file: "channels/whatsapp" },
  { id: "notifier", name: "Notifier", file: "notify/notifier" },
];
export const MODULE = Object.fromEntries(MODULES.map((m) => [m.id, m])) as Record<ModuleId, ModuleInfo>;
export const START_MODULES: ModuleId[] = ["order", "reset", "digest", "retry", "email", "push", "prefs", "settings"];

export interface KnowInfo { id: KnowId; label: string; what: string }
export const KNOW: Record<KnowId, KnowInfo> = {
  channels: { id: "channels", label: "channels", what: "which channels exist and how to call each" },
  retry: { id: "retry", label: "retry", what: "how often to retry a failed send and how long to wait" },
  consent: { id: "consent", label: "consent", what: "who agreed to which message on which channel" },
  timing: { id: "timing", label: "send time", what: "when it is all right to send" },
  render: { id: "render", label: "shape", what: "how a message looks on each channel: subject, length, footer" },
};
export const KNOW_IDS = Object.keys(KNOW) as KnowId[];

/** One copy of a piece of knowledge. `hidden` means a search from where you stand does not find it. */
export interface Place { m: ModuleId; hidden: boolean }

const p = (m: ModuleId, hidden = false): Place => ({ m, hidden });
export function startPlaces(): Record<KnowId, Place[]> {
  return {
    channels: [p("order"), p("reset"), p("retry", true), p("settings", true)],
    retry: [p("retry"), p("email", true), p("push", true)],
    consent: [p("order"), p("digest"), p("prefs")],
    timing: [p("order"), p("digest"), p("retry", true)],
    render: [p("order"), p("reset"), p("digest"), p("email", true)],
  };
}

export interface Request {
  id: string;
  title: string;
  know: KnowId;
  /** A module the request needs in every design: real, essential work. */
  creates?: ModuleId;
  /** Lines per place for a small edit to this knowledge. */
  lpp: number;
  /** Where a patch copies knowledge as a side effect, and what that copy is. */
  spread: Partial<Record<KnowId, ModuleId[]>>;
  spreadNote?: string;
  /** What breaks in production when a place is left unchanged. */
  miss: Partial<Record<ModuleId, string>>;
}

export const REQUESTS: Request[] = [
  {
    id: "sms", title: "Add SMS for shipping updates.", know: "channels", creates: "sms", lpp: 4,
    spread: { retry: ["sms"], render: ["sms"] },
    spreadNote: "The new SMS sender copied the push sender's retry loop and its own 160-character trim.",
    miss: {
      retry: "Failed SMS sends reach the retry worker, which has no SMS case, and are dropped.",
      settings: "The settings page has no SMS toggle, so nobody can turn SMS off.",
      order: "Shipping updates never go out by SMS.",
      reset: "Password reset links never go out by SMS.",
    },
  },
  {
    id: "quiet", title: "Quiet hours: no shipping or digest messages from 22:00 to 07:00, user's time.", know: "timing", lpp: 5,
    spread: { consent: ["retry"], channels: ["digest"] },
    spreadNote: "The retry worker now reads time zones from preferences, and the digest job checks the channel, because push can arrive silently and SMS cannot.",
    miss: {
      retry: "A send that failed at 21:58 is retried at 03:00, and the customer's phone buzzes.",
      order: "Shipping updates still arrive at night.",
      digest: "The digest still goes out at night.",
      whatsapp: "WhatsApp messages ignore quiet hours.",
    },
  },
  {
    id: "backoff", title: "Retry 3 times with exponential backoff, not 5 times a minute apart.", know: "retry", lpp: 3,
    spread: {},
    miss: {
      email: "The email sender still runs its own 5-attempt loop before the worker retries too: 15 tries.",
      push: "The push sender still retries 5 times inline, during an outage of the push service.",
      sms: "The SMS sender's copied loop still retries 5 times, and the provider bills every attempt.",
      whatsapp: "The WhatsApp sender's copied loop keeps the old policy.",
      retry: "The retry worker keeps the old policy.",
    },
  },
  {
    id: "whatsapp", title: "Add WhatsApp as a channel.", know: "channels", creates: "whatsapp", lpp: 4,
    spread: { retry: ["whatsapp"], render: ["whatsapp"], timing: ["whatsapp"] },
    spreadNote: "The WhatsApp sender copied the retry loop, its own message shape, and its own rule about when free-form messages are allowed.",
    miss: {
      digest: "The digest job's channel check has no WhatsApp case, so WhatsApp users get the digest at 03:00.",
      retry: "Failed WhatsApp sends are dropped by the retry worker.",
      settings: "No WhatsApp toggle on the settings page.",
      prefs: "Preferences cannot store WhatsApp choices, so every WhatsApp send is skipped.",
      order: "Shipping updates never go out by WhatsApp.",
      reset: "Reset links never go out by WhatsApp.",
    },
  },
  {
    id: "per-type", title: "Let users pick channels per message type: digest by email only, shipping by push.", know: "consent", lpp: 3,
    spread: { channels: ["prefs"] },
    spreadNote: "Preferences now keeps its own list of channel names to store the choices.",
    miss: {
      retry: "The retry worker checks the old all-or-nothing flag and resends a digest by push after the user chose email only.",
      order: "Shipping updates ignore the new choice.",
      digest: "The digest ignores the new choice.",
      prefs: "Choices are never saved.",
    },
  },
  {
    id: "unsubscribe", title: "Every marketing message needs a one-click unsubscribe link.", know: "render", lpp: 2,
    spread: {},
    miss: {
      email: "The email sender adds its own footer after the template, so the digest email ends with the old footer and no unsubscribe link.",
      sms: "The SMS sender trims to 160 characters and cuts the link off.",
      whatsapp: "The WhatsApp sender's own shape drops the link.",
      digest: "The digest has no link.",
      order: "Shipping updates have no link.",
      reset: "Reset messages have no link.",
    },
  },
  {
    id: "own-quiet", title: "Users set their own quiet hours.", know: "timing", lpp: 5,
    spread: {},
    miss: {
      whatsapp: "The WhatsApp sender's own timing rule still uses 22:00 to 07:00.",
      retry: "Retries still use 22:00 to 07:00.",
      order: "Shipping updates still use 22:00 to 07:00.",
      digest: "The digest still uses 22:00 to 07:00.",
    },
  },
  {
    id: "per-channel-retry", title: "Retry per channel: email 5 times, SMS twice, WhatsApp 3 times.", know: "retry", lpp: 3,
    spread: {},
    miss: {
      whatsapp: "The WhatsApp sender's copied loop ignores the per-channel setting.",
      sms: "The SMS sender keeps retrying 3 times, and the bill shows it.",
      email: "Email keeps the old policy.",
      push: "Push keeps the old policy.",
      retry: "The retry worker keeps one policy for all channels.",
    },
  },
];

/* ---------------- cost constants (lines) ---------------- */

/** A new sender written by copying a neighbour, retry loop included. */
export const SENDER_PATCH_LINES = 30;
/** A new sender that only sends, because the Notifier owns retries and timing. */
export const SENDER_CENTRAL_LINES = 15;
/** Extra lines to fix a missed place after the incident: the fix plus a regression test. */
export const HOTFIX_EXTRA = 4;
/** Lines to replace one old copy with a call to the Notifier. */
export const MOVE_LINES = 4;
/** Lines for the Notifier to take over one piece of knowledge. */
export const OWNER_LINES = 10;
/** Lines to create the Notifier itself, once. */
export const NEW_NOTIFIER_LINES = 20;

/* ---------------- state ---------------- */

export interface Bug { m: ModuleId; text: string }
export interface Outcome {
  req: string;
  mode: Mode;
  /** Places that had to change, in this order: the old copies, then the owner if any. */
  required: ModuleId[];
  marked: ModuleId[];
  /** Required places the reader did not mark. A patch ships them unchanged; one place finds them. */
  unmarked: ModuleId[];
  created: ModuleId[];
  places: number;
  lines: number;
  /** Places a developer had to know about to make this change correctly. */
  mustKnow: number;
  /** The places the request needs in any design: one home for the knowledge, plus a new sender. */
  essential: number;
  bugs: Bug[];
  spread: { k: KnowId; m: ModuleId }[];
}

export interface State {
  at: number;
  modules: ModuleId[];
  places: Record<KnowId, Place[]>;
  marks: ModuleId[];
  xray: boolean;
  history: Outcome[];
}

export type Action =
  | { type: "mark"; m: ModuleId }
  | { type: "ship"; mode: Mode }
  | { type: "xray"; on: boolean }
  | { type: "reset" };

export function init(): State {
  return { at: 0, modules: [...START_MODULES], places: startPlaces(), marks: [], xray: false, history: [] };
}

export const current = (s: State): Request | null => REQUESTS[s.at] ?? null;
export const finished = (s: State) => s.at >= REQUESTS.length;

/** Which pieces of knowledge a module visibly holds (or all of them with x-ray). */
export function knowledgeOf(s: State, m: ModuleId, includeHidden: boolean): { k: KnowId; hidden: boolean }[] {
  const out: { k: KnowId; hidden: boolean }[] = [];
  for (const k of KNOW_IDS) {
    const pl = s.places[k].find((x) => x.m === m);
    if (pl && (includeHidden || !pl.hidden)) out.push({ k, hidden: pl.hidden });
  }
  return out;
}

function addPlace(list: Place[], m: ModuleId): Place[] {
  return list.some((x) => x.m === m) ? list : [...list, { m, hidden: true }];
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "xray":
      return { ...s, xray: a.on };
    case "mark": {
      if (finished(s) || !s.modules.includes(a.m)) return s;
      const marks = s.marks.includes(a.m) ? s.marks.filter((x) => x !== a.m) : [...s.marks, a.m];
      return { ...s, marks };
    }
    case "ship": {
      const r = current(s);
      if (!r || s.marks.length === 0) return s;
      return a.mode === "patch" ? patch(s, r) : central(s, r);
    }
  }
}

function patch(s: State, r: Request): State {
  const cur = s.places[r.know];
  const required = cur.map((x) => x.m);
  const unmarked = required.filter((m) => !s.marks.includes(m));
  const bugs = unmarked.map((m) => ({ m, text: r.miss[m] ?? `${MODULE[m].name} still follows the old rule about ${KNOW[r.know].what}.` }));
  const created = r.creates ? [r.creates] : [];
  const modules = r.creates && !s.modules.includes(r.creates) ? [...s.modules, r.creates] : s.modules;
  let places: Record<KnowId, Place[]> = { ...s.places, [r.know]: cur.map((x) => ({ ...x, hidden: false })) };
  const spread: { k: KnowId; m: ModuleId }[] = [];
  for (const k of KNOW_IDS) {
    for (const m of r.spread[k] ?? []) {
      if (!places[k].some((x) => x.m === m)) spread.push({ k, m });
      places = { ...places, [k]: addPlace(places[k], m) };
    }
  }
  const out: Outcome = {
    req: r.id, mode: "patch", required, marked: s.marks, unmarked, created,
    places: required.length + created.length,
    lines: required.length * r.lpp + unmarked.length * HOTFIX_EXTRA + (r.creates ? SENDER_PATCH_LINES : 0),
    mustKnow: required.length + created.length,
    essential: 1 + created.length,
    bugs, spread,
  };
  return { ...s, at: s.at + 1, modules, places, marks: [], history: [...s.history, out] };
}

function central(s: State, r: Request): State {
  const cur = s.places[r.know];
  const old = cur.filter((x) => x.m !== "notifier").map((x) => x.m);
  const owned = cur.some((x) => x.m === "notifier");
  const hadNotifier = s.modules.includes("notifier");
  const created: ModuleId[] = [];
  let modules = s.modules;
  if (!hadNotifier) { modules = [...modules, "notifier"]; created.push("notifier"); }
  if (r.creates && !modules.includes(r.creates)) { modules = [...modules, r.creates]; created.push(r.creates); }
  const required = [...old, "notifier" as ModuleId];
  const senderLines = r.creates ? SENDER_CENTRAL_LINES : 0;
  const lines = old.length * MOVE_LINES + (owned ? r.lpp : OWNER_LINES) + (hadNotifier ? 0 : NEW_NOTIFIER_LINES) + senderLines;
  const newSender = r.creates ? 1 : 0;
  const out: Outcome = {
    req: r.id, mode: "central", required, marked: s.marks,
    unmarked: required.filter((m) => !s.marks.includes(m) && m !== "notifier"),
    created,
    places: required.length + newSender,
    lines,
    mustKnow: required.length + newSender,
    essential: 1 + newSender,
    bugs: [], spread: [],
  };
  return { ...s, at: s.at + 1, modules, places: { ...s.places, [r.know]: [{ m: "notifier", hidden: false }] }, marks: [], history: [...s.history, out] };
}

/* ---------------- summaries and counterfactuals ---------------- */

export interface Totals { places: number; lines: number; bugs: number; mustKnow: number; patches: number; central: number }
export function totals(h: Outcome[]): Totals {
  return h.reduce<Totals>((t, o) => ({
    places: t.places + o.places, lines: t.lines + o.lines, bugs: t.bugs + o.bugs.length,
    mustKnow: Math.max(t.mustKnow, o.mustKnow),
    patches: t.patches + (o.mode === "patch" ? 1 : 0), central: t.central + (o.mode === "central" ? 1 : 0),
  }), { places: 0, lines: 0, bugs: 0, mustKnow: 0, patches: 0, central: 0 });
}

/** Running totals after each request: the curve to plot. */
export function cumulative(h: Outcome[], key: "places" | "lines" | "bugs"): number[] {
  let sum = 0;
  return h.map((o) => (sum += key === "bugs" ? o.bugs.length : o[key]));
}

/** Mark what a search from where you stand finds: every visible copy of the knowledge. */
export function visibleMarks(s: State): ModuleId[] {
  const r = current(s);
  if (!r) return [];
  const vis = s.places[r.know].filter((x) => !x.hidden).map((x) => x.m);
  return vis.length ? vis : [s.modules[0]];
}

/** Replay the first `n` requests with one fixed habit, marking only what can be seen. */
export function autoRun(mode: Mode, n = REQUESTS.length): Outcome[] {
  let s = init();
  for (let i = 0; i < n; i++) {
    for (const m of visibleMarks(s)) s = step(s, { type: "mark", m });
    s = step(s, { type: "ship", mode });
  }
  return s.history;
}
