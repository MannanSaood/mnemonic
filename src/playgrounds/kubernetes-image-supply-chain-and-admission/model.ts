// After this, the reader can answer: which check stops a moved tag, a foreign image and a known
// flaw, and why does a check at the door never see tomorrow's flaw?
// Six invented pods and five rules. A pod gets in if no active rule refuses it.

export type Rule = "digest" | "signed" | "vendor" | "scan" | "rescan";
export const RULES: Record<Rule, { name: string; note: string }> = {
  scan: { name: "Scan at admission", note: "refuse known severe flaws" },
  digest: { name: "Must be named by digest", note: "refuse tags" },
  signed: { name: "Must be signed by our build", note: "refuse other origins" },
  vendor: { name: "Trust the vendor's signature", note: "an exception for one signer" },
  rescan: { name: "Scan what is running", note: "every day, after the start" },
};
export const ORDER = Object.keys(RULES) as Rule[];
export type On = Record<Rule, boolean>;

export interface Pod { id: string; name: string; note: string; digest: boolean; signer: "us" | "vendor" | null; flaw: "none" | "known" | "later"; good: boolean }
export const PODS: Pod[] = [
  { id: "pay", name: "pay, from our build", note: "signed, by digest", digest: true, signer: "us", flaw: "none", good: true },
  { id: "moved", name: "pay:1.9, tag moved last night", note: "the new image is unsigned", digest: false, signer: null, flaw: "none", good: false },
  { id: "laptop", name: "pay, built on a laptop", note: "unsigned, by digest", digest: true, signer: null, flaw: "none", good: false },
  { id: "proxy", name: "proxy, from a vendor", note: "signed by the vendor, by digest", digest: true, signer: "vendor", flaw: "none", good: true },
  { id: "old", name: "reports, from our build", note: "contains a published flaw", digest: true, signer: "us", flaw: "known", good: false },
  { id: "later", name: "search, from our build", note: "its flaw is published next week", digest: true, signer: "us", flaw: "later", good: true },
];

/** The first rule that refuses the pod, or null if it gets in. */
export function refusedBy(p: Pod, on: On): Rule | null {
  if (on.digest && !p.digest) return "digest";
  if (on.signed && p.signer !== "us" && !(on.vendor && p.signer === "vendor")) return "signed";
  if (on.scan && p.flaw === "known") return "scan";
  return null;
}
export interface Row { pod: Pod; by: Rule | null; right: boolean; noticed: boolean }
export const rows = (on: On): Row[] => PODS.map((pod) => { const by = refusedBy(pod, on); return { pod, by, right: (by === null) === pod.good, noticed: by === null && pod.flaw !== "none" && on.rescan }; });
export const wrongIn = (on: On) => rows(on).filter((r) => !r.by && !r.pod.good).length;
export const wrongOut = (on: On) => rows(on).filter((r) => r.by && r.pod.good).length;
/** Running pods with a flaw that nobody has noticed a week later. */
export const unnoticed = (on: On) => rows(on).filter((r) => !r.by && r.pod.flaw !== "none" && !r.noticed).length;

export interface State { on: On; sent: boolean; prediction: string | null; seen: On[] }
export type Action = { type: "predict"; value: string } | { type: "send" } | { type: "toggle"; rule: Rule } | { type: "reset" };
export const init = (): State => ({ on: { scan: true, digest: false, signed: false, vendor: false, rescan: false }, sent: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.sent ? s : { ...s, prediction: a.value };
    case "send": return { ...s, sent: true, seen: [s.on] };
    case "toggle": { const on = { ...s.on, [a.rule]: !s.on[a.rule] }; return { ...s, on, seen: s.sent ? [...s.seen, on] : s.seen }; }
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "door", text: "Let the three right pods in and keep the three wrong ones out." },
  { id: "week", text: "Do that, and also notice next week's flaw." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) =>
  s.seen.some((on) => wrongIn(on) === 0 && wrongOut(on) === 0 && (id === "door" || unnoticed(on) === 0));
