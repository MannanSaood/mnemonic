// Structs and enums playground: one payment, modelled two ways, fed the same webhooks.
//
// Purpose. After this, the reader can answer: "Which states can my payment type represent that
// the business never has, and can a real sequence of events reach them?" A struct of flags and
// optionals multiplies its shapes (2 x 2 x 2 x 2 x 2 = 32), while an enum whose variants carry
// exactly the data of their state has one shape per real state and nothing else.
//
// The reader fires realistic events (authorise, capture, fail, refund, retry) at both records at
// once. The flags record is written like a plausible webhook handler: each event records its fact.
// The enum record runs `apply(self, ev)`: a match on (state, event) that builds the next variant or
// rejects the event. A map counts every shape the flags record can hold, and which of them a run of
// events actually reaches (breadth-first, with the shortest path to each). Then the change request
// arrives, "disputed", and the reader sees which functions the compiler points at on the enum side
// versus the silent misses on the flags side. Finally a layout view shows size_of for the enum,
// with the variant payloads overlapping and the tag hidden in a niche or not.
//
// Sizes are what rustc 1.90 reports on x86-64 (measured with std::mem::size_of). Only the
// Option<&T>, Option<Box<T>> and Option<NonZero*> sizes are guaranteed by the docs.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Ev = "authorise" | "capture" | "fail" | "refund" | "retry" | "dispute";
export const BASE_EVENTS: Ev[] = ["authorise", "capture", "fail", "refund", "retry"];
export const ALL_EVENTS: Ev[] = [...BASE_EVENTS, "dispute"];
export const eventsFor = (disputed: boolean): Ev[] => (disputed ? ALL_EVENTS : BASE_EVENTS);

export const EVENT_LABEL: Record<Ev, string> = {
  authorise: "authorise", capture: "capture", fail: "fail", refund: "refund", retry: "retry", dispute: "dispute",
};

// ---------------------------------------------------------------- the flags design

export interface Flags {
  authorized: boolean;
  isPaid: boolean;
  captureId: boolean;
  refunded: boolean;
  failure: boolean;
  disputed: boolean;
}
export type Field = keyof Flags;
export const BASE_FIELDS: Field[] = ["authorized", "isPaid", "captureId", "refunded", "failure"];
export const ALL_FIELDS: Field[] = [...BASE_FIELDS, "disputed"];
export const fieldsFor = (disputed: boolean): Field[] => (disputed ? [...BASE_FIELDS, "disputed"] : BASE_FIELDS);

/** How each field reads in the Rust struct, set and unset. */
export const FIELD_CODE: Record<Field, { name: string; on: string; off: string }> = {
  authorized: { name: "authorized", on: "true", off: "false" },
  isPaid: { name: "is_paid", on: "true", off: "false" },
  captureId: { name: "capture_id", on: 'Some("cap_81")', off: "None" },
  refunded: { name: "refunded_at", on: "Some(14:02)", off: "None" },
  failure: { name: "failure_reason", on: 'Some("declined")', off: "None" },
  disputed: { name: "disputed_at", on: "Some(16:40)", off: "None" },
};

export const NEW_FLAGS: Flags = { authorized: false, isPaid: false, captureId: false, refunded: false, failure: false, disputed: false };

/** The plausible webhook handler: every event records its fact, with no guard. */
export function flagsApply(f: Flags, ev: Ev): Flags {
  switch (ev) {
    case "authorise": return { ...f, authorized: true };
    case "capture": return { ...f, isPaid: true, captureId: true };
    case "fail": return { ...f, failure: true };
    case "refund": return { ...f, refunded: true };
    case "retry": return { ...f, failure: false };
    case "dispute": return { ...f, disputed: true };
  }
}

/** The rules a reviewer would write down for the flags struct. Empty means a real payment. */
export function violations(f: Flags): string[] {
  const out: string[] = [];
  if (f.isPaid !== f.captureId) out.push(f.isPaid ? "paid without a capture id" : "a capture id but not paid");
  if (f.isPaid && !f.authorized) out.push("paid but never authorised");
  if (f.refunded && !f.isPaid) out.push("refunded but never captured");
  if (f.failure && f.isPaid) out.push("failed, yet it has a capture id");
  if (f.disputed && !f.isPaid) out.push("disputed but never captured");
  if (f.disputed && f.refunded) out.push("refunded and disputed: paid back twice");
  return out;
}

