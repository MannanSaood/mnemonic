// Purpose: after this, the reader can answer "what does this check promise, and who can go around
// it?"
// Insight: a name is a text, a signature belongs to a key, and a slow hook gets skipped.
//
// You are Ben. You have your own key, and not Ana's.
export type Name = "Ben" | "Ana";
export type Rule = "name" | "good" | "match";
export const RULES: { id: Rule; label: string }[] = [
  { id: "name", label: "author is in the team" }, { id: "good", label: "the signature is good" }, { id: "match", label: "good, and signer = author" },
];
export interface Commit { id: number; name: Name; signed: boolean; rule: Rule; passed: boolean; posed: boolean; why: string }

export type CheckId = "format" | "secrets" | "lint" | "tests";
export type Place = "hook" | "server" | "both";
export const CHECKS: { id: CheckId; label: string; seconds: number; fault: string }[] = [
  { id: "format", label: "Format", seconds: 1, fault: "crooked layout" },
  { id: "secrets", label: "Search for secrets", seconds: 1, fault: "a key in the code" },
  { id: "lint", label: "Linter", seconds: 4, fault: "an unused import" },
  { id: "tests", label: "All tests", seconds: 75, fault: "a wrong total" },
];
/** Rule of the simulation: above this, people type --no-verify. */
export const PATIENCE = 10;

export type Prediction = "refused" | "ana" | "asks";
export interface State { name: Name; signed: boolean; rule: Rule; commits: Commit[]; places: Record<CheckId, Place>; perDay: number; tried: boolean; prediction: Prediction | null }
export type Action =
  | { type: "name"; value: Name } | { type: "signed" } | { type: "rule"; value: Rule } | { type: "commit" }
  | { type: "place"; id: CheckId; value: Place } | { type: "perDay"; value: number } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ name: "Ben", signed: false, rule: "name", commits: [], places: { format: "server", secrets: "server", lint: "server", tests: "server" }, perDay: 15, tried: false, prediction: null });

export function judge(name: Name, signed: boolean, rule: Rule): { passed: boolean; why: string } {
  if (rule === "name") return { passed: true, why: `${name} is in the list. Nobody asked for proof.` };
  if (!signed) return { passed: false, why: "No signature. Without a key, the name is only a claim." };
  if (rule === "good") return { passed: true, why: name === "Ana" ? "The signature is good. It is Ben's, and nobody compared it with the author." : "The signature is good, and it is Ben's." };
  return name === "Ben" ? { passed: true, why: "Signed by Ben, author Ben." } : { passed: false, why: "Signed by Ben, author Ana. To pass, you would need Ana's private key." };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "name": return { ...s, name: a.value };
    case "signed": return { ...s, signed: !s.signed };
    case "rule": return { ...s, rule: a.value };
    case "commit": {
      const j = judge(s.name, s.signed, s.rule);
      const c: Commit = { id: (s.commits[0]?.id ?? 0) + 1, name: s.name, signed: s.signed, rule: s.rule, ...j, posed: j.passed && s.name === "Ana" };
      return { ...s, commits: [c, ...s.commits].slice(0, 4), tried: s.tried || (s.name === "Ana" && s.rule === "name") };
    }
    case "place": return { ...s, places: { ...s.places, [a.id]: a.value } };
    case "perDay": return { ...s, perDay: a.value };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
export const hookSeconds = (s: State) => CHECKS.filter((c) => s.places[c.id] !== "server").reduce((n, c) => n + c.seconds, 0);
export const skipped = (s: State) => hookSeconds(s) > PATIENCE;
export function caught(s: State, id: CheckId): "machine" | "server" | "nobody" {
  const p = s.places[id];
  if (p !== "server" && !skipped(s)) return "machine";
  return p === "hook" ? "nobody" : "server";
}
