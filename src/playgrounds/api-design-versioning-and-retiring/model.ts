// After this, the reader can answer: why is an announcement not enough to end a version, and what
// has to be known before it is switched off?
export type Kind = "mail" | "header" | "failure" | "person";
export type Move = "mail" | "headers" | "count" | "brownout" | "write" | "off";
/** What makes each client move. 12 read mail, 8 watch headers, 14 notice only failures, 6 need a person. */
export const KINDS: Kind[] = Array.from({ length: 40 }, (_, i) => (["mail", "failure", "header", "failure", "mail", "person", "header", "failure", "mail", "failure"] as Kind[])[i % 10]);
// 12 / 16 / 8 / 4 by the pattern above; two of the failure clients are really unwatched
[9, 29].forEach((i) => { KINDS[i] = "person"; });
export const MOVES: { id: Move; label: string }[] = [
  { id: "mail", label: "Send a mail to all" },
  { id: "headers", label: "Add the headers to every v1 reply" },
  { id: "count", label: "Count v1 calls by client" },
  { id: "brownout", label: "Let v1 fail for 10 announced minutes" },
  { id: "write", label: "Write to those who are left" },
];
/** Days of work that a living v1 costs in each month. */
export const KEEP = 3;
/** How many clients one month of personal letters can handle. */
export const LETTERS = 8;

export interface Month { move: Move; moved: number; angry: number }
export interface State { log: Month[]; left: number[]; counted: boolean; off: boolean; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "do"; move: Move } | { type: "reset" };
export const init = (): State => ({ log: [], left: KINDS.map((_, i) => i), counted: false, off: false, prediction: null });

export const can = (s: State, m: Move): boolean =>
  !s.off && (m === "write" ? s.counted && s.left.length > 0 : m === "count" ? !s.counted : m === "off" ? true : s.left.length > 0);

/** Which of the clients that are left move in the month of this action. */
export function movers(s: State, m: Move): number[] {
  const of = (k: Kind) => s.left.filter((i) => KINDS[i] === k);
  if (m === "mail") return s.log.some((x) => x.move === "mail") ? [] : of("mail");
  if (m === "headers") return s.log.some((x) => x.move === "headers") ? [] : of("header");
  if (m === "brownout") return of("failure").slice(0, 10);
  // from the list of names, those that no other way reaches come first
  if (m === "write") return [...of("person"), ...of("failure"), ...of("mail"), ...of("header")].slice(0, LETTERS);
  return [];
}
export const result = (s: State) => {
  const warned = s.log.some((x) => x.move === "mail");
  return {
    months: s.log.filter((x) => x.move !== "off").length,
    work: s.log.filter((x) => x.move !== "off").length * KEEP,
    moved: 40 - s.left.length,
    broken: s.off ? s.left.length : 0,
    angry: s.log.reduce((a, x) => a + x.angry, 0),
    warned,
  };
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "do": {
      if (!can(s, a.move)) return s;
      const go = movers(s, a.move), warned = s.log.some((x) => x.move === "mail");
      return {
        ...s,
        log: [...s.log, { move: a.move, moved: go.length, angry: a.move === "brownout" && !warned ? s.left.length : 0 }],
        left: s.left.filter((i) => !go.includes(i)),
        counted: s.counted || a.move === "count",
        off: a.move === "off",
      };
    }
    case "reset": return init();
  }
}
