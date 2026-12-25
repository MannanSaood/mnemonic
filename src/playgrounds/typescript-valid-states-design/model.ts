// Purpose: after this, the reader can answer: "How many combinations does my type allow, how many
// are real, and who pays for the difference?"
//
// One insight: optional fields multiply. Three of them allow 8 combinations and an export job has
// 3 states. A status field next to them makes it 24. One shape per state leaves exactly 3, so the
// line that forgets the old error cannot be written.
//
// The tests give every combination to the TypeScript compiler and compare what it accepts with
// the cells here.

export type Design = "optional" | "status" | "union";
export type Status = "running" | "ready" | "failed";
export type Part = "progress" | "fileUrl" | "error";
export const DESIGNS: { id: Design; label: string }[] = [
  { id: "optional", label: "3 optional fields" }, { id: "status", label: "status + 3 optional" }, { id: "union", label: "one shape per state" },
];
export const STATUSES: Status[] = ["running", "ready", "failed"];
export const PARTS: Part[] = ["progress", "fileUrl", "error"];
/** What is known in each state that exists. */
export const NEEDS: Record<Status, Part> = { running: "progress", ready: "fileUrl", failed: "error" };

/** One combination: which status it has (null in the design without one), and which fields are there. */
export interface Cell { status: Status | null; parts: Part[]; label: boolean }
export const cellKey = (c: Cell): string => `${c.status ?? "-"}|${PARTS.filter((p) => c.parts.includes(p)).join("+")}|${c.label ? "L" : ""}`;

const SETS: Part[][] = [["progress"], ["fileUrl"], ["error"], [], ["progress", "fileUrl"], ["progress", "error"], ["fileUrl", "error"], ["progress", "fileUrl", "error"]];

/** Every combination that the type allows. */
export function cells(d: Design, label: boolean): Cell[] {
  const base: Cell[] = d === "optional" ? SETS.map((parts) => ({ status: null, parts, label: false }))
    : d === "status" ? STATUSES.flatMap((status) => SETS.map((parts) => ({ status, parts, label: false })))
    : STATUSES.map((status) => ({ status, parts: [NEEDS[status]], label: false }));
  return label ? [...base, ...base.map((c) => ({ ...c, label: true }))] : base;
}

/** A real state: one field is there, and it is the one that the status promises. */
export const isReal = (c: Cell): boolean => c.parts.length === 1 && (c.status === null || NEEDS[c.status] === c.parts[0]);

/* ---------------- the three readers ---------------- */

const VALUE: Record<Part, string> = { progress: "0 %", fileUrl: "a link", error: "disk full" };
export interface Views { page: string; email: string; support: string }

export function views(d: Design, c: Cell): Views {
  const has = (p: Part) => c.parts.includes(p);
  const s = c.status;
  const page = d === "optional"
    ? has("error") ? "Failed" : has("fileUrl") ? "Download" : has("progress") ? "Running" : "undefined %"
    : s === "failed" ? (has("error") ? "Failed" : "Failed: undefined") : s === "ready" ? (has("fileUrl") ? "Download" : "Download, no link") : has("progress") ? "Running" : "undefined %";
  const mail = d === "union" ? s === "ready" : has("fileUrl");
  const listed = d === "union" ? s === "failed" : has("error");
  return { page, email: mail ? "Your file is ready" : "sends nothing", support: listed ? "listed as failed" : "not listed" };
}

/** Do the readers tell the same story about this job? */
export function agree(v: Views): boolean {
  const mail = v.email !== "sends nothing", listed = v.support === "listed as failed";
  if (v.page === "Failed") return listed && !mail;
  if (v.page === "Download") return mail && !listed;
  return v.page === "Running" && !mail && !listed;
}

export function why(c: Cell): string {
  if (isReal(c)) return `A real state: ${c.parts[0] === "progress" ? "it runs and has a progress" : c.parts[0] === "fileUrl" ? "it is ready and has a file" : "it failed and has a reason"}.`;
  if (c.parts.length === 0) return "Nothing is known about this job, not even how far it is.";
  if (c.parts.length > 1) return `It has ${c.parts.map((p) => ({ progress: "a progress", fileUrl: "a file", error: "an error" })[p]).join(" and ")} at the same time.`;
  return `It says ${c.status} and has ${({ progress: "a progress", fileUrl: "a file", error: "an error" })[c.parts[0]]}.`;
}

/* ---------------- one export, three events ---------------- */

export const EVENTS = ["The export fails", "The customer presses Retry", "The export finishes"] as const;
const PATH: Record<Design, { status: Status | null; parts: Part[] }[]> = {
  optional: [
    { status: null, parts: ["progress"] }, { status: null, parts: ["error"] },
    { status: null, parts: ["progress", "error"] }, { status: null, parts: ["fileUrl", "error"] },
  ],
  status: [
    { status: "running", parts: ["progress"] }, { status: "failed", parts: ["error"] },
    { status: "running", parts: ["progress", "error"] }, { status: "ready", parts: ["fileUrl", "error"] },
  ],
  union: [
    { status: "running", parts: ["progress"] }, { status: "failed", parts: ["error"] },
    { status: "running", parts: ["progress"] }, { status: "ready", parts: ["fileUrl"] },
  ],
};
/** The cells the job has been in after `at` events, first to last. */
export const path = (d: Design, at: number): Cell[] => PATH[d].slice(0, at + 1).map((c) => ({ ...c, label: false }));

