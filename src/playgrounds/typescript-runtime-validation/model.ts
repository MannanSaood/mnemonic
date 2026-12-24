// Purpose: after this, the reader can answer: "What does a TypeScript type say about JSON that came
// over the network, and what has to happen before it is true?"
//
// One insight: types are erased, so the value in memory is whatever was sent. `as Account` is a
// claim that nobody checks; the bad value then flows on as ordinary data, and wrong money moves
// without an error. Parsing once, where the JSON arrives, is what makes the type true.
//
// The reader edits the JSON that another service sends and picks how it enters the program. The
// steps after that are run as plain JavaScript on the edited value, because that is all there is
// at run time. The third way, checks written by hand next to the type, shows how the two drift apart.

export type Way = "as" | "hand" | "schema";
export const WAYS: Way[] = ["as", "hand", "schema"];
export type FieldId = "seats" | "plan" | "renewsOn";
export const FIELDS: FieldId[] = ["seats", "plan", "renewsOn"];

/** undefined means the field is missing from the JSON. */
export const CHOICES: Record<FieldId, { type: string; values: { id: string; value: unknown; why: string }[] }> = {
  seats: { type: "number", values: [
    { id: "5", value: 5, why: "what the type says" },
    { id: '"5"', value: "5", why: "the service moved seats to a bigint column, and its driver returns those as strings" },
    { id: "null", value: null, why: "the account has unlimited seats" },
    { id: "missing", value: undefined, why: "the field was renamed" },
  ] },
  plan: { type: '"starter" | "pro"', values: [
    { id: '"pro"', value: "pro", why: "what the type says" },
    { id: '"team"', value: "team", why: "a new plan that this program has not heard of" },
  ] },
  renewsOn: { type: "string", values: [
    { id: '"2027-01-31"', value: "2027-01-31", why: "what the type says" },
    { id: "1801353600", value: 1801353600, why: "the service switched to Unix time" },
    { id: "null", value: null, why: "the customer turned renewal off" },
  ] },
};

export type Payload = Record<FieldId, string>;
export const GOOD: Payload = { seats: "5", plan: '"pro"', renewsOn: '"2027-01-31"' };

export const valueOf = (f: FieldId, p: Payload): unknown => CHOICES[f].values.find((v) => v.id === p[f])!.value;

/** The JSON as the service sends it. */
export function json(p: Payload): string {
  const body: Record<string, unknown> = { id: "acc_7" };
  for (const f of FIELDS) body[f] = valueOf(f, p);
  return JSON.stringify(body);
}

export const kind = (v: unknown) => (v === null ? "null" : v === undefined ? "undefined" : typeof v);

/** Does the declared type tell the truth about this value? */
export function isTrue(f: FieldId, v: unknown): boolean {
  if (f === "seats") return typeof v === "number";
  if (f === "plan") return v === "starter" || v === "pro";
  return typeof v === "string";
}

export const WAY: Record<Way, { label: string; code: string; runs: string }> = {
  as: { label: "as Account",
    code: "const account = (await res.json()) as Account;",
    runs: "const account = (await res.json());" },
  hand: { label: "checks by hand",
    code: [
      "function check(x: any): Account {",
      "  if (typeof x.seats !== \"number\") throw new Error(\"seats: expected number\");",
      "  if (x.plan !== \"starter\" && x.plan !== \"pro\") throw new Error(\"plan: unknown\");",
      "  return x; // renewsOn joined the type last month, and nobody came back here",
      "}",
      "const account = check(await res.json());",
    ].join("\n"),
    runs: [
      "function check(x) {",
      "    if (typeof x.seats !== \"number\")",
      "        throw new Error(\"seats: expected number\");",
      "    if (x.plan !== \"starter\" && x.plan !== \"pro\")",
      "        throw new Error(\"plan: unknown\");",
      "    return x; // renewsOn joined the type last month, and nobody came back here",
      "}",
      "const account = check(await res.json());",
    ].join("\n") },
  schema: { label: "parse with a schema",
    code: [
      "const Account = z.object({",
      "  id: z.string(), plan: z.enum([\"starter\", \"pro\"]),",
      "  seats: z.number(), renewsOn: z.string(),",
      "});",
      "type Account = z.infer<typeof Account>; // the type comes from the check",
      "const account = Account.parse(await res.json());",
    ].join("\n"),
    runs: [
      "const Account = z.object({",
      "    id: z.string(), plan: z.enum([\"starter\", \"pro\"]),",
      "    seats: z.number(), renewsOn: z.string(),",
      "});",
      "const account = Account.parse(await res.json());",
    ].join("\n") },
};

/** The problems each way finds when the JSON arrives. */
export function edgeProblems(way: Way, p: Payload): string[] {
  if (way === "as") return [];
  const out: string[] = [];
  for (const f of FIELDS) {
    if (way === "hand" && f === "renewsOn") continue;
    const v = valueOf(f, p);
    if (!isTrue(f, v)) out.push(`${f}: expected ${CHOICES[f].type}, received ${typeof v === "string" ? JSON.stringify(v) : kind(v)}`);
  }
  return way === "hand" ? out.slice(0, 1) : out; // the first throw ends a hand-written check
}

