// Four plans to approve, a rule to choose, and one change made by hand.
//
// After this, the reader can answer: what do I look for in a long plan? (Delete or replace on
// something that holds data.) And: why does a rename delete a database? (For the tool, a new address
// is a new object, unless a moved block says otherwise.)
//
// The plans are shortened and made up. Pure state + step, tested in
// tests/delivery-and-cloud-checking-infrastructure.test.ts.

export type Sign = "+" | "~" | "-" | "-/+";
export interface Entry { sign: Sign; type: string; address: string; note: string; times?: number }
export interface Plan { id: string; title: string; entries: Entry[] }
export const DATA = ["database", "bucket", "disk"];
export const PLANS: Plan[] = [
  { id: "tags", title: "Add cost labels to everything", entries: [
    { sign: "~", type: "server", address: "server.web[0..29]", note: "labels: + team = \"shop\"", times: 30 },
    { sign: "~", type: "bucket", address: "bucket.invoices", note: "labels: + team = \"shop\"" },
    { sign: "~", type: "database", address: "database.orders_db", note: "labels: + team = \"shop\"" },
    { sign: "~", type: "queue", address: "queue.mail", note: "labels: + team = \"shop\"", times: 2 },
  ] },
  { id: "image", title: "New system image for the workers", entries: [
    { sign: "-/+", type: "server", address: "server.worker[0]", note: "image: v41 -> v42  # forces replacement" },
    { sign: "-/+", type: "server", address: "server.worker[1]", note: "image: v41 -> v42  # forces replacement" },
    { sign: "-/+", type: "server", address: "server.worker[2]", note: "image: v41 -> v42  # forces replacement" },
  ] },
  { id: "rename", title: "Follow the naming rule", entries: [
    { sign: "-", type: "database", address: "database.orders_db", note: "will be destroyed" },
    { sign: "+", type: "database", address: "database.orders", note: "will be created" },
  ] },
  { id: "alerts", title: "Remove two old alerts", entries: [
    { sign: "-", type: "alert", address: "alert.cpu_old", note: "will be destroyed" },
    { sign: "-", type: "alert", address: "alert.disk_old", note: "will be destroyed" },
    { sign: "+", type: "alert", address: "alert.disk_full", note: "will be created" },
  ] },
];
export const REPAIRED: Plan = { id: "rename", title: "Follow the naming rule, with a moved block", entries: [] };
export const count = (p: Plan) => p.entries.reduce((n, e) => n + (e.times ?? 1), 0);
export const removes = (e: Entry) => e.sign === "-" || e.sign === "-/+";
export const losesData = (p: Plan) => p.entries.some((e) => removes(e) && DATA.includes(e.type));

export type Rule = "none" | "size" | "delete" | "data";
export function stops(rule: Rule, p: Plan): boolean {
  if (rule === "size") return count(p) > 20;
  if (rule === "delete") return p.entries.some(removes);
  if (rule === "data") return losesData(p);
  return false;
}
export type Verdict = "ok" | "stop";
export type Drift = "apply" | "code" | "leave";
export interface State { verdicts: Record<string, Verdict | undefined>; rule: Rule | null; moved: boolean; drift: Drift | null }
export type Action = { type: "judge"; id: string; value: Verdict } | { type: "rule"; value: Rule } | { type: "moved" } | { type: "drift"; value: Drift } | { type: "reset" };
export const init = (): State => ({ verdicts: {}, rule: null, moved: false, drift: null });
export const plans = (s: State) => PLANS.map((p) => (p.id === "rename" && s.moved ? REPAIRED : p));
export const allJudged = (s: State) => PLANS.every((p) => s.verdicts[p.id]);
/** Your own errors: a lost database, and harmless plans that you stopped. */
export function score(s: State) {
  const judged = plans(s).filter((p) => s.verdicts[p.id]);
  return { lost: judged.some((p) => losesData(p) && s.verdicts[p.id] === "ok"), needless: judged.filter((p) => !losesData(p) && s.verdicts[p.id] === "stop").length };
}
/** What a rule does to the four original plans. */
export const ruleScore = (r: Rule) => ({ lost: PLANS.some((p) => losesData(p) && !stops(r, p)), needless: PLANS.filter((p) => !losesData(p) && stops(r, p)).length });
export const driftResult: Record<Drift, { disk: number; code: number; next: string }> = {
  apply: { disk: 200, code: 100, next: "The plan wants 100 GB again. This disk cannot shrink, so the plan says replace, and the rule for data stops it. Without the rule, the disk would come back empty." },
  code: { disk: 200, code: 200, next: "The next plan is empty. The reason is in the history, with a name and a date." },
  leave: { disk: 200, code: 100, next: "Nothing happens today. The difference waits for the next person who applies something else, and surprises them." },
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "judge": return { ...s, verdicts: { ...s.verdicts, [a.id]: a.value } };
    case "rule": return { ...s, rule: a.value };
    case "moved": return { ...s, moved: !s.moved };
    case "drift": return { ...s, drift: a.value };
  }
}