/** The state a valid flags record means, as the enum variant name. */
export function meaning(f: Flags): Variant | null {
  if (violations(f).length) return null;
  if (f.disputed) return "Disputed";
  if (f.refunded) return "Refunded";
  if (f.isPaid) return "Captured";
  if (f.failure) return "Failed";
  if (f.authorized) return "Authorized";
  return "Pending";
}

export const keyOf = (f: Flags, fields: Field[]): number => fields.reduce((k, name, i) => (f[name] ? k | (1 << i) : k), 0);
export const fromKey = (k: number, fields: Field[]): Flags => {
  const f = { ...NEW_FLAGS };
  fields.forEach((name, i) => { f[name] = (k & (1 << i)) !== 0; });
  return f;
};

/** Breadth-first search from a new payment: the shortest event path to every reachable shape. */
export function explore(disputed: boolean): Map<number, Ev[]> {
  const fields = fieldsFor(disputed);
  const paths = new Map<number, Ev[]>([[keyOf(NEW_FLAGS, fields), []]]);
  const queue: Flags[] = [NEW_FLAGS];
  while (queue.length) {
    const f = queue.shift()!;
    const path = paths.get(keyOf(f, fields))!;
    for (const ev of eventsFor(disputed)) {
      const g = flagsApply(f, ev);
      const k = keyOf(g, fields);
      if (!paths.has(k)) { paths.set(k, [...path, ev]); queue.push(g); }
    }
  }
  return paths;
}

export interface Census { total: number; valid: number; invalid: number; reachable: number; reachableInvalid: number; unreachableInvalid: number }

export function census(disputed: boolean): Census {
  const fields = fieldsFor(disputed);
  const total = 1 << fields.length;
  const reach = explore(disputed);
  let valid = 0, reachableInvalid = 0;
  for (let k = 0; k < total; k++) {
    const bad = violations(fromKey(k, fields)).length > 0;
    if (!bad) valid++;
    else if (reach.has(k)) reachableInvalid++;
  }
  const invalid = total - valid;
  return { total, valid, invalid, reachable: reach.size, reachableInvalid, unreachableInvalid: invalid - reachableInvalid };
}

// ---------------------------------------------------------------- the enum design

export type Variant = "Pending" | "Authorized" | "Captured" | "Refunded" | "Failed" | "Disputed";
export const BASE_VARIANTS: Variant[] = ["Pending", "Authorized", "Captured", "Refunded", "Failed"];
export const variantsFor = (disputed: boolean): Variant[] => (disputed ? [...BASE_VARIANTS, "Disputed"] : BASE_VARIANTS);

/** The fields each variant carries, as Rust. */
export const VARIANT_CODE: Record<Variant, string> = {
  Pending: "Pending",
  Authorized: 'Authorized { auth_code: "A7" }',
  Captured: 'Captured { capture_id: "cap_81" }',
  Refunded: 'Refunded { capture_id: "cap_81", refund_id: "re_12" }',
  Failed: 'Failed { reason: "declined" }',
  Disputed: 'Disputed { capture_id: "cap_81", case_id: "dp_5" }',
};

export type EnumResult = { ok: true; next: Variant; arm: string } | { ok: false; why: string };

/** `PaymentState::apply(self, ev)`: one arm per allowed (state, event) pair; anything else is rejected. */
export function enumApply(v: Variant, ev: Ev, disputed: boolean): EnumResult {
  if (v === "Pending" && ev === "authorise") return { ok: true, next: "Authorized", arm: "(Pending, Authorised) => Authorized { auth_code }" };
  if (v === "Authorized" && ev === "capture") return { ok: true, next: "Captured", arm: "(Authorized, Captured) => Captured { capture_id }" };
  if ((v === "Pending" || v === "Authorized") && ev === "fail") return { ok: true, next: "Failed", arm: "(Pending | Authorized, Failed) => Failed { reason }" };
  if (v === "Captured" && ev === "refund") return { ok: true, next: "Refunded", arm: "(Captured { capture_id }, Refunded) => Refunded { capture_id, refund_id }" };
  if (v === "Failed" && ev === "retry") return { ok: true, next: "Pending", arm: "(Failed, Retry) => Pending" };
  if (disputed && v === "Captured" && ev === "dispute") return { ok: true, next: "Disputed", arm: "(Captured { capture_id }, Disputed) => Disputed { capture_id, case_id }" };
  return { ok: false, why: rejectWhy(v, ev) };
}