export const PRICE_CENTS: Record<string, number> = { starter: 500, pro: 900 };
/** The customer has 5 seats and invites one person. */
export const RIGHT_CENTS = 6 * PRICE_CENTS.pro;

export type StepId = "edge" | "cache" | "seats" | "total" | "charge" | "receipt";
export interface StepRun { id: StepId; code: string; result: string; ok: boolean; ran: boolean }
export interface Run {
  steps: StepRun[];
  /** where the program stopped, if it did */
  stoppedAt: StepId | null;
  /** the amount in the request to the payment provider: a number, null, or not sent */
  sent: number | null | undefined;
  /** a bad account was written to the cache for other code to read */
  cachedBad: boolean;
}

const CODE: Record<Exclude<StepId, "edge">, string> = {
  cache: "cache.set(account.id, account)",
  seats: "const seats = account.seats + 1",
  total: "const cents = seats * PRICE_CENTS[account.plan]",
  charge: "provider.charge({ amount: cents })",
  receipt: "mail(`renews ${account.renewsOn.slice(0, 7)}`)",
};

export function run(way: Way, p: Payload): Run {
  const steps: StepRun[] = [];
  let stoppedAt: StepId | null = null;
  const add = (id: StepId, code: string, result: string, ok: boolean) => steps.push({ id, code, result, ok, ran: true });
  const problems = edgeProblems(way, p);
  const lies = FIELDS.some((f) => !isTrue(f, valueOf(f, p)));

  if (problems.length) { stoppedAt = "edge"; add("edge", "account arrives", `rejected: ${problems.join("; ")}`, true); }
  else add("edge", "account arrives", way === "as" ? "nothing checked" : lies ? "checks passed" : "checked, and the type is true", !lies);

  let sent: number | null | undefined;
  if (!stoppedAt) {
    // From here on it is plain JavaScript, whatever the types said.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const account: any = JSON.parse(json(p));
    add("cache", CODE.cache, lies ? "the bad account is now in the cache too" : "saved", !lies);
    const seats = account.seats + 1;
    add("seats", CODE.seats, typeof seats === "string" ? JSON.stringify(seats) : String(seats), seats === 6);
    const cents = seats * PRICE_CENTS[account.plan];
    add("total", CODE.total, String(cents), cents === RIGHT_CENTS);
    sent = JSON.parse(JSON.stringify({ amount: cents })).amount as number | null;
    add("charge", CODE.charge, sent === null ? 'sends {"amount":null}' : `charges ${money(sent)}`, sent === RIGHT_CENTS);
    try {
      add("receipt", CODE.receipt, `renews ${account.renewsOn.slice(0, 7)}`, true);
    } catch (e) {
      stoppedAt = "receipt";
      add("receipt", CODE.receipt, String(e), false);
    }
  }
  for (const id of Object.keys(CODE) as Exclude<StepId, "edge">[])
    if (!steps.some((s) => s.id === id)) steps.push({ id, code: CODE[id], result: "never runs", ok: true, ran: false });
  return { steps, stoppedAt, sent, cachedBad: !problems.length && lies };
}

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/* ---------------- playground state ---------------- */

export type Predict = "right" | "tenfold" | "throws";
export const PREDICT_ANSWER: Predict = "tenfold";
export type ChallengeId = "tenfold" | "nothing" | "late" | "drift" | "edge";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "tenfold", text: "Bill the customer for 51 seats without a single error." },
  { id: "nothing", text: "Send the payment provider an amount of null." },
  { id: "late", text: "Charge the card and crash afterwards." },
  { id: "drift", text: "Get a wrong field past the checks written by hand." },
  { id: "edge", text: "Send a wrong account and move no money at all." },
];

export interface State { way: Way; payload: Payload; erased: boolean; predict: Predict | null; done: ChallengeId[] }
export type Action =
  | { type: "way"; value: Way }
  | { type: "field"; field: FieldId; value: string }
  | { type: "erased"; value: boolean }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ way: "as", payload: GOOD, erased: false, predict: null, done: [] });

function note(s: State): State {
  const r = run(s.way, s.payload);
  const hit: ChallengeId[] = [];
  if (r.sent === 45900 && r.stoppedAt === null) hit.push("tenfold");
  if (r.sent === null) hit.push("nothing");
  if (typeof r.sent === "number" && r.stoppedAt === "receipt") hit.push("late");
  if (s.way === "hand" && r.cachedBad) hit.push("drift");
  if (r.stoppedAt === "edge") hit.push("edge");
  return { ...s, done: [...new Set([...s.done, ...hit])] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "erased": return { ...s, erased: a.value };
    case "predict": return s.done.includes("tenfold") ? s : { ...s, predict: a.value };
    case "way": return note({ ...s, way: a.value });
    case "field": return CHOICES[a.field].values.some((v) => v.id === a.value) ? note({ ...s, payload: { ...s.payload, [a.field]: a.value } }) : s;
  }
}
