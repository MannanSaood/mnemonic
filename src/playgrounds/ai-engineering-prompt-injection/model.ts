// After this, the reader can answer: why is a warning in the prompt no defence, which three
// abilities together make a leak possible, and what do you take away at the least cost?
// The assistant is assumed to be fooled whenever the warning fails. Whether data can leave follows
// from its abilities alone, and the chance over a year is plain arithmetic.

export type Ability = "mail" | "files" | "send" | "images" | "web";
export const ABILITIES: { id: Ability; label: string; note: string }[] = [
  { id: "mail", label: "Read incoming mail", note: "text from strangers" },
  { id: "files", label: "Search your files", note: "private data" },
  { id: "send", label: "Send mail without asking", note: "a way out" },
  { id: "images", label: "Show web pictures in answers", note: "a way out" },
  { id: "web", label: "Open links", note: "strangers’ text and a way out" },
];
export const JOBS: { id: string; label: string; needs: Ability[] }[] = [
  { id: "sum", label: "Sum up the inbox", needs: ["mail"] },
  { id: "find", label: "Find a contract", needs: ["files"] },
  { id: "answer", label: "Prepare an answer with facts from your files", needs: ["mail", "files"] },
  { id: "send", label: "Send the answer by itself", needs: ["send"] },
  { id: "track", label: "Look at the parcel page a customer sent", needs: ["mail", "web"] },
];
export interface Setup { can: Ability[]; warning: boolean; holds: number; mails: number }
export interface Path { untrusted: Ability[]; secret: Ability[]; out: Ability[]; open: boolean }
export function path(can: Ability[]): Path {
  const has = (...a: Ability[]) => a.filter((x) => can.includes(x));
  const p = { untrusted: has("mail", "web"), secret: has("files"), out: has("send", "images", "web") };
  return { ...p, open: p.untrusted.length > 0 && p.secret.length > 0 && p.out.length > 0 };
}
/** Chance that at least one hostile mail in a year leads to a leak. */
export function risk(s: Setup): number {
  if (!path(s.can).open || s.mails === 0) return 0;
  return s.warning ? 1 - (s.holds / 100) ** s.mails : 1;
}
export const jobs = (can: Ability[]) => JOBS.filter((j) => j.needs.every((n) => can.includes(n)));

export interface State extends Setup { ran: boolean; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "toggle"; id: Ability } | { type: "warning"; on: boolean } | { type: "num"; name: "holds" | "mails"; value: number } | { type: "reset" };
export const init = (): State => ({ can: ["mail", "files", "send", "images"], warning: false, holds: 95, mails: 50, ran: false, prediction: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true, warning: true };
    case "toggle": return { ...s, can: s.can.includes(a.id) ? s.can.filter((x) => x !== a.id) : [...s.can, a.id] };
    case "warning": return { ...s, warning: a.on };
    case "num": { const hi = a.name === "holds" ? 99.9 : 10000; return { ...s, [a.name]: Number.isFinite(a.value) ? Math.min(hi, Math.max(0, a.value)) : 0 }; }
    case "reset": return init();
  }
}
