// Renaming a column while customers use it: in one step, and in small ones.
//
// After this, the reader can answer: the new version is broken and I roll back the code, so why do
// even more requests fail? (The code went back and the database did not. The old version looks for
// a column that is gone. If the old column stays until nobody needs it, every step can be undone.)
//
// The table has real rows. After each step every running version writes and reads: 100 requests,
// half of them writes. A missing column fails all of them, an empty address fails the read.
// Simplified: locks and the time of the changes are left out, see the lesson on online schema change.
// Pure state + step, tested in tests/delivery-and-cloud-old-and-new-together.test.ts.

export type Col = "mail" | "email";
export type Ver = "v1" | "v2" | "v3" | "v4" | "new";
export const CODE: Record<Ver, { reads: Col; writes: Col[]; says: string }> = {
  v1: { reads: "mail", writes: ["mail"], says: "reads mail, writes mail" },
  v2: { reads: "mail", writes: ["mail", "email"], says: "reads mail, writes both" },
  v3: { reads: "email", writes: ["mail", "email"], says: "reads email, writes both" },
  v4: { reads: "email", writes: ["email"], says: "reads email, writes email" },
  new: { reads: "email", writes: ["email"], says: "reads email, writes email" },
};
export interface Stage { label: string; run: Ver[]; back: Ver | null; db?: "add" | "copy" | "drop" | "rename" }
export const PLANS: Record<"one" | "small", Stage[]> = {
  one: [
    { label: "Before", run: ["v1"], back: null },
    { label: "The migration renames mail to email", run: ["v1"], back: "v1", db: "rename" },
    { label: "The new version is on half of the servers", run: ["v1", "new"], back: "v1" },
    { label: "The new version is everywhere", run: ["new"], back: "v1" },
  ],
  small: [
    { label: "Before", run: ["v1"], back: null },
    { label: "Add an empty column email", run: ["v1"], back: "v1", db: "add" },
    { label: "v2 on half of the servers", run: ["v1", "v2"], back: "v1" },
    { label: "v2 everywhere", run: ["v2"], back: "v1" },
    { label: "Copy the old addresses", run: ["v2"], back: "v1", db: "copy" },
    { label: "v3 on half of the servers", run: ["v2", "v3"], back: "v2" },
    { label: "v3 everywhere", run: ["v3"], back: "v2" },
    { label: "v4 on half of the servers", run: ["v3", "v4"], back: "v3" },
    { label: "v4 everywhere", run: ["v4"], back: "v3" },
    { label: "Drop the column mail", run: ["v4"], back: "v3", db: "drop" },
  ],
};
export type Plan = keyof typeof PLANS;
export type Row = Partial<Record<Col, boolean>>;
export interface Report { ver: Ver; failed: number; why: string }
export interface State {
  plan: Plan; at: number; running: Ver[]; cols: Col[]; rows: Row[]; forget: boolean; rolled: boolean;
  reports: Report[]; failed: Record<Plan, number>; steps: number;
  seen: { backFails: boolean; doneClean: boolean; emptyRead: boolean };
}
export type Action = { type: "plan"; value: Plan } | { type: "next" } | { type: "back" } | { type: "copy" } | { type: "forget" } | { type: "reset" };

const start = (plan: Plan) => ({ plan, at: 0, running: ["v1"] as Ver[], cols: ["mail"] as Col[], rows: Array.from({ length: 20 }, (): Row => ({ mail: true })), rolled: false, reports: [] as Report[] });
export const init = (): State => ({ ...start("one"), forget: false, failed: { one: 0, small: 0 }, steps: 0, seen: { backFails: false, doneClean: false, emptyRead: false } });
export const empty = (s: Pick<State, "rows">, c: Col) => s.rows.filter((r) => !r[c]).length;

/** Every running version writes five rows and reads the whole table. */
function traffic(s: State): State {
  const rows = [...s.rows], reports: Report[] = [];
  for (const ver of s.running) {
    const missing = CODE[ver].writes.find((c) => !s.cols.includes(c));
    if (!missing) for (let i = 0; i < 5; i++) rows.push(Object.fromEntries(CODE[ver].writes.map((c) => [c, true])));
  }
  for (const ver of s.running) {
    const { reads, writes } = CODE[ver], lost = writes.find((c) => !s.cols.includes(c));
    let failed = lost ? 50 : 0, why = lost ? `column ${lost} does not exist` : "";
    if (!s.cols.includes(reads)) { failed += 50; why = `column ${reads} does not exist`; }
    else { const n = rows.filter((r) => !r[reads]).length; if (n) { failed += Math.round((50 * n) / rows.length); why = why || `${n} customers have no ${reads}`; } }
    reports.push({ ver, failed, why });
  }
  const sum = reports.reduce((a, r) => a + r.failed, 0);
  return { ...s, rows, reports, steps: s.steps + 1, failed: { ...s.failed, [s.plan]: s.failed[s.plan] + sum }, seen: { ...s.seen, emptyRead: s.seen.emptyRead || reports.some((r) => r.why.includes("customers")) } };
}
const copy = (rows: Row[]) => rows.map((r): Row => (r.email ? r : { ...r, email: r.mail }));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "plan": return { ...s, ...start(a.value), failed: { ...s.failed, [a.value]: 0 } };
    case "forget": return { ...s, forget: !s.forget };
    case "copy": return s.cols.length === 2 ? { ...s, rows: copy(s.rows) } : s;
    case "back": {
      const back = PLANS[s.plan][s.at].back;
      if (!back || s.rolled) return s;
      const t = traffic({ ...s, running: [back], rolled: true });
      return { ...t, seen: { ...t.seen, backFails: t.seen.backFails || t.reports.some((r) => r.failed > 0) } };
    }
    case "next": {
      const stages = PLANS[s.plan];
      if (s.rolled) return traffic({ ...s, rolled: false, running: stages[s.at].run });
      if (s.at === stages.length - 1) return s;
      const stage = stages[s.at + 1];
      let { cols, rows } = s;
      if (stage.db === "add") cols = ["mail", "email"];
      if (stage.db === "copy" && !s.forget) rows = copy(rows);
      if (stage.db === "drop") { cols = ["email"]; rows = rows.map((r) => ({ email: r.email })); }
      if (stage.db === "rename") { cols = ["email"]; rows = rows.map((r) => ({ email: r.mail })); }
      const t = traffic({ ...s, at: s.at + 1, running: stage.run, cols, rows });
      const done = t.at === stages.length - 1 && t.failed[t.plan] === 0;
      return { ...t, seen: { ...t.seen, doneClean: t.seen.doneClean || (done && t.plan === "small") } };
    }
  }
}
