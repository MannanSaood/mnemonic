// Purpose: after this, the reader can answer "who gets stuck in this form, and which attribute or message helps them?"
// Insight: types and autocomplete save work, text errors and a real form remove dead ends, and only the
// server check protects the data.
//
// The reader fills in a real form and their key presses are counted. The four people are a small
// calculation with fixed assumptions, shown in the view.

export type Fix = "labels" | "types" | "autofill" | "errors" | "form";
export const FIXES: { id: Fix; label: string; code: string }[] = [
  { id: "labels", label: "labels, not placeholders", code: '<label for="email">Email</label>' },
  { id: "types", label: "input types", code: 'type="email"  type="tel"  inputmode="numeric"' },
  { id: "autofill", label: "autocomplete values", code: 'autocomplete="name | email | tel | postal-code"' },
  { id: "errors", label: "errors in words", code: 'aria-invalid="true" aria-describedby="postcode-error"' },
  { id: "form", label: "a real form and button", code: '<form> ... <button type="submit">Place order</button>' },
];
export type Field = "name" | "email" | "phone" | "postcode";
export const FIELDS: { id: Field; label: string; sample: string; type: string; mode?: "numeric"; auto: string }[] = [
  { id: "name", label: "Name", sample: "Ada Moreno", type: "text", auto: "name" },
  { id: "email", label: "Email", sample: "ada@post.example", type: "email", auto: "email" },
  { id: "phone", label: "Phone", sample: "0301234567", type: "tel", auto: "tel" },
  { id: "postcode", label: "Postcode", sample: "10115", type: "text", mode: "numeric", auto: "postal-code" },
];
export type Values = Record<Field, string>;
const EMPTY: Values = { name: "", email: "", phone: "", postcode: "" };

/** The rules of the server. The page uses the same ones. */
export function check(v: Values): Partial<Record<Field, string>> {
  const e: Partial<Record<Field, string>> = {};
  if (!v.name.trim()) e.name = "Enter the name on the parcel.";
  if (!/^\S+@\S+$/.test(v.email.trim())) e.email = "Enter an email address with an @.";
  if (!/^\+?[0-9 ]{6,}$/.test(v.phone.trim())) e.phone = "Enter a phone number for the driver.";
  if (!/^[0-9]{5}$/.test(v.postcode.trim())) e.postcode = "Enter the 5 digits of the postcode.";
  return e;
}

export type Person = "phone" | "keyboard" | "reader" | "manager";
export const PEOPLE: { id: Person; name: string }[] = [
  { id: "phone", name: "On a phone" }, { id: "keyboard", name: "Keyboard only" }, { id: "reader", name: "With a screen reader" }, { id: "manager", name: "With saved details" },
];
export interface Outcome { presses: number; stuck: string[]; done: boolean }

/** Changes between the letter and the symbol keyboard of a phone while typing a text. */
export function switches(text: string): number {
  let n = 0, letters = true;
  for (const ch of text) {
    const letter = /[a-z .]/i.test(ch); // the full stop is on both keyboards
    if (letter !== letters && ch !== "." && ch !== " ") { n++; letters = letter; }
  }
  return n;
}
/** Everybody but the person with saved details leaves out one digit of the postcode at first, and adds it later. */
export function visit(p: Person, on: ReadonlySet<Fix>): Outcome {
  const stuck: string[] = [];
  const fills = on.has("autofill") && p === "manager";
  let presses = fills ? 2 : FIELDS.reduce((n, f) => n + f.sample.length + 1, 0); // one more to reach each field
  if (p === "phone") presses += FIELDS.reduce((n, f) => n + (on.has("types") && f.id !== "name" ? 0 : switches(f.sample)), 0);
  presses += fills ? 1 : 3; // send; after a mistake also return to the field and send again
  let done = true;
  if (!fills) {
    if (!on.has("errors")) {
      stuck.push(p === "reader" ? "hears nothing about the mistake" : "sees a red border and has to guess");
      if (p === "reader") done = false;
    }
    if (!on.has("labels") && p !== "reader") stuck.push("the filled fields have no names");
  }
  if (!on.has("form")) {
    if (p === "keyboard") { stuck.push("cannot reach the button"); done = false; }
    if (p === "reader") stuck.push("the button is read as plain text");
  }
  return { presses, stuck, done };
}

export interface Run { fixes: number; keys: number; tries: number }
export interface State {
  on: Fix[];
  values: Values;
  errors: Partial<Record<Field, string>>;
  keys: number;
  tries: number;
  sent: boolean;
  runs: Run[];
  server: boolean;
  /** orders that a script sent past the form */
  script: "refused" | "stored" | null;
  prediction: "page" | "server" | "both" | null;
}
export const init = (): State => ({ on: [], values: { ...EMPTY }, errors: {}, keys: 0, tries: 0, sent: false, runs: [], server: true, script: null, prediction: null });

export type Action =
  | { type: "fix"; fix: Fix }
  | { type: "all" }
  | { type: "input"; field: Field; value: string }
  | { type: "key" }
  | { type: "send" }
  | { type: "again" }
  | { type: "server" }
  | { type: "script" }
  | { type: "predict"; value: "page" | "server" | "both" }
  | { type: "reset" };

const fresh = { errors: {}, keys: 0, tries: 0, sent: false };
export function step(s: State, a: Action): State {
  switch (a.type) {
    // a changed form is a new attempt, so that the numbers belong to one version
    case "fix": return { ...s, ...fresh, values: { ...EMPTY }, on: s.on.includes(a.fix) ? s.on.filter((f) => f !== a.fix) : [...s.on, a.fix] };
    case "all": return { ...s, ...fresh, values: { ...EMPTY }, on: FIXES.map((f) => f.id) };
    case "input": return s.sent ? s : { ...s, values: { ...s.values, [a.field]: a.value } };
    case "key": return s.sent ? s : { ...s, keys: s.keys + 1 };
    case "send": {
      if (s.sent) return s;
      const errors = check(s.values), tries = s.tries + 1;
      if (Object.keys(errors).length) return { ...s, errors, tries };
      const run = { fixes: s.on.length, keys: s.keys, tries };
      return { ...s, errors: {}, tries, sent: true, runs: [...s.runs.filter((r) => r.fixes !== run.fixes), run].sort((x, y) => x.fixes - y.fixes) };
    }
    case "again": return { ...s, ...fresh, values: { ...EMPTY } };
    case "server": return { ...s, server: !s.server, script: null };
    case "script": return { ...s, script: s.server && Object.keys(check(BAD)).length ? "refused" : "stored" };
    case "predict": return s.script ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
/** What the script sends. */
export const BAD: Values = { name: "", email: "none", phone: "1", postcode: "1011" };