function rejectWhy(v: Variant, ev: Ev): string {
  const captured = v === "Captured" || v === "Refunded" || v === "Disputed";
  switch (ev) {
    case "authorise": return v === "Failed" ? "a failed attempt is retried first" : "already past authorisation";
    case "capture":
      if (v === "Pending") return "nothing authorised to capture";
      if (v === "Failed") return "the attempt failed; retry first";
      return "already captured";
    case "fail":
      if (captured) return "a late failure for money already captured: log it, keep the state";
      return "already failed";
    case "refund":
      if (v === "Disputed") return "the bank is already pulling this money back";
      if (v === "Refunded") return "already refunded";
      if (v === "Authorized") return "nothing captured: void the authorisation instead";
      return "nothing captured to refund";
    case "retry": return "only a failed payment is retried";
    case "dispute": return "only a captured payment can be disputed";
  }
}

// ---------------------------------------------------------------- the change request: disputed

export type SiteId = "canRefund" | "statusLabel" | "ledgerEntry" | "shouldRetry";
export const SITES: SiteId[] = ["canRefund", "statusLabel", "ledgerEntry", "shouldRetry"];

export interface Site {
  file: string;
  fn: string;
  /** the flags version and what it answers for a disputed payment */
  flagsCode: string;
  flagsDoes: string;
  flagsOk: boolean;
  /** the enum version: does adding Disputed make it a compile error? */
  enumFlagged: boolean;
  enumNote: string;
  /** the arm the reader adds */
  arm: string;
}

export const SITE: Record<SiteId, Site> = {
  canRefund: {
    file: "support/refunds.rs", fn: "can_refund",
    flagsCode: "self.is_paid && self.refunded_at.is_none()",
    flagsDoes: "true: support can refund a payment the bank is already pulling back", flagsOk: false,
    enumFlagged: true, enumNote: "error[E0004]: `&PaymentState::Disputed { .. }` not covered",
    arm: "PaymentState::Disputed { .. } => false,",
  },
  statusLabel: {
    file: "ui/badge.rs", fn: "status_label",
    flagsCode: 'if self.refunded_at.is_some() { "Refunded" } else if self.is_paid { "Paid" } …',
    flagsDoes: '"Paid", while the money is being clawed back', flagsOk: false,
    enumFlagged: true, enumNote: "error[E0004]: `&PaymentState::Disputed { .. }` not covered",
    arm: 'PaymentState::Disputed { .. } => "Disputed",',
  },
  ledgerEntry: {
    file: "finance/ledger.rs", fn: "ledger_entry",
    flagsCode: "if self.is_paid && self.refunded_at.is_none() { Entry::Revenue } …",
    flagsDoes: "Revenue: finance books money it may lose", flagsOk: false,
    enumFlagged: true, enumNote: "error[E0004]: `&PaymentState::Disputed { .. }` not covered",
    arm: "PaymentState::Disputed { .. } => Entry::Held,",
  },
  shouldRetry: {
    file: "jobs/retry.rs", fn: "should_retry",
    flagsCode: "self.failure_reason.is_some()",
    flagsDoes: "false, which happens to be right", flagsOk: true,
    enumFlagged: false, enumNote: "compiles: matches!(self, PaymentState::Failed { .. }) is false for Disputed, which is right",
    arm: "",
  },
};

export const FLAGGED: SiteId[] = SITES.filter((s) => SITE[s].enumFlagged);

// ---------------------------------------------------------------- layout

export type DisputeLayout = "none" | "caseId" | "inline" | "boxed";
export const LAYOUTS: DisputeLayout[] = ["none", "caseId", "inline", "boxed"];

export interface VariantLayout { name: Variant; fields: string; bytes: number }
export interface Layout {
  label: string;
  variants: VariantLayout[];
  /** size_of::<PaymentState>() on x86-64, rustc 1.90 */
  size: number;
  /** where the variant is recorded */
  tag: "niche" | "word";
  /** size_of::<Payment>(): id (u64) + amount_minor (u64) + state */
  payment: number;
  note: string;
}

