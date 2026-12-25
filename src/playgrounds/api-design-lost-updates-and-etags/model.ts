// After this, the reader can answer: why does an optional version check protect nobody, and what
// may a client do after a 412 without erasing the other person's work?
export type Program = "page" | "oldApp";
export type Rule = "ignore" | "optional" | "required";
export type After = "discard" | "resend" | "merge" | "show";
export type Edits = "other" | "same";
export interface Ticket { owner: string; note: string }

export const START: Ticket = { owner: "nobody", note: "Parcel is late" };
export const ANA: Ticket = { ...START, owner: "Ana" };
export const benForm = (e: Edits): Ticket => e === "other" ? { ...START, note: "Parcel is lost" } : { ...START, owner: "Ben" };

export interface State { program: Program; rule: Rule; after: After; edits: Edits; saved: boolean; prediction: string | null; seenLoss: boolean }
export type Action =
  | { type: "predict"; value: string }
  | { type: "program"; value: Program }
  | { type: "rule"; value: Rule }
  | { type: "after"; value: After }
  | { type: "edits"; value: Edits }
  | { type: "save" }
  | { type: "reset" };
export const init = (): State => ({ program: "oldApp", rule: "optional", after: "show", edits: "other", saved: false, prediction: null, seenLoss: false });

export interface Msg { from: "Ben" | "server"; text: string; bad?: boolean }
export interface Result {
  log: Msg[]; ticket: Ticket; version: number;
  /** Ana's change is gone and nobody was told */
  anaErased: boolean;
  /** what happened to Ben's change */
  ben: "saved" | "retype" | "stuck" | "asked";
  status: number;
}
export function simulate(program: Program, rule: Rule, after: After, edits: Edits): Result {
  const form = benForm(edits), body = `owner: ${form.owner}, note: ${form.note}`;
  const tag = program === "page";
  const log: Msg[] = [{ from: "Ben", text: `PUT ${tag ? "with If-Match: \"7\"" : "without a tag"} (${body})` }];
  const erase = (status: number, text: string): Result => ({ log: [...log, { from: "server", text, bad: true }], ticket: form, version: 9, anaErased: true, ben: "saved", status });
  if (rule === "ignore") return erase(200, "200, saved as version 9. The server does not look at tags.");
  if (!tag) {
    if (rule === "optional") return erase(200, "200, saved as version 9. No tag came, so there was nothing to check.");
    log.push({ from: "server", text: "428, read the ticket first and send its ETag. Nothing is written." });
    return { log, ticket: ANA, version: 8, anaErased: false, ben: "stuck", status: 428 };
  }
  log.push({ from: "server", text: "412, the ticket is at version 8 now (owner: Ana). Nothing is written." });
  if (after === "discard") return { log, ticket: ANA, version: 8, anaErased: false, ben: "retype", status: 412 };
  if (after === "resend") {
    log.push({ from: "Ben", text: `PUT with If-Match: "8" (${body})` });
    return erase(412, "200, saved as version 9. The tag fits, and the form is still the old one.");
  }
  if (after === "merge" && edits === "other") {
    log.push({ from: "Ben", text: `PUT with If-Match: "8" (owner: Ana, note: ${form.note})` }, { from: "server", text: "200, saved as version 9 with both changes." });
    return { log, ticket: { owner: "Ana", note: form.note }, version: 9, anaErased: false, ben: "saved", status: 412 };
  }
  log.push({ from: "Ben", text: after === "merge" ? "Both changed the owner. A program cannot decide, so Ben is asked." : `Sees both versions: ${edits === "other" ? "owner is Ana now, his note is new" : "owner Ana, or owner Ben"}.` });
  return { log, ticket: ANA, version: 8, anaErased: false, ben: "asked", status: 412 };
}
export const result = (s: State) => simulate(s.program, s.rule, s.after, s.edits);

export function step(s: State, a: Action): State {
  const next = ((): State => {
    switch (a.type) {
      case "predict": return { ...s, prediction: a.value };
      case "program": return { ...s, program: a.value };
      case "rule": return { ...s, rule: a.value };
      case "after": return { ...s, after: a.value };
      case "edits": return { ...s, edits: a.value };
      case "save": return { ...s, saved: true };
      case "reset": return init();
    }
  })();
  return next.saved && next.program === "oldApp" && next.rule === "optional" ? { ...next, seenLoss: true } : next;
}