/** The handler behind each event, as it is written in this design. */
export function handler(d: Design, event: number): string {
  const lines: Record<Design, string[]> = {
    optional: [
      '{ ...job, progress: undefined, error: "disk full" }',
      "{ ...job, progress: 0 }",
      '{ ...job, progress: undefined, fileUrl: "/orders.csv" }',
    ],
    status: [
      '{ ...job, status: "failed", progress: undefined, error: "disk full" }',
      '{ ...job, status: "running", progress: 0 }',
      '{ ...job, status: "ready", progress: undefined, fileUrl: "/orders.csv" }',
    ],
    union: [
      '{ ...job, state: { kind: "failed", error: "disk full" } }',
      '{ ...job, state: { kind: "running", progress: 0 } }',
      '{ ...job, state: { kind: "ready", fileUrl: "/orders.csv" } }',
    ],
  };
  return lines[d][event];
}

export function typeText(d: Design, label: boolean): string {
  const l = label ? "\n  label?: string;" : "";
  if (d === "union") return `interface ExportJob {\n  id: string;${l}\n  state:\n    | { kind: "running"; progress: number }\n    | { kind: "ready"; fileUrl: string }\n    | { kind: "failed"; error: string };\n}`;
  const s = d === "status" ? '\n  status: "running" | "ready" | "failed";' : "";
  return `interface ExportJob {\n  id: string;${l}${s}\n  progress?: number;\n  fileUrl?: string;\n  error?: string;\n}`;
}

/** A literal with exactly these parts, for the tests. */
export function literal(d: Design, c: Cell): string {
  const value: Record<Part, string> = { progress: "progress: 0", fileUrl: 'fileUrl: "/f"', error: 'error: "disk full"' };
  const parts = c.parts.map((p) => value[p]);
  const outer = ['id: "e1"', ...(c.label ? ['label: "May"'] : [])];
  if (d === "union") return `{ ${[...outer, `state: { ${[`kind: "${c.status}"`, ...parts].join(", ")} }`].join(", ")} }`;
  return `{ ${[...outer, ...(c.status ? [`status: "${c.status}"`] : []), ...parts].join(", ")} }`;
}
export const partValue = (p: Part): string => VALUE[p];

/* ---------------- playground state ---------------- */

export type Predict = "three" | "eight" | "twentyfour";
export const PREDICT_ANSWER: Predict = "twentyfour";
export type ChallengeId = "contradict" | "worse" | "clean" | "label";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "contradict", text: "Get a customer an email with a link and a page that says Failed." },
  { id: "worse", text: "Add a status and still end with support seeing a failed export." },
  { id: "clean", text: "Take a job through all three events without an impossible cell." },
  { id: "label", text: "Double the number of cells without adding an impossible one." },
];

export interface State { design: Design; label: boolean; at: number; picked: string | null; seen: Design[]; predict: Predict | null; revealed: boolean; done: ChallengeId[] }
export type Action =
  | { type: "design"; value: Design }
  | { type: "label" }
  | { type: "next" }
  | { type: "again" }
  | { type: "pick"; key: string }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ design: "optional", label: false, at: 0, picked: null, seen: ["optional"], predict: null, revealed: false, done: [] });

export function counts(d: Design, label: boolean): { total: number; real: number } {
  const all = cells(d, label);
  return { total: all.length, real: all.filter(isReal).length };
}
export const impossibleOnPath = (d: Design, at: number): number => path(d, at).filter((c) => !isReal(c)).length;

/** The cell whose readers are shown: the picked one, or where the job is now. */
export function shown(s: State): Cell {
  const picked = s.picked === null ? undefined : cells(s.design, s.label).find((c) => cellKey(c) === s.picked);
  return picked ?? path(s.design, s.at)[s.at];
}

function reached(s: State): ChallengeId[] {
  const v = views(s.design, shown(s));
  const out: ChallengeId[] = [];
  if (v.page === "Failed" && v.email !== "sends nothing") out.push("contradict");
  if (s.design === "status" && s.at === EVENTS.length) out.push("worse");
  if (s.at === EVENTS.length && impossibleOnPath(s.design, s.at) === 0) out.push("clean");
  if (s.design === "union" && s.label) out.push("label");
  return out;
}

export function step(s: State, a: Action): State {
  let n = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "design": n = { ...s, design: a.value, picked: null, seen: s.seen.includes(a.value) ? s.seen : [...s.seen, a.value] }; break;
    case "label": n = { ...s, label: !s.label, picked: null }; break;
    case "next": n = s.at < EVENTS.length ? { ...s, at: s.at + 1, picked: null } : s; break;
    case "again": n = { ...s, at: 0, picked: null }; break;
    case "pick": n = cells(s.design, s.label).some((c) => cellKey(c) === a.key) ? { ...s, picked: s.picked === a.key ? null : a.key } : s; break;
  }
  return { ...n, revealed: n.revealed || n.design === "status", done: [...new Set([...n.done, ...reached(n)])] };
}