const BASE_LAYOUT: VariantLayout[] = [
  { name: "Pending", fields: "", bytes: 0 },
  { name: "Authorized", fields: "auth_code: String", bytes: 24 },
  { name: "Captured", fields: "capture_id: String", bytes: 24 },
  { name: "Refunded", fields: "capture_id: String, refund_id: String", bytes: 48 },
  { name: "Failed", fields: "reason: String", bytes: 24 },
];

export const LAYOUT: Record<DisputeLayout, Layout> = {
  none: {
    label: "No Disputed yet", variants: BASE_LAYOUT, size: 48, tag: "niche", payment: 64,
    note: "48 bytes, the size of Refunded alone. The other variants mark themselves with a capacity no String can have (above isize::MAX), in Refunded's first word.",
  },
  caseId: {
    label: "Disputed { capture_id, case_id }",
    variants: [...BASE_LAYOUT, { name: "Disputed", fields: "capture_id: String, case_id: String", bytes: 48 }],
    size: 56, tag: "word", payment: 72,
    note: "56 bytes. Two variants now need all 48 bytes, so neither can leave room around the other's capacity word. The compiler adds an 8-byte tag.",
  },
  inline: {
    label: "Disputed { capture_id, dispute: DisputeDetails }",
    variants: [...BASE_LAYOUT, { name: "Disputed", fields: "capture_id: String, dispute: DisputeDetails (88 B)", bytes: 112 }],
    size: 112, tag: "niche", payment: 128,
    note: "112 bytes for every payment, including the pending ones. Each value is as big as the largest variant.",
  },
  boxed: {
    label: "Disputed { capture_id, dispute: Box<DisputeDetails> }",
    variants: [...BASE_LAYOUT, { name: "Disputed", fields: "capture_id: String, dispute: Box<DisputeDetails>", bytes: 32 }],
    size: 48, tag: "niche", payment: 64,
    note: "Back to 48 bytes. The details live on the heap, behind an 8-byte pointer, only for the payments that are disputed.",
  },
};

/** Fixed facts about Option, measured with size_of on x86-64; `sure` marks the documented guarantees. */
export const OPTION_SIZES: { ty: string; t: number; opt: number; sure: boolean }[] = [
  { ty: "&Payment", t: 8, opt: 8, sure: true },
  { ty: "Box<Payment>", t: 8, opt: 8, sure: true },
  { ty: "NonZeroU64", t: 8, opt: 8, sure: true },
  { ty: "String", t: 24, opt: 24, sure: false },
  { ty: "bool", t: 1, opt: 1, sure: false },
  { ty: "u64", t: 8, opt: 16, sure: false },
];

// ---------------------------------------------------------------- the playground state

export type Guess = "both-ok" | "flags-bad" | "both-bad";
export const ANSWER: Guess = "flags-bad";
export type CountGuess = "six" | "sixteen" | "all";
export const COUNT_ANSWER: CountGuess = "sixteen";

export interface Entry { id: number; ev: Ev; flagsBad: string[]; enumText: string; enumOk: boolean }

export interface State {
  flags: Flags;
  variant: Variant;
  log: Entry[];
  nextId: number;
  fired: number;
  rejected: number;
  /** events after which the flags record was invalid */
  invalidSteps: number;
  /** distinct invalid shapes the reader has reached (keys over all six fields) */
  reached: number[];
  guess: Guess | null;
  countGuess: CountGuess | null;
  mapped: boolean;
  selected: number | null;
  disputed: boolean;
  handled: SiteId[];
  /** customers paid back twice (refund plus chargeback), in minor units */
  lostMinor: number;
  layout: DisputeLayout;
}

export const AMOUNT_MINOR = 12000;
export const money = (minor: number) => `€${(minor / 100).toFixed(2)}`;

export type Action =
  | { type: "fire"; ev: Ev }
  | { type: "replay"; seq: Ev[] }
  | { type: "newPayment" }
  | { type: "guess"; guess: Guess }
  | { type: "countGuess"; guess: CountGuess }
  | { type: "map" }
  | { type: "select"; key: number | null }
  | { type: "addDispute" }
  | { type: "handle"; site: SiteId }
  | { type: "layout"; layout: DisputeLayout }
  | { type: "reset" };

