// Purpose: after this, the reader can answer "a client refuses this certificate: is the fault at the
// server or at the client, and which one change repairs it?"
// Insight: a certificate is a signed statement that a key belongs to a name. A client believes it
// only if it can walk from signature to signature to a root it already holds, today, for this name.
// The same error text can come from a gap at the server or from a root the client does not have.

export interface Cert { subject: string; issuer: string; names: string[]; from: string; to: string }
export type CaseId = "missing" | "name" | "expired" | "clock" | "root";
export const CASES: CaseId[] = ["missing", "root", "expired", "clock", "name"];
export type Fix = "intermediate" | "renew" | "reissue" | "clock" | "addRoot" | "skip";
export type Prediction = "expired" | "intermediate" | "root";

export interface Client { label: string; roots: Cert[]; cached: Cert[]; clock: string; skip: boolean }
export interface World { host: string; sent: Cert[]; client: Client; other: Client }
export interface Check { label: string; ok: boolean; detail: string }

export const TODAY = "2026-06-10";
const ROOT: Cert = { subject: "Harbour Root R1", issuer: "Harbour Root R1", names: [], from: "2015-06-04", to: "2040-06-04" };
const MID: Cert = { subject: "Harbour Issuing E5", issuer: ROOT.subject, names: [], from: "2024-03-13", to: "2029-03-12" };
const LEAF: Cert = { subject: "api.example.com", issuer: MID.subject, names: ["api.example.com"], from: "2026-05-01", to: "2026-07-30" };
const OWN_ROOT: Cert = { subject: "Company Root", issuer: "Company Root", names: [], from: "2020-01-01", to: "2040-01-01" };
const OWN_MID: Cert = { subject: "Company Issuing", issuer: OWN_ROOT.subject, names: [], from: "2024-01-01", to: "2030-01-01" };

const service: Client = { label: "payments service", roots: [ROOT], cached: [], clock: TODAY, skip: false };
const browser: Client = { label: "browser on a laptop", roots: [ROOT], cached: [], clock: TODAY, skip: false };

export function worldOf(id: CaseId): World {
  const base: World = { host: "api.example.com", sent: [LEAF, MID], client: service, other: browser };
  switch (id) {
    // The browser met this intermediate on another site and kept it.
    case "missing": return { ...base, sent: [LEAF], other: { ...browser, cached: [MID] } };
    // The company installs its own root on laptops. The new container image does not have it.
    case "root": return { ...base, sent: [{ ...LEAF, issuer: OWN_MID.subject }, OWN_MID], other: { ...browser, roots: [ROOT, OWN_ROOT] } };
    case "expired": return { ...base, sent: [{ ...LEAF, from: "2026-03-10", to: "2026-06-08" }, MID] };
    case "clock": return { ...base, client: { ...service, clock: "2026-01-01" } };
    case "name": return { ...base, host: "payments.example.com" };
  }
}

/** One change, made to the broken world. */
export function apply(w: World, fix: Fix | null): World {
  const [leaf, ...rest] = w.sent;
  switch (fix) {
    case "intermediate": return { ...w, sent: rest.length ? w.sent : [leaf, MID] };
    case "renew": return { ...w, sent: [{ ...leaf, from: TODAY, to: "2026-09-08" }, ...rest] };
    case "reissue": return { ...w, sent: [{ ...leaf, names: [...new Set([...leaf.names, w.host])], from: TODAY, to: "2026-09-08" }, ...rest] };
    case "clock": return { ...w, client: { ...w.client, clock: TODAY } };
    case "addRoot": {
      const root = [ROOT, OWN_ROOT].find((r) => r.subject === (leaf.issuer === OWN_MID.subject ? OWN_ROOT.subject : ROOT.subject))!;
      return { ...w, client: { ...w.client, roots: w.client.roots.includes(root) ? w.client.roots : [...w.client.roots, root] } };
    }
    case "skip": return { ...w, client: { ...w.client, skip: true } };
    case null: return w;
  }
}

export function nameMatches(pattern: string, host: string): boolean {
  if (!pattern.startsWith("*.")) return pattern === host;
  return host.slice(host.indexOf(".") + 1) === pattern.slice(2);
}

/** The client's three questions: does it lead to my root, is it valid now, is it for this name? */
export function verify(sent: Cert[], host: string, c: Client): Check[] {
  const leaf = sent[0];
  const path = [leaf];
  let gap: string | null = null;
  for (let at = leaf; ;) {
    const root = c.roots.find((r) => r.subject === at.issuer);
    if (root) { path.push(root); break; }
    const next = [...sent, ...c.cached].find((x) => x.subject === at.issuer && !path.includes(x));
    if (!next) { gap = at.issuer; break; }
    path.push(next);
    at = next;
  }
  const signed = path.slice(0, gap ? undefined : -1);
  const early = signed.find((x) => c.clock < x.from), late = signed.find((x) => c.clock > x.to);
  const named = leaf.names.some((n) => nameMatches(n, host));
  return [
    { label: "Ends at a root I hold", ok: gap === null, detail: gap === null ? path.map((x) => x.subject).join(" ← ") : `"${path.at(-1)!.subject}" is signed by "${gap}". The server did not send that one, and I do not hold it.` },
    { label: "Valid today", ok: !early && !late, detail: early ? `My clock says ${c.clock}. "${early.subject}" starts on ${early.from}.` : late ? `My clock says ${c.clock}. "${late.subject}" ended on ${late.to}.` : `My clock says ${c.clock}.` },
    { label: `Made for ${host}`, ok: named, detail: `It names ${leaf.names.join(", ")}.` },
  ];
}

export interface Outcome { checks: Check[]; accepted: boolean; other: boolean; impostor: boolean }
export function outcome(w: World): Outcome {
  const passes = (sent: Cert[], c: Client) => c.skip || verify(sent, w.host, c).every((x) => x.ok);
  const fake: Cert = { subject: w.host, issuer: w.host, names: [w.host], from: "2026-01-01", to: "2027-01-01" };
  return { checks: verify(w.sent, w.host, w.client), accepted: passes(w.sent, w.client), other: passes(w.sent, w.other), impostor: passes([fake], w.client) };
}

export interface State {
  id: CaseId;
  fix: Fix | null;
  tries: number;
  solved: CaseId[];
  prediction: Prediction | null;
}
export type Action =
  | { type: "case"; id: CaseId }
  | { type: "fix"; value: Fix }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ id: "missing", fix: null, tries: 0, solved: [], prediction: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "case": return { ...s, id: a.id, fix: null };
    case "fix": {
      const good = a.value !== "skip" && outcome(apply(worldOf(s.id), a.value)).accepted;
      return { ...s, fix: a.value, tries: s.tries + 1, solved: good && !s.solved.includes(s.id) ? [...s.solved, s.id] : s.solved };
    }
    case "predict": return s.solved.includes("missing") ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
