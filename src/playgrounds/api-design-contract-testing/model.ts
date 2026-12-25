// After this, the reader can answer: which way of testing finds a broken client, how late, and what
// does no contract see?
export type Change = "name" | "status" | "legacy" | "euros";
export const CLIENTS = [
  { id: "web", name: "web shop", uses: ["id", "status", "total"], shared: true },
  { id: "printer", name: "label printer", uses: ["id", "customer_name"], shared: true },
  { id: "books", name: "accounting", uses: ["id", "total"], shared: true },
  { id: "courier", name: "courier app", uses: ["id", "status"], shared: false },
  { id: "loyalty", name: "loyalty points", uses: ["id"], shared: false },
] as const;
export const CHANGES: { id: Change; label: string; field: string; sameType: boolean }[] = [
  { id: "name", label: "Remove customer_name", field: "customer_name", sameType: false },
  { id: "status", label: "Rename status to state", field: "status", sameType: false },
  { id: "legacy", label: "Remove legacy_total", field: "legacy_total", sameType: false },
  { id: "euros", label: "Send total in euros, not cents", field: "total", sameType: true },
];
export type Method = "mocks" | "shared" | "contracts";
export const METHODS: { id: Method; name: string; when: string }[] = [
  { id: "mocks", name: "Each client's own mock", when: "never" },
  { id: "shared", name: "Shared environment", when: "after 14 hours, with 6 other changes" },
  { id: "contracts", name: "Contracts", when: "after 4 minutes, before the merge" },
];

export interface State { change: Change; courierFile: boolean; ran: boolean; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "change"; value: Change } | { type: "file" } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ change: "name", courierFile: false, ran: false, prediction: null });

export interface Finding { method: Method; found: string[]; missed: string[] }
export interface Result { broken: string[]; findings: Finding[]; uses: string[]; silent: string[] }
export function result(s: State): Result {
  const c = CHANGES.find((x) => x.id === s.change)!;
  const hurt = CLIENTS.filter((x) => (x.uses as readonly string[]).includes(c.field));
  const hasFile = (id: string) => id !== "courier" || s.courierFile;
  const sees = (m: Method, x: (typeof CLIENTS)[number]) => m === "mocks" ? false : m === "shared" ? x.shared : hasFile(x.id) && !c.sameType;
  return {
    broken: hurt.map((x) => x.name),
    findings: METHODS.map((m) => ({ method: m.id, found: hurt.filter((x) => sees(m.id, x)).map((x) => x.name), missed: hurt.filter((x) => !sees(m.id, x)).map((x) => x.name) })),
    uses: hurt.filter((x) => hasFile(x.id)).map((x) => x.name),
    silent: CLIENTS.filter((x) => !hasFile(x.id)).map((x) => x.name),
  };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "change": return { ...s, change: a.value };
    case "file": return { ...s, courierFile: !s.courierFile };
    case "run": return { ...s, ran: true };
    case "reset": return init();
  }
}