export const init = (): State => ({
  flags: NEW_FLAGS, variant: "Pending", log: [], nextId: 1, fired: 0, rejected: 0, invalidSteps: 0, reached: [],
  guess: null, countGuess: null, mapped: false, selected: null, disputed: false, handled: [], lostMinor: 0, layout: "none",
});

export const SCENARIOS: { label: string; seq: Ev[] }[] = [
  { label: "Late failure webhook", seq: ["authorise", "capture", "fail"] },
  { label: "Refund before capture", seq: ["authorise", "refund"] },
];

/** The enum side cannot build while a flagged match is missing its Disputed arm. */
export const buildErrors = (s: State): SiteId[] => (s.disputed ? FLAGGED.filter((x) => !s.handled.includes(x)) : []);
export const enumBuilds = (s: State) => buildErrors(s).length === 0;

/** The prediction is revealed once the reader has seen a late or out-of-order event. */
export const revealed = (s: State) => s.reached.length > 0 || s.fired >= 5;

function fire(s: State, ev: Ev): State {
  if (ev === "dispute" && !s.disputed) return s;
  const flags = flagsApply(s.flags, ev);
  const bad = violations(flags);
  const doubled = flags.refunded && flags.disputed && !(s.flags.refunded && s.flags.disputed);
  const key = keyOf(flags, ALL_FIELDS);
  let variant = s.variant, enumText: string, enumOk: boolean, rejected = s.rejected;
  if (!enumBuilds(s)) {
    enumText = `not deployed: cargo build fails in ${buildErrors(s).length} function(s)`;
    enumOk = false;
  } else {
    const r = enumApply(s.variant, ev, s.disputed);
    if (r.ok) { variant = r.next; enumText = `${r.arm}`; enumOk = true; }
    else { rejected++; enumText = `Err(Rejected): ${r.why}`; enumOk = false; }
  }
  const entry: Entry = { id: s.nextId, ev, flagsBad: bad, enumText, enumOk };
  return {
    ...s, flags, variant, rejected, fired: s.fired + 1, nextId: s.nextId + 1,
    log: [entry, ...s.log].slice(0, 8),
    invalidSteps: s.invalidSteps + (bad.length ? 1 : 0),
    reached: bad.length && !s.reached.includes(key) ? [...s.reached, key] : s.reached,
    lostMinor: s.lostMinor + (doubled ? AMOUNT_MINOR : 0),
  };
}


export function step(s: State, a: Action): State {
  switch (a.type) {
    case "fire": return fire(s, a.ev);
    case "replay": return a.seq.reduce(fire, { ...s, flags: NEW_FLAGS, variant: "Pending" as Variant });
    case "newPayment": return { ...s, flags: NEW_FLAGS, variant: "Pending" };
    case "guess": return s.guess !== null && revealed(s) ? s : { ...s, guess: a.guess };
    case "countGuess": return s.mapped ? s : { ...s, countGuess: a.guess };
    case "map": return { ...s, mapped: true };
    case "select": return { ...s, selected: a.key };
    case "addDispute":
      return s.disputed ? s : { ...s, disputed: true, selected: null, layout: s.layout === "none" ? "caseId" : s.layout };
    case "handle":
      return !s.disputed || !SITE[a.site].enumFlagged || s.handled.includes(a.site) ? s : { ...s, handled: [...s.handled, a.site] };
    case "layout": return { ...s, layout: a.layout };
    case "reset": return init();
  }
}

/** The flags functions that answer wrong for a disputed payment. */
export const silentMisses = (): SiteId[] => SITES.filter((x) => !SITE[x].flagsOk);

export interface Summary {
  fired: number; rejected: number; invalidSteps: number; distinct: number;
  census: Census | null; flagged: number; misses: number; lost: number; layout: Layout | null;
}

export function summary(s: State): Summary {
  return {
    fired: s.fired, rejected: s.rejected, invalidSteps: s.invalidSteps, distinct: s.reached.length,
    census: s.mapped ? census(s.disputed) : null,
    flagged: s.disputed ? FLAGGED.length : 0,
    misses: s.disputed ? silentMisses().length : 0,
    lost: s.lostMinor,
    layout: s.layout === "none" && !s.disputed ? null : LAYOUT[s.layout],
  };
}
